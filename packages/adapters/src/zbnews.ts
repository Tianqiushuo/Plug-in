import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';
import { genericFillAndPublish } from './generic-dom-fill';

export const zbnewsAdapter: PlatformAdapter = {
  id: 'zbnews', name: '淄博新闻网', kind: 'dom', icon: 'zbnews',
  capabilities: { domAutomation: true, supportsMarkdown: false, supportsHtml: true, supportsTags: true, supportsCategories: false, supportsCover: false, supportsSchedule: false, imageUpload: 'dom', rateLimit: { rpm: 20, concurrent: 1 } },
  async ensureAuth() { return { type: 'cookie', valid: true }; },
  async transform(post) { const md = post.body_md || ''; return { title: post.title, contentMarkdown: md, contentHtml: renderMarkdownToHtmlForPaste(md), tags: post.tags, summary: post.summary, meta: { assets: post.assets || [] } }; },
  async publish() { throw new Error('zbnews: use DOM automation'); },
  dom: { matchers: ['https://www.zbnews.net/*'], fillAndPublish: genericFillAndPublish },
};
