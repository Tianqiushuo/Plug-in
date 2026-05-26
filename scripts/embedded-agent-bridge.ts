import type {
  AgentAccountInfo,
  AgentBindAccountPayload,
  AgentBindAccountResponse,
  AgentPlatformInfo,
  AgentRpcAction,
  AgentRpcError,
  AgentReloginAccountPayload,
  AgentSetDefaultAccountPayload,
  AgentVerifyAccountPayload,
  AgentVerifyAccountResponse,
} from '@moderation-platform/agent-protocol'
import { AGENT_HTTP_HOST, AGENT_HTTP_PORT } from '@moderation-platform/agent-protocol'
import { startHttpServer, type RpcTransport } from '../packages/agent-bridge/src/http-server.ts'
import { BridgeError } from '../packages/agent-bridge/src/shared.ts'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  PLATFORM_DISPLAY_NAMES,
  PLATFORM_EDITOR_URLS,
  buildPublishPlan,
  getPlatformCapabilities,
  naiveMarkdownToHtmlForPaste,
} from '../src/synccaster/publishPipeline.ts'

interface StoredPost {
  postId: string
  title: string
  body_md: string
  summary?: string
  source_url?: string
  meta?: Record<string, unknown>
  tags?: string[]
  categories?: string[]
  canonicalUrl?: string
  updatedAt: number
}

interface PublishTarget {
  platform: string
  config?: Record<string, unknown>
}

interface StoredJobResult {
  platform: string
  accountId: string
  status: 'pending_manual_confirm' | 'failed'
  url?: string
  error?: string
  updatedAt: number
}

interface StoredJob {
  jobId: string
  postId: string
  clientRequestId?: string
  state: 'pending_manual_confirm' | 'failed'
  progress: number
  error?: string
  results: StoredJobResult[]
}

type TransportResult = { ok: true; data: unknown } | { ok: false; error: AgentRpcError }

/** 持久化结构：含密码，仅本机桥接使用；list 接口不返回 password */
interface StoredBridgeAccount {
  platform: string
  accountId: string
  nickname: string
  loginId: string
  password: string
  enabled: boolean
  status?: string
  isDefaultPublish: boolean
}

interface PersistedState {
  accounts: StoredBridgeAccount[]
}
const STATE_FILE = resolve(process.cwd(), '.embedded-agent-state.json')

function toPublicAccount(a: StoredBridgeAccount): AgentAccountInfo {
  return {
    platform: a.platform,
    accountId: a.accountId,
    nickname: a.nickname,
    loginId: a.loginId,
    enabled: a.enabled,
    status: a.status,
    isDefaultPublish: a.isDefaultPublish,
  }
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function toError(error: unknown): AgentRpcError {
  if (error instanceof BridgeError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details,
    }
  }
  if (error instanceof Error) {
    return { code: 'internal_error', message: error.message }
  }
  return { code: 'internal_error', message: String(error) }
}

function ensureString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BridgeError('validation_error', `${field} must be a non-empty string`)
  }
  return value
}

class EmbeddedTransport implements RpcTransport {
  private readonly posts = new Map<string, StoredPost>()
  private readonly jobs = new Map<string, StoredJob>()
  private readonly accounts: StoredBridgeAccount[] = this.loadAccounts()

  async request<TPayload = unknown>(action: AgentRpcAction, payload?: TPayload): Promise<TransportResult> {
    try {
      switch (action) {
        case 'health':
          return {
            ok: true,
            data: {
              status: 'ok',
              version: 'embedded-bridge-1.0.0',
              connected: true,
              mode: 'embedded',
            },
          }
        case 'list_platforms':
          return { ok: true, data: this.listPlatforms() }
        case 'list_accounts':
          return { ok: true, data: this.listAccounts() }
        case 'verify_account':
          return { ok: true, data: this.verifyAccount(payload as AgentVerifyAccountPayload) }
        case 'bind_account':
          return { ok: true, data: this.bindAccount(payload as AgentBindAccountPayload) }
        case 'relogin_account':
          return { ok: true, data: this.reloginAccount(payload as AgentReloginAccountPayload) }
        case 'switch_account':
          return { ok: true, data: this.switchAccount(payload as AgentReloginAccountPayload) }
        case 'set_default_account':
          return { ok: true, data: this.setDefaultAccount(payload as AgentSetDefaultAccountPayload) }
        case 'create_post':
          return { ok: true, data: this.createPost(payload as Record<string, unknown>) }
        case 'update_post':
          return { ok: true, data: this.updatePost(payload as Record<string, unknown>) }
        case 'publish_post':
          return { ok: true, data: this.publishPost(payload as Record<string, unknown>) }
        case 'find_job':
          return { ok: true, data: this.findJob(payload as Record<string, unknown>) }
        case 'get_job_status':
          return { ok: true, data: this.getJobStatus(payload as Record<string, unknown>) }
        case 'cancel_job':
          return { ok: true, data: this.cancelJob(payload as Record<string, unknown>) }
        case 'render_wechat_html':
          return { ok: true, data: this.renderWechatHtml(payload as Record<string, unknown>) }
        default:
          throw new BridgeError('validation_error', `Unsupported action: ${String(action)}`)
      }
    } catch (error) {
      return { ok: false, error: toError(error) }
    }
  }

  private listPlatforms(): AgentPlatformInfo[] {
    return Object.keys(PLATFORM_EDITOR_URLS).map((platformId) => {
      const caps = getPlatformCapabilities(platformId)
      return {
        id: platformId,
        name: PLATFORM_DISPLAY_NAMES[platformId] ?? platformId,
        supportsMarkdown: caps.supportsMarkdown,
        supportsHtml: caps.supportsHtml,
        supportsLatex: false,
      }
    })
  }

  private listAccounts(): AgentAccountInfo[] {
    return this.accounts.map(toPublicAccount)
  }

  private loadAccounts(): StoredBridgeAccount[] {
    if (!existsSync(STATE_FILE)) return []
    try {
      const text = readFileSync(STATE_FILE, 'utf8')
      const parsed = JSON.parse(text) as PersistedState
      if (!parsed || !Array.isArray(parsed.accounts)) return []
      return parsed.accounts
        .filter((a) => a && typeof a === 'object')
        .map((a) => {
          const platform = String((a as { platform?: unknown }).platform ?? '')
          const accountId = String((a as { accountId?: unknown }).accountId ?? '')
          const nickname = String((a as { nickname?: unknown }).nickname ?? '')
          const loginId = String(
            (a as { loginId?: unknown }).loginId ?? (nickname || accountId)
          )
          const password = String((a as { password?: unknown }).password ?? '')
          return {
            platform,
            accountId,
            nickname: nickname || loginId,
            loginId: loginId || nickname || accountId,
            password,
            enabled: (a as { enabled?: unknown }).enabled !== false,
            status: typeof (a as { status?: unknown }).status === 'string' ? (a as { status: string }).status : 'active',
            isDefaultPublish: Boolean((a as { isDefaultPublish?: unknown }).isDefaultPublish),
          }
        })
        .filter((a) => a.platform && a.accountId)
    } catch {
      return []
    }
  }

  private saveAccounts() {
    const payload: PersistedState = { accounts: this.accounts }
    writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2), 'utf8')
  }

  private bindAccount(payload: AgentBindAccountPayload): AgentBindAccountResponse {
    const platform = ensureString(payload?.platform, 'platform')
    if (!(platform in PLATFORM_EDITOR_URLS)) {
      throw new BridgeError('unsupported_platform', `Unsupported platform: ${platform}`)
    }
    const loginId = ensureString(payload?.loginId, 'loginId')
    const password = ensureString(payload?.password, 'password')
    const nickname =
      typeof payload?.nickname === 'string' && payload.nickname.trim()
        ? payload.nickname.trim()
        : loginId
    const accountId = createId(`acct_${platform}`)
    const hasDefault = this.accounts.some((a) => a.platform === platform && a.isDefaultPublish && a.enabled)
    this.accounts.push({
      platform,
      accountId,
      nickname,
      loginId,
      password,
      enabled: true,
      status: 'active',
      isDefaultPublish: !hasDefault,
    })
    this.saveAccounts()
    return { platform, accountId, nickname }
  }

  private verifyAccount(payload: AgentVerifyAccountPayload): AgentVerifyAccountResponse {
    const platform = ensureString(payload?.platform, 'platform')
    if (!(platform in PLATFORM_EDITOR_URLS)) {
      throw new BridgeError('unsupported_platform', `Unsupported platform: ${platform}`)
    }
    ensureString(payload?.loginId, 'loginId')
    ensureString(payload?.password, 'password')
    // 内置桥接无法访问各平台真实登录接口：不得把「非空输入」当作校验通过，否则会误导用户。
    const name = PLATFORM_DISPLAY_NAMES[platform] ?? platform
    return {
      platform,
      valid: false,
      message: `${name}：内置桥接仅用于离线演示，无法向该平台服务器校验账号密码。请使用已连接 SyncCaster 扩展的本机 Native Host（npm run agent-bridge），或直接使用「确定绑定」在扩展流程中登录。`,
    }
  }

  private reloginAccount(payload: AgentReloginAccountPayload): { ok: true } {
    const platform = ensureString(payload?.platform, 'platform')
    const accountId = ensureString(payload?.accountId, 'accountId')
    const target = this.accounts.find((a) => a.platform === platform && a.accountId === accountId)
    if (!target) {
      throw new BridgeError('account_not_found', `Account not found: ${platform}/${accountId}`)
    }
    target.enabled = true
    target.status = 'active'
    this.saveAccounts()
    return { ok: true }
  }

  private switchAccount(payload: AgentReloginAccountPayload): { ok: true } {
    const platform = ensureString(payload?.platform, 'platform')
    const accountId = ensureString(payload?.accountId, 'accountId')

    // 删除该平台的所有旧账号
    const idx = this.accounts.findIndex((a) => a.platform === platform)
    if (idx < 0) {
      throw new BridgeError('account_not_found', `Account not found: ${platform}/${accountId}`)
    }

    // 清除该平台的默认发布设置
    if (this.accounts[idx].isDefaultPublish) {
      for (const account of this.accounts) {
        if (account.platform === platform) {
          account.isDefaultPublish = false
        }
      }
    }

    this.accounts.splice(idx, 1)
    this.saveAccounts()
    return { ok: true }
  }

  private setDefaultAccount(payload: AgentSetDefaultAccountPayload): { ok: true } {
    const platform = ensureString(payload?.platform, 'platform')
    const accountId = ensureString(payload?.accountId, 'accountId')
    const target = this.accounts.find((a) => a.platform === platform && a.accountId === accountId)
    if (!target) {
      throw new BridgeError('account_not_found', `Account not found: ${platform}/${accountId}`)
    }
    for (const account of this.accounts) {
      if (account.platform === platform) {
        account.isDefaultPublish = account.accountId === accountId
      }
    }
    this.saveAccounts()
    return { ok: true }
  }

  private createPost(payload: Record<string, unknown>) {
    const title = ensureString(payload.title, 'title')
    const body_md = ensureString(payload.body_md, 'body_md')
    const postId = createId('post')
    const now = Date.now()
    this.posts.set(postId, {
      postId,
      title,
      body_md,
      summary: typeof payload.summary === 'string' ? payload.summary : undefined,
      source_url: typeof payload.source_url === 'string' ? payload.source_url : undefined,
      meta:
        payload.meta && typeof payload.meta === 'object' && !Array.isArray(payload.meta)
          ? (payload.meta as Record<string, unknown>)
          : undefined,
      tags: Array.isArray(payload.tags) ? payload.tags.filter((x): x is string => typeof x === 'string') : undefined,
      categories: Array.isArray(payload.categories)
        ? payload.categories.filter((x): x is string => typeof x === 'string')
        : undefined,
      canonicalUrl: typeof payload.canonicalUrl === 'string' ? payload.canonicalUrl : undefined,
      updatedAt: now,
    })
    return { postId }
  }

  private updatePost(payload: Record<string, unknown>) {
    const postId = ensureString(payload.postId, 'postId')
    const existing = this.posts.get(postId)
    if (!existing) {
      throw new BridgeError('post_not_found', `Post not found: ${postId}`)
    }
    const next: StoredPost = {
      ...existing,
      title: typeof payload.title === 'string' && payload.title.trim() ? payload.title : existing.title,
      body_md:
        typeof payload.body_md === 'string' && payload.body_md.trim() ? payload.body_md : existing.body_md,
      summary: typeof payload.summary === 'string' ? payload.summary : existing.summary,
      source_url: typeof payload.source_url === 'string' ? payload.source_url : existing.source_url,
      canonicalUrl: typeof payload.canonicalUrl === 'string' ? payload.canonicalUrl : existing.canonicalUrl,
      updatedAt: Date.now(),
    }
    this.posts.set(postId, next)
    return { postId }
  }

  private publishPost(payload: Record<string, unknown>) {
    const postId = ensureString(payload.postId, 'postId')
    const existing = this.posts.get(postId)
    if (!existing) {
      throw new BridgeError('post_not_found', `Post not found: ${postId}`)
    }
    const rawTargets = payload.targets
    if (!Array.isArray(rawTargets) || rawTargets.length === 0) {
      throw new BridgeError('validation_error', 'targets must be a non-empty array')
    }
    const targets: PublishTarget[] = rawTargets
      .map((t) => {
        if (!t || typeof t !== 'object') return null
        const platform = (t as { platform?: unknown }).platform
        if (typeof platform !== 'string' || !platform.trim()) return null
        const config = (t as { config?: unknown }).config
        return {
          platform,
          config:
            config && typeof config === 'object' && !Array.isArray(config)
              ? (config as Record<string, unknown>)
              : undefined,
        }
      })
      .filter((x): x is PublishTarget => x !== null)
    if (targets.length === 0) {
      throw new BridgeError('validation_error', 'targets contains no valid platform')
    }
    const clientRequestId =
      typeof payload.client_request_id === 'string' && payload.client_request_id.trim()
        ? payload.client_request_id.trim()
        : ''

    if (clientRequestId) {
      const existing = Array.from(this.jobs.values())
        .slice()
        .sort((a, b) => b.progress - a.progress)
        .find((job) => job.clientRequestId === clientRequestId)
      if (existing) {
        return { jobId: existing.jobId }
      }
    }

    const defaultAccountByPlatform = new Map(
      this.accounts
        .filter((a) => a.enabled && a.isDefaultPublish)
        .map((a) => [a.platform, a] as const)
    )
    for (const target of targets) {
      if (!defaultAccountByPlatform.has(target.platform)) {
        throw new BridgeError(
          'default_account_not_configured',
          `No default publish account configured for platform: ${target.platform}`
        )
      }
    }

    const now = Date.now()
    const jobId = createId('job')
    const results: StoredJobResult[] = targets.map((target) => {
      const plan = buildPublishPlan(existing, target.platform)
      const account = defaultAccountByPlatform.get(target.platform)!
      return {
        platform: target.platform,
        accountId: account.accountId,
        status: 'pending_manual_confirm',
        url: plan.editorOpenUrl ?? undefined,
        updatedAt: now,
      }
    })
    this.jobs.set(jobId, {
      jobId,
      postId,
      clientRequestId: clientRequestId || undefined,
      state: 'pending_manual_confirm',
      progress: 100,
      results,
    })
    return { jobId }
  }

  private findJob(payload: Record<string, unknown>) {
    const clientRequestId =
      typeof payload.client_request_id === 'string' && payload.client_request_id.trim()
        ? payload.client_request_id.trim()
        : ''
    if (clientRequestId) {
      const byRequest = Array.from(this.jobs.values()).find(
        (job) => job.clientRequestId === clientRequestId
      )
      if (byRequest) {
        return { found: true, matchedBy: 'client_request_id', job: byRequest }
      }
    }

    const postId =
      typeof payload.postId === 'string' && payload.postId.trim() ? payload.postId.trim() : ''
    if (!postId) return { found: false }

    const jobs = Array.from(this.jobs.values()).filter((job) => job.postId === postId)
    if (!jobs.length) return { found: false }
    return { found: true, matchedBy: 'post', job: jobs[jobs.length - 1] }
  }

  private getJobStatus(payload: Record<string, unknown>) {
    const jobId = ensureString(payload.jobId, 'jobId')
    const job = this.jobs.get(jobId)
    if (!job) {
      throw new BridgeError('job_not_found', `Job not found: ${jobId}`)
    }
    return job
  }

  private cancelJob(payload: Record<string, unknown>) {
    const jobId = ensureString(payload.jobId, 'jobId')
    const job = this.jobs.get(jobId)
    if (!job) {
      throw new BridgeError('job_not_found', `Job not found: ${jobId}`)
    }
    const now = Date.now()
    const cancelled: StoredJob = {
      ...job,
      state: 'failed',
      progress: 100,
      error: 'Cancelled by user',
      results: job.results.map((result) => ({
        ...result,
        status: result.status === 'pending_manual_confirm' ? 'failed' : result.status,
        error: result.status === 'pending_manual_confirm' ? 'Cancelled by user' : result.error,
        updatedAt: now,
      })),
    }
    this.jobs.set(jobId, cancelled)
    return { jobId, cancelled: true }
  }

  private renderWechatHtml(payload: Record<string, unknown>) {
    const markdown = ensureString(payload.markdown, 'markdown')
    return {
      html: naiveMarkdownToHtmlForPaste(markdown),
      css: '',
      meta: { renderer: 'embedded-naive' },
    }
  }
}

async function main() {
  const transport = new EmbeddedTransport()
  const server = await startHttpServer(transport, {
    host: AGENT_HTTP_HOST,
    port: AGENT_HTTP_PORT,
  })
  process.stderr.write(
    `[embedded-agent-bridge] listening on http://${AGENT_HTTP_HOST}:${AGENT_HTTP_PORT}\n`
  )

  const shutdown = (signal: string) => {
    process.stderr.write(`[embedded-agent-bridge] shutting down (${signal})\n`)
    server.close(() => process.exit(0))
  }
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

main().catch((error) => {
  process.stderr.write(
    `[embedded-agent-bridge] failed: ${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exit(1)
})
