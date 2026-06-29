import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';
import { genericFillAndPublish } from './generic-dom-fill';

export const chinappAdapter: PlatformAdapter = {
  id: 'chinapp', name: '品牌网', kind: 'dom', icon: 'chinapp',
  capabilities: { domAutomation: true, supportsMarkdown: false, supportsHtml: true, supportsTags: true, supportsCategories: false, supportsCover: false, supportsSchedule: false, imageUpload: 'dom', rateLimit: { rpm: 20, concurrent: 1 } },
  async ensureAuth() { return { type: 'cookie', valid: true }; },
  async transform(post) { const md = post.body_md || ''; return { title: post.title, contentMarkdown: md, contentHtml: renderMarkdownToHtmlForPaste(md), tags: post.tags, summary: post.summary, meta: { assets: post.assets || [] } }; },
  async publish() { throw new Error('chinapp: use DOM automation'); },
  dom: { matchers: ['https://user.chinapp.com/*', 'https://www.chinapp.com/*'], fillAndPublish: genericFillAndPublish },
};
