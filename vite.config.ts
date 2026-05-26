import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { loadViteConfig } from './src/config/loader'

const yamlCfg = loadViteConfig()

export default defineConfig({
  plugins: [vue()],
  server: {
    host: yamlCfg.server.host,
    port: yamlCfg.server.port,
    proxy: yamlCfg.proxy,
  },
  preview: {
    proxy: yamlCfg.proxy,
  },
  define: yamlCfg.define,
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
