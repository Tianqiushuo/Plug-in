/** 与 mod_pl-api（FastAPI）对话；开发环境默认走 Vite 代理前缀 /api。 */

export const ACCESS_TOKEN_KEY = 'mp_access_token'

export type UserRole = 'reviewer' | 'writer'

export interface AuthUser {
  id: number
  loginId: string
  role: UserRole
  displayName: string | null
}

export interface LoginResponse {
  accessToken: string
  tokenType: string
  user: AuthUser
}

export type ArticleStatus = 'pending' | 'approved' | 'rejected'

export interface ArticleListItem {
  id: number
  displayNumber: number
  category: string
  title: string
  originalFileName: string
  author: string
  date: string
  time: string
  status: ArticleStatus
  rejectReason?: string | null
  aiPreReviewExcerpt?: string | null
  aiPreReviewStatus?: string | null
  aiPreReviewError?: string | null
  aiPreReviewAt?: string | null
  coverUrl?: string | null
}

export interface ArticleListResponse {
  items: ArticleListItem[]
  total: number
  page: number
  pageSize: number
}

export interface ArticleDetail extends ArticleListItem {
  content: string
  aiPreReview: string
  aiPreReviewStatus?: string | null
  aiPreReviewError?: string | null
  aiPreReviewAt?: string | null
  rejectReason?: string | null
  coverUrl?: string | null
}

export interface AiPreReviewQueuedResponse {
  detail: string
  regenerate: boolean
}

export interface AiPreReviewFields {
  aiPreReview: string
  aiPreReviewStatus?: string | null
  aiPreReviewError?: string | null
  aiPreReviewAt?: string | null
}

export interface ArticleStats {
  pending: number
  approved: number
  rejected: number
  total: number
}

export interface DashboardActivity {
  id: string
  timestamp: number
  type: 'info' | 'success' | 'warning' | 'error'
  icon: string
  message: string
}

export interface DashboardSummary extends ArticleStats {
  recentActivities: DashboardActivity[]
}

export interface NotificationItem {
  id: number
  articleId: number | null
  category: string
  title: string
  message: string
  isRead: boolean
  createdAt: string
  readAt: string | null
}

export interface NotificationListResponse {
  items: NotificationItem[]
  total: number
  page: number
  pageSize: number
}

export class ModApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: string
  ) {
    super(message)
    this.name = 'ModApiError'
  }
}

function apiBase(): string {
  const raw = import.meta.env.VITE_API_BASE
  if (raw !== undefined && raw !== '') return raw.replace(/\/$/, '')
  return '/api'
}

function nonJsonHint(bodyPreview: string): string {
  const t = bodyPreview.trimStart()
  if (t.startsWith('<!') || t.toLowerCase().startsWith('<html')) {
    return ' 常见原因：接口实际返回了网页（例如未登录静态托管把 /api 回退成 index.html，或 /api 未反向代理到 mod_pl-api）。请确认 mod_pl-api 已启动，且前端请求的 API 基址正确（开发环境 Vite 代理 /api → 127.0.0.1:8000）。'
  }
  return ''
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text()
  if (!text) return {} as T
  try {
    return JSON.parse(text) as T
  } catch {
    const preview = text.slice(0, 200).replace(/\s+/g, ' ').trim()
    const hint = nonJsonHint(text)

    // 根据 HTTP 状态码提供友好提示
    let friendlyMsg = ''
    if (res.status === 401) {
      friendlyMsg = '登录已过期，请重新登录'
    } else if (res.status === 504) {
      friendlyMsg = '服务器响应超时，请稍后重试'
    } else if (res.status >= 500) {
      friendlyMsg = '服务器内部错误，请稍后重试'
    }

    // 如果返回的是 HTML，提示服务异常
    const t = text.trimStart()
    if (t.startsWith('<!') || t.toLowerCase().startsWith('<html')) {
      friendlyMsg = friendlyMsg || '服务异常，请联系管理员'
    }

    throw new ModApiError(
      res.status,
      friendlyMsg || `请求失败（HTTP ${res.status}）。${hint}`,
      preview
    )
  }
}

function getToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')

  const token = getToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const url = `${apiBase()}${path.startsWith('/') ? path : `/${path}`}`
  const res = await fetch(url, { ...init, headers })

  if (res.status === 204) return {} as T

  const data = await parseJson<{ detail?: unknown } & T>(res)

  if (!res.ok) {
    let msg = res.statusText
    let detailStr: string | undefined
    if (data && typeof data === 'object' && 'detail' in data) {
      const d = data.detail
      if (typeof d === 'string') {
        msg = d
        detailStr = d
      } else if (Array.isArray(d)) {
        msg = d.map((x) => (typeof x === 'object' && x && 'msg' in x ? String((x as { msg: unknown }).msg) : String(x))).join('; ')
      }
    }
    throw new ModApiError(res.status, msg || '请求失败', detailStr)
  }

  return data as T
}

export async function login(loginId: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginId, password }),
  })
}

export async function logout(): Promise<void> {
  try {
    await request('/auth/logout', { method: 'POST' })
  } catch {
    /* 会话失效时仍清理本地令牌 */
  }
}

export async function getMe(): Promise<AuthUser> {
  return request<AuthUser>('/auth/me')
}

export async function changePassword(body: {
  currentPassword: string
  newPassword: string
  confirmNewPassword: string
}): Promise<void> {
  await request('/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** 登录页自助注册写手无需令牌；审核员在已登录状态下可传 role 创建写手或审核员（请求自动带 Bearer）。 */
export async function registerAccount(body: {
  loginId: string
  password: string
  role: UserRole
}): Promise<AuthUser> {
  return request<AuthUser>('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      loginId: body.loginId,
      password: body.password,
      role: body.role,
    }),
  })
}

export interface ListArticlesParams {
  page?: number
  pageSize?: number
  status?: ArticleStatus
  category?: string
  q?: string
  scopeMine?: boolean
  from?: string
  to?: string
}

export async function listArticles(params: ListArticlesParams = {}): Promise<ArticleListResponse> {
  const sp = new URLSearchParams()
  if (params.page != null) sp.set('page', String(params.page))
  if (params.pageSize != null) sp.set('page_size', String(params.pageSize))
  if (params.status) sp.set('status', params.status)
  if (params.category) sp.set('category', params.category)
  if (params.q?.trim()) sp.set('q', params.q.trim())
  if (params.scopeMine) sp.set('scope_mine', 'true')
  if (params.from) sp.set('from', params.from)
  if (params.to) sp.set('to', params.to)
  const q = sp.toString()
  return request<ArticleListResponse>(`/articles${q ? `?${q}` : ''}`)
}

export async function getArticleStats(): Promise<ArticleStats> {
  return request<ArticleStats>('/articles/stats')
}

export async function getArticle(id: number): Promise<ArticleDetail> {
  return request<ArticleDetail>(`/articles/${id}`)
}

export async function triggerAiPreReview(
  id: number,
  regenerate = false
): Promise<AiPreReviewQueuedResponse> {
  return request<AiPreReviewQueuedResponse>(`/articles/${id}/ai-pre-review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ regenerate }),
  })
}

export async function getAiPreReview(id: number): Promise<AiPreReviewFields> {
  return request<AiPreReviewFields>(`/articles/${id}/ai-pre-review`)
}

/** 上传前预审（不写库） */
export async function preUploadAiReview(body: {
  title: string
  content: string
}): Promise<AiPreReviewFields> {
  return request<AiPreReviewFields>('/articles/pre-upload-ai-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** 从嵌套对象中递归提取文本字段（适配 OpenAI style response.output） */
function extractTextFromObject(node: unknown): string | null {
  if (typeof node === 'string') return node
  if (node == null || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    const parts = node.map(extractTextFromObject).filter(Boolean)
    return parts.length ? parts.join('') : null
  }
  const obj = node as Record<string, unknown>
  // 优先从已知的文本字段提取
  if (typeof obj.text === 'string' && obj.text.trim()) return obj.text
  if (typeof obj.delta === 'string' && obj.delta.trim()) return obj.delta
  if (typeof obj.content === 'string' && obj.content.trim()) return obj.content
  // content 可能是数组 [{type:'text', text:'...'}]
  if (Array.isArray(obj.content)) {
    const parts = obj.content.map((item: unknown) => {
      if (typeof item === 'string') return item
      if (item && typeof item === 'object' && 'text' in item) return (item as { text?: string }).text
      return null
    }).filter(Boolean).join('')
    if (parts) return parts
  }
  // 递归搜索所有子字段
  for (const key of Object.keys(obj)) {
    const found = extractTextFromObject(obj[key])
    if (found) return found
  }
  return null
}

/** 流式上传前预审（SSE），逐 chunk 回调文本 */
export async function preUploadAiReviewStream(
  body: { title: string; content: string },
  onChunk: (text: string) => void,
  onError: (message: string) => void,
  onDone: () => void,
): Promise<void> {
  const token = getToken()
  const res = await fetch(`${apiBase()}/articles/pre-upload-ai-review-stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    // 尝试读取错误响应
    let msg = `HTTP ${res.status}`
    try {
      const errData = await res.json()
      if (errData?.detail) msg = typeof errData.detail === 'string' ? errData.detail : msg
    } catch { /* ignore */ }
    onError(msg)
    return
  }

  const reader = res.body?.getReader()
  if (!reader) {
    onError('浏览器不支持流式响应')
    return
  }

  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''  // 保留不完整的最后一行

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data:')) continue

        const data = trimmed.slice(5).trim()
        if (!data || data === '[DONE]') continue

        try {
          const event = JSON.parse(data)
          // 错误事件
          if (event.type === 'error' || event.message) {
            onError(event.message || '未知错误')
            return
          }
          // 提取文本：delta / text / content / output 字段
          // 兼容多种上游格式：OpenAI style (delta) 和 response object style (output)
          let delta = event.delta ?? event.text ?? event.content ?? ''
          if (!delta && event.output) {
            // output 可能是字符串或嵌套对象
            delta = typeof event.output === 'string'
              ? event.output
              : extractTextFromObject(event.output) ?? ''
          }
          if (delta && typeof delta === 'string') {
            onChunk(delta)
          }
        } catch {
          // 非 JSON，可能是纯文本 delta
          if (data) onChunk(data)
        }
      }
    }
  } finally {
    reader.releaseLock()
  }
  onDone()
}

export async function createArticleMd(file: File, title?: string): Promise<{ id: number; displayNumber: number }> {
  const fd = new FormData()
  fd.append('file', file)
  if (title?.trim()) fd.append('title', title.trim())

  const headers = new Headers()
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const url = `${apiBase()}/articles`
  const res = await fetch(url, { method: 'POST', headers, body: fd })
  const data = await parseJson<{ detail?: unknown; id?: number; displayNumber?: number }>(res)
  if (!res.ok) {
    const d = data.detail
    const msg = typeof d === 'string' ? d : ''
    const fileName = file.name || '文件'
    throw new ModApiError(res.status, `「${fileName}」上传失败${msg ? '：' + msg : ''}`)
  }
  return { id: data.id as number, displayNumber: data.displayNumber as number }
}

export interface ApproveArticleResponse {
  detail: string
  publishTaskId: number | null
  bridgeOk: boolean
  agentPostId: string | null
  agentJobId: string | null
  bridgeError: string | null
}

export async function approveArticle(id: number, platforms: string[], isFeatured = false): Promise<ApproveArticleResponse> {
  return request<ApproveArticleResponse>('/articles/' + id + '/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platforms, is_featured: isFeatured }),
  })
}

export async function updateArticle(
  id: number,
  body: { title?: string; content?: string; regenerateAiPreReview?: boolean }
): Promise<ArticleDetail> {
  return request<ArticleDetail>('/articles/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export interface PublishTaskResultDto {
  platform: string
  status: string
  accountId?: string | null
  url?: string | null
  error?: string | null
  updatedAt?: number | null
}

export interface PublishTaskListItemDto {
  id: number
  articleId: number
  articleTitle: string
  targets: { platform: string }[]
  targetLabels: string[]
  selectionMode?: 'reviewer_locked' | 'publisher_select' | string
  clientRequestId: string
  postId: string
  jobId: string
  traceSource: 'direct' | 'recovered' | 'missing' | string
  state: string
  progress: number
  resultSummary: string
  error?: string | null
  results: PublishTaskResultDto[]
  createdAt: string
  updatedAt: string
}

export interface PublishTaskListResponseDto {
  items: PublishTaskListItemDto[]
  total: number
}

export async function listPublishTasks(params?: {
  state?: string
  days?: number
  refreshPending?: boolean
  page?: number
  pageSize?: number
}): Promise<PublishTaskListResponseDto> {
  const sp = new URLSearchParams()
  if (params?.state) sp.set('state', params.state)
  if (params?.days != null) sp.set('days', String(params.days))
  if (params?.refreshPending) sp.set('refreshPending', 'true')
  if (params?.page != null) sp.set('page', String(params.page))
  if (params?.pageSize != null) sp.set('page_size', String(params.pageSize))
  const q = sp.toString()
  return request<PublishTaskListResponseDto>(`/publish-tasks${q ? `?${q}` : ''}`)
}

export async function refreshPublishTaskRemote(taskId: number): Promise<PublishTaskListItemDto> {
  return request<PublishTaskListItemDto>(`/publish-tasks/${taskId}/refresh`, { method: 'POST' })
}

export async function retryPublishTaskRemote(taskId: number): Promise<PublishTaskListItemDto> {
  return request<PublishTaskListItemDto>(`/publish-tasks/${taskId}/retry`, { method: 'POST' })
}

export async function cancelPublishTaskRemote(taskId: number): Promise<PublishTaskListItemDto> {
  return request<PublishTaskListItemDto>(`/publish-tasks/${taskId}/cancel`, { method: 'POST' })
}

export async function dispatchPublishTaskRemote(
  taskId: number,
  platforms: string[]
): Promise<PublishTaskListItemDto> {
  return request<PublishTaskListItemDto>(`/publish-tasks/${taskId}/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platforms }),
  })
}

export async function rejectArticle(id: number, reason: string): Promise<void> {
  await request('/articles/' + id + '/reject', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  })
}

export async function deleteArticle(id: number): Promise<void> {
  const headers = new Headers()
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const url = `${apiBase()}/articles/${id}`
  const res = await fetch(url, { method: 'DELETE', headers })
  if (res.status === 204) return
  const data = await parseJson<{ detail?: unknown }>(res)
  if (!res.ok) {
    const d = data.detail
    const msg = typeof d === 'string' ? d : res.statusText
    throw new ModApiError(res.status, msg || '删除失败')
  }
}

export async function getDashboardSummary(includeActivities = true, recentLimit = 15): Promise<DashboardSummary> {
  const sp = new URLSearchParams()
  sp.set('includeActivities', includeActivities ? 'true' : 'false')
  sp.set('recentLimit', String(recentLimit))
  return request<DashboardSummary>(`/dashboard/summary?${sp.toString()}`)
}

export async function listNotifications(params: {
  page?: number
  pageSize?: number
  unreadOnly?: boolean
} = {}): Promise<NotificationListResponse> {
  const sp = new URLSearchParams()
  if (params.page != null) sp.set('page', String(params.page))
  if (params.pageSize != null) sp.set('pageSize', String(params.pageSize))
  if (params.unreadOnly) sp.set('unreadOnly', 'true')
  const q = sp.toString()
  return request<NotificationListResponse>(`/notifications${q ? `?${q}` : ''}`)
}

export async function getNotificationUnreadCount(): Promise<{ unread: number }> {
  return request<{ unread: number }>('/notifications/unread-count')
}

export async function markNotificationRead(id: number): Promise<void> {
  await request(`/notifications/${id}/read`, { method: 'POST' })
}

export async function markAllNotificationsRead(): Promise<{ marked: number }> {
  return request<{ marked: number }>('/notifications/read-all', { method: 'POST' })
}

export interface PlatformAccountRecord {
  id: number
  platformCode: string
  loginId: string
  nickname?: string | null
  avatar?: string | null
  isEnabled: boolean
  loginStatus: string | null
  cookieExpiresAt?: string | null
  lastError?: string | null
  isDefaultPublish: boolean
  createdAt: string
  updatedAt: string
}

export interface PlatformAccountVerifyResult {
  platformCode: string
  valid: boolean
  checker: string
  message: string
}

/** 将平台登录账号同步到 mod_pl-api（密码在服务端加密存储，接口不返回明文密码） */
export async function upsertPlatformAccount(body: {
  platformCode: string
  loginId: string
  password: string
}): Promise<PlatformAccountRecord> {
  return request<PlatformAccountRecord>('/platform-accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platformCode: body.platformCode,
      loginId: body.loginId,
      password: body.password,
    }),
  })
}

/** 列出 mod_pl-api 中存储的平台账号信息（含扩展端推送的状态字段） */
export async function listPlatformAccounts(): Promise<{ items: PlatformAccountRecord[] }> {
  return request<{ items: PlatformAccountRecord[] }>('/platform-accounts', {
    method: 'GET',
  })
}

/** 同步扩展端推送的账号状态到数据库 */
export async function syncPlatformAccountStatus(body: {
  platform: string
  loginId: string
  nickname?: string
  avatar?: string
  enabled: boolean
  status: string | null
  cookieExpiresAt?: string
  lastError?: string
  isDefaultPublish: boolean
}): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/platform-accounts/sync-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** 批量同步扩展端推送的账号状态 */
export async function syncPlatformAccountStatusBatch(body: {
  accounts: {
    platform: string
    loginId: string
    nickname?: string
    avatar?: string
    enabled: boolean
    status: string | null
    cookieExpiresAt?: string
    lastError?: string
    isDefaultPublish: boolean
  }[]
}): Promise<{ synced: number }> {
  return request<{ synced: number }>('/platform-accounts/sync-status/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** 从数据库删除平台账号记录（扩展端退出登录时调用） */
export async function deletePlatformAccount(platformCode: string): Promise<void> {
  await request(`/platform-accounts/${encodeURIComponent(platformCode)}`, {
    method: 'DELETE',
  })
}

export async function verifyPlatformAccount(body: {
  platformCode: string
  loginId: string
  password: string
}): Promise<PlatformAccountVerifyResult> {
  return request<PlatformAccountVerifyResult>('/platform-accounts/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platformCode: body.platformCode,
      loginId: body.loginId,
      password: body.password,
    }),
  })
}

export interface PublishBundleItem {
  id: number
  name: string
  platformCodes: string[]
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export async function listPublishBundles(): Promise<{ items: PublishBundleItem[] }> {
  return request<{ items: PublishBundleItem[] }>('/publish-bundles')
}
