/**
 * Agent SSE 客户端：扩展端通过 SSE 长连接与 mod_pl-api 通信。
 *
 * 架构：
 *   前端 → mod_pl-api (/api/agent/rpc) → SSE → 扩展端 → Agent Bridge (本地)
 *
 * 连接流程：
 * 1. 扩展端启动时建立 SSE 连接到后端 /api/agent/sse
 * 2. 接收后端的 RPC 命令（event: command）
 * 3. 通过本地 Agent Bridge 执行命令
 * 4. 通过 /api/agent/callback 上报结果
 */

import { Logger } from '@synccaster/utils';
import type { AgentRpcAction, AgentRpcRequest, AgentRpcResponse } from '@synccaster/agent-protocol';
import { handleAgentRpcRequest } from './agent-rpc';
import { getApiBase, getJwtToken } from './moderation-api';

const logger = new Logger('agent-sse-client');

// SSE 连接状态
let sseConnection: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isConnecting = false;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_DELAY_MS = 3000;

/**
 * 建立 SSE 连接到后端
 */
export async function connectAgentSse(): Promise<void> {
  if (isConnecting || sseConnection) return;
  isConnecting = true;

  try {
    const apiBase = await getApiBase();
    const token = await getJwtToken();

    if (!token) {
      logger.warn('connect', 'No JWT token available, skipping SSE connection');
      isConnecting = false;
      return;
    }

    const sseUrl = `${apiBase.replace(/\/+$/, '')}/api/agent/sse`;
    logger.info('connect', `Connecting to SSE: ${sseUrl}`);

    // EventSource 不支持自定义 Header，通过 URL 参数传递 token
    // 但这样不安全，所以改用 fetch + ReadableStream 实现 SSE
    await connectViaFetch(sseUrl, token);
  } catch (error) {
    logger.error('connect', 'SSE connection failed', { error: error instanceof Error ? error.message : String(error) });
    scheduleReconnect();
  } finally {
    isConnecting = false;
  }
}

/**
 * 使用 fetch + ReadableStream 实现 SSE 连接（支持自定义 Header）
 */
async function connectViaFetch(url: string, token: string): Promise<void> {
  const res = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'text/event-stream',
    },
  });

  if (!res.ok) {
    throw new Error(`SSE connection failed: HTTP ${res.status}`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Response body is not readable');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  // SSE 解析状态
  let currentEvent = '';
  let currentData = '';

  logger.info('connect', 'SSE connection established');
  reconnectAttempts = 0; // 重置重连计数

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // 按行分割，处理每一行
      const lines = buffer.split('\n');
      // 保留最后一行（可能是不完整的行）到 buffer 中
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();

        // 空行表示一个事件结束
        if (trimmed === '') {
          if (currentEvent && currentData) {
            await handleSseEvent(currentEvent, currentData);
          }
          // 重置状态，准备接收下一个事件
          currentEvent = '';
          currentData = '';
          continue;
        }

        // 跳过注释行
        if (trimmed.startsWith(':')) continue;

        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.slice(6).trim();
        } else if (trimmed.startsWith('data:')) {
          // 拼接数据（支持多行 data）
          currentData += trimmed.slice(5).trim();
        }
      }
    }

    // 处理缓冲区内可能残留的最后一个事件
    if (currentEvent && currentData) {
      await handleSseEvent(currentEvent, currentData);
    }
  } finally {
    reader.releaseLock();
    logger.warn('connect', 'SSE connection closed');
    scheduleReconnect();
  }
}

/**
 * 处理 SSE 事件
 */
async function handleSseEvent(eventType: string, data: string): Promise<void> {
  try {
    if (eventType === 'connected') {
      logger.info('event', 'SSE connected', { data });
      return;
    }

    if (eventType === 'command') {
      const command = JSON.parse(data) as any;
      const reqId = command.reqId;

      logger.info('event', 'Received command', { action: command.action, reqId });

      // 异步处理，不阻塞 SSE 接收循环
      // 这样可以防止单个命令处理过慢导致后续命令积压
      handleAgentRpcRequest(command)
        .then((response) => {
          logger.info('rpc', 'RPC handled successfully', { reqId, ok: response.ok });
          return reportCallback(reqId, response);
        })
        .then(() => {
          logger.info('rpc', 'Callback reported', { reqId });
        })
        .catch((err) => {
          logger.error('rpc', 'RPC handling failed', { reqId, error: err instanceof Error ? err.message : String(err) });
          // 即使处理失败，也尝试上报错误给后端，避免后端超时
          reportCallback(reqId, { ok: false, error: { code: 'internal_error', message: String(err) } });
        });

      return;
    }

    logger.warn('event', 'Unknown SSE event', { eventType });
  } catch (error) {
    logger.error('event', 'Failed to handle SSE event', {
      eventType,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 上报 RPC 执行结果到后端
 */
async function reportCallback(reqId: string, response: AgentRpcResponse): Promise<void> {
  try {
    const apiBase = await getApiBase();
    const token = await getJwtToken();

    if (!token) return;

    const url = `${apiBase.replace(/\/+$/, '')}/api/agent/callback`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        reqId,
        ok: response.ok,
        data: response.ok ? response.data : null,
        error: response.ok ? null : response.error,
      }),
    });

    if (!res.ok) {
      logger.error('callback', `Callback failed: HTTP ${res.status}`);
    }
  } catch (error) {
    logger.error('callback', 'Callback request failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 断开 SSE 连接
 */
export function disconnectAgentSse(): void {
  if (sseConnection) {
    sseConnection.close();
    sseConnection = null;
    logger.info('disconnect', 'SSE connection closed');
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

/**
 * 安排重连
 */
function scheduleReconnect(): void {
  if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    logger.error('reconnect', 'Max reconnect attempts reached, giving up');
    return;
  }

  if (reconnectTimer) return;

  reconnectAttempts++;
  const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts, 5); // 指数退避，最大 5 倍
  logger.info('reconnect', `Scheduling reconnect in ${delay}ms (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectAgentSse();
  }, delay);
}

/**
 * 监听 token 变化，重新连接
 */
export function initAgentSseClient(): void {
  // 监听存储变化（token 更新时重连）
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.moderation_jwt_token) {
      const newToken = changes.moderation_jwt_token.newValue;
      if (newToken) {
        logger.info('storage-change', 'Token updated, reconnecting SSE');
        disconnectAgentSse();
        void connectAgentSse();
      } else {
        logger.info('storage-change', 'Token removed, disconnecting SSE');
        disconnectAgentSse();
      }
    }
  });

  // 初始连接
  void connectAgentSse();
}
