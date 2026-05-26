/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

interface ImportMetaEnv {
  /** API 根路径或完整 origin，如 `https://api.example.com`；不设时开发环境使用 `/api`（Vite 代理到 8000） */
  readonly VITE_API_BASE?: string
  readonly VITE_SYNCCASTER_BRIDGE_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
