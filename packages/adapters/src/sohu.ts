import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';

/**
 * 搜狐号适配器（MVP）
 * - 富文本编辑器，将 Markdown 转为 HTML 后注入
 * - 不执行最终发布，由用户手动完成
 */
export const sohuAdapter: PlatformAdapter = {
  id: 'sohu',
  name: '搜狐号',
  kind: 'dom',
  icon: 'sohu',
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
      meta: { assets: post.assets || [] },
    };
  },

  async publish() {
    throw new Error('sohu: use DOM automation');
  },

  dom: {
    matchers: [
      'https://mp.sohu.com/mpfe/v3/main/news/addarticle*',
      'https://mp.sohu.com/*',
    ],
    fillAndPublish: async function (payload) {
      try {
        const title = String((payload as any).title || '').trim();
        const html = String((payload as any).contentHtml || '');

        // 标题输入
        const titleInput = document.querySelector('input[placeholder*="标题"], input[placeholder*="请输入标题"]') as HTMLInputElement;
        if (titleInput && title) {
          titleInput.focus();
          titleInput.value = title;
          titleInput.dispatchEvent(new Event('input', { bubbles: true }));
        }

        // 编辑器
        const editor = document.querySelector('[contenteditable="true"]') as HTMLElement;
        if (editor && html) {
          editor.focus();
          editor.innerHTML = html;
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        }

        return { editUrl: window.location.href, url: window.location.href } as any;
      } catch (error: any) {
        return {
          url: window.location.href,
          __synccasterError: { message: error?.message || String(error) },
        } as any;
      }
    },
  },
};
