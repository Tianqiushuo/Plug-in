import { db, type Job, type LogEntry, type PublishTarget } from '@synccaster/core';
import { Logger } from '@synccaster/utils';
import { publishToTarget, verifyPublishUrlAccessible } from './publish-engine';
import { resetSyncGroup } from './tab-group-manager';
import { getReuseTabInfo } from './inpage-runner';
import {
  reportJobToModPlApi,
  reportJobToBridge,
  type JobReportPayload,
} from './moderation-api';
import type { EngineResult } from './publish-engine';

const logger = new Logger('job-service');

const REVIEW_POLL_INTERVAL_MS = 15_000;
const REVIEW_POLL_TIMEOUT_MS = 20 * 60_000;

function isLikelyPublishedUrl(platformId: string, url: string): boolean {
  if (!url || url.startsWith('chrome-extension://')) return false;
  const u = url.toLowerCase();
  const patterns: Record<string, RegExp[]> = {
    aliyun: [/developer\.aliyun\.com\/article\/\d+/i],
    bilibili: [/bilibili\.com\/read\/cv\d+/i],
    '51cto': [/blog\.51cto\.com\/u_\d+\/\d+/i, /blog\.51cto\.com\/\d+\/\d+/i],
    csdn: [/blog\.csdn\.net\/[^/]+\/article\/details\/\d+/i],
    juejin: [/juejin\.cn\/post\/\w+/i],
    zhihu: [/zhuanlan\.zhihu\.com\/p\/\d+/i],
    segmentfault: [/segmentfault\.com\/a\/\d+/i],
    oschina: [/my\.oschina\.net\/[^/]+\/blog\/\d+/i],
    jianshu: [/jianshu\.com\/p\/[0-9a-f]+/i],
    cnblogs: [/cnblogs\.com\/[^/]+\/p\/\d+\.html/i],
    'tencent-cloud': [/cloud\.tencent\.com\/developer\/article\/\d+/i],
    sohu: [/sohu\.com\/a\/\d+/i],
    weibo: [/weibo\.com\/\d+\/\w+/i],
    douyin: [/douyin\.com\/note\//i, /douyin\.com\/video\//i],
    kuaishou: [/kuaishou\.com\/short-video\//i],
    xiaohongshu: [/xiaohongshu\.com\/explore\//i, /xhslink\.com\//i],
  };
  return (patterns[platformId] || []).some((re) => re.test(u));
}

export interface CreateJobInput {
  postId: string;
  targets: PublishTarget[];
}

export interface CreateJobOptions {
  initialLogs?: LogEntry[];
  clientRequestId?: string;
}

export interface CancelJobOptions {
  state?: Job['state'];
  error?: string;
}

export async function createJob(
  data: CreateJobInput,
  options: CreateJobOptions = {}
): Promise<{ jobId: string }> {
  logger.info('create', `Creating job for post: ${data.postId}`);

  const job: Job = {
    id: crypto.randomUUID(),
    postId: data.postId,
    clientRequestId: options.clientRequestId,
    targets: data.targets,
    state: 'PENDING',
    progress: 0,
    attempts: 0,
    maxAttempts: 3,
    logs: options.initialLogs || [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await db.jobs.add(job);
  logger.info('create', `Job created: ${job.id}`);
  return { jobId: job.id };
}

export async function startJob(jobId: string): Promise<{ success: true }> {
  logger.info('start', `Starting job: ${jobId}`);

  const job = await db.jobs.get(jobId);
  if (!job) {
    throw new Error(`Job not found: ${jobId}`);
  }

  if (job.state !== 'PENDING') {
    throw new Error(`Job is not in PENDING state: ${job.state}`);
  }

  await db.jobs.update(jobId, {
    state: 'RUNNING',
    updatedAt: Date.now(),
  });

  executeJob(jobId).catch((error) => {
    logger.error('execute', `Job execution failed: ${jobId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  return { success: true };
}

export async function cancelJob(
  jobId: string,
  options: CancelJobOptions = {}
): Promise<{ success: true }> {
  const state = options.state || 'PAUSED';
  logger.info('cancel', `Cancelling job: ${jobId}`, { state, error: options.error });

  await db.jobs.update(jobId, {
    state,
    error: options.error,
    updatedAt: Date.now(),
  });

  return { success: true };
}

export async function getJobStatus(jobId: string) {
  const job = await db.jobs.get(jobId);
  if (!job) {
    throw new Error(`Job not found: ${jobId}`);
  }

  return {
    id: job.id,
    state: job.state,
    progress: job.progress,
    logs: job.logs,
  };
}

export async function processScheduledJobs() {
  const now = Date.now();
  const jobs = await db.jobs
    .where('state')
    .equals('PENDING')
    .and((job) => !!job.scheduleAt && job.scheduleAt <= now)
    .toArray();

  logger.info('scheduler', `Found ${jobs.length} scheduled jobs`);

  for (const job of jobs) {
    await startJob(job.id);
  }
}

function buildSummary(total: number, counters: {
  successCount: number;
  failCount: number;
  reviewingCount: number;
  unconfirmedCount: number;
}) {
  const parts: string[] = [];
  if (counters.successCount) parts.push(`成功 ${counters.successCount}/${total}`);
  if (counters.reviewingCount) parts.push(`发布中 ${counters.reviewingCount}/${total}`);
  if (counters.unconfirmedCount) parts.push(`待确认 ${counters.unconfirmedCount}/${total}`);
  if (counters.failCount) parts.push(`失败 ${counters.failCount}/${total}`);
  return parts.join('，');
}

function computeFinalState(total: number, counters: {
  successCount: number;
  failCount: number;
  reviewingCount: number;
  unconfirmedCount: number;
}): Job['state'] {
  const { successCount, failCount, reviewingCount, unconfirmedCount } = counters;
  if (successCount === total) return 'SUCCESS';
  if (reviewingCount > 0) return 'REVIEWING';
  if (unconfirmedCount > 0) return 'PAUSED';
  if (failCount === total) return 'FAILED';
  if (successCount === 0 && failCount > 0) return 'FAILED';
  return 'DONE';
}

/** 管理端/桥接上报状态：避免 PAUSED（待确认）被误报为 failed */
export function mapJobToReportStatus(
  state: Job['state'],
  results?: NonNullable<Job['results']>,
): JobReportPayload['status'] {
  const items = results || [];
  if (items.length > 0) {
    const allPublished = items.every((r) => r.status === 'PUBLISHED');
    const anyInProgress = items.some(
      (r) => r.status === 'REVIEWING' || r.status === 'UNCONFIRMED',
    );
    const allFailed = items.every((r) => r.status === 'FAILED');
    if (allPublished) return 'success';
    if (anyInProgress) return 'reviewing';
    if (allFailed) return 'failed';
    if (items.some((r) => r.status === 'FAILED')) return 'failed';
    return 'reviewing';
  }

  switch (state) {
    case 'SUCCESS':
      return 'success';
    case 'REVIEWING':
    case 'RUNNING':
    case 'PAUSED':
    case 'PENDING':
      return 'reviewing';
    case 'FAILED':
      return 'failed';
    default:
      return 'reviewing';
  }
}

function isUnconfirmedPublishResult(result: EngineResult): boolean {
  if (result?.meta?.unconfirmed === true) return true;
  const msg = String(result?.error || '');
  return (
    msg.includes('未能确认发布成功') ||
    msg.includes('手动确认') ||
    msg.includes('Markdown 编辑器')
  );
}

async function reportJobOutcome(
  jobId: string,
  job: Pick<Job, 'state' | 'error' | 'results' | 'clientRequestId'>,
  options: { reportError?: string } = {},
) {
  const status = mapJobToReportStatus(job.state, job.results);
  const firstResult = job.results?.[0];
  const payload: JobReportPayload = {
    jobId,
    clientRequestId: job.clientRequestId,
    status,
    error:
      status === 'failed'
        ? options.reportError || job.error || undefined
        : undefined,
    url: firstResult?.url,
    platform: firstResult?.platform,
    accountId: firstResult?.accountId,
    results: job.results?.map((r) => ({
      platform: r.platform,
      accountId: r.accountId,
      status: r.status,
      url: r.url,
      error: r.error,
    })),
  };

  try {
    await reportJobToModPlApi(payload);
  } catch (reportErr) {
    logger.warn('report', 'Failed to report to mod_pl-api', {
      error: reportErr instanceof Error ? reportErr.message : String(reportErr),
    });
  }
  try {
    await reportJobToBridge(payload);
  } catch (reportErr) {
    logger.warn('report', 'Failed to report to bridge', {
      error: reportErr instanceof Error ? reportErr.message : String(reportErr),
    });
  }
}

function promoteUnconfirmedResultsToReviewing(
  results: NonNullable<Job['results']>
): number {
  let promotedCount = 0;
  for (const result of results) {
    if (result.status !== 'UNCONFIRMED') continue;
    result.status = 'REVIEWING';
    result.error = '发布中，等待平台审核结果';
    result.updatedAt = Date.now();
    promotedCount++;
  }
  return promotedCount;
}

async function upsertPlatformMapByPost(
  postId: string,
  target: { platform: string; accountId: string },
  updates: Record<string, any>,
) {
  const existing = await db.platformMaps
    .where('postId')
    .equals(postId)
    .and((mapping) => mapping.platform === target.platform && mapping.accountId === target.accountId)
    .first();
  if (existing) {
    await db.platformMaps.update(existing.id, updates as any);
  } else {
    await db.platformMaps.add({
      id: crypto.randomUUID(),
      postId,
      platform: target.platform as any,
      accountId: target.accountId,
      ...updates,
    } as any);
  }
}

export async function verifyJobResult(jobId: string): Promise<{
  success: true;
  state: Job['state'];
  updatedCount: number;
}> {
  const job = await db.jobs.get(jobId);
  if (!job) throw new Error(`Job not found: ${jobId}`);

  const results: NonNullable<Job['results']> = [...(job.results || [])].map((r) => ({ ...r }));
  if (results.length === 0) {
    return { success: true, state: job.state, updatedCount: 0 };
  }

  // 手动验证时，先把待确认任务恢复到发布中，避免长时间停留在 PAUSED。
  promoteUnconfirmedResultsToReviewing(results);

  let updatedCount = 0;
  for (const result of results) {
    if (result.status !== 'REVIEWING' && result.status !== 'UNCONFIRMED') continue;
    const reuseKey = `${jobId}:${result.platform}:${result.accountId}`;
    const tabInfo = await getReuseTabInfo(reuseKey);
    const currentUrl = tabInfo?.url || '';
    if (!currentUrl) continue;

    if (isLikelyPublishedUrl(result.platform, currentUrl)) {
      // URL 匹配，进一步验证页面可访问性（排除违规/删除）
      const verify = await verifyPublishUrlAccessible(
        result.platform,
        currentUrl,
        (entry: any) => db.jobs.update(jobId, { updatedAt: Date.now() }),
      );

      if (verify.accessible) {
        result.status = 'PUBLISHED';
        result.url = currentUrl;
        result.error = undefined;
        result.updatedAt = Date.now();
        updatedCount++;

        await upsertPlatformMapByPost(
          job.postId,
          { platform: result.platform, accountId: result.accountId },
          {
            status: 'PUBLISHED',
            url: currentUrl,
            lastSyncAt: Date.now(),
            lastError: undefined,
            meta: { currentUrl },
          },
        );
      } else {
        // 验证不通过：标记为失败
        result.status = 'FAILED';
        result.url = currentUrl;
        result.error = verify.reason || '发布后验证不通过';
        result.updatedAt = Date.now();

        await upsertPlatformMapByPost(
          job.postId,
          { platform: result.platform, accountId: result.accountId },
          {
            status: 'FAILED',
            url: currentUrl,
            lastSyncAt: Date.now(),
            lastError: verify.reason || '发布后验证不通过',
          },
        );
      }
    } else {
      result.url = currentUrl;
      result.updatedAt = Date.now();
    }
  }

  const total = job.targets.length;
  const successCount = results.filter((r) => r.status === 'PUBLISHED').length;
  const failCount = results.filter((r) => r.status === 'FAILED').length;
  const reviewingCount = results.filter((r) => r.status === 'REVIEWING').length;
  const unconfirmedCount = results.filter((r) => r.status === 'UNCONFIRMED').length;
  const finalState = computeFinalState(total, {
    successCount,
    failCount,
    reviewingCount,
    unconfirmedCount,
  });
  const summary = buildSummary(total, {
    successCount,
    failCount,
    reviewingCount,
    unconfirmedCount,
  });

  await db.jobs.update(jobId, {
    state: finalState,
    progress: finalState === 'REVIEWING' ? 95 : 100,
    updatedAt: Date.now(),
    results,
    error:
      finalState === 'FAILED'
        ? summary || '全部失败，请查看日志'
        : unconfirmedCount > 0 || failCount > 0 || reviewingCount > 0
          ? summary
          : undefined,
  } as any);

  await reportJobOutcome(
    jobId,
    { state: finalState, error: summary || job.error, results },
    { reportError: finalState === 'FAILED' ? summary || undefined : undefined },
  );

  return { success: true, state: finalState, updatedCount };
}

export async function promoteJobToReviewing(jobId: string): Promise<{
  success: true;
  state: Job['state'];
  promotedCount: number;
}> {
  const job = await db.jobs.get(jobId);
  if (!job) throw new Error(`Job not found: ${jobId}`);

  const results: NonNullable<Job['results']> = [...(job.results || [])].map((r) => ({ ...r }));
  if (results.length === 0) {
    return { success: true, state: job.state, promotedCount: 0 };
  }

  const promotedCount = promoteUnconfirmedResultsToReviewing(results);
  if (promotedCount === 0) {
    return { success: true, state: job.state, promotedCount: 0 };
  }

  const total = job.targets.length;
  const successCount = results.filter((r) => r.status === 'PUBLISHED').length;
  const failCount = results.filter((r) => r.status === 'FAILED').length;
  const reviewingCount = results.filter((r) => r.status === 'REVIEWING').length;
  const unconfirmedCount = results.filter((r) => r.status === 'UNCONFIRMED').length;
  const finalState = computeFinalState(total, {
    successCount,
    failCount,
    reviewingCount,
    unconfirmedCount,
  });
  const summary = buildSummary(total, {
    successCount,
    failCount,
    reviewingCount,
    unconfirmedCount,
  });

  await db.jobs.update(jobId, {
    state: finalState,
    progress: finalState === 'REVIEWING' ? 95 : 100,
    updatedAt: Date.now(),
    results,
    error:
      finalState === 'FAILED'
        ? summary || '全部失败，请查看日志'
        : unconfirmedCount > 0 || failCount > 0 || reviewingCount > 0
          ? summary
          : undefined,
  } as any);

  await reportJobOutcome(
    jobId,
    { state: finalState, error: summary || job.error, results },
    { reportError: finalState === 'FAILED' ? summary || undefined : undefined },
  );

  return { success: true, state: finalState, promotedCount };
}

async function executeJob(jobId: string) {
  const job = await db.jobs.get(jobId);
  if (!job) {
    logger.error('execute', `Job not found: ${jobId}`);
    return;
  }

  const post = await db.posts.get(job.postId);
  if (!post) {
    logger.error('execute', `Post not found: ${job.postId}`);
    await db.jobs.update(jobId, {
      state: 'FAILED',
      error: 'Post not found',
      updatedAt: Date.now(),
    });
    return;
  }

  logger.info('execute', `Executing job: ${jobId}`, {
    targets: job.targets.length,
    platforms: job.targets.map((target) => target.platform).join(', '),
  });

  resetSyncGroup();
  logger.info('execute', 'Reset sync group for new publish batch');

  try {
    let successCount = 0;
    let failCount = 0;
    let reviewingCount = 0;
    let unresolvedCount = 0;
    const results: NonNullable<Job['results']> = [];
    const reviewingItems: Array<{
      target: PublishTarget;
      resultRef: NonNullable<Job['results']>[number];
    }> = [];

    const total = job.targets.length;
    const activeTab = total === 1;
    const concurrency = Math.min(4, Math.max(1, total));
    let completed = 0;

    const updateProgress = async (forceProgress?: number) => {
      const progress = typeof forceProgress === 'number'
        ? forceProgress
        : Math.round((completed / total) * 100);
      await db.jobs.update(jobId, { progress, results, updatedAt: Date.now() } as any);
    };

    const shouldStop = async () => {
      const latest = await db.jobs.get(jobId);
      return !!latest && !['RUNNING', 'REVIEWING'].includes(latest.state);
    };

    const upsertPlatformMap = async (
      target: PublishTarget,
      updates: Record<string, any>,
    ) => {
      const existing = await db.platformMaps
        .where('postId')
        .equals(job.postId)
        .and((mapping) => mapping.platform === target.platform && mapping.accountId === target.accountId)
        .first();
      if (existing) {
        await db.platformMaps.update(existing.id, updates as any);
      } else {
        await db.platformMaps.add({
          id: crypto.randomUUID(),
          postId: job.postId,
          platform: target.platform,
          accountId: target.accountId,
          ...updates,
        } as any);
      }
    };

    const runTarget = async (target: PublishTarget) => {
      if (await shouldStop()) return;

      const startAt = Date.now();
      logger.info('target', `Publishing to ${target.platform}`, { jobId, target });

      const result = await publishToTarget(jobId, post as any, target as any, { activeTab });

      logger.info('target', `Publish result for ${target.platform}`, {
        success: result.success,
        url: result.url,
        error: result.error,
        unconfirmed: result?.meta?.unconfirmed,
      });

      const isUnconfirmed = isUnconfirmedPublishResult(result);

      if (result.success) {
        successCount++;
        const resultEntry: NonNullable<Job['results']>[number] = {
          platform: target.platform,
          accountId: target.accountId,
          status: 'PUBLISHED',
          url: result.url,
          updatedAt: Date.now(),
        };
        results.push(resultEntry);

        const updates: any = {
          url: result.url,
          remoteId: result.remoteId,
          status: 'PUBLISHED',
          lastSyncAt: Date.now(),
          meta: { lastDurationMs: Date.now() - startAt },
        };
        await upsertPlatformMap(target, updates);
      } else if (isUnconfirmed) {
        reviewingCount++;
        const currentUrl = result?.meta?.currentUrl || undefined;
        const resultEntry: NonNullable<Job['results']>[number] = {
          platform: target.platform,
          accountId: target.accountId,
          status: 'REVIEWING',
          url: currentUrl,
          error: '发布中，等待平台审核结果',
          updatedAt: Date.now(),
        };
        results.push(resultEntry);
        reviewingItems.push({ target, resultRef: resultEntry });

        const updates: any = {
          status: 'REVIEWING',
          url: currentUrl,
          lastSyncAt: Date.now(),
          lastError: result.error || '发布中，等待平台审核结果',
          meta: { currentUrl },
        };
        await upsertPlatformMap(target, updates);
      } else {
        failCount++;
        const resultEntry: NonNullable<Job['results']>[number] = {
          platform: target.platform,
          accountId: target.accountId,
          status: 'FAILED',
          error: result.error || 'Unknown error',
          updatedAt: Date.now(),
        };
        results.push(resultEntry);

        const updates: any = {
          status: 'FAILED',
          lastSyncAt: Date.now(),
          lastError: result.error || 'Unknown error',
        };
        await upsertPlatformMap(target, updates);
      }

      completed++;
      await updateProgress();
    };

    const queue = [...job.targets];
    const workers = Array.from({ length: concurrency }, async () => {
      while (queue.length > 0) {
        if (await shouldStop()) return;
        const target = queue.shift();
        if (!target) return;
        await runTarget(target);
      }
    });

    await updateProgress();
    await Promise.all(workers);

    const latest = await db.jobs.get(jobId);
    if (!latest || latest.state !== 'RUNNING') {
      logger.info('execute', `Job exited early: ${jobId}`, { state: latest?.state });
      return;
    }

    if (reviewingItems.length > 0) {
      await db.jobs.update(jobId, {
        state: 'REVIEWING',
        progress: 95,
        error: `发布中 ${reviewingItems.length}/${total}，等待平台审核`,
        updatedAt: Date.now(),
        results,
      } as any);

      const deadline = Date.now() + REVIEW_POLL_TIMEOUT_MS;
      while (reviewingItems.length > 0 && Date.now() < deadline) {
        if (await shouldStop()) {
          logger.info('execute', `Job review polling stopped: ${jobId}`);
          return;
        }

        let resolvedInRound = 0;
        for (let i = reviewingItems.length - 1; i >= 0; i--) {
          const item = reviewingItems[i];
          const reuseKey = `${jobId}:${item.target.platform}:${item.target.accountId}`;
          const tabInfo = await getReuseTabInfo(reuseKey);
          const currentUrl = tabInfo?.url || '';
          if (!currentUrl) continue;

          if (isLikelyPublishedUrl(item.target.platform, currentUrl)) {
            // URL 匹配，进一步验证页面可访问性（排除违规/删除）
            const verify = await verifyPublishUrlAccessible(
              item.target.platform,
              currentUrl,
              (entry: any) => db.jobs.update(jobId, { updatedAt: Date.now() }),
            );

            if (verify.accessible) {
              item.resultRef.status = 'PUBLISHED';
              item.resultRef.url = currentUrl;
              item.resultRef.error = undefined;
              item.resultRef.updatedAt = Date.now();
              successCount++;
              reviewingCount--;
              resolvedInRound++;

              await upsertPlatformMap(item.target, {
                status: 'PUBLISHED',
                url: currentUrl,
                lastSyncAt: Date.now(),
                lastError: undefined,
                meta: { currentUrl },
              });

              reviewingItems.splice(i, 1);
            } else {
              // 验证不通过：标记为失败
              item.resultRef.status = 'FAILED';
              item.resultRef.url = currentUrl;
              item.resultRef.error = verify.reason || '发布后验证不通过';
              item.resultRef.updatedAt = Date.now();
              failCount++;
              reviewingCount--;
              resolvedInRound++;

              await upsertPlatformMap(item.target, {
                status: 'FAILED',
                url: currentUrl,
                lastSyncAt: Date.now(),
                lastError: verify.reason || '发布后验证不通过',
              });

              reviewingItems.splice(i, 1);
            }
          } else {
            item.resultRef.url = currentUrl;
            item.resultRef.updatedAt = Date.now();
          }
        }

        await db.jobs.update(jobId, {
          state: 'REVIEWING',
          progress: reviewingItems.length > 0 ? 95 : 99,
          error: `发布中 ${reviewingItems.length}/${total}，等待平台审核`,
          updatedAt: Date.now(),
          results,
        } as any);

        if (reviewingItems.length === 0) break;
        if (resolvedInRound === 0) {
          await new Promise((resolve) => setTimeout(resolve, REVIEW_POLL_INTERVAL_MS));
        }
      }

      unresolvedCount = reviewingItems.length;
      if (unresolvedCount > 0) {
        for (const item of reviewingItems) {
          item.resultRef.status = 'UNCONFIRMED';
          item.resultRef.error = '审核中，暂未检测到发布成功链接';
          item.resultRef.updatedAt = Date.now();
        }
        reviewingCount = 0;
      }
    }

    const allFailed = failCount === total;
    const allPublished = successCount === total;

    let finalState: Job['state'] = 'DONE';
    if (allPublished) finalState = 'SUCCESS';
    else if (unresolvedCount > 0) finalState = 'PAUSED';
    else if (allFailed) finalState = 'FAILED';
    else if (successCount === 0 && failCount > 0) finalState = 'FAILED';
    else finalState = 'DONE';

    const summaryParts: string[] = [];
    if (successCount) summaryParts.push(`成功 ${successCount}/${total}`);
    if (reviewingCount) summaryParts.push(`发布中 ${reviewingCount}/${total}`);
    if (unresolvedCount) summaryParts.push(`待确认 ${unresolvedCount}/${total}`);
    if (failCount) summaryParts.push(`失败 ${failCount}/${total}`);
    const summary = summaryParts.join('，');

    await db.jobs.update(jobId, {
      state: finalState as any,
      progress: 100,
      updatedAt: Date.now(),
      results,
      error:
        finalState === 'FAILED'
          ? summary || '全部失败，请查看日志'
          : unresolvedCount > 0 || failCount > 0 || reviewingCount > 0
            ? summary
            : undefined,
    });

    logger.info('execute', `Job completed: ${jobId}`, {
      successCount,
      reviewingCount,
      unresolvedCount,
      failCount,
    });

    try {
      await chrome.notifications.create({
        type: 'basic',
        iconUrl: chrome.runtime.getURL('assets/icon-48.png'),
        title: 'SyncCaster',
        message: allFailed
          ? `文章《${post.title}》发布失败（全部失败）`
          : finalState === 'SUCCESS'
            ? `文章《${post.title}》发布成功`
            : `文章《${post.title}》发布完成（成功${successCount}，失败${failCount}）`,
      });
    } catch (error) {
      logger.warn('execute', '通知发送失败', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  } catch (error: any) {
    logger.error('execute', `Job failed: ${jobId}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    await db.jobs.update(jobId, {
      state: 'FAILED',
      error: error.message,
      updatedAt: Date.now(),
    });
  }

  const finalJob = await db.jobs.get(jobId);
  if (finalJob) {
    await reportJobOutcome(jobId, finalJob);
  }
}
