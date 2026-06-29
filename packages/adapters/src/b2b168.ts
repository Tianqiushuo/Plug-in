import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';
import { genericFillAndPublish } from './generic-dom-fill';

/**
 * 八方资源网适配器（B2B 平台）
 */
export const b2b168Adapter: PlatformAdapter = {
  id: 'b2b168',
  name: '八方资源网',
  kind: 'dom',
  icon: 'b2b168',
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
  async ensureAuth() { return { type: 'cookie', valid: true }; },
  async transform(post) {
    const markdown = post.body_md || '';
    const contentHtml = renderMarkdownToHtmlForPaste(markdown);
    return { title: post.title, contentMarkdown: markdown, contentHtml, tags: post.tags, summary: post.summary, meta: { assets: post.assets || [] } };
  },
  async publish() { throw new Error('b2b168: use DOM automation'); },
  dom: {
    matchers: ['https://m.b2b168.com/*', 'https://b.b2b168.net/*'],
    fillAndPublish: genericFillAndPublish,
  },
};
