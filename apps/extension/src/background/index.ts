/**
 * Background Service Worker
 * 负责任务编排、队列管理、跨平台发布等
 */

import { db, type Job } from '@synccaster/core';
import { Logger } from '@synccaster/utils';
import { startZhihuLearn, fetchZhihuLearnedTemplate } from './learn-recorder';
import { AccountService } from './account-service';
import { fetchPlatformUserInfo } from './platform-api';
import { publishWechatFromMdEditor } from './wechat-md-publish';
import { initWsAgentBridge } from './native-agent-bridge';
import {
  cancelJob as cancelManagedJob,
  createJob as createManagedJob,
  getJobStatus as getManagedJobStatus,
  processScheduledJobs as processManagedScheduledJobs,
  promoteJobToReviewing as promoteManagedJobToReviewing,
  startJob as startManagedJob,
  verifyJobResult as verifyManagedJobResult,
} from './job-service';
import { handleAgentRpcRequest } from './agent-rpc';
import type { AgentRpcRequest } from '@synccaster/agent-protocol';
import {
  fetchPendingTasks,
  dispatchTask,
  refreshTask as refreshModerationTask,
  checkConnectivity,
  fetchArticleDetail,
  getAvailableEnvironments,
  getCurrentEnvironment,
  setEnvironment,
  getApiBase,
  syncAccountToModPlApi,
  deleteAccountFromModPlApi,
} from './moderation-api';
import { login as moderationLogin, verifyToken as moderationVerifyToken } from './moderation-auth';
import {
  getDefaultPublishAccountMap,
  type Account,
} from '@synccaster/core';
import {
  AgentRpcRequestError,
  resolvePublishTargets,
} from './agent-rpc-helpers';

const logger = new Logger('background');

// 动态导入 v2.0 处理器，避免阻塞启动
let processCollectedHTML: any = null;
try {
  import('./content-processor-v2').then((module) => {
    processCollectedHTML = module.processCollectedHTML;
    logger.info('v2', 'v2.0 processor loaded successfully');
  }).catch((error) => {
    logger.warn('v2', 'Failed to load v2.0 processor, will use v1.0 only', { error: error.message });
  });
} catch (error: any) {
  logger.warn('v2', 'v2.0 processor import failed', { error: error.message });
}

// 初始化账号服务（监听登录成功消息）
AccountService.init();
// WebSocket agent-bridge 已停用，扩展端现在使用 SSE 与 mod_pl-api 通信
// initWsAgentBridge();

// 初始化 Agent SSE 客户端（扩展端作为微服务连接到后端）
import { initAgentSseClient } from './agent-sse-client';
initAgentSseClient();

// 监听扩展安装
chrome.runtime.onInstalled.addListener(async (details) => {
  logger.info('install', `Extension installed: ${details.reason}`);
  
  if (details.reason === 'install') {
    // 初始化数据库
    await initializeDatabase();
    
    // 打开欢迎页
    chrome.tabs.create({
      url: chrome.runtime.getURL('options.html'),
    });
  }
});

// Service Worker 启动时全量同步账号到管理端
void syncAllAccountsToBackend();

// 监听来自 popup/options/content-script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  logger.debug('message', `Received message: ${message.type}`, { message, sender });
  
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error) => {
      logger.error('message', 'Message handling failed', { error });
      sendResponse({ error: error.message });
    });
  
  // 返回 true 表示异步响应
  return true;
});

// 监听定时器（用于排期发布）
chrome.alarms.onAlarm.addListener(async (alarm) => {
  logger.info('alarm', `Alarm triggered: ${alarm.name}`);
  
  if (alarm.name === 'check-scheduled-jobs') {
    await processManagedScheduledJobs();
  }

  if (alarm.name === 'sync-accounts-to-backend') {
    await syncAllAccountsToBackend();
  }
});

// 设置定时检查排期任务（每分钟检查一次）
chrome.alarms.create('check-scheduled-jobs', {
  periodInMinutes: 1,
});

// 设置定时同步账号到管理端（每 30 秒）
chrome.alarms.create('sync-accounts-to-backend', {
  periodInMinutes: 0.5,
});

/**
 * 初始化数据库
 */
async function initializeDatabase() {
  logger.info('init', 'Initializing database');

  try {
    // 测试数据库连接
    await db.open();
    logger.info('init', 'Database initialized successfully');
  } catch (error) {
    logger.error('init', 'Database initialization failed', { error });
  }
}

/**
 * 启动时全量推送所有账号到管理端数据库
 */
async function syncAllAccountsToBackend() {
  try {
    const accounts = await db.accounts.toArray();
    if (accounts.length === 0) {
      console.log('[STARTUP-SYNC] 没有账号需要同步');
      return;
    }
    const { syncAccountsBatchToModPlApi } = await import('./moderation-api');
    const result = await syncAccountsBatchToModPlApi(
      accounts.map((a) => ({
        platform: a.platform,
        nickname: a.nickname,
        avatar: a.avatar,
        enabled: a.enabled ?? true,
        status: a.status || null,
        loginId: a.id,
        cookieExpiresAt: (a.meta as any)?.cookieExpiresAt,
        lastError: a.lastError,
        isDefaultPublish: false,
      }))
    );
    if (result.ok) {
      console.log('[STARTUP-SYNC] 全量同步成功', { count: accounts.length });
    } else {
      console.error('[STARTUP-SYNC] 全量同步失败', result.error);
    }
  } catch (e) {
    console.error('[STARTUP-SYNC] 同步异常', e);
  }
}

/**
 * 保存采集的文章到数据库（v2.0 增强版）
 */
async function saveCollectedPost(data: any) {
  try {
    const now = Date.now();
    const id = (globalThis.crypto && 'randomUUID' in globalThis.crypto)
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2, 8)}`;

    let v2Enhanced = null;
    
    // 🚀 尝试使用 v2.0 处理器增强内容（如果可用）
    if (data?.body_html && processCollectedHTML) {
      logger.info('v2', 'Processing content with v2.0 pipeline');
      
      try {
        const v2Result = await processCollectedHTML(
          data.body_html,
          { 
            title: data.title || '未命名标题', 
            url: data.url || '' 
          },
          {
            downloadImages: true,
            platforms: ['juejin', 'csdn', 'zhihu', 'wechat'],
            onProgress: (stage: string, progress: number) => {
              logger.debug('v2-progress', `${stage}: ${(progress * 100).toFixed(0)}%`);
            },
          }
        );

        if (v2Result.success && v2Result.data) {
          v2Enhanced = v2Result.data;
          logger.info('v2', 'v2.0 processing successful', {
            imageCount: v2Enhanced.manifest.images.length,
            formulaCount: v2Enhanced.manifest.formulas.length,
            platforms: Object.keys(v2Enhanced.adaptedContent).length,
          });
        }
      } catch (error: any) {
        logger.warn('v2', 'v2.0 processing failed, falling back to v1.0', { error: error.message });
      }
    } else if (data?.body_html && !processCollectedHTML) {
      logger.info('v2', 'v2.0 processor not loaded, using v1.0');
    }

    // 构建资产列表（优先使用 v2.0 的增强数据）
    const assets = v2Enhanced?.manifest.images.map((img: any, idx: number) => ({
      id: `${id}-img-${idx}`,
      type: 'image',
      url: img.proxyUrl || img.originalUrl,
      alt: img.metadata?.alt,
      title: img.metadata?.title,
      width: img.metadata?.width,
      height: img.metadata?.height,
      hash: img.id,
      variants: img.optimized ? {
        webp: img.optimized.webp?.url,
      } : undefined,
    })) || (Array.isArray(data?.images)
      ? data.images.map((img: any, idx: number) => ({
          id: `${id}-img-${idx}`,
          type: 'image',
          url: img?.url || '',
          alt: img?.alt || undefined,
          title: img?.title || undefined,
          width: img?.width || undefined,
          height: img?.height || undefined,
        }))
      : []);

    const post = {
      id,
      version: v2Enhanced ? 2 : 1, // 标记版本
      title: data?.title || '未命名标题',
      summary: v2Enhanced?.metadata ? 
        (data.summary || `${v2Enhanced.metadata.wordCount} 字，${v2Enhanced.metadata.imageCount} 图`) :
        (data?.summary || ''),
      canonicalUrl: data?.url || '',
      createdAt: now,
      updatedAt: now,
      body_md: v2Enhanced?.markdown || data?.body_md || '',
      tags: [],
      categories: [],
      assets,
      meta: {
        source_url: data?.url || '',
        collected_at: new Date(now).toISOString(),
        body_html: data?.body_html || '',
        // v2.0 增强数据
        ...(v2Enhanced ? {
          v2: {
            ast: v2Enhanced.ast,
            manifest: v2Enhanced.manifest,
            adaptedContent: v2Enhanced.adaptedContent,
            metadata: v2Enhanced.metadata,
          },
        } : {}),
      },
    } as any;

    await db.posts.add(post);
    
    logger.info('db', 'Post saved', { 
      id: post.id, 
      title: post.title, 
      version: post.version,
      len: post.body_md?.length || 0,
      images: assets.length,
      v2Enhanced: !!v2Enhanced,
    });
    
    return { 
      success: true, 
      postId: post.id,
      v2Enhanced: !!v2Enhanced,
    };
  } catch (error: any) {
    logger.error('db', 'Save post failed', { error });
    return { success: false, error: error?.message || 'Save failed' };
  }
}

/**
 * 处理消息
 */
async function handleMessage(message: any, sender: chrome.runtime.MessageSender) {
  switch (message.type) {
    case 'AGENT_RPC': {
      const data = message.data as AgentRpcRequest | undefined;
      if (!data || typeof data.id !== 'string' || typeof data.action !== 'string') {
        return { id: '', ok: false, error: { code: 'validation_error', message: 'Invalid AGENT_RPC payload' } };
      }
      return await handleAgentRpcRequest(data);
    }

    case 'CREATE_JOB':
      return await createManagedJob(message.data);
    
    case 'START_JOB':
      return await startManagedJob(message.data.jobId);
    
    case 'CANCEL_JOB':
      return await cancelManagedJob(message.data.jobId);
    
    case 'GET_JOB_STATUS':
      return await getManagedJobStatus(message.data.jobId);

    case 'VERIFY_JOB_RESULT':
      return await verifyManagedJobResult(message.data.jobId);

    case 'PROMOTE_JOB_TO_REVIEWING':
      return await promoteManagedJobToReviewing(message.data.jobId);
    
    case 'COLLECT_CONTENT':
      // 请求 content script 采集内容
      if (sender.tab?.id) {
        return await collectContentFromTab(sender.tab.id);
      }
      throw new Error('No tab context');

    case 'SAVE_POST':
      // 保存采集结果到本地数据库
      logger.info('save', 'Saving post', { title: message.data?.title });
      try {
        const result = await saveCollectedPost(message.data);
        logger.info('save', 'Save result', result);
        return result;
      } catch (error: any) {
        logger.error('save', 'Save failed', { error });
        return { success: false, error: error.message };
      }

    case 'FETCH_PLATFORM_USER_INFO':
      // 供 content script 查询登录态（部分平台需要避免页面侧 API 调用）
      try {
        const platform = message.data?.platform;
        if (!platform || typeof platform !== 'string') {
          return { success: false, error: 'Invalid platform' };
        }
        const info = await fetchPlatformUserInfo(platform);
        return { success: true, info };
      } catch (error: any) {
        logger.error('account', 'Failed to fetch platform user info', { error });
        return { success: false, error: error.message };
      }

    case 'ADD_ACCOUNT':
      // 添加账号
      logger.info('account', 'Adding account', { platform: message.data?.platform });
      try {
        const account = await AccountService.addAccount(message.data.platform);
        logger.info('account', 'Account added', { account });
        return { success: true, account };
      } catch (error: any) {
        logger.error('account', 'Failed to add account', { error });
        return { success: false, error: error.message };
      }

    case 'QUICK_ADD_ACCOUNT':
      // 快速添加账号（用户已登录）
      logger.info('account', 'Quick adding account', { platform: message.data?.platform });
      try {
        const account = await AccountService.quickAddAccount(message.data.platform);
        logger.info('account', 'Account quick added', { account });
        return { success: true, account };
      } catch (error: any) {
        logger.error('account', 'Failed to quick add account', { error });
        return { success: false, error: error.message };
      }

    case 'DELETE_ALL_ACCOUNTS':
      // 一键删除所有账号（开发测试用）
      logger.info('account', 'Deleting all accounts');
      try {
        const count = await db.accounts.count();
        await db.accounts.clear();
        logger.info('account', 'All accounts deleted', { count });
        return { success: true, deletedCount: count };
      } catch (error: any) {
        logger.error('account', 'Failed to delete all accounts', { error });
        return { success: false, error: error.message };
      }

    case 'CHECK_ACCOUNT_AUTH':
      // 检查账号认证状态
      try {
        const isValid = await AccountService.checkAccountAuth(message.data.account);
        return { success: true, isValid };
      } catch (error: any) {
        logger.error('account', 'Failed to check account auth', { error });
        return { success: false, error: error.message };
      }

    case 'REFRESH_ACCOUNT':
      // 刷新账号信息
      try {
        const account = await AccountService.refreshAccount(message.data.account);
        return { success: true, account };
      } catch (error: any) {
        logger.error('account', 'Failed to refresh account', { error });
        return { success: false, error: error.message };
      }

    case 'DEDUP_ACCOUNTS':
      // 清理重复账号并修正引用（无 UI）
      logger.info('account', 'Deduplicating accounts');
      try {
        await AccountService.deduplicateAccountsByPlatform();
        return { success: true };
      } catch (error: any) {
        logger.error('account', 'Failed to deduplicate accounts', { error });
        return { success: false, error: error.message };
      }

    case 'REFRESH_ALL_ACCOUNTS_FAST':
      // 批量快速刷新所有账号（并行，无需打开标签页）
      logger.info('account', 'Fast refreshing all accounts', { count: message.data?.accounts?.length });
      try {
        const result = await AccountService.refreshAllAccountsFast(message.data.accounts);
        return {
          success: true,
          successCount: result.success.length,
          failedCount: result.failed.length,
          successAccounts: result.success,
          failedAccounts: result.failed,
        };
      } catch (error: any) {
        logger.error('account', 'Failed to refresh all accounts', { error });
        return { success: false, error: error.message };
      }

    case 'RELOGIN_ACCOUNT':
      // 重新登录账号（打开登录页面，轮询检测登录成功）
      // Requirements: 4.2
      logger.info('account', 'Re-login account', { platform: message.data?.account?.platform });
      try {
        const account = await AccountService.reloginAccount(message.data.account);
        logger.info('account', 'Re-login successful', { account });
        return { success: true, account };
      } catch (error: any) {
        logger.error('account', 'Failed to re-login account', { error });
        return { success: false, error: error.message };
      }

    case 'SWITCH_ACCOUNT':
      // 切换账号（删除当前平台账号并打开登录页绑定新账号）
      logger.info('account', 'Switch account', { platform: message.data?.account?.platform });
      try {
        const account = await AccountService.switchAccount(message.data.account);
        logger.info('account', 'Switch successful', { account });
        return { success: true, account };
      } catch (error: any) {
        logger.error('account', 'Failed to switch account', { error });
        return { success: false, error: error.message };
      }

    case 'LOGOUT_ACCOUNT':
      // 退出登录（清除 Cookie + 删除账号记录，不打开登录页）
      logger.info('account', 'Logout account', { platform: message.data?.account?.platform });
      try {
        await AccountService.logoutAccount(message.data.account);
        logger.info('account', 'Logout successful');
        return { success: true };
      } catch (error: any) {
        logger.error('account', 'Failed to logout account', { error });
        return { success: false, error: error.message };
      }

    case 'LAZY_CHECK_ACCOUNT':
      // 懒加载检测账号状态（用户选择平台时才检测）
      logger.info('account', 'Lazy check account', { platform: message.data?.account?.platform });
      try {
        const result = await AccountService.lazyCheckAccount(
          message.data.account, 
          message.data.forceCheck
        );
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('account', 'Failed to lazy check account', { error });
        return { success: false, error: error.message };
      }

    case 'LAZY_CHECK_ACCOUNTS':
      // 批量懒加载检测
      logger.info('account', 'Lazy check accounts', { count: message.data?.accounts?.length });
      try {
        const result = await AccountService.lazyCheckAccounts(message.data.accounts);
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('account', 'Failed to lazy check accounts', { error });
        return { success: false, error: error.message };
      }

    case 'AUTO_OPEN_LOGIN_PAGE':
      // 自动打开登录页面
      logger.info('account', 'Auto open login page', { platform: message.data?.account?.platform });
      try {
        const result = await AccountService.autoOpenLoginPage(
          message.data.account,
          message.data.options
        );
        return { success: result.success, tabId: result.tabId };
      } catch (error: any) {
        logger.error('account', 'Failed to auto open login page', { error });
        return { success: false, error: error.message };
      }

    case 'GET_MANUAL_PUBLISH_URL':
      // 获取手动发布 URL
      try {
        const url = AccountService.getManualPublishUrl(message.data.platform);
        return { success: true, url };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'OPEN_MANUAL_PUBLISH_PAGE':
      // 打开手动发布页面
      logger.info('account', 'Open manual publish page', { platform: message.data?.platform });
      try {
        const opened = await AccountService.openManualPublishPage(message.data.platform);
        return { success: opened };
      } catch (error: any) {
        logger.error('account', 'Failed to open manual publish page', { error });
        return { success: false, error: error.message };
      }

    case 'QUICK_STATUS_CHECK':
      // 快速状态检测（仅检测 Cookie 存在性，不调用 API）
      logger.info('account', 'Quick status check', { platform: message.data?.account?.platform });
      try {
        const result = await AccountService.quickStatusCheck(message.data.account);
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('account', 'Failed to quick status check', { error });
        return { success: false, error: error.message };
      }

    case 'QUICK_STATUS_CHECK_ALL':
      // 批量快速状态检测
      logger.info('account', 'Quick status check all', { count: message.data?.accounts?.length });
      try {
        const results = await AccountService.quickStatusCheckAll(message.data.accounts);
        // 将 Map 转换为普通对象以便序列化
        const resultsObj: Record<string, any> = {};
        results.forEach((value, key) => {
          resultsObj[key] = value;
        });
        return { success: true, results: resultsObj };
      } catch (error: any) {
        logger.error('account', 'Failed to quick status check all', { error });
        return { success: false, error: error.message };
      }

    case 'SHOULD_REFRESH_ACCOUNT':
      // 判断账号是否需要刷新
      try {
        const result = await AccountService.shouldRefreshAccount(
          message.data.account,
          message.data.options
        );
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('account', 'Failed to check should refresh', { error });
        return { success: false, error: error.message };
      }

    case 'SMART_REFRESH_ACCOUNT':
      // 智能刷新账号（根据条件决定是否刷新）
      logger.info('account', 'Smart refresh account', { platform: message.data?.account?.platform });
      try {
        const result = await AccountService.smartRefreshAccount(
          message.data.account,
          message.data.options
        );
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('account', 'Failed to smart refresh account', { error });
        return { success: false, error: error.message };
      }

    case 'CHECK_ACCOUNT_EXPIRATION':
      // 检查账号是否过期或即将过期
      try {
        const result = AccountService.isAccountExpiredOrExpiring(message.data.account);
        return { success: true, ...result };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'CONTENT_COLLECTED':
      // 内容采集完成的通知
      logger.info('collect', 'Content collected successfully', message.data);
      
      let saved: any = { success: false };
      if (message.data?.success && message.data?.data) {
        // 保存文章
        saved = await saveCollectedPost(message.data.data);
        
        chrome.notifications.create({
          type: 'basic',
          iconUrl: chrome.runtime.getURL('assets/icon-48.png'),
          title: saved.success ? '采集成功并已保存' : '采集成功但保存失败',
          message: `文章：${message.data.data?.title || '未知标题'}`,
        });
      }
      
      return { received: true, saved };

    case 'WECHAT_PUBLISH_FROM_MD_EDITOR':
      // md-editor 点击「发布到微信」后触发：打开公众号发文页并自动填充标题/正文
      logger.info('wechat', 'Publish from md-editor', {
        title: message.data?.title,
        contentLength: message.data?.content?.length,
      });
      return await publishWechatFromMdEditor(message.data);

    case 'START_PUBLISH_JOB':
      // 启动发布任务
      logger.info('publish', 'Starting publish job', { jobId: message.data?.jobId });
      try {
        await startManagedJob(message.data.jobId);
        return { success: true };
      } catch (error: any) {
        logger.error('publish', 'Failed to start publish job', { error });
        return { success: false, error: error.message };
      }

    case 'START_ZHIHU_LEARN':
      logger.info('learn', 'Starting Zhihu learn mode');
      try {
        const r = await startZhihuLearn();
        return r;
      } catch (error: any) {
        logger.error('learn', 'Failed to start learn mode', { error });
        return { success: false, error: error.message };
      }

    case 'FETCH_ZHIHU_TEMPLATE':
      logger.info('learn', 'Fetching Zhihu learned template');
      try {
        const r = await fetchZhihuLearnedTemplate();
        if (r.success) {
          await db.config.put({ id: 'zhihu_template', key: 'zhihu_template', value: r.records, updatedAt: Date.now() } as any);
        }
        return r;
      } catch (error: any) {
        logger.error('learn', 'Failed to fetch/template', { error });
        return { success: false, error: error.message };
      }
    
    case 'LOGIN_STATE_REPORT':
      // 来自 content script 的登录状态报告（页面加载时自动报告）
      logger.info('auth', 'Login state report received', message.data);
      return { received: true };
    
    case 'LOGIN_SUCCESS':
      // 来自 content script 的登录成功通知
      logger.info('auth', 'Login success notification received', message.data);
      return { received: true };

    case 'FETCH_MODERATION_TASKS':
      // 从 mod_pl-api 查询待发布任务
      logger.info('moderation', 'Fetching pending tasks');
      try {
        const days = message.data?.days || 7;
        const result = await fetchPendingTasks(days);
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('moderation', 'Failed to fetch tasks', { error });
        return { success: false, error: error.message };
      }

    case 'DISPATCH_MODERATION_TASK':
      // 下发任务到桥接
      logger.info('moderation', 'Dispatching task', { taskId: message.data?.taskId });
      try {
        const { taskId, platforms } = message.data;
        if (!taskId || !Array.isArray(platforms) || platforms.length === 0) {
          return { success: false, error: 'taskId 和 platforms 为必填' };
        }
        const result = await dispatchTask(taskId, platforms);
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('moderation', 'Failed to dispatch task', { error });
        return { success: false, error: error.message };
      }

    case 'REFRESH_MODERATION_TASK':
      // 刷新单个任务状态
      logger.info('moderation', 'Refreshing task', { taskId: message.data?.taskId });
      try {
        const result = await refreshModerationTask(message.data.taskId);
        return { success: true, ...result };
      } catch (error: any) {
        logger.error('moderation', 'Failed to refresh task', { error });
        return { success: false, error: error.message };
      }

    case 'CHECK_MODERATION_CONNECTIVITY':
      // 检查 mod_pl-api 连通性
      try {
        const result = await checkConnectivity();
        return { success: true, ...result };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'SET_API_CONFIG':
      // 保存 API 配置到 chrome.storage.local
      try {
        const { key, value } = message.data;
        const storageKey = key === 'apiBase' ? 'moderation_api_base' : 'moderation_jwt_token';
        await chrome.storage.local.set({ [storageKey]: value });
        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'GET_API_CONFIG':
      // 读取 API 配置（兼容旧版 UI）
      try {
        const keys = ['moderation_api_base', 'moderation_jwt_token', 'moderation_env_selected'];
        const result = await chrome.storage.local.get(keys);
        return {
          apiBase: result['moderation_api_base'],
          jwtToken: result['moderation_jwt_token'],
          env: result['moderation_env_selected'],
        };
      } catch (error: any) {
        return { error: error.message };
      }

    case 'MODERATION_LOGIN':
      // 调用后端 /api/auth/login 获取 token
      try {
        const { loginId, password } = message.data;
        if (!loginId || !password) {
          return { success: false, error: 'loginId 和 password 为必填' };
        }
        const apiBase = await getApiBase();
        const result = await moderationLogin(apiBase, loginId, password);
        return result;
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'MODERATION_LOGOUT':
      // 清除 token
      await chrome.storage.local.remove('moderation_jwt_token');
      return { success: true };

    case 'MODERATION_AUTH_STATUS':
      // 查询当前认证状态
      try {
        const { jwtToken } = await chrome.storage.local.get(['moderation_jwt_token']);
        const token = jwtToken as string | undefined;
        const apiBase = await getApiBase();
        if (!token) {
          return { loggedIn: false };
        }
        const isValid = await moderationVerifyToken(apiBase, jwtToken);
        if (!isValid) {
          // token 过期，清除
          await chrome.storage.local.remove('moderation_jwt_token');
          return { loggedIn: false };
        }
        // 解析 token payload 获取用户信息
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          return {
            loggedIn: true,
            userId: payload.sub,
          };
        } catch {
          return { loggedIn: true };
        }
      } catch (error: any) {
        return { loggedIn: false, error: error.message };
      }

    case 'MODERATION_ENV_LIST':
      // 获取可用环境列表
      return { success: true, environments: getAvailableEnvironments() };

    case 'MODERATION_SET_ENV':
      // 切换环境
      try {
        const { envKey } = message.data;
        const apiBase = await setEnvironment(envKey);
        return { success: true, apiBase };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'SYNC_ACCOUNT':
      // 同步单个账号状态到管理端
      try {
        const { account } = message.data as { account: Account };
        console.log('[SYNC_ACCOUNT] 收到同步消息，准备推送到管理端', {
          platform: account.platform,
          nickname: account.nickname,
          id: account.id,
          enabled: account.enabled,
          status: account.status,
        });
        await syncAccountToModPlApi({
          platform: account.platform,
          nickname: account.nickname,
          avatar: account.avatar,
          enabled: account.enabled ?? true,
          status: account.status || null,
          loginId: account.id,
          cookieExpiresAt: (account.meta as any)?.cookieExpiresAt,
          lastError: account.lastError,
          isDefaultPublish: false,
        });
        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'DELETE_ACCOUNT_FROM_MOD':
      // 从管理端删除平台账号
      try {
        const { platform } = message.data as { platform: string };
        await deleteAccountFromModPlApi(platform);
        return { success: true };
      } catch (error: any) {
        return { success: false, error: error.message };
      }

    case 'EXECUTE_REMOTE_TASK':
      // 下发成功后，通过 articleId 从后端获取文章内容，自动创建本地 Post 并发布
      logger.info('moderation', 'Executing remote task', { taskId: message.data?.taskId });
      try {
        const { task, platforms } = message.data as {
          task: { id: number; articleId: number; articleTitle: string; jobId?: string };
          platforms: string[];
        };

        // 桥接下发后已有 jobId 时，复用该任务（避免重复创建导致状态无法回传管理端）
        const bridgeJobId = (task.jobId || '').trim();
        if (bridgeJobId) {
          const existingJob = await db.jobs.get(bridgeJobId);
          if (existingJob) {
            if (existingJob.state === 'PENDING') {
              await startManagedJob(bridgeJobId);
            }
            logger.info('moderation', 'Reusing bridge job for remote task', {
              jobId: bridgeJobId,
              state: existingJob.state,
            });
            return { success: true, jobId: bridgeJobId, postId: existingJob.postId };
          }
          logger.warn('moderation', 'Bridge jobId not found locally, creating new job', {
            jobId: bridgeJobId,
          });
        }

        // 1. 通过 articleId 从后端获取文章详情
        const article = await fetchArticleDetail(task.articleId);
        logger.info('moderation', 'Article fetched', {
          id: article.id,
          title: article.title,
          contentLength: article.content?.length || 0,
        });

        if (!article.content) {
          return {
            success: false,
            error: `文章「${article.title}」正文为空，无法发布。`,
          };
        }

        // 2. 查找或创建本地 Post（按标题匹配，找不到则自动创建）
        const allPosts = await db.posts.toArray();
        let post = allPosts.find(p => p.title === article.title);

        if (!post) {
          logger.info('moderation', 'Post not found locally, creating one', { title: article.title });
          const now = Date.now();
          const postId = crypto.randomUUID();
          const postObj = {
            id: postId,
            version: 1,
            title: article.title,
            summary: article.content.slice(0, 200),
            canonicalUrl: '',
            createdAt: now,
            updatedAt: now,
            body_md: article.content,
            tags: [],
            categories: [],
            assets: [],
            meta: {
              source_url: '',
              collected_at: new Date(now).toISOString(),
              articleId: article.id,
            },
          };
          await db.posts.add(postObj);
          post = postObj;
        }

        // 3. 构建 targets
        const accounts = await db.accounts.toArray();
        const defaultMap = await getDefaultPublishAccountMap();
        const targets = platforms.map(platform => ({ platform, config: {} }));
        const { targets: resolvedTargets } = resolvePublishTargets(targets, accounts, defaultMap);

        // 4. 创建本地 Job
        const initialLog = {
          id: crypto.randomUUID(),
          level: 'info' as const,
          step: 'agent',
          message: `来自管理端任务 #${task.id}，文章「${article.title}」，目标平台：${platforms.join('、')}`,
          timestamp: Date.now(),
        };

        const { jobId } = await createManagedJob({ postId: post.id, targets: resolvedTargets }, {
          initialLogs: [initialLog],
          clientRequestId: `publish-task-${task.id}`,
        });

        // 5. 启动执行
        await startManagedJob(jobId);

        logger.info('moderation', 'Remote task execution started', { jobId, postId: post.id });
        return { success: true, jobId, postId: post.id };
      } catch (error: any) {
        logger.error('moderation', 'Failed to execute remote task', { error });
        if (error instanceof AgentRpcRequestError) {
          return { success: false, error: error.message };
        }
        return { success: false, error: error.message };
      }
    
    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

/**
 * 创建发布任务
 */
async function createJob(data: { postId: string; targets: any[] }) {
  return createManagedJob(data);
}

/**
 * 启动任务
 */
async function startJob(jobId: string) {
  return startManagedJob(jobId);
}

/**
 * 取消任务
 */
async function cancelJob(jobId: string) {
  return cancelManagedJob(jobId);
}

/**
 * 获取任务状态
 */
async function getJobStatus(jobId: string) {
  return getManagedJobStatus(jobId);
}

/**
 * 从标签页采集内容
 */
async function collectContentFromTab(tabId: number) {
  logger.info('collect', `Collecting content from tab: ${tabId}`);
  
  const result = await chrome.tabs.sendMessage(tabId, {
    type: 'COLLECT_CONTENT',
  });
  
  return result;
}

logger.info('startup', 'Background service worker started');
