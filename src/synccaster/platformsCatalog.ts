/** 与 SyncCaster apps/extension/src/ui/options/views/Accounts.vue 平台列表一致（41个平台） */

export const SYNC_CASTER_PLATFORM_LIST = [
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
  { id: 'medium', name: 'Medium' },
  { id: 'sohu', name: '搜狐号' },
  { id: 'weibo', name: '新浪微博' },
  { id: 'douyin', name: '抖音' },
  { id: 'kuaishou', name: '快手' },
  { id: 'xiaohongshu', name: '小红书' },
  { id: 'huangye88', name: '黄页88' },
  { id: 'b2b168', name: '八方资源网' },
  { id: 'chinacecm', name: '中国商务网' },
  { id: 'taojindi', name: '淘金地' },
  { id: 'yunmeng', name: '云盟在线' },
  { id: 'zbnews', name: '淄博新闻网' },
  { id: 'shangyexinzhi', name: '商业新知' },
  { id: 'kdnet', name: '凯迪网' },
  { id: 'zol', name: '中关村在线' },
  { id: 'eastmoney', name: '东方财富网' },
  { id: 'baidu', name: '百度' },
  { id: 'baidu-tieba', name: '百度贴吧' },
  { id: 'sogou', name: '搜狗搜索' },
  { id: 'shipinhao', name: '微信视频号' },
  { id: 'chinaz', name: '站长之家' },
  { id: 'huanqiu', name: '环球网' },
  { id: 'kanchai', name: '砍柴网' },
  { id: 'qiehao', name: '企鹅号' },
  { id: 'company', name: '公司官网' },
] as const

export type SyncCasterPlatformId = (typeof SYNC_CASTER_PLATFORM_LIST)[number]['id']

/** 个人主页 URL 映射（与扩展端 Accounts.vue 一致） */
export const platformUserUrls: Record<string, (userId?: string) => string> = {
  juejin: (userId) =>
    userId ? `https://juejin.cn/user/${userId}` : 'https://juejin.cn/user/settings/profile',
  csdn: (userId) =>
    userId ? `https://blog.csdn.net/${userId}?type=blog` : 'https://i.csdn.net/#/user-center/profile',
  zhihu: (userId) =>
    userId ? `https://www.zhihu.com/people/${userId}` : 'https://www.zhihu.com/settings/profile',
  wechat: () => 'https://mp.weixin.qq.com/',
  jianshu: (userId) => {
    if (userId && !userId.startsWith('jianshu_') && userId.length > 5) {
      return `https://www.jianshu.com/u/${userId}`
    }
    return 'https://www.jianshu.com/settings/basic'
  },
  cnblogs: (userId) => {
    if (userId && userId.length > 2 && !userId.startsWith('cnblogs_') && !/^\d{10,}$/.test(userId)) {
      return `https://home.cnblogs.com/u/${userId}`
    }
    return 'https://account.cnblogs.com/settings/account'
  },
  '51cto': (userId) => {
    if (userId && /^\d+$/.test(userId)) {
      return `https://home.51cto.com/space?uid=${userId}`
    }
    return 'https://home.51cto.com/space'
  },
  'tencent-cloud': (userId) => {
    if (userId && /^\d+$/.test(userId)) {
      return `https://cloud.tencent.com/developer/user/${userId}`
    }
    return 'https://cloud.tencent.com/developer/user'
  },
  aliyun: (userId) => {
    if (userId && /^\d+$/.test(userId)) {
      return `https://developer.aliyun.com/profile/${userId}`
    }
    return 'https://developer.aliyun.com/my'
  },
  segmentfault: (userId) =>
    userId ? `https://segmentfault.com/u/${userId}` : 'https://segmentfault.com/user/settings',
  bilibili: (userId) =>
    userId ? `https://space.bilibili.com/${userId}` : 'https://www.bilibili.com/account/dynamic',
  oschina: (userId) =>
    userId ? `https://my.oschina.net/u/${userId}` : 'https://my.oschina.net/',
  toutiao: () => 'https://www.toutiao.com/',
  infoq: (userId) =>
    userId ? `https://www.infoq.cn/u/${userId}/` : 'https://www.infoq.cn/profile/',
  baijiahao: () => 'https://baijiahao.baidu.com/builder/rc/home',
  wangyihao: () => 'https://mp.163.com/subscribe_v4/index.html#/',
  medium: (userId) =>
    userId ? `https://medium.com/@${userId}` : 'https://medium.com/me/stories/drafts',
  sohu: () => 'https://mp.sohu.com/mpfe/v4/contentManagement/first/page',
  weibo: (userId) => userId ? `https://weibo.com/u/${userId}` : 'https://weibo.com/',
  douyin: (userId) => userId ? `https://www.douyin.com/user/${userId}` : 'https://creator.douyin.com/creator-micro/home?enter_from=dou_web',
  kuaishou: () => 'https://cp.kuaishou.com/profile',
  xiaohongshu: () => 'https://creator.xiaohongshu.com/publish/publish?from=menu&target=video',
  huangye88: () => 'https://www.huangye88.com/',
  b2b168: () => 'https://m.b2b168.com/',
  chinacecm: () => 'https://www.chinacecm.com/',
  taojindi: () => 'https://www.taojindi.com/',
  yunmeng: () => 'https://www.yunmeng.com/',
  zbnews: () => 'https://www.zbnews.net/',
  shangyexinzhi: () => 'https://www.shangyexinzhi.com/Mp/entrance/',
  kdnet: () => 'https://www.kdnet.net/',
  zol: () => 'https://www.zol.com.cn/',
  eastmoney: () => 'https://www.eastmoney.com/',
  baidu: () => 'https://www.baidu.com/my/index',
  'baidu-tieba': () => 'https://tieba.baidu.com/',
  sogou: () => 'https://www.sogou.com/',
  shipinhao: () => 'https://channels.weixin.qq.com/',
  chinaz: () => 'https://www.chinaz.com/',
  huanqiu: () => 'https://www.huanqiu.com/',
  kanchai: () => 'https://www.ikanchai.com/',
  qiehao: () => 'https://om.qq.com/',
  company: () => '',
}

export function getPlatformLabel(platform: string): string {
  const found = SYNC_CASTER_PLATFORM_LIST.find((p) => p.id === platform)
  return found?.name ?? platform
}
