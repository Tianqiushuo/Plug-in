# GEO 多平台内容发布系统 — 项目说明

> 文稿审核与多平台一键分发（GEO）工作流。  
> 涵盖三个独立组件：**mod_pl-api**（后端）、**moderation_platform**（Web 管理端）、**SyncCaster**（Chrome 浏览器扩展）。

---

## 1. 系统定位

本系统实现 **「内容生产 → AI 预审 → 人工审核 → 多平台分发」** 的完整链路，用于将 Markdown 文章发布到掘金、知乎、CSDN、公众号等 40+ 内容平台。

### 1.1 团队分工（业务视角）

| 步骤 | 角色 | 动作 |
|------|------|------|
| 一 | **写手** | 生成/撰写推文 → 上传 `.md` 到管理平台 |
| 二 | **审核员** | 查看 AI 预审意见 → 人工审核 → 通过并选择发布平台 |
| 三 | **发布员** | 使用 **SyncCaster 浏览器扩展** 认领任务 → 在各平台完成发布 |

### 1.2 组件一览

| 组件 | 路径 | 技术栈 | 默认端口 |
|------|------|--------|----------|
| **mod_pl-api** | `D:\Codes\mod_pl-api` | Python / FastAPI / SQLAlchemy / MySQL | 8000 |
| **moderation_platform** | `D:\Codes\moderation_platform` | Vue 3 / Element Plus / Vite | 5173 |
| **SyncCaster 扩展** | `apps/extension`（本仓库） | Chrome MV3 / TypeScript | — |
| **Agent Bridge** | `apps/agent-bridge`（本仓库） | Node.js HTTP/Native Messaging | 39123 / 39124 |

---

## 2. 系统架构

```
┌──────────────────┐     HTTP/REST      ┌──────────────────┐
│  Chrome 扩展端    │ ◄─────────────────► │   FastAPI 后端   │
│  (SyncCaster)     │  JWT + SSE 中继     │   (mod_pl-api)   │
│  MV3 Service      │                     │  MySQL 8.4       │
│  Worker           │                     └────────┬─────────┘
└────────┬─────────┘                              │
         │                                        │
         │  fetch / 注入 Content Script            │
         ▼                                        ▼
   ┌─────────────┐                     ┌──────────────────┐
   │ 40+ 平台编辑器 │                     │  Vue 3 管理前端   │
   │ (掘金/知乎等)  │                     │ (moderation_     │
   └─────────────┘                     │    platform)     │
                                       └──────────────────┘
```

### 2.1 通信方式

| 链路 | 协议 | 说明 |
|------|------|------|
| 前端 ↔ 后端 | JWT + REST | `/auth`、`/articles`、`/publish-tasks` 等 |
| 扩展 ↔ 后端 | SSE + HTTP 回调 | `/agent/sse` 收任务；`/publish-tasks/{jobId}/report` 回传状态 |
| 前端 ↔ 扩展 | 经后端 RPC 中继 | 生产：`/agent/rpc`；开发：可直连本机 Bridge `39123` |
| 扩展 ↔ Bridge | Native Messaging | 本地 `agent-bridge` 进程 |

---

## 3. 核心业务流程

```
写手上传 .md
    ↓
AI 预审（流式，上传前或详情页）
    ↓
稿件 status = pending（待审核）
    ↓
审核员打开审核详情 → 通过 + 勾选目标平台
    ↓
POST /articles/:id/approve  { "platforms": ["juejin", "zhihu", ...] }
    ↓
创建 publish_tasks，下发给 SyncCaster 扩展
    ↓
发布员扩展认领任务 → 打开平台编辑页 → 粘贴内容
    ↓
扩展回传状态 → POST /publish-tasks/:jobId/report
    ↓
管理端「发布任务」页查看成功 / 失败 / 发布中
```

---

## 4. 角色与权限

用户存储在 MySQL 表 **`users`**，仅两种角色：

| 角色 | `role` 值 | 权限 |
|------|-----------|------|
| **写手** | `writer` | 上传文章、查看自己的内容库、在线改稿重提 |
| **审核员** | `reviewer` | 审核全部稿件、创建账号、管理发布任务、查看全部内容 |

`role` 必须由服务端在登录与 `GET /auth/me` 中返回，前端不得作为唯一信源。

---

## 5. 新同事账号录入 SOP

### 5.1 方式 A：审核员在后台创建（推荐）

1. 使用**审核员**账号登录 `moderation_platform`
2. 点击右上角头像 → **「创建新账户」**
3. 填写：账号 ID、密码、角色（写手 / 审核员）
4. 后端接口：`POST /auth/register`（需已登录审核员的 Bearer Token）

### 5.2 方式 B：登录页自助注册（仅写手）

1. 登录页点击「注册」
2. **未登录**状态下只能注册 `writer`（写手）
3. **审核员**账号必须由已登录审核员创建

### 5.3 后端规则摘要

- 未登录 + `role=writer` → 允许
- 未登录 + `role=reviewer` → **403 拒绝**
- 已登录审核员 → 可创建写手或审核员
- 已登录写手 → **403 拒绝**

### 5.4 各角色首次使用 Checklist

| 角色 | 除登录外还需 |
|------|--------------|
| **写手** | 上传 `.md` → 查看 AI 预审 → 在内容库跟踪状态 |
| **审核员** | 可创建其他账号；在工作台审核稿件 |
| **发布员** | 安装 SyncCaster 扩展 → 扩展内登录（同平台 JWT）→ **账号管理**绑定各平台账号 → 认领发布任务 |

---

## 6. mod_pl-api 后端

### 6.1 目录结构（摘要）

```
mod_pl-api/
├── app/
│   ├── api/routes/     # HTTP 路由
│   ├── models/         # SQLAlchemy 模型
│   ├── schemas/        # Pydantic 请求/响应
│   ├── services/       # 业务逻辑（AI 预审、Bridge、加密等）
│   └── main.py         # FastAPI 入口
├── config/             # application.yaml + 环境覆盖
├── alembic/            # 数据库迁移
├── scripts/
│   └── deploy_mysql_schema.sql   # 正式部署 DDL
└── docker-compose.yml  # 本地 MySQL
```

### 6.2 API 路由

| 前缀 | 功能 |
|------|------|
| `/auth` | 登录、注册、改密、`/me` |
| `/articles` | 稿件 CRUD、审核通过/驳回、AI 预审（含流式） |
| `/publish-tasks` | 发布任务列表、下发、取消、状态回传 |
| `/publish-bundles` | 发布套餐（预设平台组合） |
| `/platform-accounts` | 平台账号绑定（密码 Fernet 加密存储） |
| `/notifications` | 审核/发布失败通知 |
| `/dashboard` | 统计摘要、活动流 |
| `/agent/sse`、`/agent/rpc` | 与 SyncCaster 扩展通信 |

所有业务路由同时挂载在根路径与 `/api/*` 前缀下。

### 6.3 核心数据表

| 表名 | 用途 |
|------|------|
| `users` | 平台用户（login_id、role、password_hash） |
| `articles` | 稿件（`body_md` 正文、status、AI 预审字段） |
| `platforms` | 平台字典（wechat、juejin、zhihu、csdn…） |
| `article_publish_platforms` | 稿件 ↔ 目标平台 |
| `publish_tasks` | 发布任务及状态轨迹 |
| `user_platform_credentials` | 用户各平台登录凭证（加密） |
| `notifications` | 站内通知 |
| `publish_bundles` | 发布套餐 |
| `article_upload_temp` | 上传临时表（可选流程） |

正文存储：**Markdown 以 UTF-8 存入 `articles.body_md`（TEXT）**，详情接口字段名为 `content`。

### 6.4 配置

配置文件位于 `config/`，通过环境变量 `APP_ENV` 选择覆盖文件：

```
application.yaml          # 基础配置
application-dev.yaml      # APP_ENV=dev
application-test.yaml     # APP_ENV=test
application-prod.yaml     # APP_ENV=prod
```

| 配置项 | 说明 | 开发默认 |
|--------|------|----------|
| `server.port` | API 端口 | 8000 |
| `database.*` | MySQL 连接 | `moderation_platform` |
| `jwt.secret` | JWT 签名密钥 | 生产必须更换 |
| `jwt.expire_minutes` | Token 有效期 | 7 天（生产建议 1 天） |
| `synccaster.agent_base` | Agent Bridge HTTP | `http://127.0.0.1:39124` |
| `ai_pre_review.base_url` | AI 预审服务 | CoPaw 网关 |

生产环境敏感项通过环境变量注入：`DB_HOST`、`DB_PASSWORD`、`JWT_SECRET`、`CORS_ORIGINS` 等。

### 6.5 本地启动

```bash
# 启动 MySQL（可选）
cd D:\Codes\mod_pl-api
docker compose up -d

# 初始化数据库
mysql -h 127.0.0.1 -u root -p moderation_platform < scripts/deploy_mysql_schema.sql
# 或：alembic upgrade head

# 启动 API
set APP_ENV=dev
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

健康检查：`GET /health`  
API 文档：`http://127.0.0.1:8000/docs`

---

## 7. moderation_platform 前端

### 7.1 主要页面

| 模块 | 文件 | 用户 | 说明 |
|------|------|------|------|
| 登录/注册 | `LoginView.vue` | 全员 | 写手可自助注册 |
| 仪表盘 | `DashboardView.vue` | 全员 | 统计卡片、活动流 |
| 上传 | `UploadDialog.vue` | 写手 | 上传前 AI 预审、提交 `.md` |
| 内容库 | `ContentLibraryTable.vue` | 写手 | 个人稿件、驳回原因、在线改稿 |
| 审核工作台 | `WorkbenchList.vue` | 审核员 | 待审列表、筛选 |
| 审核详情 | `ReviewDetail.vue` | 审核员 | 正文 + AI 预审、选平台通过/驳回 |
| 发布任务 | `PublishTasksView.vue` | 审核员/发布员 | 任务认领与状态 |
| 账号管理 | `AccountsManageView.vue` | 发布员 | 绑定各平台账号（联动扩展） |
| 改密 | `ChangePasswordView.vue` | 全员 | 头像菜单进入 |

状态与业务逻辑中枢：`src/composables/useModeration.ts`  
后端 API 封装：`src/services/modApi.ts`  
扩展通信：`src/services/syncCasterAgent.ts`

### 7.2 本地启动

```bash
cd D:\Codes\moderation_platform
npm install
npm run dev                    # 仅前端，:5173

# 前端 + Agent Bridge 联调
npm run dev:all:embedded
```

开发代理（`config/application-dev.yaml`）：

- API → `http://127.0.0.1:8000`
- Agent Bridge → `http://127.0.0.1:39123`

### 7.3 支持的平台（审核页多选）

包括但不限于：`wechat`、`juejin`、`csdn`、`zhihu`、`jianshu`、`cnblogs`、`baijiahao`、`bilibili`、`oschina`、`toutiao`、`medium`、`huangye88` 等。完整列表见 `app/constants.py` 与前端 `platformOptions`。

---

## 8. SyncCaster 浏览器扩展

### 8.1 职责

在**发布员本机浏览器**中完成真实的多平台发布动作；管理平台只负责任务编排与状态跟踪。

| 能力 | 说明 |
|------|------|
| 平台覆盖 | 40+ 内容平台 |
| 登录态 | 依赖浏览器 Cookie；扩展检测各平台是否已登录 |
| 发布流程 | 打开编辑器 → 注入 Content Script → 粘贴 Markdown/HTML |
| 任务接收 | 后端 SSE `/agent/sse`（JWT 认证） |
| 状态回传 | `POST /publish-tasks/{jobId}/report` |
| 账号同步 | 扩展绑定账号 → 同步至 `mod_pl-api` `/platform-accounts` |

### 8.2 扩展配置

配置文件：`apps/extension/src/config/environments.json`

```json
{
  "default": "dev",
  "environments": {
    "dev":  { "apiBase": "http://localhost:8000" },
    "prod": { "apiBase": "https://your-api-domain" }
  }
}
```

### 8.3 构建与加载

```bash
# 在本仓库根目录
pnpm install
pnpm run build    # 输出 → apps/extension/dist/
# Chrome → chrome://extensions → 加载已解压的扩展程序 → 选择 apps/extension/dist/
```

### 8.4 Agent Bridge 端口

| 端口 | 用途 |
|------|------|
| 39123 | WebSocket / HTTP（扩展主动连接） |
| 39124 | HTTP（后端 `agent_bridge_client` 调用） |

变更 IP/端口时需同步修改：`mod_pl-api` 的 `synccaster.agent_base`、`moderation_platform` 的 `proxy.agent_target`、扩展 `environments.json`。

---

## 9. 审核通过后的发布任务状态

发布任务经扩展执行后，状态回传至 `publish_tasks`。常见状态包括：

| 状态 | 含义 |
|------|------|
| 待认领 | 审核通过，等待发布员在扩展中认领 |
| 发布中 | 已打开平台编辑页、内容已粘贴 |
| 成功 | 平台侧发布完成 |
| 失败 | 发布异常（见任务详情与通知） |

管理端在 **发布任务** 页查看；审核员可下发、取消、重试任务。

---

## 10. 部署要点（生产）

1. **MySQL**：执行 `scripts/deploy_mysql_schema.sql` 或使用 `alembic upgrade head`
2. **后端**：`APP_ENV=prod`，配置 `DB_*`、`JWT_SECRET`、`CORS_ORIGINS`
3. **前端**：`npm run build`，将 `dist/` 部署至 Nginx 等静态服务器
4. **Nginx**：反向代理 `/api/` → 后端；`/agent/sse` 需关闭缓冲、拉长超时
5. **扩展**：修改 `environments.json` 的 `prod.apiBase` 后重新构建加载
6. **安全**：更换 JWT 密钥；限制 CORS；平台密码加密存储，列表接口不返回明文

更详细的部署说明见：`moderation_platform/README_DEPLOY.md`

---

## 11. 相关文档与路径

| 文档 | 路径 |
|------|------|
| 后端 API 契约 | `mod_pl-api/README.md` |
| 部署与配置详解 | `moderation_platform/README_DEPLOY.md` |
| 产品待办与优先级 | `Desktop/TODO/TODO.md` |
| 本文档 | `PROJECT.md` |
| 使用手册 | `使用手册.md` |

---

## 12. 一句话总结

**GEO 系统 = moderation_platform（管内容与审核）+ mod_pl-api（存数据、派任务、接 AI）+ SyncCaster（在浏览器里把文章发到各平台）；新同事由审核员在 Web 端创建账号，发布员另需安装扩展并绑定各平台账号。**

---

*文档版本：v1.0 · 更新日期：2026-06-10*
