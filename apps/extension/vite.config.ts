import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import UnoCSS from 'unocss/vite';
import { resolve } from 'path';
import { writeFileSync, readFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from 'fs';
import { build } from 'esbuild';
import manifest from './src/manifest';

// 插件：生成 manifest.json 和转换 content-scripts 为 IIFE
function buildExtension() {
  return {
    name: 'build-extension',
    async closeBundle() {
      const distDir = resolve(__dirname, 'dist');
      
      // 确保 dist 目录存在
      if (!existsSync(distDir)) {
        mkdirSync(distDir, { recursive: true });
      }

      // 1. 生成 manifest.json
      console.log('Generating manifest.json...');
      writeFileSync(
        resolve(distDir, 'manifest.json'),
        JSON.stringify(manifest, null, 2)
      );

      // 2. 转换 content-scripts 为 IIFE
      const contentScriptPath = resolve(__dirname, 'src/content-scripts/index.ts');
      if (existsSync(contentScriptPath)) {
        console.log('Building content-scripts.js as IIFE...');
        await build({
          entryPoints: [contentScriptPath],
          bundle: true,
          format: 'iife',
          globalName: 'ContentScript',
          outfile: resolve(distDir, 'content-scripts.js'),
          platform: 'browser',
          target: 'es2020',
          minify: false,
          alias: {
            '@': resolve(__dirname, 'src'),
          },
        });
      }

      const juejinScriptPath = resolve(
        __dirname,
        'src/content-scripts/juejin-image-paste.ts',
      );
      if (existsSync(juejinScriptPath)) {
        console.log('Building juejin-image-paste.js as IIFE...');
        await build({
          entryPoints: [juejinScriptPath],
          bundle: true,
          format: 'iife',
          globalName: 'JuejinImagePaste',
          outfile: resolve(distDir, 'juejin-image-paste.js'),
          platform: 'browser',
          target: 'es2020',
          minify: false,
          alias: {
            '@': resolve(__dirname, 'src'),
          },
        });
      }

      // 3. 复制 public/assets 下的图标（Vite emptyOutDir 会清除）
      const publicAssetsDir = resolve(__dirname, 'public/assets');
      if (existsSync(publicAssetsDir)) {
        const distAssetsDir = resolve(distDir, 'assets');
        if (!existsSync(distAssetsDir)) {
          mkdirSync(distAssetsDir, { recursive: true });
        }
        for (const file of readdirSync(publicAssetsDir)) {
          if (file.startsWith('icon-') && file.endsWith('.png')) {
            copyFileSync(resolve(publicAssetsDir, file), resolve(distAssetsDir, file));
            console.log(`  Copied icon: ${file}`);
          }
        }
      }

      console.log('✓ Extension files generated');
    },
  };
}

export default defineConfig({
  /** 扩展页使用相对资源路径，避免部分环境下根路径 `/assets/` 解析异常 */
  base: './',
  plugins: [vue(), UnoCSS(), buildExtension()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@synccaster/core': resolve(__dirname, '../../packages/core/src'),
      '@synccaster/adapters': resolve(__dirname, '../../packages/adapters/src'),
      '@synccaster/agent-protocol': resolve(__dirname, '../../packages/agent-protocol/src'),
      '@synccaster/utils': resolve(__dirname, '../../packages/utils/src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup.html'),
        options: resolve(__dirname, 'options.html'),
        sidepanel: resolve(__dirname, 'sidepanel.html'),
        background: resolve(__dirname, 'src/background/index.ts'),
        // content-scripts 会被 buildExtension 插件单独处理
      },
      output: {
        entryFileNames: (chunkInfo: any) => {
          if (chunkInfo.name === 'background') {
            return '[name].js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: { port: 5173 },
  },
});
