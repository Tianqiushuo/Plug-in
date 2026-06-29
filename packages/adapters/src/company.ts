import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';

/**
 * 公司官网适配器（MVP - 通用官网发布）
 * - 支持 Markdown 或 HTML
 * - 通用 contenteditable 编辑器注入
 * - 不执行最终发布，由用户手动完成
 */
export const companyAdapter: PlatformAdapter = {
  id: 'company',
  name: '公司官网',
  kind: 'dom',
  icon: 'company',
  capabilities: {
    domAutomation: true,
    supportsMarkdown: true,
    supportsHtml: true,
    supportsTags: true,
    supportsCategories: true,
    supportsCover: false,
    supportsSchedule: false,
    imageUpload: 'dom',
    rateLimit: { rpm: 30, concurrent: 1 },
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
      categories: post.categories,
      meta: { assets: post.assets || [] },
    };
  },

  async publish() {
    throw new Error('company: use DOM automation');
  },

  dom: {
    matchers: [
      'https://*/*',
    ],
    fillAndPublish: async function (payload) {
      try {
        const title = String((payload as any).title || '').trim();
        const html = String((payload as any).contentHtml || '');
        const markdown = String((payload as any).contentMarkdown || '');

        // 标题
        const titleInput = document.querySelector('input[placeholder*="标题"], input[placeholder*="title"], textarea[placeholder*="标题"], #title, .title') as HTMLInputElement | HTMLTextAreaElement;
        if (titleInput && title) {
          titleInput.focus();
          const isTextarea = titleInput.tagName === 'TEXTAREA';
          const proto = isTextarea ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
          const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (nativeSetter) nativeSetter.call(titleInput, title);
          else titleInput.value = title;
          titleInput.dispatchEvent(new Event('input', { bubbles: true }));
        }

        // 编辑器
        const editor = document.querySelector('[contenteditable="true"], .ProseMirror, .ql-editor, #editor, .editor') as HTMLElement;
        if (editor) {
          editor.focus();
          editor.innerHTML = html || markdown.replace(/\n/g, '<br>');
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
