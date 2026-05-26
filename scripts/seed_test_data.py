"""写入与前端历史演示一致的测试账号与样例稿件。在仓库根目录执行：

  python scripts/seed_test_data.py

需已配置数据库连接（.env 或环境变量 DATABASE_URL），并完成 alembic upgrade head。
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.article import Article, ArticleStatus
from app.models.platform import Platform
from app.models.user import User, UserRole
from app.services.security import hash_password

PLATFORM_ROWS: list[tuple[str, str, int]] = [
    ("wechat", "微信公众号", 10),
    ("juejin", "掘金", 20),
    ("csdn", "CSDN", 30),
    ("zhihu", "知乎", 40),
    ("jianshu", "简书", 50),
    ("cnblogs", "博客园", 60),
    ("baijiahao", "百家号", 70),
    ("bilibili", "哔哩哔哩专栏", 80),
    ("oschina", "开源中国", 90),
    ("toutiao", "今日头条", 100),
    ("medium", "Medium", 110),
    ("51cto", "51CTO", 120),
    ("tencent-cloud", "腾讯云开发者社区", 130),
    ("aliyun", "阿里云开发者社区", 140),
    ("segmentfault", "思否", 150),
    ("infoq", "InfoQ", 160),
    ("wangyihao", "网易号", 170),
    ("sohu", "搜狐号", 180),
    ("huangye88", "黄页88", 185),
]

SAMPLE_ARTICLES: list[dict[str, object]] = [
    {
        "display_number": 1,
        "category": "科技趋势",
        "title": "2026年全球可再生能源发展趋势深度报告",
        "file": "2026年全球可再生能源发展趋势深度报告.md",
        "author_login": "123456",
        "status": ArticleStatus.pending,
        "body": "随着全球气候目标持续推进，2026年可再生能源领域呈现爆发式增长...",
        "ai": "【AI 预审】\n· 主题契合「双碳」政策语境，数据段落建议标注明确来源与统计口径。\n· 未发现明显违规用语；涉及跨国比较处请编辑复核措辞中性。\n· 适合深度解读类推送，可拆分为图表要点二次传播。",
    },
    {
        "display_number": 2,
        "category": "社会经济",
        "title": "后疫情时代：远程办公对城市空间布局的长远影响",
        "file": "后疫情时代远程办公与城市空间.md",
        "author_login": "123456",
        "status": ArticleStatus.pending,
        "body": "远程办公模式已从应急措施转变为常态工作方式...",
        "ai": "【AI 预审】\n· 城市更新与商业地产论述较完整，可补充 1～2 处本地案例以增强可信度。\n· 对「空间重构」的推断属观点表达，建议增加限定语避免过度断言。\n· 篇幅适中，适合政策与城市类栏目。",
    },
    {
        "display_number": 5,
        "category": "人工智能",
        "title": "基于大模型的个性化教育系统设计指南",
        "file": "个性化教育系统设计指南.md",
        "author_login": "123456",
        "status": ArticleStatus.pending,
        "body": "本指南详细阐述了如何利用大语言模型构建自适应学习路径...",
        "ai": "【AI 预审】\n· 教育场景与模型应用描述清晰；涉及未成年人数据处请确保合规声明到位。\n· 技术名词密度较高，建议增加导读段与非技术读者友好表述。\n· 可作为白皮书节选或系列连载首发。",
    },
    {
        "display_number": 3,
        "category": "科技趋势",
        "title": "量子计算在药物研发中的应用前景分析",
        "file": "量子计算药物研发应用.md",
        "author_login": "123456",
        "status": ArticleStatus.approved,
        "body": "量子分子模拟技术大幅缩短了新药筛选周期...",
        "ai": "【AI 预审】\n· 专业领域准确度高；疗效与临床阶段相关表述请由医学编辑复核。\n· 未发现夸大宣传倾向；英文专有名词建议统一译名表。\n· 适合科技垂直媒体或站内深度专栏。",
    },
    {
        "display_number": 4,
        "category": "社会经济",
        "title": "全球供应链重构：东南亚制造业崛起",
        "file": "东南亚制造业分析.md",
        "author_login": "123456",
        "status": ArticleStatus.rejected,
        "body": "受地缘政治影响，全球制造业加速向东南亚转移...",
        "ai": "【AI 预审】\n· 地缘经济议题敏感度高，涉及国别评价处建议弱化主观色彩并加注释。\n· 部分历史叙事可能与最新贸易数据存在时间差，建议更新数据源。\n· 发布前建议法务或公关复核对外口径。",
        "reject_reason": "需补充近一年贸易数据出处并弱化部分国别表述。",
    },
    {
        "display_number": 6,
        "category": "人工智能",
        "title": "自动驾驶伦理框架的国际比较研究",
        "file": "自动驾驶伦理框架研究.md",
        "author_login": "123456",
        "status": ArticleStatus.approved,
        "body": "不同国家对自动驾驶的伦理准则存在显著差异...",
        "ai": "【AI 预审】\n· 比较框架清楚；各国法规引用请核对是否为现行有效版本。\n· 伦理讨论属公共议题，建议避免对特定企业或路线做价值评判。\n· 可作为学术向或评论向长文，配图建议用公开授权素材。",
    },
]


def _ensure_platforms(db: Session) -> None:
    for code, name_zh, sort_order in PLATFORM_ROWS:
        if db.get(Platform, code) is None:
            db.add(Platform(code=code, name_zh=name_zh, sort_order=sort_order, enabled=True))
    db.commit()


def _ensure_user(db: Session, login_id: str, password: str, role: UserRole, display_name: str) -> User:
    u = db.scalar(select(User).where(User.login_id == login_id))
    if u is not None:
        return u
    u = User(
        login_id=login_id,
        password_hash=hash_password(password),
        role=role,
        display_name=display_name,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def main() -> None:
    db = SessionLocal()
    try:
        _ensure_platforms(db)

        reviewer = _ensure_user(db, "w75799", "admin", UserRole.reviewer, "审核员")
        writer = _ensure_user(db, "123456", "123456", UserRole.writer, "演示写手")
        _ = reviewer, writer

        users_by_login = {u.login_id: u for u in db.scalars(select(User)).all()}

        n_art = db.scalar(select(func.count(Article.id))) or 0
        if n_art > 0:
            print(f"已存在 {n_art} 条稿件，跳过样例稿件插入（仅保证平台字典与账号）。")
            return

        for spec in SAMPLE_ARTICLES:
            login = str(spec["author_login"])
            author = users_by_login.get(login)
            if author is None:
                raise RuntimeError(f"找不到作者账号 {login}")

            body = str(spec["body"])
            db.add(
                Article(
                    display_number=int(spec["display_number"]),
                    category=str(spec["category"]),
                    title=str(spec["title"]),
                    body_md=body,
                    file_size_bytes=len(body.encode("utf-8")),
                    original_file_name=str(spec["file"]),
                    author_user_id=author.id,
                    status=spec["status"],  # type: ignore[arg-type]
                    ai_pre_review=str(spec["ai"]),
                    ai_pre_review_status="ready",
                    reject_reason=spec.get("reject_reason"),  # type: ignore[typeddict-item]
                )
            )
        db.commit()
        print(f"已插入 {len(SAMPLE_ARTICLES)} 条样例稿件；账号 w75799/admin（审核）、123456/123456（写手）。")
    finally:
        db.close()


if __name__ == "__main__":
    main()
