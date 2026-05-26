/**
 * 前端内置 SyncCaster Bridge 客户端（仅依赖浏览器 fetch，不依赖第三方 SDK）。
 *
 * 地址探测顺序：
 * 1) VITE_SYNCCASTER_AGENT_BASE
 * 2) /synccaster-agent（Vite 代理）
 * 3) http://127.0.0.1:39123（本机直连）
 */
const DEFAULT_PROXY_BASE = '/synccaster-agent'
const DEFAULT_DIRECT_BASE = 'http://127.0.0.1:39123'

function normalizeBase(base: string): string {
  return base.trim().replace(/\/$/, '')
}

function candidateBases(): string[] {
  const envBase = (import.meta.env.VITE_SYNCCASTER_AGENT_BASE as string | undefined)?.trim()
  const all = [envBase, DEFAULT_PROXY_BASE, DEFAULT_DIRECT_BASE].filter(
    (x): x is string => Boolean(x && x.trim())
  )
  return Array.from(new Set(all.map(normalizeBase)))
}

export class SyncCasterAgentError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'SyncCasterAgentError'
    this.code = code
  }
}

interface ApiEnvelopeOk<T> {
  ok: true
  data: T
}

interface ApiEnvelopeErr {
  ok: false
  error: { code: string; message: string; details?: unknown }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const suffix = path.startsWith('/') ? path : `/${path}`
  const triedErrors: string[] = []

  for (const base of candidateBases()) {
    const url = `${base}${suffix}`
    let res: Response
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          Accept: 'application/json',
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...init?.headers,
        },
      })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      triedErrors.push(`${base}: ${msg}`)
      continue
    }

    let json: ApiEnvelopeOk<T> | ApiEnvelopeErr
    try {
      json = (await res.json()) as ApiEnvelopeOk<T> | ApiEnvelopeErr
    } catch {
      triedErrors.push(`${base}: non-json response (HTTP ${res.status})`)
      continue
    }

    if (!json.ok) {
      const err = json.error
      throw new SyncCasterAgentError(
        err?.code || 'agent_error',
        err?.message || `Agent 错误（HTTP ${res.status}）`
      )
    }

    return json.data
  }

  throw new SyncCasterAgentError(
    'network_error',
    `无法连接 Agent。请先启动桥接服务（内置桥接或 SyncCaster 桥接）。尝试地址：${triedErrors.join(' | ')}`
  )
}

export interface CreatePostBody {
  title: string
  body_md: string
  summary?: string
  source_url?: string
  meta?: Record<string, unknown>
}

export interface CreatePostResult {
  postId: string
}

export interface PublishPostBody {
  targets: { platform: string; config?: Record<string, unknown> }[]
}

export interface PublishPostResult {
  jobId: string
}

export interface AgentPublishTarget {
  platform: string
  config?: Record<string, unknown>
}

export interface AgentJobResult {
  platform: string
  accountId?: string
  status: 'published' | 'failed' | 'pending_manual_confirm'
  url?: string
  error?: string
  updatedAt?: number
}

export interface AgentJobStatus {
  jobId: string
  postId: string
  state: 'published' | 'failed' | 'pending_manual_confirm'
  progress?: number
  error?: string
  results: AgentJobResult[]
}

export interface AgentPlatformInfo {
  id: string
  name: string
  supportsMarkdown: boolean
  supportsHtml: boolean
  supportsLatex: boolean
}

export interface AgentAccountInfo {
  platform: string
  accountId: string
  nickname: string
  loginId?: string
  enabled: boolean
  status?: string
  isDefaultPublish: boolean
}

export interface BindAgentAccountBody {
  platform: string
  loginId: string
  password: string
  nickname?: string
  apiToken?: string
  apiBaseUrl?: string
}

export interface BindAgentAccountResult {
  platform: string
  accountId: string
  nickname: string
}

export interface VerifyAgentAccountBody {
  platform: string
  loginId: string
  password: string
}

export interface VerifyAgentAccountResult {
  platform: string
  valid: boolean
  message?: string
}

export async function agentHealth(): Promise<{ status: string; version?: string; connected?: boolean }> {
  return requestJson('/v1/health')
}

export async function listAgentPlatforms(): Promise<AgentPlatformInfo[]> {
  return requestJson('/v1/platforms')
}

export async function listAgentAccounts(): Promise<AgentAccountInfo[]> {
  return requestJson('/v1/accounts')
}

export async function bindAgentAccount(body: BindAgentAccountBody): Promise<BindAgentAccountResult> {
  // 自动附带 API 推送凭证，让扩展端能异步推送状态到 mod_pl-api
  const apiToken = localStorage.getItem('mod_pl_api_token') || undefined
  const apiBaseUrl = apiToken ? window.location.origin : undefined

  return requestJson('/v1/accounts/bind', {
    method: 'POST',
    body: JSON.stringify({ ...body, apiToken, apiBaseUrl }),
  })
}

export async function verifyAgentAccount(body: VerifyAgentAccountBody): Promise<VerifyAgentAccountResult> {
  return requestJson('/v1/accounts/check', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function reloginAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return requestJson('/v1/accounts/relogin', {
    method: 'POST',
    body: JSON.stringify({ platform, accountId }),
  })
}

export async function switchAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return requestJson('/v1/accounts/switch', {
    method: 'POST',
    body: JSON.stringify({ platform, accountId }),
  })
}

export async function setDefaultAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return requestJson('/v1/accounts/default', {
    method: 'POST',
    body: JSON.stringify({ platform, accountId }),
  })
}

export async function createAgentPost(body: CreatePostBody): Promise<CreatePostResult> {
  return requestJson<CreatePostResult>('/v1/posts', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function publishAgentPost(postId: string, body: PublishPostBody): Promise<PublishPostResult> {
  const id = encodeURIComponent(postId)
  return requestJson<PublishPostResult>(`/v1/posts/${id}/publish`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function getAgentJobStatus(jobId: string): Promise<AgentJobStatus> {
  const id = encodeURIComponent(jobId)
  return requestJson<AgentJobStatus>(`/v1/jobs/${id}`)
}

export async function cancelAgentJob(jobId: string): Promise<{ jobId: string; cancelled: true }> {
  const id = encodeURIComponent(jobId)
  return requestJson<{ jobId: string; cancelled: true }>(`/v1/jobs/${id}/cancel`, {
    method: 'POST',
  })
}

export interface PushAccountStatusBody {
  platform: string
  accountId: string
  nickname?: string
  avatar?: string
  enabled: boolean
  status?: 'active' | 'expired' | 'error'
  loginId?: string
  lastError?: string
  cookieExpiresAt?: string
  isDefaultPublish?: boolean
}

export async function pushAgentAccountStatus(body: PushAccountStatusBody): Promise<{ ok: boolean }> {
  return requestJson('/v1/accounts/push-status', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function pushAllAgentAccountStatus(accounts: PushAccountStatusBody[]): Promise<{ synced: number }> {
  return requestJson('/v1/accounts/push-status-batch', {
    method: 'POST',
    body: JSON.stringify({ accounts }),
  })
}

// ── 远程 Agent RPC（通过后端 SSE 中继） ────────────────────────────

/** 获取 mod_pl-api 基础地址（从 localStorage 或环境变量） */
function getModApiBaseUrl(): string | null {
  return localStorage.getItem('mod_pl_api_base_url') || null
}

function getModApiToken(): string | null {
  return localStorage.getItem('mod_pl_api_token') || null
}

async function remoteRequest<T>(
  action: string,
  payload?: unknown,
  timeout?: number
): Promise<T> {
  const baseUrl = getModApiBaseUrl()
  const token = getModApiToken()

  if (!baseUrl || !token) {
    throw new SyncCasterAgentError(
      'network_error',
      '未配置远程 Agent 地址或令牌'
    )
  }

  let res: Response
  try {
    res = await fetch(`${baseUrl}/api/agent/rpc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action,
        payload: payload || {},
        timeout: timeout || 30000,
      }),
    })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new SyncCasterAgentError('network_error', `远程 RPC 网络错误: ${msg}`)
  }

  let json: { ok: boolean; data?: T; error?: { code: string; message: string } }
  try {
    json = (await res.json()) as { ok: boolean; data?: T; error?: { code: string; message: string } }
  } catch {
    throw new SyncCasterAgentError(
      'network_error',
      `远程 Agent 返回非 JSON 响应（HTTP ${res.status}）`
    )
  }

  if (!json.ok) {
    throw new SyncCasterAgentError(
      json.error?.code || 'agent_error',
      json.error?.message || `远程 Agent 调用失败（${action}）`
    )
  }

  return json.data as T
}

export async function remoteListAgentAccounts(): Promise<AgentAccountInfo[]> {
  return remoteRequest<AgentAccountInfo[]>('list_accounts')
}

export async function remoteBindAgentAccount(body: BindAgentAccountBody): Promise<BindAgentAccountResult> {
  return remoteRequest<BindAgentAccountResult>('bind_account', body)
}

export async function remoteReloginAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return remoteRequest<{ ok: true }>('relogin_account', { platform, accountId })
}

export async function remoteSwitchAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return remoteRequest<{ ok: true }>('switch_account', { platform, accountId })
}

export async function remoteSetDefaultAgentAccount(platform: string, accountId: string): Promise<{ ok: true }> {
  return remoteRequest<{ ok: true }>('set_default_account', { platform, accountId })
}

export async function isRemoteAgentAvailable(): Promise<boolean> {
  try {
    const baseUrl = getModApiBaseUrl()
    const token = getModApiToken()
    if (!baseUrl || !token) return false

    const res = await fetch(`${baseUrl}/api/agent/connections`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return false
    const json = await res.json() as { count: number }
    return json.count > 0
  } catch {
    return false
  }
}
