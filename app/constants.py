"""Default AI 预审占位（与前端 DEFAULT_AI_PRE_REVIEW 语义对齐，可后续由异步任务覆盖）。"""

# 列表分页（与 OpenAPI / 前端 pageSize 对齐）
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 500

# 与 README / 前端审核页 platformOptions 一致；通过审核时仅允许此子集（须同时在 platforms 表且 enabled）。
REVIEW_APPROVE_PLATFORM_CODES: frozenset[str] = frozenset(
    {
        "wechat",
        "juejin",
        "csdn",
        "zhihu",
        "jianshu",
        "cnblogs",
        "baijiahao",
        "bilibili",
        "oschina",
        "toutiao",
        "sohu",
        "medium",
        "51cto",
        "tencent-cloud",
        "aliyun",
        "segmentfault",
        "infoq",
        "wangyihao",
        "weibo",
        "douyin",
        "kuaishou",
        "xiaohongshu",
        "huangye88",
        "company",
    }
)

# 与前端 platformOptions 展示名一致（任务中心 targetLabels）
PLATFORM_DISPLAY_NAMES: dict[str, str] = {
    "wechat": "微信公众号",
    "juejin": "掘金",
    "csdn": "CSDN",
    "zhihu": "知乎",
    "jianshu": "简书",
    "cnblogs": "博客园",
    "baijiahao": "百家号",
    "bilibili": "哔哩哔哩专栏",
    "oschina": "开源中国",
    "toutiao": "今日头条",
    "sohu": "搜狐号",
    "medium": "Medium",
    "51cto": "51CTO",
    "tencent-cloud": "腾讯云开发者社区",
    "aliyun": "阿里云开发者社区",
    "segmentfault": "思否",
    "infoq": "InfoQ",
    "wangyihao": "网易号",
    "weibo": "新浪微博",
    "douyin": "抖音",
    "kuaishou": "快手",
    "xiaohongshu": "小红书",
    "huangye88": "黄页88",
    "company": "公司官网",
}

DEFAULT_AI_PRE_REVIEW = """【AI 预审摘要】
· 结构：全文层次基本完整，建议人工核对标题与正文是否一一对应。
· 合规：请确认引用的数据、机构名称及观点出处，避免绝对化表述。
· 建议：若对外发布，可补充导语与适合各平台的分段小标题。"""
