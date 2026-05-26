/*
  moderation_platform 正式部署建库脚本

  适用数据库：MySQL 8.x / 8.4，字符集 utf8mb4。
  说明：MySQL 不提供稳定通用的数据库级 COMMENT 语法，因此数据库中文说明写在脚本注释中；
        表和字段均使用 COMMENT 写入数据库元数据。

  数据库：moderation_platform
  用途：内容审核、AI 预审、稿件发布平台选择、通知、发布任务与用户平台凭证管理。
*/

CREATE DATABASE IF NOT EXISTS moderation_platform
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE moderation_platform;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET time_zone = '+08:00';

CREATE TABLE IF NOT EXISTS platforms (
  code        VARCHAR(32) NOT NULL COMMENT '平台代码，作为平台唯一标识',
  name_zh     VARCHAR(64) NOT NULL COMMENT '平台中文名称',
  sort_order  INT NOT NULL DEFAULT 0 COMMENT '展示排序值，数值越小越靠前',
  enabled     BOOL NOT NULL DEFAULT TRUE COMMENT '是否启用该发布平台',
  PRIMARY KEY (code)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='发布平台字典表';

CREATE TABLE IF NOT EXISTS users (
  id             BIGINT NOT NULL AUTO_INCREMENT COMMENT '用户主键ID',
  login_id       VARCHAR(64) NOT NULL COMMENT '登录账号ID',
  password_hash  VARCHAR(255) NOT NULL COMMENT '登录密码哈希值',
  `role`         ENUM('reviewer', 'writer') NOT NULL COMMENT '用户角色：reviewer=审核员，writer=写手',
  display_name   VARCHAR(128) NULL COMMENT '用户展示名称',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_login_id (login_id)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='系统用户表';

CREATE TABLE IF NOT EXISTS articles (
  id                     BIGINT NOT NULL AUTO_INCREMENT COMMENT '稿件主键ID',
  display_number         INT NOT NULL COMMENT '稿件展示编号',
  category               VARCHAR(64) NOT NULL DEFAULT '未分类' COMMENT '稿件分类',
  title                  VARCHAR(512) NOT NULL COMMENT '稿件标题',
  body_md                TEXT NOT NULL COMMENT 'Markdown 正文内容',
  file_size_bytes        BIGINT NULL COMMENT '原始上传文件大小，单位字节',
  content_type           VARCHAR(128) DEFAULT 'text/markdown; charset=utf-8' COMMENT '正文内容类型',
  original_file_name     VARCHAR(512) NOT NULL COMMENT '原始上传文件名',
  cover_url              VARCHAR(1024) NULL COMMENT '自动生成封面地址（可为 data URL）',
  author_user_id         BIGINT NOT NULL COMMENT '作者用户ID',
  status                 ENUM('pending', 'approved', 'rejected') NOT NULL COMMENT '审核状态：pending=待审核，approved=已通过，rejected=已驳回',
  reject_reason          TEXT NULL COMMENT '驳回原因',
  ai_pre_review          TEXT NOT NULL COMMENT 'AI 预审意见全文',
  ai_pre_review_status   VARCHAR(24) NULL COMMENT 'AI 预审状态，如 pending、processing、ready、failed',
  ai_pre_review_error    TEXT NULL COMMENT 'AI 预审失败错误信息',
  ai_pre_review_at       DATETIME NULL COMMENT 'AI 预审完成时间',
  reviewed_by_user_id    BIGINT NULL COMMENT '审核人用户ID',
  reviewed_at            DATETIME NULL COMMENT '审核时间',
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uq_articles_display_number (display_number),
  KEY ix_articles_author_user_id (author_user_id),
  KEY ix_articles_reviewed_by_user_id (reviewed_by_user_id),
  CONSTRAINT fk_articles_author
    FOREIGN KEY (author_user_id) REFERENCES users (id),
  CONSTRAINT fk_articles_reviewed_by
    FOREIGN KEY (reviewed_by_user_id) REFERENCES users (id)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='正式稿件表';

CREATE TABLE IF NOT EXISTS article_publish_platforms (
  article_id     BIGINT NOT NULL COMMENT '稿件ID',
  platform_code  VARCHAR(32) NOT NULL COMMENT '发布平台代码',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (article_id, platform_code),
  KEY ix_article_publish_platforms_platform_code (platform_code),
  CONSTRAINT fk_article_publish_platforms_article
    FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE CASCADE,
  CONSTRAINT fk_article_publish_platforms_platform
    FOREIGN KEY (platform_code) REFERENCES platforms (code)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='稿件发布目标平台关联表';

CREATE TABLE IF NOT EXISTS article_upload_temp (
  id                     BIGINT NOT NULL AUTO_INCREMENT COMMENT '上传临时记录主键ID',
  upload_file_id         VARCHAR(64) NOT NULL COMMENT '上传文件业务ID，供接口和异步任务引用',
  body_md                TEXT NOT NULL COMMENT '上传文件解析后的 Markdown 正文',
  original_file_name     VARCHAR(512) NOT NULL COMMENT '原始上传文件名',
  title                  VARCHAR(512) NULL COMMENT '上传时解析或填写的标题',
  author_user_id         BIGINT NOT NULL COMMENT '上传人用户ID',
  ai_pre_review          TEXT NOT NULL COMMENT 'AI 预审意见全文',
  ai_pre_review_status   VARCHAR(24) NULL COMMENT 'AI 预审状态，如 pending、processing、ready、failed',
  ai_pre_review_error    TEXT NULL COMMENT 'AI 预审失败错误信息',
  ai_pre_review_at       DATETIME NULL COMMENT 'AI 预审完成时间',
  article_id             BIGINT NULL COMMENT '转为正式稿件后的 articles.id',
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uq_article_upload_temp_upload_file_id (upload_file_id),
  UNIQUE KEY uq_article_upload_temp_article_id (article_id),
  KEY ix_article_upload_temp_author_user_id (author_user_id),
  CONSTRAINT fk_article_upload_temp_author
    FOREIGN KEY (author_user_id) REFERENCES users (id),
  CONSTRAINT fk_article_upload_temp_article
    FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='稿件上传临时表';

CREATE TABLE IF NOT EXISTS notifications (
  id          BIGINT NOT NULL AUTO_INCREMENT COMMENT '通知主键ID',
  user_id     BIGINT NOT NULL COMMENT '接收通知的用户ID',
  article_id  BIGINT NULL COMMENT '关联稿件ID',
  category    VARCHAR(48) NOT NULL COMMENT '通知分类',
  title       VARCHAR(128) NOT NULL COMMENT '通知标题',
  message     TEXT NOT NULL COMMENT '通知正文',
  is_read     BOOL NOT NULL DEFAULT FALSE COMMENT '是否已读',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  read_at     DATETIME NULL COMMENT '阅读时间',
  PRIMARY KEY (id),
  KEY ix_notifications_user_id (user_id),
  KEY ix_notifications_article_id (article_id),
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_article
    FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='站内通知表';

CREATE TABLE IF NOT EXISTS user_platform_credentials (
  id                  BIGINT NOT NULL AUTO_INCREMENT COMMENT '平台凭证主键ID',
  user_id             BIGINT NOT NULL COMMENT '所属用户ID',
  platform_code       VARCHAR(64) NOT NULL COMMENT '发布平台代码',
  login_id            VARCHAR(128) NOT NULL COMMENT '用户在发布平台的登录账号',
  password_encrypted  TEXT NOT NULL COMMENT '用户在发布平台的登录密码密文',
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_platform_cred (user_id, platform_code),
  KEY ix_user_platform_credentials_user_id (user_id),
  CONSTRAINT fk_user_platform_credentials_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='用户发布平台登录凭证表';

CREATE TABLE IF NOT EXISTS publish_tasks (
  id                   BIGINT NOT NULL AUTO_INCREMENT COMMENT '发布任务主键ID',
  article_id           BIGINT NOT NULL COMMENT '待发布稿件ID',
  reviewer_user_id     BIGINT NULL COMMENT '发起发布任务的审核员用户ID',
  platform_codes_json  TEXT NOT NULL COMMENT '目标发布平台代码 JSON 数组',
  selection_mode       VARCHAR(32) NOT NULL DEFAULT 'reviewer_locked' COMMENT '平台选择模式：reviewer_locked/publisher_select',
  client_request_id    VARCHAR(192) NULL COMMENT '客户端请求ID，用于链路追踪和幂等识别',
  agent_post_id        VARCHAR(192) NULL COMMENT 'SyncCaster Agent 创建的稿件ID',
  agent_job_id         VARCHAR(192) NULL COMMENT 'SyncCaster Agent 发布任务ID',
  trace_source         VARCHAR(32) NULL COMMENT '任务来源标识',
  task_state           VARCHAR(48) NOT NULL COMMENT '发布任务状态',
  error_message        TEXT NULL COMMENT '发布任务失败错误信息',
  result_summary       TEXT NULL COMMENT '发布结果摘要',
  results_json         TEXT NULL COMMENT '发布结果明细 JSON',
  bridge_version       VARCHAR(64) NULL COMMENT 'SyncCaster Bridge 版本号',
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  KEY ix_publish_tasks_article_id (article_id),
  KEY ix_publish_tasks_reviewer_user_id (reviewer_user_id),
  KEY ix_publish_tasks_client_request_id (client_request_id),
  KEY ix_publish_tasks_agent_job_id (agent_job_id),
  KEY ix_publish_tasks_task_state (task_state),
  CONSTRAINT fk_publish_tasks_article
    FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE CASCADE,
  CONSTRAINT fk_publish_tasks_reviewer
    FOREIGN KEY (reviewer_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci
  COMMENT='稿件发布任务表';

/*
  已有环境补注释：
  当表已存在时，CREATE TABLE IF NOT EXISTS 不会更新 COMMENT。
  以下 ALTER 语句用于把中文表注释和字段注释同步到已有表。
*/

ALTER TABLE platforms COMMENT='发布平台字典表';
ALTER TABLE platforms
  MODIFY code VARCHAR(32) NOT NULL COMMENT '平台代码，作为平台唯一标识',
  MODIFY name_zh VARCHAR(64) NOT NULL COMMENT '平台中文名称',
  MODIFY sort_order INT NOT NULL DEFAULT 0 COMMENT '展示排序值，数值越小越靠前',
  MODIFY enabled BOOL NOT NULL DEFAULT TRUE COMMENT '是否启用该发布平台';

ALTER TABLE users COMMENT='系统用户表';
ALTER TABLE users
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '用户主键ID',
  MODIFY login_id VARCHAR(64) NOT NULL COMMENT '登录账号ID',
  MODIFY password_hash VARCHAR(255) NOT NULL COMMENT '登录密码哈希值',
  MODIFY `role` ENUM('reviewer', 'writer') NOT NULL COMMENT '用户角色：reviewer=审核员，writer=写手',
  MODIFY display_name VARCHAR(128) NULL COMMENT '用户展示名称',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间';

/* 旧库可能没有 cover_url（见 alembic 0008）；MODIFY 前需保证列存在。兼容未支持 ADD COLUMN IF NOT EXISTS 的实例。 */
SET @db := DATABASE();
SET @sql := (
  SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'articles' AND COLUMN_NAME = 'cover_url') > 0,
    'SELECT 1',
    'ALTER TABLE articles ADD COLUMN cover_url VARCHAR(1024) NULL COMMENT ''自动生成封面地址（可为 data URL）'' AFTER original_file_name'
  )
);
PREPARE _patch_articles_cover FROM @sql;
EXECUTE _patch_articles_cover;
DEALLOCATE PREPARE _patch_articles_cover;

ALTER TABLE articles COMMENT='正式稿件表';
ALTER TABLE articles
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '稿件主键ID',
  MODIFY display_number INT NOT NULL COMMENT '稿件展示编号',
  MODIFY category VARCHAR(64) NOT NULL DEFAULT '未分类' COMMENT '稿件分类',
  MODIFY title VARCHAR(512) NOT NULL COMMENT '稿件标题',
  MODIFY body_md TEXT NOT NULL COMMENT 'Markdown 正文内容',
  MODIFY file_size_bytes BIGINT NULL COMMENT '原始上传文件大小，单位字节',
  MODIFY content_type VARCHAR(128) NULL DEFAULT 'text/markdown; charset=utf-8' COMMENT '正文内容类型',
  MODIFY original_file_name VARCHAR(512) NOT NULL COMMENT '原始上传文件名',
  MODIFY cover_url VARCHAR(1024) NULL COMMENT '自动生成封面地址（可为 data URL）',
  MODIFY author_user_id BIGINT NOT NULL COMMENT '作者用户ID',
  MODIFY status ENUM('pending', 'approved', 'rejected') NOT NULL COMMENT '审核状态：pending=待审核，approved=已通过，rejected=已驳回',
  MODIFY reject_reason TEXT NULL COMMENT '驳回原因',
  MODIFY ai_pre_review TEXT NOT NULL COMMENT 'AI 预审意见全文',
  MODIFY ai_pre_review_status VARCHAR(24) NULL COMMENT 'AI 预审状态，如 pending、processing、ready、failed',
  MODIFY ai_pre_review_error TEXT NULL COMMENT 'AI 预审失败错误信息',
  MODIFY ai_pre_review_at DATETIME NULL COMMENT 'AI 预审完成时间',
  MODIFY reviewed_by_user_id BIGINT NULL COMMENT '审核人用户ID',
  MODIFY reviewed_at DATETIME NULL COMMENT '审核时间',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  MODIFY updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间';

ALTER TABLE article_publish_platforms COMMENT='稿件发布目标平台关联表';
ALTER TABLE article_publish_platforms
  MODIFY article_id BIGINT NOT NULL COMMENT '稿件ID',
  MODIFY platform_code VARCHAR(32) NOT NULL COMMENT '发布平台代码',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间';

ALTER TABLE article_upload_temp COMMENT='稿件上传临时表';
ALTER TABLE article_upload_temp
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '上传临时记录主键ID',
  MODIFY upload_file_id VARCHAR(64) NOT NULL COMMENT '上传文件业务ID，供接口和异步任务引用',
  MODIFY body_md TEXT NOT NULL COMMENT '上传文件解析后的 Markdown 正文',
  MODIFY original_file_name VARCHAR(512) NOT NULL COMMENT '原始上传文件名',
  MODIFY title VARCHAR(512) NULL COMMENT '上传时解析或填写的标题',
  MODIFY author_user_id BIGINT NOT NULL COMMENT '上传人用户ID',
  MODIFY ai_pre_review TEXT NOT NULL COMMENT 'AI 预审意见全文',
  MODIFY ai_pre_review_status VARCHAR(24) NULL COMMENT 'AI 预审状态，如 pending、processing、ready、failed',
  MODIFY ai_pre_review_error TEXT NULL COMMENT 'AI 预审失败错误信息',
  MODIFY ai_pre_review_at DATETIME NULL COMMENT 'AI 预审完成时间',
  MODIFY article_id BIGINT NULL COMMENT '转为正式稿件后的 articles.id',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  MODIFY updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间';

ALTER TABLE notifications COMMENT='站内通知表';
ALTER TABLE notifications
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '通知主键ID',
  MODIFY user_id BIGINT NOT NULL COMMENT '接收通知的用户ID',
  MODIFY article_id BIGINT NULL COMMENT '关联稿件ID',
  MODIFY category VARCHAR(48) NOT NULL COMMENT '通知分类',
  MODIFY title VARCHAR(128) NOT NULL COMMENT '通知标题',
  MODIFY message TEXT NOT NULL COMMENT '通知正文',
  MODIFY is_read BOOL NOT NULL DEFAULT FALSE COMMENT '是否已读',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  MODIFY read_at DATETIME NULL COMMENT '阅读时间';

ALTER TABLE user_platform_credentials COMMENT='用户发布平台登录凭证表';
ALTER TABLE user_platform_credentials
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '平台凭证主键ID',
  MODIFY user_id BIGINT NOT NULL COMMENT '所属用户ID',
  MODIFY platform_code VARCHAR(64) NOT NULL COMMENT '发布平台代码',
  MODIFY login_id VARCHAR(128) NOT NULL COMMENT '用户在发布平台的登录账号',
  MODIFY password_encrypted TEXT NOT NULL COMMENT '用户在发布平台的登录密码密文',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  MODIFY updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间';

/* 旧库可能没有 selection_mode；必须先 ADD 再 MODIFY（见 alembic 0008）。 */
SET @db := DATABASE();
SET @sql := (
  SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'publish_tasks' AND COLUMN_NAME = 'selection_mode') > 0,
    'SELECT 1',
    'ALTER TABLE publish_tasks ADD COLUMN selection_mode VARCHAR(32) NOT NULL DEFAULT ''reviewer_locked'' COMMENT ''平台选择模式：reviewer_locked/publisher_select'' AFTER platform_codes_json'
  )
);
PREPARE _patch_publish_tasks_mode FROM @sql;
EXECUTE _patch_publish_tasks_mode;
DEALLOCATE PREPARE _patch_publish_tasks_mode;

ALTER TABLE publish_tasks COMMENT='稿件发布任务表';
ALTER TABLE publish_tasks
  MODIFY id BIGINT NOT NULL AUTO_INCREMENT COMMENT '发布任务主键ID',
  MODIFY article_id BIGINT NOT NULL COMMENT '待发布稿件ID',
  MODIFY reviewer_user_id BIGINT NULL COMMENT '发起发布任务的审核员用户ID',
  MODIFY platform_codes_json TEXT NOT NULL COMMENT '目标发布平台代码 JSON 数组',
  MODIFY selection_mode VARCHAR(32) NOT NULL DEFAULT 'reviewer_locked' COMMENT '平台选择模式：reviewer_locked/publisher_select',
  MODIFY client_request_id VARCHAR(192) NULL COMMENT '客户端请求ID，用于链路追踪和幂等识别',
  MODIFY agent_post_id VARCHAR(192) NULL COMMENT 'SyncCaster Agent 创建的稿件ID',
  MODIFY agent_job_id VARCHAR(192) NULL COMMENT 'SyncCaster Agent 发布任务ID',
  MODIFY trace_source VARCHAR(32) NULL COMMENT '任务来源标识',
  MODIFY task_state VARCHAR(48) NOT NULL COMMENT '发布任务状态',
  MODIFY error_message TEXT NULL COMMENT '发布任务失败错误信息',
  MODIFY result_summary TEXT NULL COMMENT '发布结果摘要',
  MODIFY results_json TEXT NULL COMMENT '发布结果明细 JSON',
  MODIFY bridge_version VARCHAR(64) NULL COMMENT 'SyncCaster Bridge 版本号',
  MODIFY created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  MODIFY updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间';

CREATE TABLE IF NOT EXISTS publish_bundles (
  id BIGINT NOT NULL AUTO_INCREMENT COMMENT '发布套餐主键ID',
  name VARCHAR(128) NOT NULL COMMENT '套餐名称',
  platform_codes_json TEXT NOT NULL COMMENT '套餐平台代码 JSON 数组',
  is_default BOOL NOT NULL DEFAULT FALSE COMMENT '是否默认套餐',
  created_by_user_id BIGINT NULL COMMENT '创建人用户ID',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  UNIQUE KEY uq_publish_bundle_name (name),
  KEY ix_publish_bundle_creator (created_by_user_id),
  CONSTRAINT fk_publish_bundle_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='发布平台套餐配置表';

INSERT IGNORE INTO platforms (code, name_zh, sort_order, enabled) VALUES
  ('wechat', '微信公众号', 10, TRUE),
  ('juejin', '掘金', 20, TRUE),
  ('csdn', 'CSDN', 30, TRUE),
  ('zhihu', '知乎', 40, TRUE),
  ('jianshu', '简书', 50, TRUE),
  ('cnblogs', '博客园', 60, TRUE),
  ('baijiahao', '百家号', 70, TRUE),
  ('bilibili', '哔哩哔哩专栏', 80, TRUE),
  ('oschina', '开源中国', 90, TRUE),
  ('toutiao', '今日头条', 100, TRUE),
  ('medium', 'Medium', 110, TRUE),
  ('51cto', '51CTO', 120, TRUE),
  ('tencent-cloud', '腾讯云开发者社区', 130, TRUE),
  ('aliyun', '阿里云开发者社区', 140, TRUE),
  ('segmentfault', '思否', 150, TRUE),
  ('infoq', 'InfoQ', 160, TRUE),
  ('wangyihao', '网易号', 170, TRUE),
  ('sohu', '搜狐号', 180, TRUE),
  ('weibo', '新浪微博', 190, TRUE),
  ('douyin', '抖音', 200, TRUE),
  ('kuaishou', '快手', 210, TRUE),
  ('xiaohongshu', '小红书', 220, TRUE),
  ('huangye88', '黄页88', 225, TRUE),
  ('company', '公司官网', 230, TRUE);

/*
  默认高级管理员账号：
  - 登录账号：admin
  - 初始密码：Admin@123456
  - 系统当前只有 reviewer/writer 两种业务角色，高级管理员使用 reviewer 权限。
  首次部署后请尽快登录并修改密码，或在生产环境改为更强的初始密码哈希。
*/
INSERT IGNORE INTO users (login_id, password_hash, `role`, display_name) VALUES
  ('admin', '$2b$12$JLv7cQVGcMjdIw9nWiVo3eax2gLyjztsygi2/k3Gg2M.UJiKjHWxW', 'reviewer', '高级管理员');
