/**
 * Human-like DOM fillAndPublish for B2B / generic publishing platforms.
 *
 * 此函数完全自包含（无任何 module import），因为它会被 chrome.scripting.executeScript
 * 序列化为字符串后注入到页面 MAIN world 执行。任何外部引用在运行时都是 undefined。
 *
 * 反检测特性：
 *  - 每一步使用随机延迟（无固定时序）
 *  - 标题通过 KeyboardEvent 逐字模拟输入（不用 nativeSetter 绕过）
 *  - contenteditable 使用 execCommand('insertHTML') 分块插入（非一次性 innerHTML）
 *  - 编辑器检测顺序随机打乱
 *  - 完整事件链：focus → mousedown → click → keydown → keypress → input → keyup → change
 */

export async function genericFillAndPublish(payload: unknown): Promise<unknown> {
  try {
    const data = payload as Record<string, unknown>;
    const title = String(data?.title ?? '').trim();
    const html = String(data?.contentHtml ?? '');

    // 随机延迟（min ~ max，含端点）
    const delay = (min: number, max: number): Promise<void> =>
      new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min + 1)) + min));

    // 模拟人类键盘逐字输入（适用于标题等短文本）
    async function typeInto(
      el: HTMLInputElement | HTMLTextAreaElement,
      text: string
    ): Promise<void> {
      el.focus();
      await delay(200, 500);

      // 清空并模拟用户点击输入框
      el.value = '';
      el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await delay(100, 300);

      // 逐字输入，每字间隔随机
      for (let i = 0; i < text.length; i++) {
        const char = text[i];
        // 空格/标点较快，中文字符稍慢，英文字母最快
        const baseDelay =
          char === ' ' ? 25 : char.charCodeAt(0) > 127 ? 40 : 20;
        await delay(baseDelay, baseDelay + Math.floor(Math.random() * 40));

        el.dispatchEvent(
          new KeyboardEvent('keydown', { key: char, bubbles: true, cancelable: true })
        );
        el.value += char;
        el.dispatchEvent(new KeyboardEvent('keypress', { key: char, bubbles: true }));
        el.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'insertText', data: char })
        );
        el.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true }));
      }

      await delay(100, 300);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // ==================== 1) 填充标题 ====================
    if (title) {
      // 初始"阅读页面"停顿
      await delay(800, 2500);

      const titleEl = (
        document.querySelector(
          'input[placeholder*="标题"], input[placeholder*="title"], input[name*="title"], input[id*="title"]'
        ) ??
        document.querySelector(
          'textarea[placeholder*="标题"], textarea[placeholder*="title"], textarea[name*="title"]'
        ) ??
        document.querySelector('input[type="text"]')
      ) as HTMLInputElement | HTMLTextAreaElement | null;

      if (titleEl) {
        await typeInto(titleEl, title);
      }
    }

    // 标题与正文之间的"思考"停顿
    await delay(600, 1800);

    // ==================== 2) 填充正文 ====================
    let filled = false;
    const win = window as unknown as Record<string, unknown>;

    // --- 各编辑器尝试 ---
    const tryUEditor = (): boolean => {
      const ue = win.UE as Record<string, unknown> | undefined;
      if (!ue) return false;
      const getEditor = ue.getEditor as ((id: string) => unknown) | undefined;
      if (typeof getEditor === 'function') {
        const editor = getEditor('ueditor') || getEditor('editor');
        const e = editor as Record<string, unknown> | undefined;
        if (e && typeof e.setContent === 'function') { e.setContent(html); return true; }
      }
      const instants = ue.instants as Record<string, unknown> | undefined;
      if (instants) {
        for (const key of Object.keys(instants)) {
          const inst = instants[key] as Record<string, unknown> | undefined;
          if (inst && typeof inst.setContent === 'function') { inst.setContent(html); return true; }
        }
      }
      return false;
    };

    const tryTinyMCE = (): boolean => {
      const tmce = win.tinyMCE as Record<string, unknown> | undefined;
      if (!tmce) return false;
      const editor = tmce.activeEditor as Record<string, unknown> | undefined;
      if (editor && typeof editor.setContent === 'function') { editor.setContent(html); return true; }
      return false;
    };

    const tryCKEditor = (): boolean => {
      const cke = win.CKEDITOR as Record<string, unknown> | undefined;
      if (!cke) return false;
      const instances = cke.instances as Record<string, unknown> | undefined;
      if (instances) {
        for (const name of Object.keys(instances)) {
          const editor = instances[name] as Record<string, unknown> | undefined;
          if (editor && typeof editor.setData === 'function') { editor.setData(html); return true; }
        }
      }
      return false;
    };

    const tryContentEditable = async (): Promise<boolean> => {
      const candidates = Array.from(
        document.querySelectorAll('[contenteditable="true"]')
      ) as HTMLElement[];
      const visible = candidates.filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 200 && r.height > 100;
      });
      visible.sort(
        (a, b) =>
          b.getBoundingClientRect().width * b.getBoundingClientRect().height -
          a.getBoundingClientRect().width * a.getBoundingClientRect().height
      );
      if (visible.length === 0) return false;

      const editor = visible[0];
      editor.focus();
      await delay(100, 300);

      // 光标定位到末尾（模拟真实用户）
      try {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch { /* ignore */ }

      // 分块插入：将 HTML 按子元素拆成 3~4 批，逐批 execCommand('insertHTML')
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = html;
      const children = Array.from(tempDiv.children);

      if (children.length > 2) {
        const numChunks = 3 + Math.floor(Math.random() * 2);
        const chunkSize = Math.max(1, Math.ceil(children.length / numChunks));
        for (let i = 0; i < children.length; i += chunkSize) {
          const chunk = children
            .slice(i, i + chunkSize)
            .map(c => (c as HTMLElement).outerHTML)
            .join('');
          document.execCommand('insertHTML', false, chunk);
          editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
          if (i + chunkSize < children.length) {
            await delay(80, 300);
          }
        }
      } else {
        // 内容较短：一次插入
        document.execCommand('insertHTML', false, html);
        editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }
      return true;
    };

    const tryIframe = (): boolean => {
      const iframes = Array.from(
        document.querySelectorAll('iframe')
      ) as HTMLIFrameElement[];
      for (const iframe of iframes) {
        try {
          const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
          if (doc?.body) { doc.body.innerHTML = html; return true; }
        } catch { /* cross-origin, skip */ }
      }
      return false;
    };

    // 收集可用编辑器并随机打乱尝试顺序
    const attempts: Array<{ name: string; fn: (() => boolean) | (() => Promise<boolean>); isAsync: boolean }> = [];

    if (win.UE) attempts.push({ name: 'UEditor', fn: tryUEditor, isAsync: false });
    if (win.tinyMCE) attempts.push({ name: 'TinyMCE', fn: tryTinyMCE, isAsync: false });
    if (win.CKEDITOR) attempts.push({ name: 'CKEditor', fn: tryCKEditor, isAsync: false });
    attempts.push({ name: 'contenteditable', fn: tryContentEditable, isAsync: true });
    attempts.push({ name: 'iframe', fn: tryIframe, isAsync: false });

    // Fisher-Yates shuffle
    for (let i = attempts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [attempts[i], attempts[j]] = [attempts[j], attempts[i]];
    }

    // 逐个尝试，每次间隔随机
    for (const attempt of attempts) {
      await delay(200, 600);
      try {
        const ok = attempt.isAsync
          ? await (attempt.fn as () => Promise<boolean>)()
          : (attempt.fn as () => boolean)();
        if (ok) { filled = true; break; }
      } catch { /* continue */ }
    }

    // 填充失败提示
    if (!filled) {
      const toast = document.createElement('div');
      toast.style.cssText =
        'position:fixed;top:20px;left:50%;transform:translateX(-50%);' +
        'background:#f97316;color:#fff;padding:12px 24px;border-radius:8px;' +
        'z-index:999999;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.3);';
      toast.textContent = '正文自动填充失败，请手动复制粘贴';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 6500);
    }

    return { editUrl: window.location.href, url: window.location.href };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error ?? '');
    return {
      url: window.location.href,
      __synccasterError: { message: msg },
    };
  }
}
