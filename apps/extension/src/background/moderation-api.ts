/**
 * mod_pl-api HTTP 客户端
 * 扩展通过此模块查询管理端的待发布任务并触发下发。
 */

import envConfig from '../config/environments.json';

const STORAGE_KEY_API_BASE = 'moderation_api_base';
const STORAGE_KEY_JWT = 'moderation_jwt_token';
const STORAGE_KEY_ENV = 'moderation_env_selected';
const DEFAULT_ENV_KEY = 'prod';

export interface EnvironmentInfo {
  key: string;
  label: string;
  apiBase: string;
}

export interface ModerationTaskTarget {
  platform: string;
}

export interface ModerationTaskResult {
  platform: string;
  status: string;
  accountId: string | null;
  url: string | null;
  error: string | null;
  updatedAt: number | null;
}

export interface ModerationTask {
  id: number;
  articleId: number;
  articleTitle: string;
  targets: ModerationTaskTarget[];
  targetLabels: string[];
  selectionMode: string;
  clientRequestId: string;
  postId: string;
  jobId: string;
  traceSource: string;
  state: string;
  progress: number;
  resultSummary: string;
  error: string | null;
  results: ModerationTaskResult[];
  createdAt: string;
  updatedAt: string;
}

export interface ModerationTaskListResponse {
  items: ModerationTask[];
  total: number;
}

export interface DispatchResult {
  task: ModerationTask;
}

export interface ArticleDetail {
  id: number;
  title: string;
  content: string;
  category: string;
  status: string;
}

/**
 * 从后端获取文章详情（标题 + 正文 Markdown）
 */
export async function fetchArticleDetail(articleId: number): Promise<ArticleDetail> {
  return moderationFetch<ArticleDetail>(`/api/articles/${articleId}`);
}

async function getConfig(): Promise<{ apiBase: string; token: string }> {
  const result = await chrome.storage.local.get([STORAGE_KEY_API_BASE, STORAGE_KEY_JWT, STORAGE_KEY_ENV]);
  const envKey = (result[STORAGE_KEY_ENV] as string | undefined) || DEFAULT_ENV_KEY;
  const envApiBase = (envConfig.environments as Record<string, { apiBase: string }>)[envKey]?.apiBase;
  return {
    // 优先使用手动配置的 apiBase，其次使用环境配置的默认值
    apiBase: (result[STORAGE_KEY_API_BASE] as string | undefined) || envApiBase || 'http://localhost:8000',
    token: (result[STORAGE_KEY_JWT] as string | undefined) || '',
  };
}

async function moderationFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { apiBase, token } = await getConfig();
  const url = `${apiBase.replace(/\/+$/, '')}${path}`;

  console.log('[moderation-api] Fetch:', path, '| apiBase:', apiBase, '| token length:', token?.length || 0, '| token prefix:', token?.substring(0, 20) + '...');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...init, headers });
  console.log('[moderation-api] Response:', res.status, res.statusText);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[moderation-api] Error body:', body.slice(0, 500));
    throw new Error(`mod_pl-api ${res.status}: ${body.slice(0, 200)}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/**
 * 查询待发布的任务（state=pending_manual_confirm）
 */
export async function fetchPendingTasks(days = 7): Promise<ModerationTaskListResponse> {
  const params = new URLSearchParams({ state: 'pending_manual_confirm', days: String(days) });
  return moderationFetch<ModerationTaskListResponse>(`/api/publish-tasks?${params}`);
}

/**
 * 下发任务到桥接（选择平台后调用）
 * 需要 reviewer 权限
 */
export async function dispatchTask(taskId: number, platforms: string[]): Promise<DispatchResult> {
  const data = await moderationFetch<DispatchResult>(`/api/publish-tasks/${taskId}/dispatch`, {
    method: 'POST',
    body: JSON.stringify({ platforms }),
  });
  return data;
}

/**
 * 刷新单个任务状态
 */
export async function refreshTask(taskId: number): Promise<DispatchResult> {
  return moderationFetch<DispatchResult>(`/api/publish-tasks/${taskId}/refresh`, {
    method: 'POST',
  });
}

/**
 * 获取 API 基础地址
 */
export async function getApiBase(): Promise<string> {
  const { apiBase } = await getConfig();
  return apiBase;
}

/**
 * 设置 API 基础地址（手动覆盖环境默认值）
 */
export async function setApiBase(url: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_API_BASE]: url });
}

/**
 * 获取 JWT token
 */
export async function getJwtToken(): Promise<string> {
  const { token } = await getConfig();
  return token;
}

/**
 * 设置 JWT token
 */
export async function setJwtToken(token: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY_JWT]: token });
}

/**
 * 获取可用环境列表
 */
export function getAvailableEnvironments(): EnvironmentInfo[] {
  const envs = envConfig.environments as Record<string, { label: string; apiBase: string }>;
  return Object.entries(envs).map(([key, val]) => ({
    key,
    label: val.label,
    apiBase: val.apiBase,
  }));
}

/**
 * 获取当前选择的环境 key
 */
export async function getCurrentEnvironment(): Promise<string> {
  const result = await chrome.storage.local.get([STORAGE_KEY_ENV]);
  return (result[STORAGE_KEY_ENV] as string) || DEFAULT_ENV_KEY;
}

/**
 * 切换环境（同时清除手动覆盖的 apiBase，使用环境默认值）
 */
export async function setEnvironment(envKey: string): Promise<string> {
  const envs = envConfig.environments as Record<string, { apiBase: string }>;
  const env = envs[envKey];
  if (!env) throw new Error(`未知环境: ${envKey}`);

  await chrome.storage.local.set({
    [STORAGE_KEY_ENV]: envKey,
    [STORAGE_KEY_API_BASE]: env.apiBase,
  });
  return env.apiBase;
}

/**
 * 检查 API 连通性
 */
export async function checkConnectivity(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { apiBase } = await getConfig();
    const res = await fetch(`${apiBase.replace(/\/+$/, '')}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  };
}

/**
 * 将 job 执行结果直接上报到 mod_pl-api。
 * 使用 moderationFetch() 自动附加 JWT token 和 apiBase。
 */
export async function reportJobToModPlApi(
  payload: JobReportPayload,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await moderationFetch(`/api/publish-tasks/${payload.jobId}/report`, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // 404 = 任务尚未分发到桥接，agent_job_id 不存在，不算错误
    if (msg.includes('404')) return { ok: true };
    return { ok: false, error: msg };
  }
}

/**
 * 将 job 执行结果上报到 agent-bridge（辅助通道，用于扩展本地 UI）。
 * agent-bridge 的 POST /v1/jobs/report 接受:
 *   { jobId, status: 'success' | 'failed', error?, url?, platform?, accountId? }
 */
const AGENT_BRIDGE_BASE = 'http://127.0.0.1:39124';

export interface JobReportPayload {
  jobId: string;
  clientRequestId?: string;
  status: 'success' | 'failed' | 'reviewing';
  error?: string;
  url?: string;
  platform?: string;
  accountId?: string;
  results?: Array<{
    platform: string;
    accountId: string;
    status: string;
    url?: string;
    error?: string;
  }>;
}

export async function reportJobToBridge(
  payload: JobReportPayload,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const url = `${AGENT_BRIDGE_BASE}/v1/jobs/report`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * 同步单个账号状态到 mod_pl-api（upsert 模式）
 */
export async function syncAccountToModPlApi(
  account: {
    platform: string;
    nickname?: string;
    avatar?: string;
    enabled?: boolean;
    status?: string;
    loginId?: string;
    cookieExpiresAt?: number;
    lastError?: string;
    isDefaultPublish?: boolean;
  },
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { apiBase } = await getConfig();
    const url = `${apiBase.replace(/\/+$/, '')}/api/platform-accounts/sync-status`;
    const token = (await chrome.storage.local.get([STORAGE_KEY_JWT]))[STORAGE_KEY_JWT] as string;
    console.log('[SYNC-ACCOUNT] >>> 同步账号到 mod_pl-api', {
      platform: account.platform,
      nickname: account.nickname,
      loginId: account.loginId,
      apiBase,
      hasToken: !!token,
      tokenLen: token?.length || 0,
    });
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        platform: account.platform,
        account_id: account.loginId || '',
        login_id: account.loginId || '',
        nickname: account.nickname || null,
        avatar: account.avatar || null,
        enabled: account.enabled ?? true,
        status: account.status || null,
        cookie_expires_at: account.cookieExpiresAt
          ? new Date(account.cookieExpiresAt).toISOString()
          : null,
        last_error: account.lastError || null,
        is_default_publish: account.isDefaultPublish ?? false,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.log('[SYNC-ACCOUNT] <<< 同步失败 HTTP', res.status, body.slice(0, 300));
      return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    console.log('[SYNC-ACCOUNT] <<< 同步成功');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * 批量同步账号状态到 mod_pl-api
 */
export async function syncAccountsBatchToModPlApi(
  accounts: Array<{
    platform: string;
    nickname?: string;
    avatar?: string;
    enabled?: boolean;
    status?: string;
    loginId?: string;
    cookieExpiresAt?: number;
    lastError?: string;
    isDefaultPublish?: boolean;
  }>,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { apiBase } = await getConfig();
    const url = `${apiBase.replace(/\/+$/, '')}/api/platform-accounts/sync-status/batch`;
    const token = (await chrome.storage.local.get([STORAGE_KEY_JWT]))[STORAGE_KEY_JWT] as string;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        accounts: accounts.map(a => ({
          platform: a.platform,
          account_id: a.loginId || '',
          login_id: a.loginId || '',
          nickname: a.nickname || null,
          avatar: a.avatar || null,
          enabled: a.enabled ?? true,
          status: a.status || null,
          cookie_expires_at: a.cookieExpiresAt
            ? new Date(a.cookieExpiresAt).toISOString()
            : null,
          last_error: a.lastError || null,
          is_default_publish: a.isDefaultPublish ?? false,
        })),
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * 从管理端删除平台账号
 */
export async function deleteAccountFromModPlApi(
  platform: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { apiBase } = await getConfig();
    const url = `${apiBase.replace(/\/+$/, '')}/api/platform-accounts/${encodeURIComponent(platform)}`;
    const token = (await chrome.storage.local.get([STORAGE_KEY_JWT]))[STORAGE_KEY_JWT] as string;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(10000),
    });
    // 404 = 账号不存在于管理端，不算错误
    if (!res.ok && res.status !== 404) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
