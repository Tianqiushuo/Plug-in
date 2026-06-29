import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';

/**
 * 快手适配器（MVP - 图文发布）
 * - 富文本编辑器，将 Markdown 转为 HTML 后注入
 * - 不执行最终发布，由用户手动完成
 */
export const kuaishouAdapter: PlatformAdapter = {
  id: 'kuaishou',
  name: '快手',
  kind: 'dom',
  icon: 'kuaishou',
  capabilities: {
    domAutomation: true,
    supportsMarkdown: false,
    supportsHtml: true,
    supportsTags: true,
    supportsCategories: false,
    supportsCover: false,
    supportsSchedule: false,
    imageUpload: 'dom',
    rateLimit: { rpm: 10, concurrent: 1 },
  },

  async ensureAuth() {
    return { type: 'cookie', valid: true };
  },

  async transform(post) {
    const markdown = post.body_md || '';
    const contentHtml = renderMarkdownToHtmlForPaste(markdown, { stripMath: true });
    return {
      title: post.title,
      contentMarkdown: markdown,
      contentHtml,
      tags: post.tags,
      meta: { assets: post.assets || [] },
    };
  },

  async publish() {
    throw new Error('kuaishou: use DOM automation');
  },

  dom: {
    matchers: [
      'https://cp.kuaishou.com/article/publish/video*',
      'https://cp.kuaishou.com/*',
    ],
    fillAndPublish: async function (payload) {
      try {
        const title = String((payload as any).title || '').trim();
        const html = String((payload as any).contentHtml || '');

        // 标题
        const titleInput = document.querySelector('input[placeholder*="标题"], textarea[placeholder*="标题"]') as HTMLInputElement | HTMLTextAreaElement;
        if (titleInput && title) {
          titleInput.focus();
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement?.prototype || window.HTMLTextAreaElement.prototype, 'value')?.set;
          if (nativeSetter) nativeSetter.call(titleInput, title);
          else titleInput.value = title;
          titleInput.dispatchEvent(new Event('input', { bubbles: true }));
        }

        // 内容编辑器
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
