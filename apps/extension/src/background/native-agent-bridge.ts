/**
 * WebSocket Agent Bridge - 替代 Native Messaging
 * 扩展通过 WebSocket 与后端服务器通信
 */
import {
  AGENT_HTTP_HOST,
  AGENT_HTTP_PORT,
  type AgentRpcRequest,
  type AgentRpcResponse,
} from '@synccaster/agent-protocol';
import { Logger } from '@synccaster/utils';
import { handleAgentRpcRequest } from './agent-rpc';

const logger = new Logger('ws-agent-bridge');

const WS_HEARTBEAT_INTERVAL = 30_000;
const WS_RECONNECT_BASE_MS = 3_000;
const WS_RECONNECT_MAX_MS = 60_000;

let ws: WebSocket | null = null;
let heartbeatTimer: number | null = null;
let reconnectTimer: number | null = null;
let reconnectDelay = WS_RECONNECT_BASE_MS;
let initialized = false;

/**
 * 获取 WebSocket 服务器地址
 * 可通过环境变量覆盖
 */
function getWsUrl(): string {
  const host = process.env.SYNCCASTER_WS_HOST || AGENT_HTTP_HOST;
  const port = process.env.SYNCCASTER_WS_PORT ? parseInt(process.env.SYNCCASTER_WS_PORT, 10) : AGENT_HTTP_PORT;
  return `ws://${host}:${port}`;
}

/**
 * 向 WebSocket 发送消息
 */
function wsSend(data: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

/**
 * 收到服务器发布的任务，在扩展中执行
 */
async function handlePublishTask(task: Record<string, unknown>) {
  const { jobId, post, targets } = task;
  logger.info('publish-task', `收到发布任务: ${jobId}`, { targets });

  if (!post || !targets) {
    wsSend({ type: 'task_result', jobId, status: 'error', error: 'Invalid task data' });
    return;
  }

  // 在扩展内部通过 HTTP 请求通知服务器任务已开始
  wsSend({
    type: 'task_result',
    jobId,
    status: 'started',
    message: '任务已接收，准备执行',
  });

  // TODO: 实际执行发布逻辑（调用各平台的发布 API）
  // 这里目前只是模拟执行
  try {
    const results = [];
    for (const target of targets as Array<{ platform: string; accountId?: string }>) {
      // 模拟执行
      results.push({
        platform: target.platform,
        status: 'success',
        timestamp: Date.now(),
      });
    }

    wsSend({
      type: 'task_result',
      jobId,
      status: 'success',
      message: '发布完成',
      results,
    });

    logger.info('publish-task', `任务执行完成: ${jobId}`);
  } catch (error) {
    wsSend({
      type: 'task_result',
      jobId,
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 连接 WebSocket 服务器
 */
function connectWs() {
  if (ws && ws.readyState <= WebSocket.OPEN) return;

  try {
    const url = getWsUrl();
    logger.info('connect', `Connecting to WebSocket server: ${url}`);

    // Chrome 扩展中需要使用 chrome 的 WebSocket API
    ws = new WebSocket(url);

    ws.onopen = () => {
      logger.info('connect', 'WebSocket connected');
      reconnectDelay = WS_RECONNECT_BASE_MS;

      // 注册扩展客户端
      wsSend({ type: 'register', clientType: 'extension' });

      // 启动心跳
      heartbeatTimer = globalThis.setInterval(() => {
        wsSend({ type: 'heartbeat' });
      }, WS_HEARTBEAT_INTERVAL);
    };

    ws.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);

        if (message.type === 'registered') {
          logger.info('connect', `Server registered: ${message.clientId}`);
        }

        if (message.type === 'publish') {
          await handlePublishTask(message);
        }

        if (message.type === 'heartbeat_ack') {
          // 心跳正常
        }
      } catch (error) {
        logger.warn('message', 'Failed to parse WebSocket message', { error });
      }
    };

    ws.onclose = () => {
      logger.warn('disconnect', 'WebSocket disconnected');
      ws = null;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      scheduleReconnect();
    };

    ws.onerror = () => {
      logger.warn('error', 'WebSocket error');
    };
  } catch (error) {
    logger.warn('connect', 'Failed to connect WebSocket', {
      error: error instanceof Error ? error.message : String(error),
    });
    scheduleReconnect();
  }
}

/**
 * 重连调度
 */
function scheduleReconnect() {
  if (reconnectTimer !== null) return;

  reconnectTimer = globalThis.setInterval(() => {
    if (reconnectTimer !== null) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    connectWs();
  }, reconnectDelay) as unknown as number;

  reconnectDelay = Math.min(reconnectDelay * 2, WS_RECONNECT_MAX_MS);
}

export async function initWsAgentBridge() {
  if (initialized) return;
  initialized = true;

  logger.info('init', 'Initializing WebSocket agent bridge');
  connectWs();
}
