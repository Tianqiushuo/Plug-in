import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { UploadProps, UploadUserFile } from 'element-plus'
import {
  ACCESS_TOKEN_KEY,
  type ArticleDetail as ApiArticleDetail,
  type ArticleListItem as ApiArticleListItem,
  type ArticleStatus as ApiArticleStatus,
  type DashboardActivity as ApiDashboardActivity,
  ModApiError,
  approveArticle as apiApproveArticle,
  changePassword as apiChangePassword,
  createArticleMd,
  deleteArticle as apiDeleteArticle,
  getArticle,
  getArticleStats,
  getDashboardSummary,
  getNotificationUnreadCount,
  listArticles,
  listNotifications,
  listPublishTasks,
  cancelPublishTaskRemote,
  dispatchPublishTaskRemote,
  retryPublishTaskRemote,
  login as apiLogin,
  markAllNotificationsRead as apiMarkAllNotificationsRead,
  markNotificationRead as apiMarkNotificationRead,
  logout as apiLogout,
  getMe,
  rejectArticle as apiRejectArticle,
  registerAccount,
  listPublishBundles,
  preUploadAiReviewStream,
  updateArticle as apiUpdateArticle,
  listPlatformAccounts,
  type PublishBundleItem as ApiPublishBundleItem,
  type PublishTaskListItemDto,
} from '@/services/modApi'
import type { AgentPublishTarget } from '@/services/syncCasterAgent'

export type ArticleStatus = 'pending' | 'approved' | 'rejected'

export interface Article {
  id: number
  displayNumber: number
  category: string
  title: string
  author: string
  date: string
  time: string
  status: ArticleStatus
  content: string
  aiPreReview: string
  rejectReason?: string
  aiPreReviewStatus?: string | null
  aiPreReviewError?: string | null
  aiPreReviewAt?: string | null
}

export interface ContentLibraryDoc {
  id: number
  fileName: string
  uploadTime: string
  status: string
  uploader: string
  content: string
  rejectReason?: string
  aiPreReviewStatus?: string
  aiPreReviewError?: string
  coverUrl?: string
}

/** 写手选文件后、正式入库前的本地预览（含上传前 AI 预审） */
export interface WriterUploadDraft {
  title: string
  content: string
  fileName: string
  rawFile: File
  aiPreReview: string
  aiPreReviewError: string | null
  aiPreReviewStatus: 'processing' | 'ready' | 'failed'
  aiPreReviewAt?: string | null
}

export type ViewId =
  | 'dashboard'
  | 'accounts'
  | 'list'
  | 'detail'
  | 'contentLibrary'
  | 'writerArticleDetail'
  | 'publishTasks'
  | 'changePassword'

export interface DashboardActivity {
  id: string
  timestamp: number
  type: 'info' | 'success' | 'warning' | 'error'
  icon: string
  message: string
}

export interface NotificationEntry {
  id: number
  articleId: number | null
  category: string
  title: string
  message: string
  isRead: boolean
  createdAt: string
  readAt: string | null
}

export interface PublishTask {
  id: string
  articleId: number | null
  articleTitle: string
  clientRequestId: string
  postId: string
  jobId: string
  traceSource: 'direct' | 'recovered' | 'missing'
  targets: AgentPublishTarget[]
  targetLabels: string[]
  selectionMode: 'reviewer_locked' | 'publisher_select'
  state: 'published' | 'failed' | 'pending_manual_confirm' | 'dispatching'
  progress: number
  resultSummary: string
  results: {
    platform: string
    status: 'published' | 'failed' | 'pending_manual_confirm'
    accountId?: string
    url?: string
    error?: string
    updatedAt?: number
  }[]
  error?: string
  createdAt: number
  updatedAt: number
}

export interface PublishBundle {
  id: number
  name: string
  platformCodes: string[]
  isDefault: boolean
}

function mapPublishTaskDto(row: PublishTaskListItemDto): PublishTask {
  const rstatus = (s: string): PublishTask['results'][number]['status'] => {
    if (s === 'published' || s === 'failed' || s === 'pending_manual_confirm') return s
    if (s === 'reviewing' || s === 'running' || s === 'pending' || s === 'unconfirmed') return 'pending_manual_confirm'
    return 'pending_manual_confirm'
  }
  const st = row.state
  const state: PublishTask['state'] = (() => {
    if (st === 'published' || st === 'success' || st === 'done') return 'published'
    if (st === 'failed') return 'failed'
    if (st === 'dispatching' || st === 'pending' || st === 'running') return 'dispatching'
    if (st === 'pending_manual_confirm' || st === 'reviewing') return 'pending_manual_confirm'
    return 'pending_manual_confirm'
  })()
  return {
    id: String(row.id),
    articleId: row.articleId,
    articleTitle: row.articleTitle,
    clientRequestId: row.clientRequestId || '',
    postId: row.postId,
    jobId: row.jobId,
    traceSource:
      row.traceSource === 'direct' || row.traceSource === 'recovered' ? row.traceSource : 'missing',
    targets: row.targets,
    targetLabels: row.targetLabels,
    selectionMode: row.selectionMode === 'publisher_select' ? 'publisher_select' : 'reviewer_locked',
    state,
    progress: row.progress,
    resultSummary: row.resultSummary,
    error: row.error ?? undefined,
    results: row.results.map((r) => ({
      platform: r.platform,
      status: rstatus(r.status),
      accountId: r.accountId ?? undefined,
      url: r.url ?? undefined,
      error: r.error ?? undefined,
      updatedAt: r.updatedAt ?? undefined,
    })),
    createdAt: new Date(row.createdAt).getTime(),
    updatedAt: new Date(row.updatedAt).getTime(),
  }
}

function statusToZh(s: ApiArticleStatus): string {
  if (s === 'pending') return '待审核'
  if (s === 'approved') return '已通过'
  return '已驳回'
}

function listItemToArticle(row: ApiArticleListItem): Article {
  return {
    id: row.id,
    displayNumber: row.displayNumber,
    category: row.category,
    title: row.title,
    author: row.author,
    date: row.date,
    time: row.time,
    status: row.status,
    content: '',
    aiPreReview: row.aiPreReviewExcerpt ?? '',
  }
}

function detailToArticle(d: ApiArticleDetail): Article {
  return {
    id: d.id,
    displayNumber: d.displayNumber,
    category: d.category,
    title: d.title,
    author: d.author,
    date: d.date,
    time: d.time,
    status: d.status,
    content: d.content,
    aiPreReview: d.aiPreReview,
    rejectReason: d.rejectReason ?? undefined,
    aiPreReviewStatus: d.aiPreReviewStatus ?? undefined,
    aiPreReviewError: d.aiPreReviewError ?? undefined,
    aiPreReviewAt: d.aiPreReviewAt ?? undefined,
  }
}

function toContentLibraryDoc(row: ApiArticleListItem): ContentLibraryDoc {
  return {
    id: row.id,
    fileName: row.originalFileName || `${row.title}.md`,
    uploadTime: `${row.date} ${row.time}`,
    status: statusToZh(row.status),
    uploader: row.author,
    content: '',
    rejectReason: row.rejectReason ?? undefined,
    aiPreReviewStatus: row.aiPreReviewStatus ?? undefined,
    aiPreReviewError: row.aiPreReviewError ?? undefined,
    coverUrl: row.coverUrl ?? undefined,
  }
}

function mapBundleItem(row: ApiPublishBundleItem): PublishBundle {
  return {
    id: row.id,
    name: row.name,
    platformCodes: row.platformCodes,
    isDefault: row.isDefault,
  }
}

export function useModeration() {
  const userRole = ref<'reviewer' | 'writer'>('writer')
  const currentUserId = ref('')
  const isLoggedIn = ref(false)
  const loginForm = reactive({ id: '', password: '' })
  const loginError = ref('')
  const registerError = ref('')
  const createAccountError = ref('')
  const changePasswordError = ref('')

  const articleStats = ref({ pending: 0, approved: 0, rejected: 0, total: 0 })
  const dashboardActivitiesState = ref<DashboardActivity[]>([])
  const notificationsState = ref<NotificationEntry[]>([])
  const unreadNotificationCount = ref(0)
  const notificationsLoading = ref(false)

  const currentView = ref<ViewId>('dashboard')
  const detailArticle = ref<Article | null>(null)
  const writerArticleDetail = ref<Article | null>(null)
  const writerUploadDraft = ref<WriterUploadDraft | null>(null)
  const writerSubmitting = ref(false)
  const writerUploadConfirming = ref(false)

  const workbenchItems = ref<Article[]>([])
  const contentLibraryDocs = ref<ContentLibraryDoc[]>([])

  const activeTab = ref<'pending' | 'approved' | 'rejected'>('pending')
  const searchQuery = ref('')
  const showFilter = ref(false)
  const filterCategory = ref('')
  const filterDateRange = ref('')

  const platformOptions = [
    { label: '微信公众号', value: 'wechat' },
    { label: '掘金', value: 'juejin' },
    { label: 'CSDN', value: 'csdn' },
    { label: '知乎', value: 'zhihu' },
    { label: '简书', value: 'jianshu' },
    { label: '博客园', value: 'cnblogs' },
    { label: '百家号', value: 'baijiahao' },
    { label: '哔哩哔哩专栏', value: 'bilibili' },
    { label: '开源中国', value: 'oschina' },
    { label: '今日头条', value: 'toutiao' },
    { label: '搜狐号', value: 'sohu' },
    { label: 'Medium', value: 'medium' },
    { label: '51CTO', value: '51cto' },
    { label: '腾讯云开发者社区', value: 'tencent-cloud' },
    { label: '阿里云开发者社区', value: 'aliyun' },
    { label: '思否', value: 'segmentfault' },
    { label: 'InfoQ', value: 'infoq' },
    { label: '网易号', value: 'wangyihao' },
    { label: '新浪微博', value: 'weibo' },
    { label: '抖音', value: 'douyin' },
    { label: '快手', value: 'kuaishou' },
    { label: '小红书', value: 'xiaohongshu' },
    { label: '黄页88', value: 'huangye88' },
    { label: '公司官网', value: 'company' },
    { label: '企鹅号', value: 'qiehao' },
  ]
  const selectedPlatforms = ref<string[]>([])
  const publishBundles = ref<PublishBundle[]>([])
  const selectedBundleId = ref<number | null>(null)
  const publishTasks = ref<PublishTask[]>([])
  const publishTasksLoading = ref(false)
  const boundAccountCount = ref(0)
  let publishTaskPollTimer: ReturnType<typeof setInterval> | undefined

  async function loadPublishTasksFromApi(opts?: { refreshPending?: boolean; days?: number }) {
    if (!isLoggedIn.value) return
    publishTasksLoading.value = true
    try {
      const res = await listPublishTasks({
        page: 1,
        pageSize: 100,
        ...(opts?.days != null ? { days: opts.days } : {}),
        refreshPending: opts?.refreshPending ?? false,
      })
      publishTasks.value = res.items.map(mapPublishTaskDto)
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载发布任务失败')
    } finally {
      publishTasksLoading.value = false
    }
  }

  const avatarLetter = computed(() => {
    const id = currentUserId.value
    if (!id) return '—'
    return id.slice(0, 1).toUpperCase()
  })

  async function refreshWorkbenchList() {
    if (!isLoggedIn.value || currentView.value !== 'list') return
    const days = filterDateRange.value ? parseInt(filterDateRange.value, 10) : NaN
    let fromIso: string | undefined
    if (Number.isFinite(days) && days > 0) {
      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - days)
      cutoff.setHours(0, 0, 0, 0)
      fromIso = cutoff.toISOString()
    }
    try {
      const res = await listArticles({
        page: 1,
        pageSize: 100,
        status: activeTab.value,
        category: filterCategory.value || undefined,
        q: searchQuery.value.trim() || undefined,
        from: fromIso,
      })
      workbenchItems.value = res.items.map(listItemToArticle)
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载工作台失败')
    }
  }

  async function refreshContentLibrary() {
    if (!isLoggedIn.value) return
    try {
      const res = await listArticles({ page: 1, pageSize: 200 })
      contentLibraryDocs.value = res.items.map(toContentLibraryDoc)
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载内容库失败')
    }
  }

  async function refreshStatsAndDashboard() {
    if (!isLoggedIn.value) return
    try {
      const [stats, dash] = await Promise.all([getArticleStats(), getDashboardSummary(true, 15)])
      articleStats.value = stats
      dashboardActivitiesState.value = dash.recentActivities as DashboardActivity[]
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载仪表盘数据失败')
    }
  }

  async function refreshNotifications() {
    if (!isLoggedIn.value) return
    notificationsLoading.value = true
    try {
      const [listRes, unreadRes] = await Promise.all([
        listNotifications({ page: 1, pageSize: 30 }),
        getNotificationUnreadCount(),
      ])
      notificationsState.value = listRes.items as NotificationEntry[]
      unreadNotificationCount.value = unreadRes.unread
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载通知失败')
    } finally {
      notificationsLoading.value = false
    }
  }

  async function markNotificationAsRead(notification: NotificationEntry): Promise<void> {
    if (notification.isRead) return
    try {
      await apiMarkNotificationRead(notification.id)
      notification.isRead = true
      notification.readAt = new Date().toISOString()
      unreadNotificationCount.value = Math.max(0, unreadNotificationCount.value - 1)
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '标记已读失败')
    }
  }

  async function markAllNotificationsAsRead(): Promise<void> {
    try {
      await apiMarkAllNotificationsRead()
      const now = new Date().toISOString()
      notificationsState.value = notificationsState.value.map((n) => ({
        ...n,
        isRead: true,
        readAt: n.readAt ?? now,
      }))
      unreadNotificationCount.value = 0
      ElMessage.success('已全部标记为已读')
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '全部已读失败')
    }
  }

  async function jumpByNotification(notification: NotificationEntry) {
    await markNotificationAsRead(notification)
    const articleId = notification.articleId
    if (articleId != null) {
      if (userRole.value === 'reviewer') {
        try {
          const detail = await getArticle(articleId)
          detailArticle.value = detailToArticle(detail)
          selectedPlatforms.value = []
          currentView.value = 'detail'
          return
        } catch {
          // 文章被删除或无权限时，退回工作台。
        }
      }
      if (userRole.value === 'writer') {
        try {
          const detail = await getArticle(articleId)
          writerUploadDraft.value = null
          writerArticleDetail.value = detailToArticle(detail)
          currentView.value = 'writerArticleDetail'
          return
        } catch {
          // 同上
        }
      }
      goToContentLibrary()
      return
    }
    if (notification.category.startsWith('publish_')) {
      await goToPublishTasks()
      return
    }
    goToDashboard()
  }

  async function refreshPublishTasks() {
    // 手动刷新时始终尝试与桥接同步，避免“页面失败但桥接已更新”的状态漂移。
    await loadPublishTasksFromApi({ refreshPending: true })
  }

  async function refreshPublishBundles() {
    if (!isLoggedIn.value) return
    try {
      const res = await listPublishBundles()
      publishBundles.value = res.items.map(mapBundleItem)
      const defaultBundle = publishBundles.value.find((x) => x.isDefault)
      if (defaultBundle) selectedBundleId.value = defaultBundle.id
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载发布套餐失败')
    }
  }

  function startPublishTaskPolling() {
    if (publishTaskPollTimer) clearInterval(publishTaskPollTimer)
    publishTaskPollTimer = setInterval(() => {
      const hasPending = publishTasks.value.some(
        (t) => t.state === 'pending_manual_confirm' || t.state === 'dispatching'
      )
      if (hasPending) void loadPublishTasksFromApi({ refreshPending: true })
    }, 15000)
  }

  function stopPublishTaskPolling() {
    if (publishTaskPollTimer) {
      clearInterval(publishTaskPollTimer)
      publishTaskPollTimer = undefined
    }
  }

  async function cancelPublishTask(task: PublishTask) {
    try {
      const row = await cancelPublishTaskRemote(Number(task.id))
      const mapped = mapPublishTaskDto(row)
      const i = publishTasks.value.findIndex((t) => t.id === task.id)
      if (i >= 0) publishTasks.value[i] = mapped
      ElMessage.success('已取消发布任务')
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '取消任务失败')
    }
  }

  async function retryPublishTask(task: PublishTask) {
    try {
      const row = await retryPublishTaskRemote(Number(task.id))
      const mapped = mapPublishTaskDto(row)
      const i = publishTasks.value.findIndex((t) => t.id === task.id)
      if (i >= 0) publishTasks.value[i] = mapped
      ElMessage.success('已重新下发发布任务')
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '重试失败')
    }
  }

  async function dispatchPublishTask(task: PublishTask) {
    try {
      const { value } = await ElMessageBox.prompt(
        '请输入平台代码，多个用英文逗号分隔（如 wechat,juejin,csdn）',
        '选择平台并下发',
        {
          confirmButtonText: '下发',
          cancelButtonText: '取消',
          inputPlaceholder: 'wechat,juejin',
        }
      )
      const platforms = String(value || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
      if (!platforms.length) {
        ElMessage.warning('至少输入一个平台代码')
        return
      }
      const row = await dispatchPublishTaskRemote(Number(task.id), platforms)
      const mapped = mapPublishTaskDto(row)
      const i = publishTasks.value.findIndex((t) => t.id === task.id)
      if (i >= 0) publishTasks.value[i] = mapped
      ElMessage.success('已下发发布任务')
    } catch (e: unknown) {
      if (e === 'cancel') return
      ElMessage.error(e instanceof ModApiError ? e.message : '下发失败')
    }
  }

  async function loadBackendData() {
    await refreshStatsAndDashboard()
    await refreshNotifications()
    await refreshContentLibrary()
    await refreshPublishTasks()
    await refreshPublishBundles()
    // 加载账号数量
    try {
      const resp = await listPlatformAccounts()
      boundAccountCount.value = (resp.items || []).length
    } catch {
      boundAccountCount.value = 0
    }
    if (currentView.value === 'list') await refreshWorkbenchList()
  }

  onMounted(() => {
    startPublishTaskPolling()
    void (async () => {
      const token = localStorage.getItem(ACCESS_TOKEN_KEY)
      if (!token) return
      try {
        const me = await getMe()
        currentUserId.value = me.loginId
        userRole.value = me.role
        isLoggedIn.value = true
        // 页面刷新时恢复远程 Agent RPC 配置
        localStorage.setItem('mod_pl_api_base_url', window.location.origin)
        localStorage.setItem('mod_pl_api_token', token)
        await loadBackendData()
      } catch {
        localStorage.removeItem(ACCESS_TOKEN_KEY)
      }
    })()
  })

  onBeforeUnmount(() => {
    stopPublishTaskPolling()
    if (searchDebounce) {
      clearTimeout(searchDebounce)
      searchDebounce = undefined
    }
  })

  const submitLogin = async () => {
    loginError.value = ''
    const id = loginForm.id.trim()
    const pw = loginForm.password
    if (!id || !pw) {
      loginError.value = '请输入账号和密码'
      return
    }
    try {
      const res = await apiLogin(id, pw)
      localStorage.setItem(ACCESS_TOKEN_KEY, res.accessToken)
      // 同步设置远程 Agent RPC 所需的配置（避免回退到本地 Bridge 被 CORS 拦截）
      localStorage.setItem('mod_pl_api_base_url', window.location.origin)
      localStorage.setItem('mod_pl_api_token', res.accessToken)
      currentUserId.value = res.user.loginId
      userRole.value = res.user.role
      isLoggedIn.value = true
      loginForm.password = ''
      await loadBackendData()
    } catch (e: unknown) {
      if (e instanceof ModApiError && e.status === 401) {
        loginError.value = '账号或密码错误'
      } else {
        loginError.value = e instanceof ModApiError ? e.message : '登录失败，请检查网络与后端服务'
      }
    }
  }

  const clearRegisterDialogError = () => {
    registerError.value = ''
  }

  const clearCreateAccountError = () => {
    createAccountError.value = ''
  }

  const clearChangePasswordError = () => {
    changePasswordError.value = ''
  }

  /** 登录页注册写手（未登录）；请求不带令牌时后端仅接受 writer。 */
  const registerSubmit = async (payload: {
    loginId: string
    password: string
  }): Promise<boolean> => {
    registerError.value = ''
    try {
      await registerAccount({
        loginId: payload.loginId,
        password: payload.password,
        role: 'writer',
      })
      ElMessage.success('注册成功，请使用新账号登录')
      loginForm.id = payload.loginId
      loginForm.password = ''
      return true
    } catch (e: unknown) {
      registerError.value =
        e instanceof ModApiError ? e.message : '注册失败，请检查网络与后端服务'
      return false
    }
  }

  /** 顶栏菜单创建账户：仅审核员可创建 writer / reviewer。 */
  const createAccountByReviewer = async (payload: {
    loginId: string
    password: string
    role: 'writer' | 'reviewer'
  }): Promise<boolean> => {
    createAccountError.value = ''
    if (userRole.value !== 'reviewer') {
      createAccountError.value = '仅审核员可创建新账户'
      return false
    }
    try {
      await registerAccount(payload)
      ElMessage.success(`已创建${payload.role === 'reviewer' ? '审核员' : '写手'}账号`)
      return true
    } catch (e: unknown) {
      createAccountError.value =
        e instanceof ModApiError ? e.message : '创建账户失败，请检查网络与后端服务'
      return false
    }
  }

  const changeCurrentPassword = async (payload: {
    currentPassword: string
    newPassword: string
    confirmNewPassword: string
  }): Promise<boolean> => {
    changePasswordError.value = ''
    try {
      await apiChangePassword(payload)
      ElMessage.success('密码已修改')
      return true
    } catch (e: unknown) {
      changePasswordError.value =
        e instanceof ModApiError ? e.message : '修改密码失败，请检查网络与后端服务'
      return false
    }
  }

  const logout = () => {
    ElMessageBox.confirm('确定退出登录？', '提示', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning',
    })
      .then(async () => {
        try {
          await apiLogout()
        } catch {
          // 服务端登出失败（如网络错误）也要清理本地状态
        }
        localStorage.removeItem(ACCESS_TOKEN_KEY)
        localStorage.removeItem('mod_pl_api_base_url')
        localStorage.removeItem('mod_pl_api_token')
        isLoggedIn.value = false
        currentUserId.value = ''
        userRole.value = 'writer'
        loginForm.id = ''
        loginForm.password = ''
        currentView.value = 'dashboard'
        detailArticle.value = null
        writerArticleDetail.value = null
        writerUploadDraft.value = null
        workbenchItems.value = []
        contentLibraryDocs.value = []
        changePasswordError.value = ''
        articleStats.value = { pending: 0, approved: 0, rejected: 0, total: 0 }
        dashboardActivitiesState.value = []
        notificationsState.value = []
        unreadNotificationCount.value = 0
        publishTasks.value = []
        boundAccountCount.value = 0
        stopPublishTaskPolling()
        ElMessage.success('已退出登录')
      })
      .catch(() => {})
  }

  const pendingArticles = computed(() =>
    activeTab.value === 'pending' ? workbenchItems.value : []
  )
  const approvedArticles = computed(() =>
    activeTab.value === 'approved' ? workbenchItems.value : []
  )
  const rejectedArticles = computed(() =>
    activeTab.value === 'rejected' ? workbenchItems.value : []
  )
  const totalPendingCount = computed(() => articleStats.value.pending)

  const filteredArticles = computed(() => {
    let items = workbenchItems.value
    if (searchQuery.value.trim()) {
      const q = searchQuery.value.trim().toLowerCase()
      items = items.filter(
        (a) => a.title.toLowerCase().includes(q) || a.author.toLowerCase().includes(q)
      )
    }
    return items
  })

  const escapeHtml = (str: string) => {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  }
  const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const highlightTitle = (title: string) => {
    if (!searchQuery.value.trim()) return escapeHtml(title)
    const regex = new RegExp(`(${escapeRegex(searchQuery.value.trim())})`, 'gi')
    return escapeHtml(title).replace(regex, '<span class="highlight-match">$1</span>')
  }
  const highlightAuthor = (author: string) => {
    if (!searchQuery.value.trim()) return escapeHtml(author)
    const regex = new RegExp(`(${escapeRegex(searchQuery.value.trim())})`, 'gi')
    return escapeHtml(author).replace(regex, '<span class="highlight-match">$1</span>')
  }

  const resetFilter = () => {
    filterCategory.value = ''
    filterDateRange.value = ''
    searchQuery.value = ''
  }

  const applyBundlePlatforms = (bundleId: number | null) => {
    selectedBundleId.value = bundleId
    const bundle = publishBundles.value.find((x) => x.id === bundleId)
    if (!bundle) return
    selectedPlatforms.value = [...bundle.platformCodes]
  }

  const goToDetail = async (article: Article) => {
    if (userRole.value !== 'reviewer') {
      ElMessage.warning('当前账号无审核权限')
      return
    }
    try {
      const detail = await getArticle(article.id)
      writerUploadDraft.value = null
      writerArticleDetail.value = null
      detailArticle.value = detailToArticle(detail)
      selectedPlatforms.value = []
      currentView.value = 'detail'
      // 进入审核详情时，始终使用SSE流式获取AI预审（与写手端一致）
      // 即使后台已有异步任务在处理，也直接发起新的流式请求覆盖
      const hasContent = !!detailArticle.value.aiPreReview?.trim()
      const status = detailArticle.value.aiPreReviewStatus
      if (!hasContent || status === 'processing' || status === 'failed' || status === 'ready') {
        // 已有结果但用户可能想看更新，或无结果/处理中/失败 → 流式刷新
        void refreshReviewAiPreReview({ silentSuccess: true })
      }
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载稿件详情失败')
    }
  }

  const goToWorkbench = () => {
    currentView.value = 'list'
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    void refreshWorkbenchList()
  }

  // 审核端 AI 预审刷新
  const reviewRefreshingAi = ref(false)

  const refreshReviewAiPreReview = async (opts?: { silentSuccess?: boolean }) => {
    const a = detailArticle.value
    if (!a) return
    if (reviewRefreshingAi.value) return
    reviewRefreshingAi.value = true
    // 先清空，准备流式接收
    a.aiPreReview = ''
    a.aiPreReviewStatus = 'processing'
    a.aiPreReviewError = null

    try {
      await preUploadAiReviewStream(
        { title: a.title, content: a.content },
        // onChunk: 逐字追加
        (text: string) => {
          a.aiPreReview += text
        },
        // onError
        (message: string) => {
          a.aiPreReviewStatus = 'failed'
          a.aiPreReviewError = message
        },
        // onDone
        () => {
          a.aiPreReviewStatus = 'ready'
          a.aiPreReviewAt = new Date().toISOString()
          if (!opts?.silentSuccess) {
            ElMessage.success('预审意见已刷新')
          }
        },
      )
    } catch (e: unknown) {
      a.aiPreReviewStatus = 'failed'
      a.aiPreReviewError = e instanceof ModApiError ? e.message : '刷新预审失败'
      ElMessage.error('刷新预审失败：' + (a.aiPreReviewError || '未知错误'))
    } finally {
      reviewRefreshingAi.value = false
    }
  }

  const goToDashboard = () => {
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    currentView.value = 'dashboard'
    void refreshStatsAndDashboard()
  }

  const goToChangePassword = () => {
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    changePasswordError.value = ''
    currentView.value = 'changePassword'
  }

  const goToAccounts = () => {
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    currentView.value = 'accounts'
  }

  const goToContentLibrary = () => {
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    currentView.value = 'contentLibrary'
    void refreshContentLibrary()
  }

  const goToPublishTasks = async () => {
    detailArticle.value = null
    writerArticleDetail.value = null
    writerUploadDraft.value = null
    currentView.value = 'publishTasks'
    await loadPublishTasksFromApi({ refreshPending: true })
  }

  const pendingPublishTaskCount = computed(
    () =>
      publishTasks.value.filter(
        (t) => t.state === 'pending_manual_confirm' || t.state === 'dispatching'
      ).length
  )

  const dashboardStats = computed(() => ({
    totalPosts: articleStats.value.total,
    publishedPosts: articleStats.value.approved,
    accounts: boundAccountCount.value,
    pendingJobs: pendingPublishTaskCount.value,
  }))

  const dashboardActivities = computed<DashboardActivity[]>(() => dashboardActivitiesState.value)

  const refreshDashboardActivities = async () => {
    try {
      const dash = await getDashboardSummary(true, 15)
      dashboardActivitiesState.value = dash.recentActivities as ApiDashboardActivity[]
      ElMessage.success('已刷新活动列表')
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '刷新失败')
    }
  }

  const approveArticle = (isFeatured = false) => {
    const platformIds =
      selectedPlatforms.value.length > 0
        ? [...new Set(selectedPlatforms.value)]
        : []
    const labels = platformIds.map((v) => platformOptions.find((p) => p.value === v)?.label ?? v)

    let confirmMsg = `确认审核通过？\n发布平台：${labels.join('、') || '未指定（发布端自选）'}\n\n稿件将标记为已通过；后端会写入发布任务表并按平台策略下发。`
    if (isFeatured) {
      confirmMsg += '\n\n⭐ 该文章将被标记为【精品文章】'
    }

    ElMessageBox.confirm(
      confirmMsg,
      '审核确认',
      { confirmButtonText: '确定', cancelButtonText: '取消', type: 'success' }
    )
      .then(async () => {
        const art = detailArticle.value!
        try {
          // 传递 isFeatured 参数给后端（目前后端暂未处理，预留接口）
          const res = await apiApproveArticle(art.id, platformIds, isFeatured)
          const taskHint =
            res.publishTaskId != null ? `任务 #${res.publishTaskId} 已写入后端。` : ''
          if (res.bridgeOk) {
            ElMessage.success(
              `已通过审核，并已下发 SyncCaster 发布任务。${taskHint}`.trim()
            )
          } else if (res.publishTaskId != null) {
            ElMessage.success(
              `已通过审核，已创建发布任务 #${res.publishTaskId}。请发布端在插件中选择平台并执行发布。`.trim()
            )
          } else {
            ElMessage.warning(
              `已通过审核；桥接下发未成功：${res.bridgeError ?? '未知错误'}。${taskHint}`.trim()
            )
          }
          // 审核后只刷新任务列表，不触发 bridge 同步（新任务还未被扩展处理）
          await loadPublishTasksFromApi({ refreshPending: false })
          // 异步刷新其他数据，不阻塞用户操作
          void refreshStatsAndDashboard()
          void refreshNotifications()
          void refreshContentLibrary()
          void refreshWorkbenchList()
        } catch (e: unknown) {
          ElMessage.error(e instanceof ModApiError ? e.message : '审核提交失败')
        }
      })
      .catch(() => {})
  }

  const rejectArticle = () => {
    ElMessageBox.prompt('请反馈审核意见', '驳回审核', {
      confirmButtonText: '确认驳回',
      cancelButtonText: '取消',
      inputPlaceholder: '请输入驳回理由或修改建议...',
      inputType: 'textarea',
      inputValidator: (value) => {
        if (!value || value.trim() === '') return '审核意见不能为空'
        return true
      },
    })
      .then(async ({ value }) => {
        const id = detailArticle.value!.id
        try {
          await apiRejectArticle(id, value)
          ElMessage.warning('文章已驳回')
          // 驳回后直接返回列表，不加载全部数据（避免延迟）
          currentView.value = 'list'
          detailArticle.value = null
          writerArticleDetail.value = null
          writerUploadDraft.value = null
          // 异步刷新工作台列表
          void refreshWorkbenchList()
          void refreshStatsAndDashboard()
        } catch (e: unknown) {
          ElMessage.error(e instanceof ModApiError ? e.message : '驳回失败')
        }
      })
      .catch(() => {})
  }

  const uploadDialogVisible = ref(false)
  const uploadForm = reactive({
    title: '',
    fileList: [] as UploadUserFile[],
    rawFiles: [] as File[],
  })

  const openUploadDialog = () => {
    uploadForm.title = ''
    uploadForm.fileList = []
    uploadForm.rawFiles = []
    uploadDialogVisible.value = true
  }

  const runPreUploadAiReview = async () => {
    const d = writerUploadDraft.value
    if (!d) return
    d.aiPreReviewStatus = 'processing'
    d.aiPreReviewError = null
    d.aiPreReview = ''  // 清空，开始流式接收

    try {
      await preUploadAiReviewStream(
        {
          title: d.title.trim() || d.fileName.replace(/\.md$/i, ''),
          content: d.content,
        },
        // onChunk: 逐字追加
        (text: string) => {
          d.aiPreReview += text
        },
        // onError
        (message: string) => {
          d.aiPreReviewStatus = 'failed'
          d.aiPreReviewError = message
        },
        // onDone
        () => {
          d.aiPreReviewStatus = 'ready'
          d.aiPreReviewAt = new Date().toISOString()
        },
      )
    } catch (e: unknown) {
      d.aiPreReviewStatus = 'failed'
      d.aiPreReviewError = e instanceof ModApiError ? e.message : '预审请求失败'
    }
  }

  const handleFileChange: UploadProps['onChange'] = (_uploadFile, uploadFiles) => {
    // 收集所有有 raw 文件的条目（最多 20 个）
    const files = uploadFiles
      .map((f) => f.raw as File | undefined)
      .filter((f): f is File => f != null)
      .slice(0, 20)

    if (files.length === 0) {
      uploadForm.rawFiles = []
      return
    }

    uploadForm.rawFiles = files

    // 仅当标题为空时，用第一个文件的名字填充
    if (!uploadForm.title && files[0]?.name) {
      const nameWithoutExt = files[0].name.replace(/\.md$/i, '')
      uploadForm.title = nameWithoutExt
    }

    // 写手选文件后直接跳转预审（单文件路径保持原行为）
    if (userRole.value !== 'writer' || files.length === 0) return

    const rawFile = files[0]
    if (!rawFile.name?.toLowerCase().endsWith('.md')) {
      ElMessage.warning('仅支持 .md 文件')
      return
    }

    void (async () => {
      let bodyMd: string
      try {
        bodyMd = await rawFile.text()
      } catch {
        ElMessage.error('无法读取文件内容')
        return
      }
      if (!bodyMd.trim()) {
        ElMessage.warning('文件为空')
        return
      }
      const finalTitle = uploadForm.title.trim() || rawFile.name.replace(/\.md$/i, '')
      uploadDialogVisible.value = false
      writerArticleDetail.value = null
      writerUploadDraft.value = {
        title: finalTitle,
        content: bodyMd,
        fileName: rawFile.name,
        rawFile,
        aiPreReview: '',
        aiPreReviewError: null,
        aiPreReviewStatus: 'processing',
        aiPreReviewAt: null,
      }
      currentView.value = 'writerArticleDetail'
      uploadForm.title = ''
      uploadForm.fileList = []
      uploadForm.rawFiles = []
      await runPreUploadAiReview()
    })()
  }

  const submitUpload = async () => {
    if (uploadForm.rawFiles.length === 0) {
      ElMessage.warning('请选择要上传的 .md 文件')
      return
    }

    // 文件大小限制：单个文件最大 5MB（Markdown 文本文件通常很小）
    const MAX_FILE_SIZE = 5 * 1024 * 1024
    const oversizedFiles = uploadForm.rawFiles.filter(f => f.size > MAX_FILE_SIZE)
    if (oversizedFiles.length > 0) {
      ElMessage.error(`以下文件超过 5MB 限制：${oversizedFiles.map(f => f.name).join('、')}`)
      return
    }

    // 并发上传，每批最多 5 个文件，避免打满后端连接池
    const CONCURRENCY = 5
    const files = [...uploadForm.rawFiles]
    const results: { name: string; ok: boolean; error?: string }[] = []

    try {
      for (let i = 0; i < files.length; i += CONCURRENCY) {
        const batch = files.slice(i, i + CONCURRENCY)
        const batchResults = await Promise.allSettled(
          batch.map(async (file) => {
            const finalTitle = file.name.replace(/\.md$/i, '')
            await createArticleMd(file, finalTitle)
            return { name: file.name, ok: true }
          }),
        )
        for (const r of batchResults) {
          if (r.status === 'fulfilled') {
            results.push(r.value)
          } else {
            // Promise.allSettled rejection — 从 reason 中提取错误信息
            const errMsg = r.reason instanceof ModApiError ? r.reason.message : String(r.reason || '上传失败')
            // 尝试从 error message 中解析文件名
            const matchName = errMsg.match(/「(.+?)」/)
            results.push({
              name: matchName ? matchName[1] : '未知文件',
              ok: false,
              error: errMsg,
            })
          }
        }
      }

      const successCount = results.filter((r) => r.ok).length
      const failed = results.filter((r) => !r.ok)

      if (failed.length === 0) {
        ElMessage.success(`全部 ${successCount} 个文件上传成功`)
      } else if (successCount === 0) {
        const firstError = failed[0].error || '上传失败'
        ElMessage.error(`所有文件上传失败：${firstError}`)
      } else {
        ElMessage.warning(`${successCount} 个成功，${failed.length} 个失败`)
        // 逐个显示失败详情
        for (const r of failed) {
          ElMessage.error(`「${r.name}」上传失败：${r.error || '未知错误'}`)
        }
      }
    } catch (e: unknown) {
      // 全局捕获未处理的异常，防止页面崩溃
      const errMsg = e instanceof ModApiError ? e.message : '上传过程中发生未知错误'
      ElMessage.error(errMsg)
    } finally {
      // 无论成功失败，都清理状态
      uploadDialogVisible.value = false
      uploadForm.title = ''
      uploadForm.fileList = []
      uploadForm.rawFiles = []

      // 异步刷新数据，不阻塞用户操作
      void refreshContentLibrary()
      void refreshStatsAndDashboard()
      void refreshWorkbenchList()
      activeTab.value = 'pending'
      currentView.value = 'list'
      writerArticleDetail.value = null
      writerUploadDraft.value = null
    }
  }

  const viewDocument = async (doc: ContentLibraryDoc) => {
    try {
      const detail = await getArticle(doc.id)
      const body = detail.content || '（空正文）'
      const preview = body.length > 12000 ? `${body.slice(0, 12000)}\n\n…` : body
      await ElMessageBox.alert(preview, doc.fileName, {
        customStyle: { maxWidth: '640px' },
      })
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载文档失败')
    }
  }

  const viewFeedback = async (doc: ContentLibraryDoc) => {
    try {
      const detail = await getArticle(doc.id)
      const parts: string[] = []
      if (detail.rejectReason?.trim()) {
        parts.push(`【驳回原因】\n${detail.rejectReason}`)
      }
      if (detail.aiPreReview?.trim()) {
        parts.push(`【AI 预审意见】\n${detail.aiPreReview}`)
      } else if (detail.aiPreReviewError?.trim()) {
        parts.push(`【AI 预审失败】\n${detail.aiPreReviewError}`)
      } else {
        parts.push('【AI 预审】处理中或暂无结果')
      }
      await ElMessageBox.alert(parts.join('\n\n'), `${doc.fileName} - 反馈详情`, {
        customStyle: { maxWidth: '720px' },
      })
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载反馈失败')
    }
  }

  const goToArticleDetail = async (doc: ContentLibraryDoc) => {
    try {
      const detail = await getArticle(doc.id)
      writerUploadDraft.value = null
      writerArticleDetail.value = detailToArticle(detail)
      detailArticle.value = null
      currentView.value = 'writerArticleDetail'
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '加载稿件失败')
    }
  }

  const openDocumentFromLibrary = async (doc: ContentLibraryDoc) => {
    await goToArticleDetail(doc)
  }

  const refreshWriterArticleDetail = async () => {
    if (writerUploadDraft.value) {
      await runPreUploadAiReview()
      ElMessage.success('已重新生成预审')
      return
    }
    const a = writerArticleDetail.value
    if (!a) return
    try {
      const refreshed = await getArticle(a.id)
      writerArticleDetail.value = detailToArticle(refreshed)
      ElMessage.success('已刷新')
    } catch (e: unknown) {
      ElMessage.error(e instanceof ModApiError ? e.message : '刷新失败')
    }
  }

  const confirmWriterUploadDraft = async () => {
    const d = writerUploadDraft.value
    if (!d) return
    const content = d.content.trim()
    if (!content) {
      ElMessage.warning('正文不能为空')
      return
    }
    const title = d.title.trim() || d.fileName.replace(/\.md$/i, '')
    if (!title) {
      ElMessage.warning('标题不能为空')
      return
    }
    writerUploadConfirming.value = true
    try {
      const safeName = d.fileName.toLowerCase().endsWith('.md') ? d.fileName : `${d.fileName}.md`
      const file = new File([content], safeName, { type: 'text/markdown;charset=utf-8' })
      await createArticleMd(file, title)
      ElMessage.success(`文章「${title}」上传成功，已进入待审核列表`)
      writerUploadDraft.value = null
      await loadBackendData()
      currentView.value = 'contentLibrary'
      void refreshContentLibrary()
    } catch (e: unknown) {
      const errMsg = e instanceof ModApiError ? e.message : '上传失败'
      ElMessage.error(`「${d.fileName}」上传失败：${errMsg}`)
    } finally {
      writerUploadConfirming.value = false
    }
  }

  const submitWriterArticle = async (payload: { title: string; content: string }) => {
    const a = writerArticleDetail.value
    if (!a) {
      ElMessage.error('稿件数据未加载，请返回内容库重新点击文章进入编辑')
      return
    }
    const content = payload.content.trim()
    if (!content) {
      ElMessage.warning('正文不能为空')
      return
    }
    writerSubmitting.value = true
    try {
      // 1. 先更新文章到后端（异步触发 AI 预审）
      await apiUpdateArticle(a.id, {
        title: payload.title.trim() || a.title,
        content,
        regenerateAiPreReview: true,
      })

      // 2. 立即使用 SSE 流式接口进行 AI 预审（不等待后端异步任务）
      const title = payload.title.trim() || a.title
      writerArticleDetail.value = {
        ...a,
        title,
        content,
        aiPreReview: '',
        aiPreReviewError: null,
        aiPreReviewStatus: 'processing',
        aiPreReviewAt: new Date().toISOString(),
      }

      await new Promise<void>((resolve, reject) => {
        let fullText = ''
        preUploadAiReviewStream(
          { title, content },
          (chunk) => {
            fullText += chunk
            // 实时更新 AI 预审意见
            if (writerArticleDetail.value) {
              writerArticleDetail.value = {
                ...writerArticleDetail.value,
                aiPreReview: fullText,
                aiPreReviewStatus: 'processing',
              }
            }
          },
          (error) => {
            if (writerArticleDetail.value) {
              writerArticleDetail.value = {
                ...writerArticleDetail.value,
                aiPreReviewError: error,
                aiPreReviewStatus: 'error',
              }
            }
            reject(new Error(error))
          },
          () => {
            if (writerArticleDetail.value) {
              writerArticleDetail.value = {
                ...writerArticleDetail.value,
                aiPreReview: fullText,
                aiPreReviewStatus: 'ready',
                aiPreReviewAt: new Date().toISOString(),
              }
            }
            resolve()
          },
        )
      })

      ElMessage.success('已保存，AI 预审已完成')
      void refreshContentLibrary()
    } catch (e: unknown) {
      const errMsg = e instanceof ModApiError ? e.message : '保存失败'
      ElMessage.error(errMsg)
      // 失败时刷新文章详情，恢复原始状态
      try {
        const refreshed = await getArticle(a.id)
        writerArticleDetail.value = detailToArticle(refreshed)
      } catch {
        // 忽略刷新失败
      }
    } finally {
      writerSubmitting.value = false
    }
  }

  const deleteDocument = (doc: ContentLibraryDoc) => {
    ElMessageBox.confirm(`确定删除文档「${doc.fileName}」吗？`, '提示', { type: 'warning' })
      .then(async () => {
        try {
          await apiDeleteArticle(doc.id)
          ElMessage.success('文档已删除')
          await loadBackendData()
          if (currentView.value === 'list') void refreshWorkbenchList()
        } catch (e: unknown) {
          ElMessage.error(e instanceof ModApiError ? e.message : '删除失败')
        }
      })
      .catch(() => {})
  }

  let searchDebounce: ReturnType<typeof setTimeout> | undefined
  watch(searchQuery, () => {
    if (!isLoggedIn.value || currentView.value !== 'list') return
    if (searchDebounce) clearTimeout(searchDebounce)
    searchDebounce = setTimeout(() => void refreshWorkbenchList(), 400)
  })

  watch([filterCategory, filterDateRange], () => {
    if (isLoggedIn.value && currentView.value === 'list') void refreshWorkbenchList()
  })

  watch(activeTab, () => {
    if (isLoggedIn.value && currentView.value === 'list') void refreshWorkbenchList()
  })

  watch(isLoggedIn, (v) => {
    if (!v) {
      workbenchItems.value = []
      contentLibraryDocs.value = []
      notificationsState.value = []
      unreadNotificationCount.value = 0
      publishTasks.value = []
      boundAccountCount.value = 0
      writerArticleDetail.value = null
      writerUploadDraft.value = null
    }
  })

  return {
    isLoggedIn,
    loginForm,
    loginError,
    registerError,
    createAccountError,
    changePasswordError,
    registerSubmit,
    clearRegisterDialogError,
    createAccountByReviewer,
    clearCreateAccountError,
    changeCurrentPassword,
    clearChangePasswordError,
    submitLogin,
    currentUserId,
    avatarLetter,
    logout,
    userRole,
    currentView,
    detailArticle,
    writerArticleDetail,
    writerUploadDraft,
    writerSubmitting,
    writerUploadConfirming,
    activeTab,
    searchQuery,
    showFilter,
    filterCategory,
    filterDateRange,
    platformOptions,
    selectedPlatforms,
    publishBundles,
    selectedBundleId,
    applyBundlePlatforms,
    reviewRefreshingAi,
    refreshReviewAiPreReview,
    pendingArticles,
    approvedArticles,
    rejectedArticles,
    totalPendingCount,
    articleStats,
    filteredArticles,
    highlightTitle,
    highlightAuthor,
    resetFilter,
    goToDetail,
    goToWorkbench,
    goToDashboard,
    goToChangePassword,
    goToAccounts,
    goToContentLibrary,
    goToPublishTasks,
    dashboardStats,
    dashboardActivities,
    refreshDashboardActivities,
    notifications: notificationsState,
    notificationsLoading,
    unreadNotificationCount,
    refreshNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    jumpByNotification,
    publishTasks,
    publishTasksLoading,
    refreshPublishTasks,
    retryPublishTask,
    dispatchPublishTask,
    cancelPublishTask,
    approveArticle,
    rejectArticle,
    contentLibraryDocs,
    viewDocument,
    viewFeedback,
    openDocumentFromLibrary,
    refreshWriterArticleDetail,
    submitWriterArticle,
    confirmWriterUploadDraft,
    deleteDocument,
    uploadDialogVisible,
    uploadForm,
    openUploadDialog,
    handleFileChange,
    submitUpload,
  }
}
