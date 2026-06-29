<div align="center">

# <img src="apps/extension/public/assets/icon-128.png" alt="SyncCaster" width="36" align="absmiddle" /> SyncCaster — 多平台内容同步管理系统

_**文稿审核 → 多平台一键发布 —— 企业级内容生产与分发平台**_

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension%20MV3-4285F4?logo=googlechrome&logoColor=white)](#)
[![Vue 3](https://img.shields.io/badge/Vue-3.x-4FC08D?logo=vuedotjs&logoColor=white)](#)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](#)

</div>

本系统基于开源项目 [SyncCaster](https://github.com/RyanYipeng/SyncCaster) 二次开发，在其 Chrome 扩展能力之上，新增了**文稿审核管理工作台**、**AI 智能预审**、**Agent Bridge 远程任务调度**等企业级功能，形成完整的内容生产 → 审核 → 多平台发布闭环。

> 🔒 扩展端完全在本地运行，不收集用户信息。后端对接内部 API，所有数据存储在自有 MySQL 数据库中。

## ✨ 特性

### 审核管理工作台

- 📝 **文稿上传**：支持单篇/批量（最多 20 篇）`.md` 文件上传
- 👥 **角色分工**：writer（写手）上传文章，reviewer（审核员）审阅驳回
- 🔍 **审核工作台**：按状态 Tab 筛选，关键词搜索，分页浏览
- ✅ **审核通过 + 平台多选**：批准后选择 40+ 目标发布平台
- 🏆 **精品标记**：审核员可标记文章为精品，扩展端单独展示
- 🔄 **AI 智能预审**：集成 CoPaw 网关，上传后自动预审并展示结果

### 多平台发布（基于 SyncCaster）

- 🚀 **SSE 长连接任务下发**：后端通过 Agent Bridge 将发布任务实时推送至扩展
- 🔐 **JWT 认证 + 远程 RPC**：登录同步设置，告别 CORS 拦截
- 📁 **40+ 平台适配器**：覆盖掘金、CSDN、知乎、微信公众号等全部主流平台
- 📊 **发布结果回报**：扩展自动上报成功/失败状态，管理端实时展示

## 🏗️ 系统架构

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

### 组件说明

| 组件 | 路径 | 技术栈 | 端口 |
|------|------|--------|------|
| **mod_pl-api**（后端） | `apps/../` 外部独立仓库 | Python / FastAPI / SQLAlchemy / Alembic | 8000 |
| **moderation_platform**（前端） | 外部独立仓库 | Vue 3 / Element Plus / Vite | 5173 |
| **SyncCaster 扩展** | `apps/extension/` | Chrome MV3 / TypeScript / Vue / WXT | N/A |
| **Agent Bridge** | `apps/agent-bridge/` | Node.js HTTP Server + WebSocket | 39124 / 39123 |

### 核心业务流程

1. **写手**通过管理前端上传 Markdown 文章
2. **AI 预审**自动对文章进行智能审核（CoPaw 网关）
3. **审核员**在管理端审阅文章，可批准、驳回或标记为精品
4. 批准时选择目标发布平台（40+ 平台可选）
5. 后端通过 **SSE 长连接**将发布任务推送至 Chrome 扩展
6. 扩展自动打开平台编辑器，注入 Content Script 完成发布
7. 发布结果（成功/失败）通过 Bridge 回报到后端
8. 管理端查看发布状态和统计数据

## 🌐 已支持的发布平台

| 平台 | Markdown | LaTeX | 备注 |
|:----:|:--------:|:-----:|:-----|
| 掘金 | ✅ | ✅ | |
| CSDN | ✅ | ✅ | |
| 博客园 | ✅ | ✅ | 需开启数学公式支持 |
| 51CTO | ✅ | ✅ | |
| 腾讯云 | ✅ | ✅ | |
| 知乎 | ✅ | ✅ | 富文本编辑器 |
| 简书 | ✅ | ✅ | |
| 阿里云 | ✅ | ✅ | |
| 思否 | ✅ | ✅ | |
| 哔哩哔哩 | ✅ | ✅ | |
| 微信公众号 | ✅ | ✅ | 富文本编辑器，支持主题样式 |
| 开源中国 | ✅ | ✅ | |
| 今日头条 | ✅ | ✅ | 富文本编辑器 |
| InfoQ | ✅ | ✅ | |
| 百家号 | ✅ | ✅ | 富文本编辑器 |
| 网易号 | ✅ | ✅ | 富文本编辑器 |
| Medium | ✅ | ✅ | 英文平台 |
| 头条号 | ✅ | | |
| 黄页88 | ✅ | | B2B 平台 |
| ... | | | **共 40+ 平台适配器**，详见 `packages/adapters/src/` |

## 🛠️ 技术栈

| 层面 | 技术 |
|------|------|
| **后端** | Python 3.10+ / FastAPI / SQLAlchemy / PyMySQL / Alembic |
| **前端** | Vue 3 / Element Plus / Vite / TypeScript / Pinia |
| **扩展** | Chrome MV3 / TypeScript / Vue 3 / Naive UI / WXT / UnoCSS |
| **Agent Bridge** | Node.js / HTTP Server / WebSocket |
| **数据库** | MySQL 8.4 (utf8mb4) |
| **通信协议** | REST API / SSE (Server-Sent Events) / WebSocket |
| **认证** | JWT (HS256) |

## ⚙️ 核心功能详解

### 1. 文稿审核管理

- 写手上传 `.md` 文件，服务端存储正文到 MySQL
- 审核员工作台查看待审文章列表，按状态/分类/关键词筛选
- 详情页面双栏展示：左侧原文，右侧 AI 预审结果
- 审核通过时勾选目标平台（`wechat`、`juejin`、`csdn` 等），任务进入发布队列

### 2. AI 智能预审（CoPaw 集成）

- 文章上传后自动调用 CoPaw 网关进行内容预审
- 预审结果展示在审核详情页，辅助审核员判断
- 驳回后重新编辑提交时触发流式 SSE 预审
- 配置项：`workspace_id`、`employee_code`、`jwt_secret` 等

### 3. Agent Bridge — 远程任务调度

- **HTTP 端口 39124**：后端主动调用扩展，下发发布任务
- **WebSocket 端口 39123**：前端通过 WS 轮询扩展账号状态
- 扩展端通过 SSE 长连接接收后端任务指令，网络中断自动重连
- 登录成功后前端同步设置远程 Agent RPC 配置，不再依赖本地 Bridge

### 4. 多平台自动发布

- 扩展 Service Worker 作为发布引擎，执行 DOM 自动化发布
- 每个平台有独立的适配器（`packages/adapters/src/`），实现 `PlatformAdapter` 接口
- 智能处理图片：自动下载文章图片并重新上传到目标平台
- 支持标签、封面图、分类等字段映射

### 5. 账号管理与同步

- 扩展端检测各平台登录状态，通过 HTTP 直接推送到管理端
- 三种同步策略：即时同步 / 启动全量推送 / 定时全量推送（30s）
- 管理端每 5 秒轮询 Bridge 获取最新账号状态
- 支持 Cookie 过期检测与一键刷新

## 📁 项目结构

```
SyncCaster/
├── apps/
│   ├── extension/              # Chrome 扩展应用
│   │   ├── src/
│   │   │   ├── background/     # Service Worker
│   │   │   │   ├── index.ts              # 消息处理、任务调度
│   │   │   │   ├── account-service.ts    # 账号管理服务
│   │   │   │   ├── platform-api.ts       # 平台 API
│   │   │   │   ├── publish-engine.ts     # 发布引擎
│   │   │   │   ├── moderation-api.ts     # ★ 新增：审核后端 API 对接
│   │   │   │   ├── moderation-auth.ts    # ★ 新增：审核端认证
│   │   │   │   ├── agent-sse-client.ts   # ★ 新增：SSE 任务接收
│   │   │   │   └── native-agent-bridge.ts# ★ 新增：Native Bridge
│   │   │   ├── content-scripts/          # 内容脚本（注入平台页面）
│   │   │   ├── config/
│   │   │   │   └── environments.json     # ★ 新增：开发/生产环境配置
│   │   │   └── ui/                       # Vue 界面
│   │   │       ├── options/              # 主界面
│   │   │       │   ├── views/
│   │   │       │   │   ├── Dashboard.vue
│   │   │       │   │   ├── Editor.vue
│   │   │       │   │   ├── Posts.vue     # ★ 新增：精品文章展示
│   │   │       │   │   ├── Accounts.vue
│   │   │       │   │   └── Tasks.vue     # ★ 新增：SSE 任务中心
│   │   │       │   └── components/
│   │   │       │       └── ModerationLoginDialog.vue  # ★ 新增
│   │   │       ├── popup/
│   │   │       └── sidepanel/
│   │   └── dist/               # 构建输出（加载到 Chrome）
│   │
│   └── agent-bridge/           # ★ 新增：Agent Bridge 服务
│       ├── src/
│       │   ├── http-server.ts  # HTTP 服务端（39124）
│       │   ├── agent-server.ts # 任务调度服务
│       │   ├── native-host.ts  # Native Messaging Host
│       │   └── mcp.ts          # MCP 协议支持
│       └── synccaster-data.json
│
├── packages/
│   ├── adapters/               # 平台适配器（40+）
│   │   └── src/
│   │       ├── base-adapter.ts
│   │       ├── juejin.ts / csdn.ts / zhihu.ts / ...
│   │       ├── huangye88.ts / b2b168.ts / ...  # ★ 新增企业级平台
│   │       └── index.ts
│   ├── core/                   # 核心模块
│   │   └── src/
│   │       ├── types/          # TypeScript 类型
│   │       ├── db/             # IndexedDB (Dexie)
│   │       ├── ast/            # AST 规范化处理
│   │       ├── collector/      # 内容采集
│   │       ├── renderer/       # Markdown 渲染
│   │       ├── wechat/         # 微信公众号专用
│   │       └── assets/         # 图片/资源处理
│   └── utils/                  # 工具函数
│
├── md/                         # Markdown 编辑器子项目
├── docs/                       # 项目文档
├── scripts/                    # 构建脚本
├── synccaster-skill/           # Claude Code 技能配置
└── package.json                # pnpm workspace 根配置
```

> **注意：** 审核后端（`mod_pl-api`）和管理前端（`moderation_platform`）为外部独立仓库，不包含在本目录中。

## 🚀 快速开始

### 前置要求

- Node.js 18+
- pnpm 8+
- Chrome 浏览器

### 1. 安装依赖 & 构建扩展

```bash
git clone https://github.com/Tianqiushuo/Plug-in.git
cd Plug-in

pnpm install
pnpm run build       # 构建扩展 → apps/extension/dist/
```

### 2. 加载到 Chrome

1. 打开 `chrome://extensions/`
2. 开启右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择 `apps/extension/dist` 目录

### 3. 配置后端地址

编辑 `apps/extension/src/config/environments.json`：

```json
{
  "default": "prod",
  "environments": {
    "dev": {
      "label": "开发环境",
      "apiBase": "http://localhost:8000"
    },
    "prod": {
      "label": "生产环境",
      "apiBase": "http://your-server-ip:8000"
    }
  }
}
```

### 4. 启动配套服务（独立仓库）

**后端 API**（`mod_pl-api`）：

```bash
cd mod_pl-api
python main.py --env dev        # 开发模式
# 或
docker compose up -d            # Docker Compose（含 MySQL）
```

**管理前端**（`moderation_platform`）：

```bash
cd moderation_platform
npm install
npm run dev                     # http://127.0.0.1:5173
```

## 📖 开发指南

### 添加新平台适配器

1. 在 `packages/adapters/src/` 创建新文件（如 `newplatform.ts`）
2. 继承 `BaseAdapter` 或实现 `PlatformAdapter` 接口
3. 在 `index.ts` 中导出并注册
4. 在 `packages/core/src/types/platforms.ts` 添加平台 ID

### 添加新发布平台到审核系统

1. 在前端 `platformOptions` 中添加平台选项
2. 在后端 `app/constants.py` 中更新平台字典
3. 确保扩展端 `platform-api.ts` 中有对应的检测逻辑

### 调试技巧

1. **扩展 Service Worker 日志**：`chrome://extensions/` → SyncCaster → 查看 Service Worker 控制台
2. **Agent Bridge 日志**：查看 Bridge 服务运行日志
3. **后端日志**：启动时设置 `APP_ENV=dev` 输出 DEBUG 级别日志
4. **SSE 连接状态**：后端 `/api/publish-tasks` 接口查看任务状态

## 📊 数据模型

### CanonicalPost（统一内容模型）

```typescript
interface CanonicalPost {
  id: string;
  title: string;
  body_md: string;      // Markdown 正文
  summary?: string;
  cover?: AssetRef;
  tags?: string[];
  categories?: string[];
  assets?: AssetRef[];
  formulas?: MathNode[];
  is_premium?: boolean; // ★ 新增：精品标记
}
```

### 审核端 Article 模型

```typescript
interface Article {
  id: number;
  title: string;
  author: string;
  category: string;
  status: 'pending' | 'approved' | 'rejected';
  platforms?: string[];       // 审核通过时选择
  body_md: string;            // 正文 Markdown
  ai_pre_review: string;      // AI 预审结果
  reject_reason?: string;     // 驳回原因
  created_at: string;
}
```

## 📚 相关文档

- [微信公众号发布流程](./docs/WECHAT_PUBLISH_FLOW.md)
- [跨平台发布](./docs/CROSS_PLATFORM_PUBLISH.md)
- [规范化 AST 升级](./docs/CANONICAL_AST_UPGRADE.md)
- [登录状态管理](./docs/LOGIN_STATE_MANAGEMENT.md)

## 🙏 致谢

- 基于开源项目 [SyncCaster](https://github.com/RyanYipeng/SyncCaster) 二次开发
- 感谢 [md](https://github.com/doocs/md) 项目提供的 Markdown 编辑器基础

## 📄 License

本项目基于 [MIT 许可证](./LICENSE) 开源。

如有问题或建议，欢迎提交 [Issue](https://github.com/Tianqiushuo/Plug-in/issues) 或 [Pull Request](https://github.com/Tianqiushuo/Plug-in/pulls)。
