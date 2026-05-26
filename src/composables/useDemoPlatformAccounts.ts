import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  SyncCasterAgentError,
  bindAgentAccount,
  listAgentAccounts,
  listAgentPlatforms,
  reloginAgentAccount,
  remoteListAgentAccounts,
  setDefaultAgentAccount,
  switchAgentAccount,
} from '@/services/syncCasterAgent'
import { ModApiError, listPlatformAccounts, upsertPlatformAccount, verifyPlatformAccount } from '@/services/modApi'
import { PLATFORM_DISPLAY_NAMES } from '@/synccaster/publishPipeline'

/** 与 SyncCaster 扩展选项页一致的平台列表（Web 端为演示数据） */
export const DEMO_PLATFORM_CATALOG = [
  { id: 'juejin', name: '掘金' },
  { id: 'csdn', name: 'CSDN' },
  { id: 'zhihu', name: '知乎' },
  { id: 'wechat', name: '微信公众号' },
  { id: 'jianshu', name: '简书' },
  { id: 'cnblogs', name: '博客园' },
  { id: '51cto', name: '51CTO' },
  { id: 'tencent-cloud', name: '腾讯云开发者社区' },
  { id: 'aliyun', name: '阿里云开发者社区' },
  { id: 'segmentfault', name: '思否' },
  { id: 'bilibili', name: 'B站专栏' },
  { id: 'oschina', name: '开源中国' },
  { id: 'toutiao', name: '今日头条' },
  { id: 'infoq', name: 'InfoQ' },
  { id: 'baijiahao', name: '百家号' },
  { id: 'wangyihao', name: '网易号' },
  { id: 'sohu', name: '搜狐号' },
  { id: 'weibo', name: '新浪微博' },
  { id: 'douyin', name: '抖音' },
  { id: 'kuaishou', name: '快手' },
  { id: 'xiaohongshu', name: '小红书' },
  { id: 'huangye88', name: '黄页88' },
  { id: 'company', name: '公司官网' },
  { id: 'qiehao', name: '企鹅号' },
  { id: 'medium', name: 'Medium' },
] as const

export type DemoPlatformId = (typeof DEMO_PLATFORM_CATALOG)[number]['id']

export interface DemoBoundAccount {
  id: string
  platform: string
  nickname: string
  loginId?: string
  status: 'active' | 'expired'
  createdAt: number
  cookieExpiresAt?: number
  lastError?: string
}

const demoAccounts = ref<DemoBoundAccount[]>([])
const defaultPublishAccountMap = reactive<Record<string, string>>({})
const platformCatalog = ref<{ id: string; name: string }[]>([...DEMO_PLATFORM_CATALOG])

function isNativeHostTimeoutError(e: SyncCasterAgentError): boolean {
  return e.message.includes('Timed out waiting for')
}

function normalizeStatus(status?: string, enabled = true): 'active' | 'expired' {
  if (enabled === false) return 'expired'
  if (!status) return 'active'
  const s = status.toLowerCase()
  if (s.includes('expire') || s.includes('invalid') || s.includes('disabled') || s.includes('error')) {
    return 'expired'
  }
  return 'active'
}

function clearDefaults() {
  for (const key of Object.keys(defaultPublishAccountMap)) {
    delete defaultPublishAccountMap[key]
  }
}

async function syncFromAgent() {
  let accounts: Awaited<ReturnType<typeof listAgentAccounts>> = []
  let platforms: Awaited<ReturnType<typeof listAgentPlatforms>> = []

  // 优先尝试远程 Agent RPC（通过后端 SSE 中继）
  try {
    accounts = await remoteListAgentAccounts()
    // 远程模式下，平台目录使用前端内置的 DEMO 列表
    platformCatalog.value = [...DEMO_PLATFORM_CATALOG].map((p) => ({
      id: p.id,
      name: (p.name && p.name.trim()) || PLATFORM_DISPLAY_NAMES[p.id] || p.id,
    }))
  } catch {
    // 远程不可用，回退到本地 Agent Bridge
    try {
      const [p, a] = await Promise.all([listAgentPlatforms(), listAgentAccounts()])
      platforms = p
      accounts = a
      platformCatalog.value = platforms.map((p) => ({
        id: p.id,
        name: (p.name && p.name.trim()) || PLATFORM_DISPLAY_NAMES[p.id] || p.id,
      }))
    } catch (e: unknown) {
      // 本地和远程都不可用，保持空状态
      platformCatalog.value = [...DEMO_PLATFORM_CATALOG].map((p) => ({
        id: p.id,
        name: (p.name && p.name.trim()) || PLATFORM_DISPLAY_NAMES[p.id] || p.id,
      }))
      demoAccounts.value = []
      clearDefaults()
      return
    }
  }

  // 以数据库为主，bridge 数据用于补充实时状态
  let backendItems: any[] = []
  try {
    const resp = await listPlatformAccounts()
    backendItems = resp.items || []
  } catch {
    // 后端不可用，降级到 bridge 数据
    demoAccounts.value = accounts.map((a, idx) => ({
      id: a.accountId || `${a.platform}_${idx}`,
      platform: a.platform,
      nickname: a.nickname || a.accountId || a.platform,
      loginId: a.loginId,
      status: normalizeStatus(a.status, a.enabled),
      createdAt: Date.now(),
    }))
    clearDefaults()
    for (const a of accounts) {
      if (a.isDefaultPublish) {
        defaultPublishAccountMap[a.platform] = a.accountId
      }
    }
    return
  }

  // 构建 bridge 数据映射（用于补充实时状态）
  const bridgeMap: Record<string, any> = {}
  for (const a of accounts) {
    bridgeMap[a.platform] = a
  }

  demoAccounts.value = backendItems.map((b) => {
    const bridge = bridgeMap[b.platformCode]
    const status = bridge
      ? normalizeStatus(bridge.status, bridge.enabled)
      : normalizeStatus(b.loginStatus, b.isEnabled)
    return {
      id: `${b.platformCode}_${b.id}`,
      platform: b.platformCode,
      nickname: b.nickname || b.loginId || b.platformCode,
      loginId: b.loginId,
      status: status as 'active' | 'expired',
      createdAt: new Date(b.createdAt).getTime(),
      cookieExpiresAt: b.cookieExpiresAt ? new Date(b.cookieExpiresAt).getTime() : undefined,
      lastError: b.lastError || undefined,
    }
  })
  clearDefaults()
  for (const a of accounts) {
    if (a.isDefaultPublish) {
      defaultPublishAccountMap[a.platform] = a.accountId
    }
  }
  // 数据库中有 isDefaultPublish 的也同步
  for (const b of backendItems) {
    if (b.isDefaultPublish) {
      defaultPublishAccountMap[b.platformCode] = `${b.platformCode}_${b.id}`
    }
  }
}

export function useDemoPlatformAccounts() {
  const unboundPlatforms = computed(() => {
    const bound = new Set(demoAccounts.value.map((a) => a.platform))
    return platformCatalog.value.filter((p) => !bound.has(p.id))
  })

  function getPlatformName(platform: string) {
    return platformCatalog.value.find((p) => p.id === platform)?.name ?? platform
  }

  function isDefaultPublishAccount(account: DemoBoundAccount): boolean {
    return defaultPublishAccountMap[account.platform] === account.id
  }

  function explainSetDefaultError(raw: string): string {
    if (
      raw.includes('Unsupported action: set_default_account') ||
      raw.includes('Unsupported action') && raw.includes('set_default')
    ) {
      return (
        '当前连接的桥接（多为 Native Host + 浏览器扩展）还不支持「设为默认」接口。请升级 SyncCaster 扩展到与本仓库 agent-protocol 一致的版本；或改用 npm run dev:all:embedded（内置桥接）后再试。'
      )
    }
    return raw
  }

  async function setDefaultPublishAccount(account: DemoBoundAccount) {
    try {
      await setDefaultAgentAccount(account.platform, account.id)
      await syncFromAgent()
      ElMessage.success(`已将 ${getPlatformName(account.platform)} 设置为默认发布账号`)
    } catch (e: unknown) {
      const raw =
        e instanceof SyncCasterAgentError
          ? e.message
          : `设置默认账号失败：${getPlatformName(account.platform)}`
      ElMessage.error(explainSetDefaultError(raw))
    }
  }

  async function bindDemoPlatform(
    platformId: string,
    creds: { loginId: string; password: string }
  ) {
    try {
      const loginId = creds.loginId.trim()
      const password = creds.password
      if (!loginId || !password) {
        ElMessage.warning('请填写账号和密码')
        return
      }
      const res = await bindAgentAccount({
        platform: platformId,
        loginId,
        password,
        nickname: loginId,
      })
      try {
        await upsertPlatformAccount({
          platformCode: platformId,
          loginId,
          password,
        })
      } catch (e: unknown) {
        ElMessage.warning(
          e instanceof ModApiError
            ? `桥接已绑定，但服务端未保存凭证：${e.message}`
            : '桥接已绑定，但服务端保存凭证失败（请检查 mod_pl-api 是否已升级并运行）'
        )
      }
      await syncFromAgent()
      ElMessage.success(`已绑定：${res.nickname}`)
    } catch (e: unknown) {
      ElMessage.error(
        e instanceof SyncCasterAgentError
          ? e.message
          : `绑定失败：${getPlatformName(platformId)}`
      )
    }
  }

  async function verifyDemoPlatformCredentials(
    platformId: string,
    creds: { loginId: string; password: string }
  ): Promise<boolean> {
    try {
      const loginId = creds.loginId.trim()
      const password = creds.password
      if (!loginId || !password) {
        ElMessage.warning('请填写账号和密码')
        return false
      }
      const result = await verifyPlatformAccount({
        platformCode: platformId,
        loginId: loginId,
        password: password,
      })
      if (!result.valid) {
        ElMessage.error(result.message || `账号检测失败：${getPlatformName(platformId)}`)
        return false
      }
      ElMessage.success(result.message || `账号检测通过：${getPlatformName(platformId)}`)
      return true
    } catch (e: unknown) {
      const msg = e instanceof ModApiError ? e.message : `账号检测失败：${getPlatformName(platformId)}`
      ElMessage.error(msg)
      return false
    }
  }

  async function reloginDemoAccount(account: DemoBoundAccount) {
    try {
      await reloginAgentAccount(account.platform, account.id)
      await syncFromAgent()
      ElMessage.success(`已重新登录：${account.nickname}`)
    } catch (e: unknown) {
      ElMessage.error(
        e instanceof SyncCasterAgentError
          ? e.message
          : `重新登录失败：${getPlatformName(account.platform)}`
      )
    }
  }

  async function switchDemoAccount(account: DemoBoundAccount) {
    try {
      await switchAgentAccount(account.platform, account.id)
      await syncFromAgent()
      ElMessage.success(`正在切换 ${getPlatformName(account.platform)} 账号，请在弹出的登录页面中完成登录`)
    } catch (e: unknown) {
      ElMessage.error(
        e instanceof SyncCasterAgentError
          ? e.message
          : `切换账号失败：${getPlatformName(account.platform)}`
      )
    }
  }

  async function refreshAllDemo(silent = false) {
    try {
      await syncFromAgent()
      if (!silent) {
        let expired = 0
        for (const a of demoAccounts.value) {
          if (a.status === 'expired') expired++
        }
        ElMessage.success(
          expired === 0
            ? `已同步 ${demoAccounts.value.length} 个已绑定账号`
            : `已同步 ${demoAccounts.value.length} 个账号，其中 ${expired} 个需要重新登录`
        )
      }
    } catch (e: unknown) {
      if (!silent) {
        ElMessage.error(
          e instanceof SyncCasterAgentError && isNativeHostTimeoutError(e)
            ? '同步失败：Native Host 未连接到浏览器扩展。请使用 npm run dev:all:embedded（内置桥接）或先连接 SyncCaster 扩展。'
            : e instanceof SyncCasterAgentError
              ? e.message
              : '同步桥接账号失败，请检查 Agent Bridge 是否运行'
        )
      }
    }
  }

  void refreshAllDemo()

  return {
    demoAccounts,
    defaultPublishAccountMap,
    unboundPlatforms,
    getPlatformName,
    isDefaultPublishAccount,
    setDefaultPublishAccount,
    bindDemoPlatform,
    verifyDemoPlatformCredentials,
    reloginDemoAccount,
    switchDemoAccount,
    refreshAllDemo,
  }
}
