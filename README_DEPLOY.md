# 多平台内容同步管理系统 - 部署与使用文档

## 一、系统架构

本系统由三个独立组件构成：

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

| 组件 | 路径 | 技术栈 | 开发端口 |
|------|------|--------|----------|
| **mod_pl-api** | `D:\Codes\mod_pl-api` | Python / FastAPI / SQLAlchemy | 8000 |
| **moderation_platform** | `D:\Codes\moderation_platform` | Vue 3 / Element Plus / Vite | 5173 |
| **SyncCaster 扩展** | `D:\GitHub\SyncCaster\apps\extension` | Chrome MV3 / TypeScript | N/A |

### 核心业务流程

1. **写手**上传 Markdown 文章到管理前端
2. **审核员**审阅文章，批准并选择目标发布平台
3. **扩展端**通过 SSE 长连接接收发布任务
4. 扩展自动打开平台编辑器，注入 Content Script 完成发布
5. 发布结果（成功/失败）通过 Bridge 回报到后端
6. 管理端查看发布状态和统计数据

---

## 二、配置文件详解

### 2.1 后端配置 (mod_pl-api)

配置文件位于 `D:\Codes\mod_pl-api\config\`，采用 Spring Boot 风格的 YAML 配置加载机制：

```
application.yaml          ← 基础配置（所有环境共用）
application-dev.yaml      ← 开发环境覆盖（APP_ENV=dev）
application-test.yaml     ← 测试环境覆盖（APP_ENV=test）
application-prod.yaml     ← 生产环境覆盖（APP_ENV=prod）
```

#### application.yaml 基础配置项

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| `server.host` | 监听地址 | `0.0.0.0` |
| `server.port` | 监听端口 | `8000` |
| `database.driver` | 数据库驱动 | `mysql+pymysql` |
| `database.charset` | 数据库编码 | `utf8mb4` |
| `jwt.algorithm` | JWT 算法 | `HS256` |
| `jwt.expire_minutes` | Token 有效期(分钟) | `10080`（7天） |
| `synccaster.agent_base` | Agent Bridge 地址 | `http://127.0.0.1:39124` |
| `ai_pre_review.base_url` | AI 预审服务地址 | `http://10.6.148.84:8001` |
| `cors.allow_origins` | CORS 允许的域名 | `*` |

#### 生产环境部署配置 (application-prod.yaml)

生产环境**不要硬编码敏感信息**，全部通过环境变量注入：

```yaml
database:
  host: "${DB_HOST:127.0.0.1}"
  port: "${DB_PORT:3306}"
  username: "${DB_USER:root}"
  password: "${DB_PASSWORD}"              # 必须设置
  database: "${DB_NAME:moderation_platform}"

jwt:
  secret: "${JWT_SECRET}"                 # 必须设置
  expire_minutes: 1440                    # 生产缩短为 1 天

cors:
  allow_origins: "${CORS_ORIGINS:https://your-domain.com}"

synccaster:
  agent_base: "${SYNCCASTER_AGENT_BASE:http://127.0.0.1:39124}"
```

#### 环境变量速查表

| 环境变量 | 用途 | 必填 | 示例 |
|----------|------|------|------|
| `DB_HOST` | MySQL 地址 | 否 | `10.0.0.100` |
| `DB_PORT` | MySQL 端口 | 否 | `3306` |
| `DB_USER` | MySQL 用户名 | 否 | `root` |
| `DB_PASSWORD` | MySQL 密码 | **是** | `your_password` |
| `DB_NAME` | 数据库名 | 否 | `moderation_platform` |
| `JWT_SECRET` | JWT 签名密钥 | **是** | 随机生成，至少 32 字符 |
| `CORS_ORIGINS` | 前端域名 | 否 | `https://admin.example.com` |
| `SYNCCASTER_AGENT_BASE` | Bridge 地址 | 否 | `http://127.0.0.1:39124` |
| `APP_ENV` | 激活的环境 | 否 | `prod` |

#### 更换服务器 IP 的步骤

当后端服务器 IP 或端口变更时：

**后端侧（mod_pl-api）：**

```bash
# 1. 修改监听地址（如需改端口）
# 编辑 config/application-prod.yaml
server:
  host: "0.0.0.0"       # 监听所有网卡
  port: 8000            # 如需改端口，修改此值

# 2. 启动服务
cd D:\Codes\mod_pl-api
set APP_ENV=prod
set DB_HOST=新MySQL地址
set DB_PASSWORD=你的密码
set JWT_SECRET=你的密钥
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 2.2 前端配置 (moderation_platform)

配置文件位于 `D:\Codes\moderation_platform\config\`：

#### 关键配置项

| 配置项 | 说明 | 开发值 | 生产值 |
|--------|------|--------|--------|
| `server.port` | Vite 开发端口 | `5173` | `80` |
| `proxy.api_target` | API 代理目标 | `http://127.0.0.1:8000` | 生产不用代理 |
| `proxy.agent_target` | Bridge 代理目标 | `http://127.0.0.1:39123` | 生产不用代理 |
| `api.base` | API 基础路径 | `/api` | `/api` |
| `synccaster.agent_base` | Bridge 基础路径 | `/synccaster-agent` | `/synccaster-agent` |

#### 更换后端 IP 时的前端配置

**开发环境：**

```yaml
# config/application-dev.yaml
proxy:
  api_target: "http://新后端IP:8000"
  agent_target: "http://新Bridge地址:39123"
```

**生产环境（构建后部署）：**

生产环境前端是纯静态文件，通过环境变量或 Nginx 代理转发：

```yaml
# config/application-prod.yaml
server:
  port: 80
api:
  base: "${VITE_API_BASE:/api}"
synccaster:
  agent_base: "${VITE_SYNCCASTER_AGENT_BASE:/synccaster-agent}"
```

构建时指定环境变量：

```bash
cd D:\Codes\moderation_platform
VITE_API_BASE=/api VITE_SYNCCASTER_AGENT_BASE=/synccaster-agent npm run build
```

**Nginx 反向代理配置（生产推荐）：**

```nginx
server {
    listen 80;
    server_name admin.example.com;

    # 静态文件
    location / {
        root /var/www/moderation_platform/dist;
        try_files $uri $uri/ /index.html;
    }

    # API 转发到后端
    location /api/ {
        proxy_pass http://后端IP:8000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Bridge 转发
    location /synccaster-agent/ {
        proxy_pass http://Bridge地址:39123/;
        proxy_set_header Host $host;
    }

    # SSE 长连接支持（扩展任务推送）
    location /agent/sse {
        proxy_pass http://后端IP:8000/agent/sse;
        proxy_set_header Host $host;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;  # SSE 需要长超时
    }
}
```

### 2.3 扩展端配置 (SyncCaster)

配置文件位于 `D:\GitHub\SyncCaster\apps\extension\src\config\environments.json`：

```json
{
  "default": "dev",
  "environments": {
    "dev": {
      "label": "Development",
      "apiBase": "http://localhost:8000"
    },
    "prod": {
      "label": "Production",
      "apiBase": "https://api.example.com"
    }
  }
}
```

#### 更换后端 IP

修改 `apiBase` 为实际后端地址，然后重新构建扩展：

```json
{
  "default": "prod",
  "environments": {
    "dev": {
      "label": "Development",
      "apiBase": "http://新后端IP:8000"
    },
    "prod": {
      "label": "Production",
      "apiBase": "https://你的生产域名"
    }
  }
}
```

构建后在 Chrome 中重新加载扩展（`chrome://extensions` → 刷新）。

---

## 三、部署指南

### 3.1 数据库初始化

```sql
-- 1. 创建数据库
CREATE DATABASE moderation_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2. 创建用户（生产推荐）
CREATE USER 'mod_admin'@'%' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON moderation_platform.* TO 'mod_admin'@'%';
FLUSH PRIVILEGES;

-- 3. 执行迁移脚本
-- 方式一：使用 Alembic（开发/增量更新）
cd D:\Codes\mod_pl-api
alembic upgrade head

-- 方式二：直接执行部署脚本（全新部署）
mysql -u root -p moderation_platform < scripts/deploy_mysql_schema.sql
```

### 3.2 后端部署

```bash
cd D:\Codes\mod_pl-api

# 安装依赖
pip install -r requirements.txt

# 设置环境变量（生产环境必填）
set APP_ENV=prod
set DB_HOST=数据库地址
set DB_PASSWORD=数据库密码
set JWT_SECRET=随机密钥至少32字符

# 启动
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# 生产推荐：使用 gunicorn 或 supervisor 管理进程
# 或使用 Docker Compose
docker-compose up -d
```

**Docker Compose（含 MySQL）：**

```yaml
# docker-compose.yml 已有
version: '3.8'
services:
  mysql:
    image: mysql:8.4
    environment:
      MYSQL_ROOT_PASSWORD: ${DB_PASSWORD}
      MYSQL_DATABASE: moderation_platform
    ports:
      - "3306:3306"
    volumes:
      - mysql_data:/var/lib/mysql
volumes:
  mysql_data:
```

### 3.3 前端部署

```bash
cd D:\Codes\moderation_platform

# 安装依赖
npm install

# 开发运行
npm run dev

# 生产构建
npm run build
# 输出到 dist/ 目录
```

构建后将 `dist/` 目录部署到任意静态服务器（Nginx、Apache、CDN 等）。

### 3.4 扩展部署

```bash
cd D:\GitHub\SyncCaster\apps\extension

# 安装依赖（使用 pnpm）
pnpm install

# 开发模式（watch）
pnpm run dev

# 生产构建
pnpm run build
# 输出到 dist/ 目录
```

**Chrome 加载：**

1. 打开 `chrome://extensions/`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择 `dist/` 目录

**Chrome Web Store 打包：**

1. 在 `chrome://extensions/` 点击「打包扩展程序」
2. 选择扩展根目录（含 `dist/` 的上一级）
3. 生成 `.crx` 和 `.pem` 文件
4. 在 Chrome Web Store Developer Dashboard 上传

---

## 四、使用注意事项

### 4.1 角色与权限

| 角色 | 权限 | 典型操作 |
|------|------|----------|
| **writer（写手）** | 上传文章、查看自己文章状态 | 创建文章、查看发布进度 |
| **reviewer（审核员）** | 全部权限 | 审阅、批准、拒绝、驳回、查看所有账号 |

### 4.2 JWT Token 管理

- **开发环境**：Token 有效期 7 天
- **生产环境**：建议改为 1 天（修改 `jwt.expire_minutes`）
- 扩展端 Token 存储在 `chrome.storage.local`，关闭浏览器不会丢失
- Token 过期后需重新登录：扩展端在任务中心点击「登录」按钮
- **生产环境务必更换 `JWT_SECRET`**，不要用开发默认值

### 4.3 平台账号同步

扩展端通过以下方式向管理端同步平台账号：

1. **即时同步**：扩展端保存账号时直接调用后端 API 推送
2. **启动同步**：扩展 Service Worker 唤醒时全量推送
3. **定时同步**：每 30 秒定时全量推送所有账号
4. **前端轮询**：管理端每 5 秒从 Bridge 轮询账号状态

扩展端不再依赖 `chrome.runtime.sendMessage` 自发消息（MV3 不可靠），改为直接 HTTP 调用。

### 4.4 Agent Bridge

Agent Bridge 是扩展与管理端之间的通信桥梁：

- **HTTP 端口**：39124（后端主动调用扩展）
- **WebSocket 端口**：39123（扩展主动连接）
- 开发模式下可通过 `npm run dev:all:embedded` 启动内置 Bridge
- 生产环境需要独立部署 Bridge 服务

Bridge 相关端口变更时需要同步修改：
1. 后端 `config/application-*.yaml` 中的 `synccaster.agent_base`
2. 前端 `config/application-*.yaml` 中的 `proxy.agent_target`

### 4.5 发布任务注意事项

1. **扩展必须保持运行**：发布任务由扩展的 Service Worker 执行，关闭 Chrome 会导致任务中断
2. **平台登录状态**：扩展通过浏览器 Cookie 检测平台登录状态，发布前需确保目标平台已登录
3. **Content Script 注入**：扩展向平台编辑器页面注入脚本自动化发布，确保 Host 权限中包含目标平台
4. **SSE 长连接**：扩展通过 SSE 接收后端任务指令，网络中断后会自动重连
5. **图片处理**：文章中的图片会自动下载并重新上传到目标平台

### 4.6 AI 预审服务

- 预审服务地址配置在后端 `ai_pre_review.base_url`
- 需要配置 `ai_pre_review.workspace_id` 和 JWT 密钥
- 预审结果会显示在文章管理页面

### 4.7 安全注意事项

1. **不要在配置文件中硬编码密码**：生产环境使用环境变量或 `.env` 文件
2. **更换 JWT_SECRET**：`python -c "import secrets; print(secrets.token_urlsafe(32))"`
3. **限制 CORS 域名**：生产环境将 `cors.allow_origins` 改为具体域名
4. **HTTPS 部署**：生产环境务必使用 HTTPS
5. **数据库备份**：定期备份 MySQL 数据
6. **扩展权限**：扩展申请了 `cookies`、`nativeMessaging` 等高权限，仅限内部使用

### 4.8 已知限制

1. **平台 Cookie 检测依赖平台 API**：部分平台的登录检测依赖 API 接口，如 API 变更可能需要更新扩展代码
2. **Service Worker 休眠**：Chrome MV3 的 Service Worker 空闲 30 秒后可能休眠，长时间任务需使用 `chrome.alarms` 唤醒
3. **平台数量**：当前支持 41 个平台，新增平台需要在扩展的 `platform-api.ts` 中添加检测逻辑和 Content Script

### 4.9 常见问题排查

| 问题 | 排查步骤 |
|------|----------|
| 扩展无法连接后端 | 检查 `environments.json` 中 `apiBase` 是否正确；打开扩展 Service Worker 控制台查看网络请求 |
| 管理端看不到账号 | 确认 Bridge 服务运行在 39123 端口；访问 `http://127.0.0.1:39123/v1/accounts` 验证 |
| 任务未领取 | 检查后端 SSE 是否正常；扩展是否已登录；访问 `/api/publish-tasks?state=pending_manual_confirm` |
| 发布失败 | 检查目标平台是否已登录；查看扩展 Service Worker 日志；确认 Content Script 已注入 |
| Token 过期 | 扩展端任务中心重新登录；后端检查 `jwt.expire_minutes` 配置 |
| CORS 错误 | 后端 `cors.allow_origins` 添加前端域名 |

---

## 五、IP 变更速查

当服务器 IP 或端口变更时，需要修改的配置文件汇总：

### 场景一：后端服务器 IP 变更

| 文件 | 修改内容 |
|------|----------|
| `mod_pl-api/config/application-prod.yaml` | `server.host`（如需） |
| `moderation_platform/config/application-prod.yaml` | `proxy.api_target` 中的 IP（开发环境） |
| `moderation_platform/config/application-prod.yaml` | `VITE_API_BASE`（生产环境 Nginx 代理地址） |
| `SyncCaster/apps/extension/src/config/environments.json` | `prod.apiBase` 中的 IP |

### 场景二：数据库 IP 变更

| 文件 | 修改内容 |
|------|----------|
| `mod_pl-api/config/application-prod.yaml` | `database.host` 或 `DB_HOST` 环境变量 |

### 场景三：Bridge 端口变更

| 文件 | 修改内容 |
|------|----------|
| `mod_pl-api/config/application-prod.yaml` | `synccaster.agent_base` |
| `moderation_platform/config/application-prod.yaml` | `proxy.agent_target` + `synccaster.agent_base` |
| `SyncCaster/apps/extension/src/background/native-agent-bridge.ts` | WebSocket 连接地址 |

### 场景四：前端部署域名变更

| 文件 | 修改内容 |
|------|----------|
| `mod_pl-api/config/application-prod.yaml` | `cors.allow_origins` |

---

## 六、启动命令速查

```bash
# 后端
cd D:\Codes\mod_pl-api
set APP_ENV=prod
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# 前端（开发）
cd D:\Codes\moderation_platform
npm run dev

# 前端（生产构建）
npm run build
# 部署 dist/ 到静态服务器

# 扩展（开发 watch 模式）
cd D:\GitHub\SyncCaster\apps\extension
pnpm run dev

# 扩展（生产构建）
pnpm run build
# 在 Chrome 中重新加载 dist/
```
