/**
 * 统一配置加载器（前端 Vite 版）
 * 类似 Spring Boot 的配置机制：
 *   1. 加载 application.yaml（公共基础配置）
 *   2. 根据 APP_ENV 环境变量加载 application-{env}.yaml
 *   3. 环境变量覆盖 YAML 中的 ${VAR} 占位符
 *   4. 深度合并，环境配置优先
 *
 * 环境激活方式：
 *   - APP_ENV=dev    # 开发（默认）
 *   - APP_ENV=test   # 测试
 *   - APP_ENV=prod   # 生产
 *
 * 在 vite.config.ts 中使用：
 *   import { loadViteConfig } from './src/config/loader'
 *   const cfg = loadViteConfig()
 */

import * as fs from 'fs'
import * as path from 'path'

// ============================================================
// 简易 YAML 解析器（仅支持本项目的两层级键值结构，无需外部依赖）
// ============================================================

function parseYaml(content: string): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  const lines = content.split('\n')
  let currentTopKey = ''
  let currentObj: Record<string, unknown> = {}

  for (const rawLine of lines) {
    // 去掉行尾注释（# 开头且不在引号内）
    let line = rawLine
    const commentIdx = line.indexOf('#')
    if (commentIdx > 0 && !line.includes('"', 0, commentIdx)) {
      line = line.slice(0, commentIdx)
    }
    const trimmed = line.trim()
    if (!trimmed) continue

    // 计算缩进
    const indent = line.search(/\S/)

    const colonIdx = trimmed.indexOf(':')
    if (colonIdx === -1) continue

    const key = trimmed.slice(0, colonIdx).trim()
    const valuePart = trimmed.slice(colonIdx + 1).trim()

    if (indent === 0) {
      // 顶层 key
      if (currentTopKey) {
        if (Object.keys(currentObj).length > 0) {
          result[currentTopKey] = { ...currentObj }
        } else if (!(currentTopKey in result)) {
          result[currentTopKey] = {}
        }
      }
      currentTopKey = key
      currentObj = {}
      if (valuePart) {
        // 顶层 key 直接有值
        result[currentTopKey] = parseValue(valuePart)
        currentObj = {}
        currentTopKey = ''
      }
    } else if (indent > 0 && currentTopKey) {
      // 子级 key
      if (valuePart) {
        currentObj[key] = parseValue(valuePart)
      }
    }
  }

  // 保存最后一个顶层 key
  if (currentTopKey) {
    if (Object.keys(currentObj).length > 0) {
      result[currentTopKey] = { ...currentObj }
    } else if (!(currentTopKey in result)) {
      result[currentTopKey] = {}
    }
  }

  return result
}

function parseValue(raw: string): unknown {
  // 去除引号
  const str = raw.replace(/^["']|["']$/g, '')
  // 布尔值
  if (str === 'true') return true
  if (str === 'false') return false
  // 数字
  if (/^\d+$/.test(str)) return parseInt(str, 10)
  // 字符串
  return str
}

// ============================================================
// 工具函数
// ============================================================

const CONFIG_DIR = path.resolve(__dirname, '../../config')

function getActiveEnv(): string {
  return process.env.APP_ENV || process.env.ENV || 'dev'
}

function loadYamlFile(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) {
    console.warn(`[config] 配置文件不存在: ${filePath}`)
    return {}
  }
  const content = fs.readFileSync(filePath, 'utf-8')
  return parseYaml(content)
}

function resolveEnvVars(value: string): string {
  const pattern = /\$\{([^}:]+)(?::([^}]*))?\}/g
  return value.replace(pattern, (_match, varName, defaultVal) => {
    const envVal = process.env[varName]
    if (envVal !== undefined) return envVal
    if (defaultVal !== undefined) return defaultVal
    return _match
  })
}

function deepMerge(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const result = { ...base }
  for (const [key, val] of Object.entries(override)) {
    if (
      key in result &&
      typeof result[key] === 'object' &&
      result[key] !== null &&
      typeof val === 'object' &&
      val !== null &&
      !Array.isArray(result[key]) &&
      !Array.isArray(val)
    ) {
      result[key] = deepMerge(
        result[key] as Record<string, unknown>,
        val as Record<string, unknown>
      )
    } else {
      result[key] = val
    }
  }
  return result
}

function resolveAllEnvVars(
  cfg: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(cfg)) {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      result[key] = resolveAllEnvVars(val as Record<string, unknown>)
    } else if (typeof val === 'string') {
      result[key] = resolveEnvVars(val)
    } else {
      result[key] = val
    }
  }
  return result
}

// ============================================================
// 配置接口
// ============================================================

export interface FrontendConfig {
  app: { name: string; debug: boolean }
  server: { host: string; port: number }
  api: { base: string }
  synccaster: { agent_base: string; agent_fallback: string }
  proxy: { api_target: string; agent_target: string }
  agent: {
    native_host_name: string
    http_host: string
    http_port: number
    rpc_timeout_ms: number
  }
}

// ============================================================
// 配置加载
// ============================================================

export function loadConfig(): FrontendConfig {
  const activeEnv = getActiveEnv()

  const baseCfg = loadYamlFile(path.join(CONFIG_DIR, 'application.yaml'))
  const envCfg = loadYamlFile(
    path.join(CONFIG_DIR, `application-${activeEnv}.yaml`)
  )

  const merged = deepMerge(baseCfg, envCfg)
  const resolved = resolveAllEnvVars(merged) as FrontendConfig

  console.log(
    `[config] 环境: ${activeEnv} | 基础: application.yaml | 覆盖: application-${activeEnv}.yaml`
  )

  return resolved
}

// ============================================================
// Vite 配置适配
// ============================================================

import type { ProxyOptions } from 'vite'

export interface ViteAdaptation {
  server: { host: string; port: number }
  proxy: Record<string, string | ProxyOptions>
  define: Record<string, string>
}

export function toViteConfig(cfg: FrontendConfig): ViteAdaptation {
  const apiTarget = (cfg.proxy?.api_target as string) || 'http://127.0.0.1:8000'
  const agentTarget =
    (cfg.proxy?.agent_target as string) || 'http://127.0.0.1:39123'

  return {
    server: {
      host: cfg.server.host,
      port: cfg.server.port,
    },
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/api/, ''),
        configure: (proxy, _req) => {
          proxy.on('proxyRes', (proxyRes) => {
            // 禁用 SSE 流式响应的缓冲
            if (proxyRes.headers['content-type']?.includes('text/event-stream')) {
              proxyRes.headers['X-Accel-Buffering'] = 'no';
            }
          });
        },
      },
      '/synccaster-agent': {
        target: agentTarget,
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/synccaster-agent/, ''),
      },
    },
    define: {
      'import.meta.env.VITE_API_BASE': JSON.stringify(cfg.api.base),
      'import.meta.env.VITE_SYNCCASTER_AGENT_BASE': JSON.stringify(
        cfg.synccaster.agent_base
      ),
    },
  }
}

/** 便捷导出：直接在 vite.config.ts 中使用 */
export function loadViteConfig(): ViteAdaptation {
  const cfg = loadConfig()
  return toViteConfig(cfg)
}
