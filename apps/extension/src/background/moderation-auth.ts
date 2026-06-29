/**
 * mod_pl-api 认证模块
 * 调用后端已有的 /api/auth/login 获取 JWT token
 */

import { setJwtToken } from './moderation-api';

export interface LoginResult {
  ok: boolean;
  accessToken?: string;
  user?: {
    id: number;
    loginId: string;
    role: string;
    displayName: string | null;
  };
  error?: string;
}

export async function login(
  apiBase: string,
  loginId: string,
  password: string,
): Promise<LoginResult> {
  try {
    const url = `${apiBase.replace(/\/+$/, '')}/api/auth/login`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login_id: loginId, password }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        ok: false,
        error: res.status === 401 ? '账号或密码错误' : `HTTP ${res.status}: ${body.slice(0, 200)}`,
      };
    }

    const data = await res.json();
    const token = data.accessToken;
    const user = data.user;

    // 保存 token 到 chrome.storage
    await setJwtToken(token);

    return {
      ok: true,
      accessToken: token,
      user: user ? {
        id: user.id,
        loginId: user.loginId,
        role: user.role,
        displayName: user.displayName,
      } : undefined,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * 验证当前 token 是否有效
 */
export async function verifyToken(apiBase: string, token: string): Promise<boolean> {
  try {
    const url = `${apiBase.replace(/\/+$/, '')}/api/auth/me`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
