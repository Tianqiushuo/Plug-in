# mod_pl-api

与 **`D:\Codes\moderation_platform`**（文稿审核 Web 前端）配套的后端 API 工程。前端当前业务数据与登录均在本地模拟（`localStorage` + 内存），对接本服务时需按下列契约实现调用。

---

## 1. 前端模块与后端职责对照

| 前端模块 | 源码位置 | 当前实现 | 后端应提供的能力 |
|----------|----------|----------|------------------|
| 登录 | `LoginView.vue`、`useModeration.submitLogin` | 本地 `DEMO_ACCOUNTS` | 账号密码校验、签发会话（如 JWT）、**返回服务端解析的 `role`**（`reviewer` \| `writer`） |
| 退出 | `PlatformHeader`、`useModeration.logout` | 清 `localStorage` | `POST /auth/logout`（可选，视会话方案） |
| 恢复会话 | `useModeration.tryRestoreSession` | 仅存 `login_id` | `GET /auth/me` + `Authorization` |
| 仪表盘 | `DashboardView.vue` | 用本地 `contentLibraryDocs`、`allArticles`、`useDemoPlatformAccounts` 拼统计与活动流 | 见下文 **§3.1**（可聚合接口或多次请求） |
| 账号管理 | `AccountsManageView.vue`、`useDemoPlatformAccounts.ts` | **纯 Web 演示**，本地存储 | **不强制本 API**；真实绑定与 Cookie 由 **SyncCaster 扩展** 负责。若产品要求 Web 持久化账号，再另立「发布账号」域 |
| 审核工作台 | `WorkbenchList.vue` | 本地 `allArticles` + 筛选 | 分页列表：`status` Tab、分类、近 N 天、标题/作者关键词 |
| 审核详情 | `ReviewDetail.vue` | 双栏：`content`、`aiPreReview` | 单篇详情，含正文与 AI 预审全文；通过时提交 `platforms[]` |
| 上传 | `UploadDialog.vue`、`submitUpload` | `FileReader` 读 `.md` | `multipart` 上传，仅 `.md`；服务端将正文 **UTF-8 解码后写入数据库** `articles.body_md`（或先写 `article_upload_temp.body_md`） |
| 内容库 | `ContentLibraryTable.vue` | 本地 `contentLibraryDocs`（与稿件 demo 不同步 ID） | 与 **稿件** 同一资源：列表/详情/删除；前端展示 `fileName`、`uploadTime`、中文状态等由字段映射 |

**存储约定：** 原始 Markdown **正文存 MySQL**（`TEXT` 字段 `body_md`）。详情接口中的 `content` 即 `body_md`。单篇体积过大时需关注连接超时与备份策略；若日后改回对象存储，可再拆出存储层。

---

## 2. 前端数据形状（便于对齐 JSON）

### 2.1 登录

- 入参：`login_id`（界面「账号 ID」）、`password`。
- 出参：访问令牌（或 Cookie 方案）+ 用户信息，至少包含：`id`（或 `login_id`）、**`role`**（仅服务端可信）。

### 2.2 工作台列表项（`Article` 列表用）

与 `useModeration.ts` 中 `Article` 列表展示一致时需包含：

| 字段 | 说明 |
|------|------|
| `id` | 稿件 ID |
| `displayNumber` | 展示序号 |
| `category` | 分类 |
| `title` | 标题 |
| `author` | 展示用作者名（建议 `display_name \|\| login_id`） |
| `date` | `YYYY-MM-DD`（由 `created_at` 换算） |
| `time` | `HH:MM` |
| `status` | `pending` \| `approved` \| `rejected` |

列表**可不返回**完整 `content`、`aiPreReview`（体积大）；若需列表摘要可另加 `aiPreReviewExcerpt`。

### 2.3 审核详情（`ReviewDetail.vue`）

在列表字段基础上增加：

| 字段 | 说明 |
|------|------|
| `content` | 正文 Markdown 字符串 |
| `aiPreReview` | AI 预审全文（与前端命名一致可用 camelCase） |
| `rejectReason` | 驳回时存在 |

异步预审时可增加：`aiPreReviewStatus`、`aiPreReviewError`（与前端约定即可）。

### 2.4 内容库行（`ContentLibraryDoc`）

| 字段 | 对应后端 |
|------|----------|
| `id` | **与稿件 `id` 一致**（避免当前 demo 中文库 ID 与 `allArticles` 不一致） |
| `fileName` | `original_file_name` |
| `uploadTime` | `created_at` 格式化为 `YYYY-MM-DD HH:mm` |
| `status` | 由 `status` 映射中文：`待审核` / `已通过` / `已驳回` |
| `uploader` | 作者展示名 |
| `content` | 查看时拉详情（`body_md`） |

### 2.5 审核通过时的平台多选

`ReviewDetail` 使用 `platformOptions`（`value` 为平台 ID），当前包括：

`wechat`、`juejin`、`csdn`、`zhihu`、`jianshu`、`cnblogs`、`baijiahao`、`bilibili`、`oschina`、`toutiao`、`medium`、`huangye88` 等（完整列表见前端 `platformOptions` 与 `app/constants.py`）

`POST .../approve` 的 body 为 `{ "platforms": string[] }`，元素须与上表及库内 **`platforms` 字典** 一致。

> **说明：** `useDemoPlatformAccounts.ts` 中 `DEMO_PLATFORM_CATALOG` 还包含 `51cto`、`tencent-cloud`、`aliyun`、`segmentfault`、`infoq`、`wangyihao` 等，用于**账号管理演示**，与审核页多选列表**不完全相同**。字典表可按产品合并维护，审核接口校验「审核页允许的平台」子集即可。

---

## 3. HTTP 接口清单（按前端对接优先级）

### 3.1 必选（核心业务）

| # | 方法 | 路径 | 用途 | 主要调用场景 |
|---|------|------|------|----------------|
| 1 | `POST` | `/auth/login` | 登录 | `LoginView` |
| 2 | `POST` | `/auth/logout` | 登出（可选） | 头部退出 |
| 3 | `GET` | `/auth/me` | 当前用户 | 刷新页面、恢复会话 |
| 4 | `GET` | `/articles` | 分页列表；筛选见下 | 工作台、内容库（`scope_mine` 等） |
| 5 | `GET` | `/articles/:id` | 详情，含 `content`、`aiPreReview` | `ReviewDetail`、内容库查看 |
| 6 | `POST` | `/articles` | `multipart`：`file`（.md）+ 可选 `title` | `UploadDialog` |
| 7 | `POST` | `/articles/:id/approve` | `{ "platforms": string[] }` | 审核通过 |
| 8 | `POST` | `/articles/:id/reject` | `{ "reason": string }` 非空 | 驳回 |
| 9 | `DELETE` | `/articles/:id` | 删除 | 内容库删除 |

**`GET /articles` 建议查询参数：**

| 参数 | 说明 |
|------|------|
| `page`、`page_size` | 分页 |
| `status` | `pending` \| `approved` \| `rejected`，对齐 Tab |
| `category` | 精确匹配，对齐高级筛选 |
| `q` | 标题 / 作者 关键词 |
| `from`、`to` | 时间范围（ISO 或日期，对齐「近 7/30 天」） |
| `scope_mine` | `true` 时仅当前用户稿件（写手内容库、个人视角） |
| 权限 | `reviewer` 默认看全部（除非带 `scope_mine`）；`writer` 建议强制仅能看本人稿件 |

### 3.2 仪表盘（推荐，可减少前端拼装）

前端仪表盘卡片（`DashboardView`）当前使用：

- 内容库稿件数 → 对应当前用户可见的 **稿件总数**（与列表 `total` 或统计接口一致）。
- 已通过审核数 → `status=approved` 计数。
- 待审核数 → `status=pending` 计数。
- 绑定账号数 → **演示数据**，不接后端；若将来 Web 接真实账号服务，再增加接口。

可选其一：

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/articles/stats` | 返回 `{ pending, approved, rejected }`（可按角色过滤）；前端再拉一次 `GET /articles?page_size=1` 取 `total` 作「内容库稿件」，或 stats 中直接返回 `total` |
| `GET` | `/dashboard/summary` | 聚合：稿件统计 + 可选 `recent_activities`（见下） |

### 3.3 最近活动流（可选）

`useModeration.dashboardActivities` 当前合并：上传、稿件状态、绑定账号（演示）。后端可对齐为：

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/activities` 或 `/dashboard/activities` | 分页时间线：上传、审核通过/驳回等（需 **审计表** 或从业务表推导） |

**首版可不做**：由前端用「列表 + 本地缓存」近似；上线运营再补。

### 3.4 AI 预审（与详情契约扩展）

| 类型 | 方法 | 路径 | 说明 |
|------|------|------|------|
| 契约 | `GET` | `/articles/:id` | 必含 `aiPreReview`；异步时增加状态字段 |
| 可选 | `POST` | `/articles/:id/ai-pre-review` | 触发或重新生成预审任务 |
| 可选 | `GET` | `/articles/:id/ai-pre-review` | 仅返回预审字段，减轻详情体积 |

### 3.5 通知中心（新增）

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/notifications` | 通知列表；支持 `page`、`pageSize`、`unreadOnly` |
| `GET` | `/notifications/unread-count` | 未读通知数 |
| `POST` | `/notifications/:id/read` | 标记单条已读 |
| `POST` | `/notifications/read-all` | 一键全部已读 |

通知写入策略（当前实现）：

- 审核通过接口 `/articles/:id/approve` 在以下失败路径写通知给当前审核员：
  - 接口失败（稿件不存在、状态冲突、事务异常）
  - 平台失败（平台代码不合法或平台未启用）
- 通知字段包含 `articleId`，前端可据此跳转到稿件详情或内容库。

### 3.6 账号管理：平台登录凭证（新增）

与前端「账号管理 → 去绑定」联动：桥接绑定成功后，前端再调用后端写入数据库。**密码不以明文落库**，使用服务端密钥派生的 Fernet 密文字段 `password_encrypted`。

| 方法 | 路径 | 说明 |
|------|------|------|
| `POST` | `/platform-accounts` | 写入或更新当前用户的平台账号（Body：`platformCode`、`loginId`、`password`） |
| `GET` | `/platform-accounts` | 列出当前用户已保存的平台账号（仅 `platformCode`、`loginId`，无密码） |

---

## 4. 权限与安全要点

1. **`role` 必须由服务端在登录与 `GET /auth/me` 中返回**，前端不得作为唯一信源。
2. **审核**：`approve`、`reject` 仅 `reviewer`。
3. **写手**：`GET/DELETE` 等仅可操作本人稿件（`author_user_id` 一致），除非产品允许管理员例外。
4. **删除**：删除库行即可；若有未迁入的 `article_upload_temp` 一并删除。

---

## 5. 数据库与正文存储

### 5.1 说明

- 下列 DDL 与 **`app/models/`** 及 Alembic 迁移语义一致，方言为 **MySQL**（本仓库 `docker-compose` 使用 **8.4**；**MariaDB / MySQL 8.0.12 及更早** 等环境禁止为 **`TEXT`/`BLOB` 指定 `DEFAULT`**，故 `body_md`、`ai_pre_review` 在库中**无默认值**，由应用写入；ORM 侧仍用 `default=""` 保证插入时带空串）。
- **`role`**、**`status`** 在库中为 MySQL **列级 `ENUM`**（与 SQLAlchemy `mysql+pymysql` 生成结果一致；非 PostgreSQL 的全库 `CREATE TYPE`）。
- **`display_number`** 由应用在事务内生成（如 `MAX+1`），保证唯一。
- **`article_upload_temp`**：进入正式 `articles` 前的**临时存储**；保存 **`body_md`**、**`upload_file_id`**（客户端/异步任务引用）及 **AI 预审** 字段。创建正式稿后回填 **`article_id`**；是否删除临时行由产品决定。
- **部署**：正式服务器优先执行 `scripts/deploy_mysql_schema.sql` 建库建表；Alembic 迁移用于开发迭代与已有环境升级。

### 5.2 正式部署脚本

正式服务器部署请执行仓库内的 **`scripts/deploy_mysql_schema.sql`**。该脚本已整理为可直接执行的 MySQL DDL，包含：

- `moderation_platform` 建库语句（MySQL 不提供稳定通用的数据库级 `COMMENT` 语法，数据库中文说明保留在脚本头部注释中）。
- 全量业务表：`platforms`、`users`、`articles`、`article_publish_platforms`、`article_upload_temp`、`notifications`、`user_platform_credentials`、`publish_tasks`。
- 表中文注释、字段中文注释、主键、唯一键、索引、外键约束。
- 平台字典种子数据，使用 `INSERT IGNORE`，便于重复执行时避免重复插入。

执行示例：

```bash
mysql -h HOST -P 3306 -u USER -p < scripts/deploy_mysql_schema.sql
```

Docker Compose 本地环境已通过 `MYSQL_DATABASE=moderation_platform` 指定库名，也可以直接连接容器对应 MySQL 后执行同一脚本。

连接字符串示例：`mysql+pymysql://USER:PASSWORD@HOST:3306/moderation_platform?charset=utf8mb4`（与应用默认驱动一致）。

若此前建表失败、库里已有半成品，请先备份数据，再按外键依赖逆序清理相关表后重建；正式生产环境不要直接执行破坏性 `DROP TABLE`。

若线上按状态、时间范围、分类筛选较多，可自行补充 `(status, created_at DESC)`、`(category)` 等复合索引。

### 5.3 核心字段说明

| 字段 | 说明 |
|------|------|
| `body_md` | 上传文件按 UTF-8 解码后的 Markdown 正文 |
| `upload_file_id` | 上传批次/文件业务 ID（建议 UUID），供接口与异步预审任务引用，区别于自增 `id` |
| `ai_pre_review` / `*_status` / `*_error` / `*_at` | AI 预审全文与异步状态（如 `pending`、`processing`、`ready`、`failed`） |
| `article_id` | 已迁入正式表后回填；未迁入前为 `NULL` |

**`updated_at` 自动刷新**：正式部署脚本已使用 `DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`，数据库侧会在行更新时自动维护更新时间。

### 5.4 平台字典种子数据

`scripts/deploy_mysql_schema.sql` 已内置审核页 `platformOptions` 与账号演示目录中的扩展平台，便于后续统一校验；可按产品删减。

### 5.5 正文与临时表流程（摘要）

- **推荐流程（与 temp 表配合）**：接收上传 → 解码为文本 → 插入 **`article_upload_temp`**（`body_md`、`upload_file_id`，`ai_pre_review_status` 如 `pending`/`processing`）→ 异步任务基于 **`body_md`** 生成 `ai_pre_review` → 创建 **`articles`** 行（复制 `body_md` 与预审结果）并回填 **`article_upload_temp.article_id`**。
- **当前 API 简化实现**：`POST /articles` 直接写入 **`articles.body_md`**，未强制经 temp 表。
- 删除稿件：删除 `articles` 行即可；关联的 `article_upload_temp` 由外键 `ON DELETE SET NULL` 或业务层清理。

---

## 6. 与本仓库实现的关系

若已包含 FastAPI 路由实现，请以 **本文 §3 路径与语义** 为对接标准；实现细节（如查询参数命名 `scope_mine`）可与前端联调时微调，但 **`status`、平台 `value`、`Article` / 内容库字段语义** 建议保持一致，减少映射成本。

---

## 7. 参考路径

| 项目 | 路径 |
|------|------|
| 前端（完整页） | `D:\Codes\moderation_platform` |
| 核心状态与类型 | `src/composables/useModeration.ts` |
| 账号演示数据 | `src/composables/useDemoPlatformAccounts.ts` |
