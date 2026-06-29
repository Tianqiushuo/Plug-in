/**
 * 扩展端与管理后端 (mod_pl-api) 交互的 API 客户端
 * 用于获取已通过审核的文章列表（含精品标记）
 */

import envConfig from '../config/environments.json';

const STORAGE_KEY_API_BASE = 'moderation_api_base';
const STORAGE_KEY_JWT = 'moderation_jwt_token';
const STORAGE_KEY_ENV = 'moderation_env_selected';
const DEFAULT_ENV_KEY = 'prod';

export interface ModerationArticle {
  id: number;
  title: string;
  original_file_name: string;
  status: 'pending' | 'approved' | 'rejected';
  is_featured: boolean;
  author: string;
  date: string;
  time: string;
  created_at: string;
  updated_at: string;
  ai_pre_review_status: string | null;
  ai_pre_review_error: string | null;
  reject_reason: string | null;
}

interface ModerationArticleListResponse {
  items: ModerationArticle[];
  total: number;
  page: number;
  page_size: number;
}

async function getConfig(): Promise<{ apiBase: string; token: string }> {
  const result = await chrome.storage.local.get([STORAGE_KEY_API_BASE, STORAGE_KEY_JWT, STORAGE_KEY_ENV]);
  const envKey = (result[STORAGE_KEY_ENV] as string | undefined) || DEFAULT_ENV_KEY;
  const envApiBase = (envConfig.environments as Record<string, { apiBase: string }>)[envKey]?.apiBase;
  return {
    apiBase: (result[STORAGE_KEY_API_BASE] as string | undefined) || envApiBase || 'http://localhost:8000',
    token: (result[STORAGE_KEY_JWT] as string | undefined) || '',
  };
}

/**
 * 从后端获取已通过审核的文章列表（支持精品筛选）
 */
export async function fetchApprovedArticles(params?: { isFeatured?: boolean; page?: number; pageSize?: number }): Promise<ModerationArticle[]> {
  const { apiBase, token } = await getConfig();
  if (!token) {
    console.warn('[moderation-api] No token available');
    return [];
  }

  const sp = new URLSearchParams();
  sp.set('status', 'approved');
  if (params?.isFeatured !== undefined) sp.set('is_featured', String(params.isFeatured));
  sp.set('page', String(params?.page ?? 1));
  sp.set('page_size', String(params?.pageSize ?? 100));

  const url = `${apiBase.replace(/\/+$/, '')}/api/articles?${sp.toString()}`;
  try {
    const res = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      console.error('[moderation-api] Failed to fetch articles:', res.status);
      return [];
    }
    const data = (await res.json()) as ModerationArticleListResponse;
    return data.items || [];
  } catch (e) {
    console.error('[moderation-api] Fetch articles error:', e);
    return [];
  }
}

/**
 * Fetch full details of a specific article (including content/body_md)
 */
export async function fetchArticleDetail(id: number): Promise<{ id: number; title: string; content: string }> {
  const { apiBase, token } = await getConfig();
  if (!token) throw new Error('No token available');

  const url = `${apiBase.replace(/\/+$/, '')}/api/articles/${id}`;
  const res = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch article ${id}: ${res.status}`);
  }

  const data = await res.json();
  // Backend returns 'content' which maps to body_md
  return {
    id: data.id,
    title: data.title,
    content: data.content,
  };
}
