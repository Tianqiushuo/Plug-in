/**
 * 平台能力配置矩阵
 */
import type { PlatformCapability } from '../types/ast';

export const PLATFORM_CONFIGS: Record<string, PlatformCapability> = {
  /**
   * 掘金
   * - 原生 Markdown 编辑器
   * - 支持 KaTeX 数学公式
   * - 接受外链图片
   */
  juejin: {
    id: 'juejin',
    name: '掘金',
    support: {
      markdown: true,
      html: false,
      latex: true,             // 支持 KaTeX 语法
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,        // 5MB
      maxImageCount: 100,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif', 'webp'],
      maxContentLength: 100000,
    },
    strategy: {
      mathRendering: 'latex',  // 保持 $...$ 语法
      imageSource: 'cdn',      // 使用 CDN URL
      outputFormat: 'markdown',
    },
  },

  /**
   * CSDN
   * - Markdown 编辑器
   * - 支持 MathJax 公式
   * - 接受外链图片
   */
  csdn: {
    id: 'csdn',
    name: 'CSDN',
    support: {
      markdown: true,
      html: true,              // 也支持 HTML
      latex: true,             // MathJax
      externalImages: true,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 10 * 1024 * 1024,       // 10MB
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'latex',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 知乎
   * - 自研 Markdown 编辑器（部分支持）
   * - 不支持数学公式（需转图片）
   * - 图片需要图床或上传
   */
  zhihu: {
    id: 'zhihu',
    name: '知乎',
    support: {
      markdown: true,          // 部分支持
      html: false,
      latex: false,            // 不支持
      externalImages: false,   // 需要稳定图床
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',  // 公式转图片
      imageSource: 'cdn',      // 使用稳定 CDN
      outputFormat: 'markdown',
    },
  },

  /**
   * 博客园
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  cnblogs: {
    id: 'cnblogs',
    name: '博客园',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 51CTO
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  '51cto': {
    id: '51cto',
    name: '51CTO',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 腾讯云开发者社区
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  'tencent-cloud': {
    id: 'tencent-cloud',
    name: '腾讯云开发者社区',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 阿里云开发者社区
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  aliyun: {
    id: 'aliyun',
    name: '阿里云开发者社区',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 思否
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  segmentfault: {
    id: 'segmentfault',
    name: '思否',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * B站专栏
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  bilibili: {
    id: 'bilibili',
    name: 'B站专栏',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 开源中国
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  oschina: {
    id: 'oschina',
    name: '开源中国',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 网易号
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片需要上传
   */
  wangyihao: {
    id: 'wangyihao',
    name: '网易号',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 微信公众号
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片必须上传
   */
  wechat: {
    id: 'wechat',
    name: '微信公众号',
    support: {
      markdown: false,
      html: true,              // 富文本 HTML
      latex: false,
      externalImages: false,   // 必须上传
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 2 * 1024 * 1024,        // 2MB
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',  // 公式转图片
      imageSource: 'upload',   // 自动化上传
      outputFormat: 'html',
    },
  },

  /**
   * 简书
   * - Markdown 编辑器
   * - 不支持数学公式
   * - 接受外链图片
   */
  jianshu: {
    id: 'jianshu',
    name: '简书',
    support: {
      markdown: true,
      html: false,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * Medium
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 接受外链图片
   */
  medium: {
    id: 'medium',
    name: 'Medium',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 25 * 1024 * 1024,       // 25MB
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif', 'webp'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'html',
    },
  },

  /**
   * 今日头条
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片需要上传
   */
  toutiao: {
    id: 'toutiao',
    name: '今日头条',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 50,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * InfoQ（写作台 xie.infoq.cn）
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片通常需要上传
   */
  infoq: {
    id: 'infoq',
    name: 'InfoQ',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 百家号
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片通常需要上传
   */
  baijiahao: {
    id: 'baijiahao',
    name: '百家号',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 搜狐号
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片需要上传
   */
  sohu: {
    id: 'sohu',
    name: '搜狐号',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 新浪微博
   * - 富文本编辑器（长文章）
   * - 不支持 Markdown
   * - 图片需要上传
   */
  weibo: {
    id: 'weibo',
    name: '新浪微博',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 20,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 抖音
   * - 图文/视频发布
   * - 不支持 Markdown
   * - 图片需要上传
   */
  douyin: {
    id: 'douyin',
    name: '抖音',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 10 * 1024 * 1024,
      maxImageCount: 9,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 快手
   * - 图文/视频发布
   * - 不支持 Markdown
   * - 图片需要上传
   */
  kuaishou: {
    id: 'kuaishou',
    name: '快手',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 10 * 1024 * 1024,
      maxImageCount: 9,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 小红书
   * - 图文笔记发布
   * - 不支持 Markdown
   * - 图片需要上传
   */
  xiaohongshu: {
    id: 'xiaohongshu',
    name: '小红书',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 18,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 黄页88（88黄页网 B2B）
   * - 以富文本 / 表单发布为主；保守按 HTML 处理
   */
  huangye88: {
    id: 'huangye88',
    name: '黄页88',
    support: {
      markdown: true,
      html: true,
      latex: false,
      externalImages: true,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif', 'webp'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'cdn',
      outputFormat: 'html',
    },
  },

  /**
   * 八方资源网（B2B）
   */
  b2b168: {
    id: 'b2b168',
    name: '八方资源网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 中国商务网
   */
  chinacecm: {
    id: 'chinacecm',
    name: '中国商务网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 淘金地（B2B）
   */
  taojindi: {
    id: 'taojindi',
    name: '淘金地',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 云盟在线
   */
  yunmeng: {
    id: 'yunmeng',
    name: '云盟在线',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 淄博新闻网
   */
  zbnews: {
    id: 'zbnews',
    name: '淄博新闻网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 商业新知
   */
  shangyexinzhi: {
    id: 'shangyexinzhi',
    name: '商业新知',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 凯迪网
   */
  kdnet: {
    id: 'kdnet',
    name: '凯迪网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 20,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 中关村在线
   */
  zol: {
    id: 'zol',
    name: '中关村在线',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 东方财富网
   */
  eastmoney: {
    id: 'eastmoney',
    name: '东方财富网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 百度
   */
  baidu: {
    id: 'baidu',
    name: '百度',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 百度贴吧
   */
  'baidu-tieba': {
    id: 'baidu-tieba',
    name: '百度贴吧',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 搜狗搜索
   */
  sogou: {
    id: 'sogou',
    name: '搜狗搜索',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 微信视频号
   */
  shipinhao: {
    id: 'shipinhao',
    name: '微信视频号',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 站长之家
   */
  chinaz: {
    id: 'chinaz',
    name: '站长之家',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 环球网
   */
  huanqiu: {
    id: 'huanqiu',
    name: '环球网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 砍柴网
   */
  kanchai: {
    id: 'kanchai',
    name: '砍柴网',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },

  /**
   * 公司官网
   * - 支持 Markdown 或 HTML
   * - 外链图片可用
   */
  company: {
    id: 'company',
    name: '公司官网',
    support: {
      markdown: true,
      html: true,
      latex: true,
      externalImages: true,
      uploadImages: true,
      richText: false,
    },
    limits: {
      maxImageSize: 10 * 1024 * 1024,
      maxImageCount: 100,
      allowedImageFormats: ['jpeg', 'jpg', 'png', 'gif', 'webp'],
    },
    strategy: {
      mathRendering: 'latex',
      imageSource: 'cdn',
      outputFormat: 'markdown',
    },
  },

  /**
   * 企鹅号（腾讯内容开放平台）
   * - 富文本编辑器
   * - 不支持 Markdown
   * - 图片需要上传
   */
  qiehao: {
    id: 'qiehao',
    name: '企鹅号',
    support: {
      markdown: false,
      html: true,
      latex: false,
      externalImages: false,
      uploadImages: true,
      richText: true,
    },
    limits: {
      maxImageSize: 5 * 1024 * 1024,
      maxImageCount: 30,
      allowedImageFormats: ['jpeg', 'jpg', 'png'],
    },
    strategy: {
      mathRendering: 'image',
      imageSource: 'upload',
      outputFormat: 'html',
    },
  },
};

/**
 * 获取平台配置
 */
export function getPlatformConfig(platformId: string): PlatformCapability | undefined {
  return PLATFORM_CONFIGS[platformId];
}

/**
 * 检查平台是否支持某功能
 */
export function isPlatformSupported(
  platformId: string,
  feature: keyof PlatformCapability['support']
): boolean {
  const config = getPlatformConfig(platformId);
  return config?.support[feature] ?? false;
}

/**
 * 获取所有支持的平台列表
 */
export function getSupportedPlatforms(): PlatformCapability[] {
  return Object.values(PLATFORM_CONFIGS);
}
