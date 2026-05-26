/**
 * 自 SyncCaster packages/agent-protocol 迁入，与扩展侧 Agent RPC 契约保持一致。
 */
export const AGENT_NATIVE_HOST_NAME = 'org.synccaster.bridge'
export const AGENT_HTTP_HOST = '127.0.0.1'
export const AGENT_HTTP_PORT = 39123

export const AGENT_RPC_ACTIONS = [
  'health',
  'list_platforms',
  'list_accounts',
  'verify_account',
  'bind_account',
  'relogin_account',
  'switch_account',
  'set_default_account',
  'create_post',
  'update_post',
  'publish_post',
  'find_job',
  'get_job_status',
  'cancel_job',
  'render_wechat_html',
  'push_account_status',
  'push_all_accounts_status',
] as const

export type AgentRpcAction = (typeof AGENT_RPC_ACTIONS)[number]

export const AGENT_ERROR_CODES = [
  'extension_unavailable',
  'default_account_not_configured',
  'account_not_found',
  'post_not_found',
  'job_not_found',
  'unsupported_platform',
  'validation_error',
  'internal_error',
] as const

export type AgentErrorCode = (typeof AGENT_ERROR_CODES)[number]

export interface AgentRpcError {
  code: AgentErrorCode | string
  message: string
  details?: unknown
}

export interface AgentRpcRequest<TPayload = unknown> {
  id: string
  action: AgentRpcAction
  payload?: TPayload
}

export interface AgentRpcResponse<TData = unknown> {
  id: string
  ok: boolean
  data?: TData
  error?: AgentRpcError
}

export interface AgentHealthResponse {
  status: 'ok'
  version: string
  connected: boolean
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
  /** 登录账号（列表接口返回，不含密码） */
  loginId?: string
  enabled: boolean
  status?: string
  isDefaultPublish: boolean
}

export interface AgentBindAccountPayload {
  platform: string
  loginId: string
  password: string
  nickname?: string
}

export interface AgentVerifyAccountPayload {
  platform: string
  loginId: string
  password: string
}

export interface AgentVerifyAccountResponse {
  platform: string
  valid: boolean
  message?: string
}

export interface AgentBindAccountResponse {
  platform: string
  accountId: string
  nickname: string
}

export interface AgentReloginAccountPayload {
  platform: string
  accountId: string
}

export interface AgentSwitchAccountPayload {
  platform: string
  accountId: string
}

export interface AgentSetDefaultAccountPayload {
  platform: string
  accountId: string
}

export interface AgentCreatePostPayload {
  title: string
  body_md: string
  summary?: string
  tags?: string[]
  categories?: string[]
  canonicalUrl?: string
  source_url?: string
  meta?: Record<string, unknown>
}

export interface AgentCreatePostResponse {
  postId: string
}

export interface AgentUpdatePostPayload {
  postId: string
  title?: string
  body_md?: string
  summary?: string
  tags?: string[]
  categories?: string[]
  canonicalUrl?: string
  source_url?: string
  meta?: Record<string, unknown>
}

export interface AgentPublishTargetInput {
  platform: string
  config?: Record<string, unknown>
}

export interface AgentPublishPostPayload {
  postId: string
  targets: AgentPublishTargetInput[]
  client_request_id?: string
}

export interface AgentPublishPostResponse {
  jobId: string
}

export interface AgentFindJobPayload {
  client_request_id?: string
  postId?: string
  platforms?: string[]
}

export type AgentJobState =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'pending_manual_confirm'

export type AgentJobResultStatus = 'published' | 'failed' | 'pending_manual_confirm'

export interface AgentJobResult {
  platform: string
  accountId: string
  status: AgentJobResultStatus
  url?: string
  error?: string
  updatedAt: number
}

export interface AgentJobStatusResponse {
  jobId: string
  postId: string
  state: AgentJobState
  progress: number
  error?: string
  results: AgentJobResult[]
}

export interface AgentFindJobResponse {
  found: boolean
  matchedBy?: 'client_request_id' | 'post_and_platforms' | 'post'
  job?: AgentJobStatusResponse
}

export interface AgentRenderWechatPayload {
  markdown: string
  options?: Record<string, unknown>
}

export interface AgentRenderWechatResponse {
  html: string
  css: string
  meta?: Record<string, unknown>
}

export interface AgentPushAccountStatusPayload {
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

export interface AgentPushAccountStatusResponse {
  ok: boolean
}

export interface AgentPushAllAccountsStatusPayload {
  accounts: AgentPushAccountStatusPayload[]
}

export interface AgentPushAllAccountsStatusResponse {
  synced: number
}
