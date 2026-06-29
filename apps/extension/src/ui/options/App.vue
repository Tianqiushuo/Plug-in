<template>
  <n-config-provider :theme="theme">
    <n-message-provider>
      <!-- 内部组件用于获取 message API -->
      <MessageApiInjector />
      <div 
        class="min-h-screen relative transition-colors duration-300 overflow-x-hidden"
        :class="isDark 
          ? 'bg-gradient-to-br from-gray-900 via-gray-800 to-slate-900' 
          : 'bg-gradient-to-br from-blue-50 via-white to-purple-50'"
      >
        <!-- 装饰性背景 -->
        <div 
          class="fixed top-0 right-0 w-96 h-96 rounded-full opacity-10 -translate-y-48 translate-x-48 blur-3xl pointer-events-none transition-colors duration-300"
          :class="isDark ? 'bg-blue-900' : 'bg-blue-100'"
        ></div>
        <div 
          class="fixed bottom-0 left-0 w-96 h-96 rounded-full opacity-10 translate-y-48 -translate-x-48 blur-3xl pointer-events-none transition-colors duration-300"
          :class="isDark ? 'bg-purple-900' : 'bg-purple-100'"
        ></div>
        
        <!-- 头部 -->
        <header 
          class="sticky top-0 z-50 backdrop-blur-md shadow-sm transition-colors duration-300"
          :class="isDark 
            ? 'bg-gray-900/80 border-b border-gray-700/50' 
            : 'bg-white/80 border-b border-gray-200/50'"
        >
          <div class="w-full pl-4 pr-4 py-2">
            <div class="flex items-center justify-between">
              <!-- 左侧 Logo 区域 - 靠左对齐 -->
              <div class="flex items-center gap-3 select-none">
                <div class="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/20">
                  <span class="text-white text-xl">✨</span>
                </div>
                <div>
                  <h1 class="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent leading-tight tracking-wide">SyncCaster</h1>
                  <p class="text-[10px] leading-tight mt-0.5" :class="isDark ? 'text-gray-400' : 'text-gray-500'">v2.0.0 · 内容采集与发布助手</p>
                </div>
              </div>
              
              <!-- 右侧功能区 - 适当左移，保持右边距 -->
              <div class="flex items-center gap-2 flex-shrink-0 mr-6">
                <!-- 帮助下拉菜单 -->
                <n-dropdown 
                  :options="helpOptions" 
                  @select="handleHelp"
                  trigger="click"
                  placement="bottom-end"
                >
                  <button
                    class="h-8 px-2 sm:px-3 rounded-md transition-colors flex items-center gap-1.5 text-sm font-medium select-none border-none outline-none"
                    :class="isDark 
                      ? 'bg-gray-700 hover:bg-gray-600 text-gray-200' 
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-700'"
                    title="帮助"
                  >
                    <span>❓</span>
                    <span class="hidden sm:inline">帮助</span>
                    <span class="text-[10px]">▼</span>
                  </button>
                </n-dropdown>
                
                <!-- 主题切换 -->
                <button
                  @click="toggleTheme"
                  class="w-8 h-8 rounded-md transition-colors flex items-center justify-center text-sm select-none border-none outline-none"
                  :class="isDark 
                    ? 'bg-gray-700 hover:bg-gray-600 text-yellow-300' 
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'"
                  :title="isDark ? '切换到亮色模式' : '切换到暗色模式'"
                >
                  {{ isDark ? '🌙' : '☀️' }}
                </button>
              </div>
            </div>
          </div>
        </header>

        <div class="max-w-full mx-auto flex relative">
          <!-- 侧边栏 - 收窄以释放更多编辑空间 -->
          <aside class="w-44 min-h-[calc(100vh-49px)] sticky top-[49px] flex-shrink-0">
            <nav class="p-2 space-y-0.5">
              <div
                v-for="item in navItems"
                :key="item.path"
                class="group relative px-3 py-2 rounded-md cursor-pointer select-none transition-all duration-300"
                :class="currentPath === item.path 
                  ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white shadow-md shadow-blue-500/25' 
                  : isDark 
                    ? 'hover:bg-gray-700/60 text-gray-300 hover:text-white' 
                    : 'hover:bg-white/60 text-gray-700 hover:text-gray-900'"
                @click="navigate(item.path)"
              >
                <div class="flex items-center gap-2">
                  <span class="text-base transition-transform group-hover:scale-110">{{ item.icon }}</span>
                  <span class="text-sm font-medium">{{ item.label }}</span>
                </div>
                <div 
                  v-if="currentPath === item.path"
                  class="absolute inset-0 bg-gradient-to-r from-blue-400 to-purple-500 rounded-md blur opacity-25 -z-10"
                ></div>
              </div>
            </nav>
          </aside>

          <!-- 主内容区 -->
          <main class="flex-1 p-3 min-h-[calc(100vh-49px)] overflow-hidden">
            <div 
              class="backdrop-blur-sm rounded-xl shadow-sm p-3 transition-colors duration-300 h-full"
              :class="isDark 
                ? 'bg-gray-800/60 border border-gray-700' 
                : 'bg-white/60 border border-gray-100'"
            >
              <component :is="currentComponent" :isDark="isDark" />
            </div>
          </main>
        </div>
      </div>
      
      <!-- 关于对话框 -->
      <n-modal v-model:show="showAboutDialog" preset="card" title="关于" style="width: 420px;">
        <div class="text-center">
          <div class="w-16 h-16 mx-auto mb-4 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-lg">
            <span class="text-white text-2xl">✨</span>
          </div>
          <h3 class="text-lg font-bold mb-2">SyncCaster</h3>
          <p class="text-sm text-gray-500 mb-4">一款高效的内容采集与多平台发布助手</p>
          <div class="flex justify-center gap-3">
            <n-button size="small" @click="openGitHubRepo">GitHub 仓库</n-button>
          </div>
        </div>
      </n-modal>
      
      <!-- 赞赏对话框 -->
      <n-modal v-model:show="showSponsorDialog" preset="card" title="赞赏" style="width: 420px;">
        <div class="text-center">
          <p class="text-sm text-gray-500 mb-4">若觉得项目不错，可以通过以下方式支持我们～</p>
          <p class="text-xs text-gray-400 mb-4">赞赏功能即将上线，敬请期待！</p>
          <n-button @click="showSponsorDialog = false">关闭</n-button>
        </div>
      </n-modal>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, shallowRef, h, provide, inject } from 'vue';
import { darkTheme, useMessage } from 'naive-ui';
import type { DropdownOption, MessageApiInjection } from 'naive-ui';
import { db } from '@synccaster/core';
import DashboardView from './views/Dashboard.vue';
import PostsView from './views/Posts.vue';
import AccountsView from './views/Accounts.vue';
import TasksView from './views/Tasks.vue';
import EditorView from './views/Editor.vue';
const isDark = ref(false);
const theme = computed(() => isDark.value ? darkTheme : null);
const currentPath = ref('dashboard');

// message API 引用，将在 MessageApiProvider 组件中设置
const messageApiRef = ref<MessageApiInjection | null>(null);

// 简单的消息提示函数
function showMessage(type: 'success' | 'error' | 'warning' | 'info', content: string) {
  if (messageApiRef.value) {
    messageApiRef.value[type](content);
  } else {
    // 后备方案
    console.log(`[${type}] ${content}`);
    if (type === 'error') {
      alert(content);
    }
  }
}

// 提供设置 message API 的方法
provide('setMessageApi', (api: MessageApiInjection) => {
  messageApiRef.value = api;
});

// 内部组件：用于在 n-message-provider 内部获取 message API
const MessageApiInjector = {
  setup() {
    const setMessageApi = inject<(api: MessageApiInjection) => void>('setMessageApi');
    const message = useMessage();
    if (setMessageApi) {
      setMessageApi(message);
    }
    return () => null; // 不渲染任何内容
  }
};

const navItems = [
  { path: 'dashboard', label: '仪表盘', icon: '📊' },
  { path: 'posts', label: '文章管理', icon: '📝' },
  { path: 'accounts', label: '账号管理', icon: '👤' },
  { path: 'tasks', label: '任务中心', icon: '⚙️' },
];

// 帮助选项
const helpOptions: DropdownOption[] = [
  { label: '反馈', key: 'feedback', icon: () => h('span', '💬') },
  { label: '版本历史', key: 'releases', icon: () => h('span', '🏷️') },
  { label: '关于', key: 'about', icon: () => h('span', '❓') },
  { label: '赞赏', key: 'sponsor', icon: () => h('span', '❤️') },
];

// 帮助对话框状态
const showAboutDialog = ref(false);
const showSponsorDialog = ref(false);

const components: Record<string, any> = {
  dashboard: DashboardView,
  posts: PostsView,
  accounts: AccountsView,
  tasks: TasksView,
  editor: EditorView,
};

const currentComponent = shallowRef(DashboardView);

onMounted(async () => {
  updateRouteFromHash();
  window.addEventListener('hashchange', updateRouteFromHash);

  // 插件打开时自动检测账号状态（后台执行，不阻塞 UI）
  autoRefreshAccountsOnStartup();
});

// 启动时自动刷新账号状态
const ACCOUNTS_AUTO_REFRESH_THROTTLE_MS = 5 * 1000;
const ACCOUNTS_AUTO_REFRESH_STORAGE_KEY = 'lastAccountsAutoRefreshAt';

async function autoRefreshAccountsOnStartup() {
  try {
    // 从数据库加载账号
    const accounts = await db.accounts.toArray();
    if (accounts.length === 0) return;

    // 检查节流：避免短时间内重复刷新
    const stored = await chrome.storage.local.get([ACCOUNTS_AUTO_REFRESH_STORAGE_KEY]);
    const last = stored?.[ACCOUNTS_AUTO_REFRESH_STORAGE_KEY];
    const lastAt = typeof last === 'number' ? last : 0;
    const now = Date.now();

    if (lastAt > 0 && now - lastAt < ACCOUNTS_AUTO_REFRESH_THROTTLE_MS) {
      return;
    }

    // 写入节流时间戳
    await chrome.storage.local.set({ [ACCOUNTS_AUTO_REFRESH_STORAGE_KEY]: now });

    // 调用后台服务刷新所有账号
    const result = await chrome.runtime.sendMessage({
      type: 'REFRESH_ALL_ACCOUNTS_FAST',
      data: { accounts },
    });

    if (result?.success) {
      const { successCount, failedCount } = result;
      // 显示美观的提示
      if (failedCount === 0 && successCount > 0) {
        showMessage('success', `已检测 ${successCount} 个账号，全部正常`);
      } else if (successCount === 0 && failedCount > 0) {
        showMessage('error', `${failedCount} 个账号登录已失效，请前往账号管理重新登录`);
      } else if (failedCount > 0) {
        showMessage('warning', `${successCount} 个账号正常，${failedCount} 个已失效`);
      }
    }
  } catch (error) {
    console.error('[App] 自动刷新账号失败:', error);
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', updateRouteFromHash);
});

function navigate(path: string) {
  // 触发自定义事件，允许 Editor 等组件拦截导航
  const event = new CustomEvent('beforenavigate', { 
    detail: { targetPath: path }, 
    cancelable: true 
  });
  const cancelled = !window.dispatchEvent(event);
  if (cancelled) {
    // 导航被拦截，不执行
    return;
  }
  
  currentPath.value = path;
  currentComponent.value = components[path] || DashboardView;
  window.location.hash = path;
}

function updateRouteFromHash() {
  const raw = window.location.hash.slice(1);
  const hash = raw.startsWith('/') ? raw.slice(1) : raw;
  if (!hash) {
    navigate('dashboard');
    return;
  }
  // 支持 editor/<id>
  if (hash.startsWith('editor/')) {
    currentPath.value = 'editor';
    currentComponent.value = EditorView;
    return;
  }
  if (components[hash]) {
    // 触发自定义事件，允许 Editor 等组件拦截导航
    const event = new CustomEvent('beforenavigate', { 
      detail: { targetPath: hash }, 
      cancelable: true 
    });
    const cancelled = !window.dispatchEvent(event);
    if (cancelled) {
      // 导航被拦截，恢复 hash
      return;
    }
    currentPath.value = hash;
    currentComponent.value = components[hash];
    return;
  }
  // 默认
  navigate('dashboard');
}

function toggleTheme() {
  isDark.value = !isDark.value;
}

// 帮助功能处理
function handleHelp(key: string) {
  switch (key) {
    case 'feedback':
      window.open('https://github.com/RyanYipeng/SyncCaster/issues', '_blank');
      break;
    case 'releases':
      window.open('https://github.com/RyanYipeng/SyncCaster/releases', '_blank');
      break;
    case 'about':
      showAboutDialog.value = true;
      break;
    case 'sponsor':
      showSponsorDialog.value = true;
      break;
  }
}

// 打开GitHub仓库
function openGitHubRepo() {
  window.open('https://github.com/RyanYipeng/SyncCaster', '_blank');
}
</script>

<style scoped>
/* 确保渐变文字显示正确 */
.bg-clip-text {
  -webkit-background-clip: text;
  background-clip: text;
}

/* 全局禁用文本选择（默认） */
* {
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
}

/* 允许可编辑元素选择文本 */
input,
textarea,
[contenteditable="true"],
.allow-select {
  -webkit-user-select: text;
  -moz-user-select: text;
  -ms-user-select: text;
  user-select: text;
}

/* 代码块和预格式化文本允许选择 */
code,
pre,
.prose {
  -webkit-user-select: text;
  -moz-user-select: text;
  -ms-user-select: text;
  user-select: text;
}
</style>
