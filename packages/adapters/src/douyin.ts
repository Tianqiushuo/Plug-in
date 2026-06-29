import type { PlatformAdapter } from './base';
import { renderMarkdownToHtmlForPaste } from '@synccaster/core';

/**
 * 抖音适配器（MVP - 图文发布）
 * - 富文本编辑器，将 Markdown 转为 HTML 后注入
 * - 不执行最终发布，由用户手动完成
 */
export const douyinAdapter: PlatformAdapter = {
  id: 'douyin',
  name: '抖音',
  kind: 'dom',
  icon: 'douyin',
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
    throw new Error('douyin: use DOM automation');
  },

  dom: {
    matchers: [
      'https://creator.douyin.com/creator-micro/content/publish*',
      'https://creator.douyin.com/*',
    ],
    fillAndPublish: async function (payload) {
      try {
        const html = String((payload as any).contentHtml || '');

        // 内容描述
        const editor = document.querySelector('[contenteditable="true"], .public-DraftEditor-content, textarea[placeholder*="描述"], textarea[placeholder*="输入"]') as HTMLElement | HTMLTextAreaElement;
        if (editor && html) {
          editor.focus();
          if (editor.tagName === 'TEXTAREA') {
            const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
            if (nativeSetter) nativeSetter.call(editor, html.replace(/<[^>]+>/g, ''));
            else (editor as HTMLTextAreaElement).value = html.replace(/<[^>]+>/g, '');
          } else {
            (editor as HTMLElement).innerHTML = html;
          }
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
