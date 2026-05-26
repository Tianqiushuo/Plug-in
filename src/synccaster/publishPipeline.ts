/**
 * 模仿 SyncCaster 扩展「一键发布」在 background 里的主链路思路（见 GitHub SyncCaster）：
 * - apps/extension/src/background/publish-engine.ts → publishToTarget
 * - docs/CROSS_PLATFORM_PUBLISH.md → 最终「发布」须用户手动完成，插件只做填充与格式确认
 *
 * 本文件不含 Chrome API / executeInOrigin，仅在 Web 或 Node 侧复现「数据侧」步骤，
 * 便于审核台与扩展对齐字段与决策顺序。
 */

/** 与 publish-engine `PLATFORM_URLS` 对齐的默认发文/编辑入口（用于先打开标签页） */
export const PLATFORM_EDITOR_URLS: Record<string, string> = {
  juejin: 'https://juejin.cn/',
  csdn: 'https://mp.csdn.net/mp_blog/creation/editor',
  zhihu: 'https://zhuanlan.zhihu.com/write',
  wechat: 'https://mp.weixin.qq.com/',
  jianshu: 'https://www.jianshu.com/',
  cnblogs: 'https://www.cnblogs.com/',
  '51cto': 'https://blog.51cto.com/blogger/publish?&newBloger=2',
  'tencent-cloud': 'https://cloud.tencent.com/developer/',
  aliyun: 'https://developer.aliyun.com/article/new#/',
  segmentfault: 'https://segmentfault.com/write?freshman=1',
  bilibili: 'https://member.bilibili.com/platform/upload/text/edit',
  oschina: 'https://my.oschina.net/blog/write',
  toutiao: 'https://mp.toutiao.com/profile_v4/graphic/publish',
  infoq: 'https://xie.infoq.cn/',
  baijiahao: 'https://baijiahao.baidu.com/builder/rc/edit',
  wangyihao: 'https://mp.163.com/#/article-publish',
  sohu: 'https://mp.sohu.com/mpfe/v3/main/news/addarticle',
  weibo: 'https://weibo.com/',
  douyin: 'https://creator.douyin.com/creator-micro/content/publish',
  kuaishou: 'https://cp.kuaishou.com/article/publish/video',
  xiaohongshu: 'https://creator.xiaohongshu.com/publish/publish',
  huangye88: 'https://www.88huangye.com/huangyemember/',
  b2b168: 'https://b.b2b168.net/',
  chinacecm: 'https://www.chinacecm.com/',
  liebiao: 'https://www.liebiao.com/',
  taojindi: 'https://www.taojindi.com/',
  yunmeng: 'https://www.yunmeng.com/',
  chinapp: 'https://user.chinapp.com/',
  zbnews: 'https://www.zbnews.net/',
  hqol: 'https://www.hqol.cn/',
  shangyexinzhi: 'https://www.shangyexinzhi.com/Mp/',
  kdnet: 'https://www.kdnet.net/',
  company: '',
  qiehao: 'https://om.qq.com/',
  medium: 'https://medium.com/new-story',
}

/** 与 PLATFORM_EDITOR_URLS 键一致；用于桥接 / 前端展示，避免只显示英文 platformId */
export const PLATFORM_DISPLAY_NAMES: Record<string, string> = {
  juejin: '掘金',
  csdn: 'CSDN',
  zhihu: '知乎',
  wechat: '微信公众号',
  jianshu: '简书',
  cnblogs: '博客园',
  '51cto': '51CTO',
  'tencent-cloud': '腾讯云开发者社区',
  aliyun: '阿里云开发者社区',
  segmentfault: '思否',
  bilibili: '哔哩哔哩专栏',
  oschina: '开源中国',
  toutiao: '今日头条',
  infoq: 'InfoQ 中文',
  baijiahao: '百家号',
  wangyihao: '网易号',
  sohu: '搜狐号',
  weibo: '新浪微博',
  douyin: '抖音',
  kuaishou: '快手',
  xiaohongshu: '小红书',
  huangye88: '黄页88',
  b2b168: '八方资源网',
  chinacecm: '中国商务网',
  liebiao: '列表网',
  taojindi: '淘金地',
  yunmeng: '云盟在线',
  chinapp: '品牌网',
  zbnews: '淄博新闻网',
  hqol: '黄桥在线',
  shangyexinzhi: '商业新知',
  kdnet: '凯迪网',
  company: '公司官网',
  qiehao: '企鹅号',
  medium: 'Medium',
}

export interface PlatformCapabilities {
  /** 是否可直接填 Markdown 原文（掘金/bytemd、知乎解析等） */
  supportsMarkdown: boolean
  /** 是否需要富文本 HTML（UEditor、Quill 等） */
  supportsHtml: boolean
}

/**
 * 能力与 docs/CROSS_PLATFORM_PUBLISH.md 中表格一致；未列出的平台采用保守默认。
 */
export function getPlatformCapabilities(platformId: string): PlatformCapabilities {
  const richOnly = new Set(['wechat', 'bilibili', 'baijiahao', 'toutiao', 'wangyihao'])
  if (richOnly.has(platformId)) {
    return { supportsMarkdown: false, supportsHtml: true }
  }
  return { supportsMarkdown: true, supportsHtml: true }
}

export interface CanonicalPostLite {
  id?: string
  title: string
  /** 对应 SyncCaster CanonicalPost.body_md */
  body_md: string
}

export interface TransformedPayload {
  title: string
  contentMarkdown?: string
  contentHtml?: string
}

/**
 * 对应 publish-engine 在 transform 之后、adapter.fillAndPublish 之前的 payload 形状。
 * 富文本平台且无 HTML 时：应调用 @synccaster/core 的 renderMarkdownToHtmlForPaste（此处用极简兜底）。
 */
export function transformForPlatform(post: CanonicalPostLite, platformId: string): TransformedPayload {
  const caps = getPlatformCapabilities(platformId)
  let body = normalizeMarkdownImageUrls(post.body_md || '')

  if (caps.supportsMarkdown) {
    return {
      title: post.title,
      contentMarkdown: body,
      ...(caps.supportsHtml ? {} : {}),
    }
  }

  return {
    title: post.title,
    contentHtml: naiveMarkdownToHtmlForPaste(body),
  }
}

/** 自 publish-engine.ts 迁入：压缩图片 URL 中非法空白，避免上传/识别失败 */
export function normalizeMarkdownImageUrls(markdown: string): string {
  if (!markdown) return markdown

  return markdown.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt: string, rawInner: string) => {
    let inner = String(rawInner || '').trim()

    let titlePart = ''
    const quoteIdx = inner.search(/["']/)
    if (quoteIdx > 0) {
      titlePart = inner.slice(quoteIdx).trim()
      inner = inner.slice(0, quoteIdx).trimEnd()
    }

    if (inner.startsWith('<') && inner.endsWith('>')) {
      inner = inner.slice(1, -1)
    }

    const normalizedUrl = inner.replace(/\s+/g, '')
    return `![${alt}](${normalizedUrl}${titlePart ? ' ' + titlePart : ''})`
  })
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 演示用极简 MD→HTML；生产环境应替换为 SyncCaster packages/core 的 renderMarkdownToHtmlForPaste */
export function naiveMarkdownToHtmlForPaste(markdown: string): string {
  return markdown
    .split(/\n\n+/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('')
}

export interface PublishPlanStep {
  key: string
  label: string
  detail?: string
}

export interface PublishPlan {
  platformId: string
  /** 与 SyncCaster 文档一致：插件不代替用户点「发布」 */
  manualPublishRequired: true
  /** 微信公众号：publish-engine 会先走 md-editor，再进公众号编辑页 */
  wechatDeferredToMdEditor: boolean
  editorOpenUrl: string | null
  steps: PublishPlanStep[]
  payload: TransformedPayload
  /** 与适配器 fillAndPublish 成功返回里的提示语一致 */
  fillCompleteNote: string
}

/**
 * 按 publishToTarget 的决策顺序生成「计划」（不含真实 tab/脚本注入）。
 * - 微信：对应 publish-engine 中 platform === 'wechat' 分支（先 md-editor，再填充）
 * - 其它 DOM 平台：normalize → transform → 打开 editorOpenUrl → 页面内 fillAndPublish（扩展内执行）
 */
export function buildPublishPlan(post: CanonicalPostLite, platformId: string): PublishPlan {
  const manualPublishRequired = true as const
  const fillCompleteNote =
    '内容已填充完成，请手动点击发布按钮完成发布（与 SyncCaster CROSS_PLATFORM_PUBLISH.md 一致）'

  if (platformId === 'wechat') {
    /** 与 publish-engine 一致：先持久化 Markdown，再由扩展 md-editor 转公众号 HTML */
    const mdPayload: TransformedPayload = {
      title: post.title,
      contentMarkdown: normalizeMarkdownImageUrls(post.body_md || ''),
    }
    return {
      platformId,
      manualPublishRequired,
      wechatDeferredToMdEditor: true,
      editorOpenUrl: null,
      payload: mdPayload,
      steps: [
        {
          key: 'saveArticle',
          label: 'saveArticle（扩展内 ChromeStorageBridge）',
          detail: '写入标题与 Markdown 正文，供 md-editor 读取',
        },
        {
          key: 'openMdEditor',
          label: '打开扩展内 md-editor/md-editor.html',
          detail: '用户预览排版后点击「发布到微信」',
        },
        {
          key: 'wechatMdPublish',
          label: 'wechat-md-publish：打开 mp 编辑页并填充',
          detail: '见 apps/extension/src/background/wechat-md-publish.ts',
        },
      ],
      fillCompleteNote,
    }
  }

  const payload = transformForPlatform(post, platformId)
  const editorOpenUrl = PLATFORM_EDITOR_URLS[platformId] ?? null

  return {
    platformId,
    manualPublishRequired,
    wechatDeferredToMdEditor: false,
    editorOpenUrl,
    payload,
    steps: [
      {
        key: 'normalize',
        label: 'normalizeMarkdownImageUrls',
        detail: '修正图片 URL 空白等',
      },
      {
        key: 'transform',
        label: 'adapter.transform',
        detail: payload.contentMarkdown
          ? '输出 Markdown 供支持平台直接写入'
          : '输出 HTML 供富文本编辑器注入',
      },
      {
        key: 'openTab',
        label: 'openOrReuseTab(editorOpenUrl)',
        detail: editorOpenUrl ?? '未知平台，需适配器提供 getEditorUrl',
      },
      {
        key: 'fill',
        label: 'executeInOrigin → dom.fillAndPublish(payload)',
        detail: '在目标域页面上下文注入标题与正文；图片策略见 publish-engine 上传管线',
      },
    ],
    fillCompleteNote,
  }
}
