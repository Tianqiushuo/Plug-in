/**
 * SyncCaster Agent Server - 独立后端服务器
 * 模拟真实部署场景：后端运行在服务器上，扩展运行在用户本地
 *
 * 架构：
 * - 内存数据库存储所有数据（测试用）
 * - HTTP API 供前端 Web 应用调用
 * - WebSocket 供扩展实时通信（接收任务、上报结果）
 */

import { createServer } from 'node:http';
import type { WebSocket as WSWebSocket } from 'ws';
import { WebSocketServer } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import { AGENT_HTTP_HOST, AGENT_HTTP_PORT } from '@synccaster/agent-protocol';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

// ==================== 内存数据库层 ====================

interface DbState {
  accounts: Record<string, AccountRecord>;
  posts: Record<string, PostRecord>;
  jobs: Record<string, JobRecord>;
  platformMaps: Record<string, PlatformMapRecord>;
  config: Record<string, string>;
}

interface AccountRecord {
  id: string; platform: string; nickname: string; avatar: string;
  enabled: number; status: string; meta: string; createdAt: number; updatedAt: number;
}

interface PostRecord {
  id: string; title: string; body_md: string; summary: string;
  tags: string; categories: string; canonicalUrl: string; source_url: string;
  meta: string; createdAt: number; updatedAt: number;
}

interface JobRecord {
  id: string; postId: string; clientRequestId: string; state: string;
  targets: string; logs: string; results: string; progress: number; error: string;
  scheduleAt: number | null; createdAt: number; updatedAt: number;
}

interface PlatformMapRecord {
  id: string; postId: string; platform: string; accountId: string;
  platformPostId: string; platformUrl: string; status: string;
  lastSyncAt: number | null; error: string; createdAt: number; updatedAt: number;
}

const DB_FILE = 'synccaster-data.json';

function loadState(): DbState {
  if (existsSync(DB_FILE)) {
    try {
      return JSON.parse(readFileSync(DB_FILE, 'utf-8'));
    } catch { /* ignore */ }
  }
  return { accounts: {}, posts: {}, jobs: {}, platformMaps: {}, config: {} };
}

function saveState(state: DbState) {
  try { writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf-8'); } catch { /* ignore */ }
}

const DB: DbState = loadState();

function log(message: string, data?: unknown) {
  const timestamp = new Date().toISOString();
  const suffix = data ? ` ${JSON.stringify(data)}` : '';
  console.log(`[${timestamp}] [server] ${message}${suffix}`);
}

// ==================== 平台配置 ====================

function getPlatforms(): Array<{ id: string; name: string; supportsMarkdown: boolean; supportsHtml: boolean; supportsLatex: boolean }> {
  return [
    { id: 'juejin', name: '掘金', supportsMarkdown: true, supportsHtml: false, supportsLatex: true },
    { id: 'csdn', name: 'CSDN', supportsMarkdown: true, supportsHtml: false, supportsLatex: true },
    { id: 'zhihu', name: '知乎', supportsMarkdown: true, supportsHtml: false, supportsLatex: true },
    { id: 'wechat', name: '微信公众号', supportsMarkdown: true, supportsHtml: true, supportsLatex: false },
    { id: 'jianshu', name: '简书', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'cnblogs', name: '博客园', supportsMarkdown: true, supportsHtml: false, supportsLatex: true },
    { id: '51cto', name: '51CTO', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'tencent-cloud', name: '腾讯云', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'aliyun', name: '阿里云', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'segmentfault', name: '思否', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'bilibili', name: 'B站专栏', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'oschina', name: '开源中国', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'toutiao', name: '今日头条', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'infoq', name: 'InfoQ', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'baijiahao', name: '百家号', supportsMarkdown: true, supportsHtml: true, supportsLatex: false },
    { id: 'wangyihao', name: '网易号', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'medium', name: 'Medium', supportsMarkdown: true, supportsHtml: true, supportsLatex: true },
    { id: 'sohu', name: '搜狐号', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'weibo', name: '新浪微博', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'douyin', name: '抖音', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'kuaishou', name: '快手', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'xiaohongshu', name: '小红书', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'huangye88', name: '黄页88', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'b2b168', name: '八方资源网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'chinacecm', name: '中国商务网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'taojindi', name: '淘金地', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'yunmeng', name: '云盟在线', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'zbnews', name: '淄博新闻网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'shangyexinzhi', name: '商业新知', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'kdnet', name: '凯迪网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'zol', name: '中关村在线', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'eastmoney', name: '东方财富网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'baidu', name: '百度', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'baidu-tieba', name: '百度贴吧', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'sogou', name: '搜狗搜索', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'shipinhao', name: '微信视频号', supportsMarkdown: true, supportsHtml: true, supportsLatex: false },
    { id: 'chinaz', name: '站长之家', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'huanqiu', name: '环球网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'kanchai', name: '砍柴网', supportsMarkdown: true, supportsHtml: false, supportsLatex: false },
    { id: 'qiehao', name: '企鹅号', supportsMarkdown: false, supportsHtml: true, supportsLatex: false },
    { id: 'company', name: '公司官网', supportsMarkdown: true, supportsHtml: true, supportsLatex: true },
  ];
}

// ==================== WebSocket 客户端管理 ====================

interface ExtensionClient {
  id: string;
  ws: WSWebSocket;
  registeredAt: number;
}

const EXTENSION_CLIENTS = new Map<string, ExtensionClient>();

// ==================== HTTP 处理 ====================

function sendJson(res: import('node:http').ServerResponse, statusCode: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function startServer() {
  const host = process.env.SYNCCASTER_HOST || AGENT_HTTP_HOST;
  const port = parseInt(process.env.SYNCCASTER_PORT || String(AGENT_HTTP_PORT), 10);

  log(`Starting server`, { host, port });

  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    try {
      const url = new URL(req.url || '/', `http://${req.headers.host}`);
      const pathname = url.pathname;

      // GET /v1/health
      if (req.method === 'GET' && pathname === '/v1/health') {
        return sendJson(res, 200, {
          ok: true,
          data: {
            status: 'ok',
            version: '2.0.0',
            connectedExtensions: EXTENSION_CLIENTS.size,
            accounts: Object.keys(DB.accounts).length,
            posts: Object.keys(DB.posts).length,
            jobs: Object.keys(DB.jobs).length,
          },
        });
      }

      // GET /v1/platforms
      if (req.method === 'GET' && pathname === '/v1/platforms') {
        return sendJson(res, 200, { ok: true, data: getPlatforms() });
      }

      // GET /v1/accounts
      if (req.method === 'GET' && pathname === '/v1/accounts') {
        return sendJson(res, 200, { ok: true, data: Object.values(DB.accounts) });
      }

      // POST /v1/accounts
      if (req.method === 'POST' && pathname === '/v1/accounts') {
        const body = await readJsonBody(req);
        const now = Date.now();
        const id = `acct_${uuidv4()}`;
        DB.accounts[id] = {
          id, platform: (body.platform as string) || '', nickname: (body.nickname as string) || '',
          avatar: (body.avatar as string) || '', enabled: body.enabled !== false ? 1 : 0,
          status: (body.status as string) || 'active', meta: JSON.stringify(body.meta || {}),
          createdAt: now, updatedAt: now,
        };
        saveState(DB);
        return sendJson(res, 201, { ok: true, data: { id, platform: body.platform } });
      }

      // DELETE /v1/accounts/:id
      const deleteAccountMatch = pathname.match(/^\/v1\/accounts\/([^/]+)$/);
      if (req.method === 'DELETE' && deleteAccountMatch) {
        delete DB.accounts[deleteAccountMatch[1]];
        saveState(DB);
        return sendJson(res, 200, { ok: true });
      }

      // GET /v1/posts
      if (req.method === 'GET' && pathname === '/v1/posts') {
        return sendJson(res, 200, { ok: true, data: Object.values(DB.posts).sort((a, b) => b.createdAt - a.createdAt) });
      }

      // POST /v1/posts
      if (req.method === 'POST' && pathname === '/v1/posts') {
        const body = await readJsonBody(req);
        const now = Date.now();
        const postId = uuidv4();
        DB.posts[postId] = {
          id: postId, title: (body.title as string) || '', body_md: (body.body_md as string) || '',
          summary: (body.summary as string) || '', tags: JSON.stringify(body.tags || []),
          categories: JSON.stringify(body.categories || []), canonicalUrl: (body.canonicalUrl as string) || '',
          source_url: (body.source_url as string) || '', meta: JSON.stringify(body.meta || {}),
          createdAt: now, updatedAt: now,
        };
        saveState(DB);
        return sendJson(res, 201, { ok: true, data: { postId } });
      }

      // POST /v1/posts/:id/publish
      const postPublishMatch = pathname.match(/^\/v1\/posts\/([^/]+)\/publish$/);
      if (postPublishMatch && req.method === 'POST') {
        const postId = postPublishMatch[1];
        const post = DB.posts[postId];
        if (!post) return sendJson(res, 404, { ok: false, error: { code: 'post_not_found', message: 'Post not found' } });
        const body = await readJsonBody(req);
        const targets = (body.targets as Array<{ platform: string; accountId?: string }>) || [];
        const clientRequestId = (body.clientRequestId as string) || (body.client_request_id as string) || '';
        const now = Date.now();
        const jobId = uuidv4();
        const targetsJson = JSON.stringify(targets);
        const logsJson = JSON.stringify([{
          id: uuidv4(), level: 'info', step: 'server',
          message: `发布任务创建，目标平台：${targets.map(t => t.platform).join('、')}`,
          timestamp: now,
        }]);

        DB.jobs[jobId] = {
          id: jobId, postId, clientRequestId, state: 'pending', targets: targetsJson,
          logs: logsJson, results: '[]', progress: 0, error: '', scheduleAt: null, createdAt: now, updatedAt: now,
        };

        for (const target of targets) {
          const mapId = uuidv4();
          DB.platformMaps[mapId] = {
            id: mapId, postId, platform: target.platform, accountId: target.accountId || '',
            platformPostId: '', platformUrl: '', status: 'pending', lastSyncAt: null,
            error: '', createdAt: now, updatedAt: now,
          };
        }

        saveState(DB);
        return sendJson(res, 201, { ok: true, data: { jobId } });
      }

      // PATCH /v1/posts/:id
      const postMatch = pathname.match(/^\/v1\/posts\/([^/]+)$/);
      if (postMatch) {
        const post = DB.posts[postMatch[1]];
        if (!post) return sendJson(res, 404, { ok: false, error: { code: 'post_not_found', message: 'Post not found' } });
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          if (body.title !== undefined) post.title = body.title as string;
          if (body.body_md !== undefined) post.body_md = body.body_md as string;
          if (body.summary !== undefined) post.summary = body.summary as string;
          if (body.tags !== undefined) post.tags = JSON.stringify(body.tags);
          if (body.categories !== undefined) post.categories = JSON.stringify(body.categories);
          post.updatedAt = Date.now();
          saveState(DB);
          return sendJson(res, 200, { ok: true, data: { postId: post.id } });
        }
        if (req.method === 'GET') {
          return sendJson(res, 200, { ok: true, data: post });
        }
      }

      // POST /v1/jobs
      if (req.method === 'POST' && pathname === '/v1/jobs') {
        const body = await readJsonBody(req);
        const postId = body.postId as string;
        const targets = (body.targets as Array<{ platform: string; accountId?: string }>) || [];
        const clientRequestId = (body.clientRequestId as string) || '';
        const now = Date.now();
        const jobId = uuidv4();
        const targetsJson = JSON.stringify(targets);
        const logsJson = JSON.stringify([{
          id: uuidv4(), level: 'info', step: 'server',
          message: `发布任务创建，目标平台：${targets.map(t => t.platform).join('、')}`,
          timestamp: now,
        }]);

        DB.jobs[jobId] = {
          id: jobId, postId, clientRequestId, state: 'pending', targets: targetsJson,
          logs: logsJson, results: '[]', progress: 0, error: '', scheduleAt: null, createdAt: now, updatedAt: now,
        };

        for (const target of targets) {
          const mapId = uuidv4();
          DB.platformMaps[mapId] = {
            id: mapId, postId, platform: target.platform, accountId: target.accountId || '',
            platformPostId: '', platformUrl: '', status: 'pending', lastSyncAt: null,
            error: '', createdAt: now, updatedAt: now,
          };
        }

        saveState(DB);
        return sendJson(res, 201, { ok: true, data: { jobId } });
      }

      // GET /v1/jobs
      if (req.method === 'GET' && pathname === '/v1/jobs') {
        const jobs = Object.values(DB.jobs)
          .map(j => ({ ...j, targets: JSON.parse(j.targets), logs: JSON.parse(j.logs), results: JSON.parse(j.results) }))
          .sort((a, b) => b.createdAt - a.createdAt);
        return sendJson(res, 200, { ok: true, data: jobs });
      }

      // POST /v1/jobs/find
      if (req.method === 'POST' && pathname === '/v1/jobs/find') {
        const body = await readJsonBody(req);
        const clientRequestId = (body.clientRequestId as string) || '';
        const postId = (body.postId as string) || '';

        if (clientRequestId) {
          for (const job of Object.values(DB.jobs)) {
            if (job.clientRequestId === clientRequestId) {
              return sendJson(res, 200, { ok: true, data: { found: true, matchedBy: 'client_request_id', job: { ...job, targets: JSON.parse(job.targets), logs: JSON.parse(job.logs), results: JSON.parse(job.results) } } });
            }
          }
        }

        if (postId) {
          let best: JobRecord | null = null;
          for (const job of Object.values(DB.jobs)) {
            if (job.postId === postId && (!best || job.createdAt > best.createdAt)) {
              best = job;
            }
          }
          if (best) {
            return sendJson(res, 200, { ok: true, data: { found: true, matchedBy: 'post', job: { ...best, targets: JSON.parse(best.targets), logs: JSON.parse(best.logs), results: JSON.parse(best.results) } } });
          }
        }

        return sendJson(res, 200, { ok: true, data: { found: false } });
      }

      // GET /v1/jobs/:id
      const jobMatch = pathname.match(/^\/v1\/jobs\/([^/]+)$/);
      if (req.method === 'GET' && jobMatch) {
        const job = DB.jobs[jobMatch[1]];
        if (!job) return sendJson(res, 404, { ok: false, error: { code: 'job_not_found', message: 'Job not found' } });
        return sendJson(res, 200, { ok: true, data: { ...job, targets: JSON.parse(job.targets), logs: JSON.parse(job.logs), results: JSON.parse(job.results) } });
      }

      // POST /v1/jobs/:id/cancel
      const cancelMatch = pathname.match(/^\/v1\/jobs\/([^/]+)\/cancel$/);
      if (req.method === 'POST' && cancelMatch) {
        const job = DB.jobs[cancelMatch[1]];
        if (!job) return sendJson(res, 404, { ok: false, error: { code: 'job_not_found', message: 'Job not found' } });
        job.state = 'failed';
        job.error = 'Cancelled by user';
        job.updatedAt = Date.now();
        saveState(DB);
        return sendJson(res, 200, { ok: true, data: { jobId: cancelMatch[1] } });
      }

      // POST /v1/jobs/:id/publish
      const publishMatch = pathname.match(/^\/v1\/jobs\/([^/]+)\/publish$/);
      if (req.method === 'POST' && publishMatch) {
        const jobId = publishMatch[1];
        const job = DB.jobs[jobId];
        if (!job) return sendJson(res, 404, { ok: false, error: { code: 'job_not_found', message: 'Job not found' } });
        if (EXTENSION_CLIENTS.size === 0) {
          return sendJson(res, 503, { ok: false, error: { code: 'extension_unavailable', message: 'No extension connected' } });
        }

        const post = DB.posts[job.postId];
        const jobData = {
          type: 'publish',
          jobId,
          post,
          targets: JSON.parse(job.targets),
        };

        for (const client of EXTENSION_CLIENTS.values()) {
          client.ws.send(JSON.stringify(jobData));
        }

        job.state = 'running';
        job.updatedAt = Date.now();
        saveState(DB);
        return sendJson(res, 200, { ok: true, data: { jobId, status: 'dispatched' } });
      }

      // POST /v1/jobs/report
      if (req.method === 'POST' && pathname === '/v1/jobs/report') {
        const body = await readJsonBody(req);
        const jobId = body.jobId as string;
        const status = body.status as string;
        if (!jobId) return sendJson(res, 400, { ok: false, error: { code: 'validation_error', message: 'jobId required' } });
        const job = DB.jobs[jobId];
        if (!job) return sendJson(res, 404, { ok: false, error: { code: 'job_not_found', message: 'Job not found' } });

        const logs = JSON.parse(job.logs) as Array<Record<string, unknown>>;
        const logLevel = status === 'success' ? 'info' : status === 'reviewing' ? 'warn' : 'error';
        const logMsg = status === 'success' ? '发布成功'
          : status === 'reviewing' ? `发布中，等待审核: ${(body.error as string) || ''}`
          : `发布失败: ${(body.error as string) || '未知错误'}`;
        logs.push({
          id: uuidv4(), level: logLevel, step: 'extension',
          message: logMsg,
          timestamp: Date.now(),
        });

        job.state = status === 'success' ? 'done' : status === 'reviewing' ? 'reviewing' : 'failed';
        job.progress = status === 'reviewing' ? 95 : 100;
        job.logs = JSON.stringify(logs);
        job.error = (body.error as string) || '';
        job.updatedAt = Date.now();

        // 保存扩展上报的 results（每个平台的具体结果）
        if (Array.isArray(body.results) && body.results.length > 0) {
          job.results = JSON.stringify(body.results);
        }

        if (body.platform && body.accountId) {
          for (const pm of Object.values(DB.platformMaps)) {
            if (pm.postId === job.postId && pm.platform === body.platform && pm.accountId === body.accountId) {
              pm.status = status === 'success' ? 'published' : 'failed';
              pm.platformUrl = (body.url as string) || '';
              pm.lastSyncAt = Date.now();
              pm.updatedAt = Date.now();
              break;
            }
          }
        }

        saveState(DB);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { ok: false, error: { code: 'not_found', message: `Not found: ${req.method} ${pathname}` } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log('HTTP error', { message });
      return sendJson(res, 500, { ok: false, error: { code: 'internal_error', message } });
    }
  });

  // WebSocket 服务器
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws: WSWebSocket) => {
    const clientId = uuidv4();
    const client: ExtensionClient = { id: clientId, ws, registeredAt: Date.now() };
    EXTENSION_CLIENTS.set(clientId, client);
    log(`Extension connected: ${clientId}`, { total: EXTENSION_CLIENTS.size });

    ws.on('message', async (data: import('ws').RawData) => {
      try {
        const message = JSON.parse(data.toString());

        if (message.type === 'register') {
          ws.send(JSON.stringify({ type: 'registered', clientId }));
          log(`Extension registered: ${clientId}`);
        }

        if (message.type === 'task_result') {
          const { jobId, status, url, error, platform, accountId, results } = message;
          log(`Task result received: ${jobId}`, { status, platform });

          if (jobId && DB.jobs[jobId]) {
            const job = DB.jobs[jobId];
            const logs = JSON.parse(job.logs) as Array<Record<string, unknown>>;
            const logLevel = status === 'success' ? 'info' : status === 'reviewing' ? 'warn' : 'error';
            const logMsg = status === 'success' ? '发布成功'
              : status === 'reviewing' ? `发布中，等待审核: ${error || ''}`
              : `发布失败: ${error || '未知错误'}`;
            logs.push({
              id: uuidv4(), level: logLevel, step: 'extension',
              message: logMsg,
              timestamp: Date.now(),
            });
            job.state = status === 'success' ? 'done' : status === 'reviewing' ? 'reviewing' : 'failed';
            job.progress = status === 'reviewing' ? 95 : 100;
            job.logs = JSON.stringify(logs);
            job.error = error || '';
            job.updatedAt = Date.now();

            if (Array.isArray(results) && results.length > 0) {
              job.results = JSON.stringify(results);
            }

            if (platform && accountId) {
              for (const pm of Object.values(DB.platformMaps)) {
                if (pm.postId === job.postId && pm.platform === platform && pm.accountId === accountId) {
                  pm.status = status === 'success' ? 'published' : 'failed';
                  pm.platformUrl = url || '';
                  pm.lastSyncAt = Date.now();
                  pm.updatedAt = Date.now();
                  break;
                }
              }
            }
            saveState(DB);
          }

          ws.send(JSON.stringify({ type: 'result_ack', jobId }));
        }

        if (message.type === 'heartbeat') {
          ws.send(JSON.stringify({ type: 'heartbeat_ack' }));
        }
      } catch (error) {
        log('WebSocket message error', error instanceof Error ? error.message : String(error));
      }
    });

    ws.on('close', () => {
      EXTENSION_CLIENTS.delete(clientId);
      log(`Extension disconnected: ${clientId}`, { total: EXTENSION_CLIENTS.size });
    });

    ws.on('error', (err: Error) => {
      log('WebSocket error', err.message);
    });

    const heartbeat = setInterval(() => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'heartbeat' }));
      }
    }, 30000);

    ws.on('close', () => clearInterval(heartbeat));
  });

  server.listen(port, host, () => {
    log(`SyncCaster Agent Server started`, {
      host,
      port,
      http: `http://${host}:${port}`,
      ws: `ws://${host}:${port}`,
    });
  });

  const shutdown = (signal: string) => {
    log(`Shutting down (${signal})`);
    saveState(DB);
    for (const client of EXTENSION_CLIENTS.values()) {
      client.ws.close();
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

// ==================== CLI ====================

if (process.argv[1] && (process.argv[1].endsWith('agent-server.ts') || process.argv[1].endsWith('agent-server.js'))) {
  startServer();
}

export { startServer, getPlatforms };
