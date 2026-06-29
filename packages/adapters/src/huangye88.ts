import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';
import { genericFillAndPublish } from './generic-dom-fill';

/**
 * 黄页88适配器（B2B 信息发布平台）
 *
 * 平台特点：
 * - 入口：https://www.88huangye.com/huangyemember/
 * - 编辑器：富文本编辑器（具体类型待定，保守处理）
 * - 不支持：Markdown 识别
 *
 * 发布策略：
 * - 将 Markdown 转为 HTML 后注入编辑器
 * - 不执行最终发布操作，由用户手动完成
 */
export const huangye88Adapter: PlatformAdapter = {
  id: 'huangye88',
  name: '黄页88',
  kind: 'dom',
  icon: 'huangye88',
  capabilities: {
    domAutomation: true,
    supportsMarkdown: false,
    supportsHtml: true,
    supportsTags: true,
    supportsCategories: false,
    supportsCover: false,
    supportsSchedule: false,
    imageUpload: 'dom',
    rateLimit: { rpm: 20, concurrent: 1 },
  },

  async ensureAuth() {
    return { type: 'cookie', valid: true };
  },

  async transform(post) {
    const markdown = post.body_md || '';
    const contentHtml = renderMarkdownToHtmlForPaste(markdown);
    return {
      title: post.title,
      contentMarkdown: markdown,
      contentHtml,
      tags: post.tags,
      summary: post.summary,
      meta: { assets: post.assets || [] },
    };
  },

  async publish() {
    throw new Error('huangye88: use DOM automation');
  },

  dom: {
    matchers: [
      'https://www.88huangye.com/huangyemember*',
      'https://www.88huangye.com/*',
    ],
    fillAndPublish: genericFillAndPublish,
  },
};
