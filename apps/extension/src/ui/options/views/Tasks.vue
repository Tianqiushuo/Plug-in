<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-2xl font-bold" :class="isDark ? 'text-gray-100' : 'text-gray-800'">任务中心</h2>
      <div class="flex gap-2">
        <button
          @click="refreshAll"
          class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          🔄 刷新全部
        </button>
      </div>
    </div>

    <!-- Tab 切换 -->
    <div class="flex gap-1 mb-4" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        @click="activeTab = tab.key"
        class="px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        :class="activeTab === tab.key
          ? (isDark ? 'bg-gray-700 text-white' : 'bg-blue-100 text-blue-700')
          : (isDark ? 'hover:bg-gray-700/50' : 'hover:bg-gray-100')"
      >
        {{ tab.label }}
        <span v-if="tab.key === 'remote' && remoteTasks.length > 0" class="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-yellow-500 text-white">
          {{ remoteTasks.length }}
        </span>
      </button>
    </div>

    <!-- ========== 本地任务 (原有) ========== -->
    <div v-if="activeTab === 'local'">
      <div class="rounded-lg shadow-sm border p-6 transition-colors"
        :class="isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'">
        <div class="flex items-center justify-between mb-4">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" v-model="selectAll" @change="toggleSelectAll" class="w-4 h-4" />
            <span class="text-sm" :class="isDark ? 'text-gray-300' : 'text-gray-700'">全选</span>
          </label>
          <div class="flex items-center gap-2">
            <span class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-500'">每页显示:</span>
            <select
              v-model="pageSize"
              class="border rounded px-2 py-1 text-sm transition-colors"
              :class="isDark ? 'bg-gray-700 border-gray-600 text-gray-200' : 'bg-white border-gray-300 text-gray-700'"
            >
              <option :value="10">10 条</option>
              <option :value="20">20 条</option>
              <option :value="50">50 条</option>
            </select>
          </div>
        </div>

        <div v-if="allJobs.length === 0" class="text-center py-12" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
          <div class="text-5xl mb-4">📋</div>
          <div class="text-lg">暂无本地任务</div>
        </div>

        <div v-else class="space-y-4">
          <div
            v-for="job in paginatedJobs"
            :key="job.id"
            class="border rounded-lg p-4 hover:shadow-md transition-shadow"
            :class="getJobClass(job.state, isDark)"
          >
            <div class="flex items-start gap-4">
              <input
                type="checkbox"
                :checked="selectedIds.includes(job.id)"
                @change="toggleSelect(job.id)"
                class="w-4 h-4 mt-1"
              />
              <div class="flex-1">
                <div class="flex items-center justify-between mb-2">
                  <div>
                    <span class="font-semibold" :class="isDark ? 'text-gray-100' : 'text-gray-800'">{{ getPostTitle(job.postId) }}</span>
                    <span class="ml-2 px-2 py-1 text-xs rounded-full" :class="getStateClass(job.state)">
                      {{ getStateLabel(job.state) }}
                    </span>
                  </div>
                  <div class="flex gap-2">
                    <button v-if="job.state === 'PENDING'" @click="startJob(job.id)" class="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700">开始</button>
                    <button v-if="job.state === 'PAUSED'" @click="promoteReviewing(job.id)" class="px-3 py-1 text-sm bg-amber-600 text-white rounded hover:bg-amber-700">转发布中</button>
                    <button v-if="job.state === 'REVIEWING' || job.state === 'PAUSED'" @click="verifyJob(job.id)" class="px-3 py-1 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700">验证</button>
                    <button @click="deleteJob(job.id)" class="px-3 py-1 text-sm bg-red-600 text-white rounded hover:bg-red-700">删除</button>
                  </div>
                </div>
                <div class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-600'">
                  目标平台：{{ formatTargetPlatforms(job.targets || []) }}
                </div>
                <div v-if="job.results?.length" class="text-sm mt-1" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
                  结果：{{ formatResults(job.results) }}
                </div>
                <div class="text-xs mt-1" :class="isDark ? 'text-gray-500' : 'text-gray-500'">{{ formatTime(job.createdAt) }}</div>
                <div v-if="job.state === 'RUNNING' || job.state === 'REVIEWING'" class="mt-2">
                  <div class="w-full rounded-full h-2" :class="isDark ? 'bg-gray-600' : 'bg-gray-200'">
                    <div class="bg-blue-600 h-2 rounded-full" :style="{ width: `${job.progress || 0}%` }"></div>
                  </div>
                </div>
                <div v-if="job.state === 'FAILED' && job.error" class="mt-2 p-2 rounded text-sm" :class="isDark ? 'bg-red-900/50 text-red-300' : 'bg-red-100 text-red-800'">❌ {{ job.error }}</div>
                <div v-if="job.state === 'PAUSED' && job.error" class="mt-2 p-2 rounded text-sm" :class="isDark ? 'bg-yellow-900/40 text-yellow-200' : 'bg-yellow-100 text-yellow-900'">⏳ {{ job.error }}</div>
              </div>
            </div>
          </div>
        </div>

        <div v-if="allJobs.length > pageSize" class="flex justify-center items-center gap-4 mt-4">
          <button
            :disabled="currentPage <= 1"
            @click="currentPage--"
            class="px-3 py-1 border rounded disabled:opacity-50 transition-colors"
            :class="isDark ? 'border-gray-600 text-gray-300 hover:bg-gray-700' : 'border-gray-300 text-gray-700 hover:bg-gray-100'"
          >上一页</button>
          <span class="text-sm" :class="isDark ? 'text-gray-300' : 'text-gray-700'">{{ currentPage }} / {{ pageCount }}</span>
          <button
            :disabled="currentPage >= pageCount"
            @click="currentPage++"
            class="px-3 py-1 border rounded disabled:opacity-50 transition-colors"
            :class="isDark ? 'border-gray-600 text-gray-300 hover:bg-gray-700' : 'border-gray-300 text-gray-700 hover:bg-gray-100'"
          >下一页</button>
        </div>
      </div>
    </div>

    <!-- ========== 待领任务 (来自 mod_pl-api) ========== -->
    <div v-if="activeTab === 'remote'">
      <!-- 配置栏 -->
      <div class="rounded-lg shadow-sm border p-4 mb-4 transition-colors"
        :class="isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'">
        <div class="flex flex-wrap items-center gap-3">
          <!-- 环境选择（仅开发模式可见） -->
          <div v-if="showEnvSwitcher" class="flex items-center gap-2">
            <label class="text-sm" :class="isDark ? 'text-gray-300' : 'text-gray-700'">环境：</label>
            <select
              v-model="selectedEnv"
              @change="onEnvChange"
              class="border rounded px-2 py-1 text-sm transition-colors"
              :class="isDark ? 'bg-gray-700 border-gray-600 text-gray-200' : 'bg-white border-gray-300 text-gray-700'"
            >
              <option v-for="env in envList" :key="env.key" :value="env.key">
                {{ env.label }}
              </option>
            </select>
          </div>

          <!-- 未登录：显示登录按钮 -->
          <template v-if="!authLoggedIn">
            <button
              @click="showLoginDialog = true"
              class="px-3 py-1 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              登录管理端
            </button>
          </template>

          <!-- 已登录：显示用户名 + 登出 -->
          <template v-else>
            <span class="text-sm px-2 py-1 rounded" :class="isDark ? 'bg-green-900/40 text-green-300' : 'bg-green-100 text-green-700'">
              {{ authUserId ? `用户 #${authUserId}` : '已登录' }}
            </span>
            <button
              @click="doLogout"
              class="px-3 py-1 text-sm rounded transition-colors"
              :class="isDark ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'"
            >
              登出
            </button>
          </template>

          <!-- 测试连接 -->
          <button
            @click="testConnectivity"
            class="px-3 py-1 text-sm rounded transition-colors"
            :class="connectivityOk ? 'bg-green-600 text-white' : 'bg-gray-500 text-white hover:bg-gray-600'"
            :disabled="testingConnectivity"
          >
            {{ testingConnectivity ? '检测中...' : (connectivityOk ? '已连接' : '测试连接') }}
          </button>
        </div>
      </div>

      <div class="rounded-lg shadow-sm border p-6 transition-colors"
        :class="isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'">
        <div v-if="remoteLoading" class="text-center py-12" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
          <div class="text-3xl mb-3">⏳</div>
          <div>正在加载待领任务...</div>
        </div>

        <div v-else-if="remoteError" class="text-center py-12">
          <div class="text-3xl mb-3">⚠️</div>
          <div class="text-red-500 mb-2">{{ remoteError }}</div>
          <button @click="loadRemoteTasks" class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            重试
          </button>
        </div>

        <div v-else-if="remoteTasks.length === 0" class="text-center py-12" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
          <div class="text-5xl mb-4">📭</div>
          <div class="text-lg">暂无待领任务</div>
          <div class="text-sm mt-2">管理端审核通过的文章将出现在这里</div>
        </div>

        <div v-else class="space-y-4">
          <div
            v-for="task in remoteTasks"
            :key="task.id"
            class="border rounded-lg p-4 hover:shadow-md transition-shadow"
            :class="getRemoteTaskClass(task.state, isDark)"
          >
            <div class="flex items-start gap-4">
              <div class="flex-1">
                <div class="flex items-center justify-between mb-2">
                  <div>
                    <span class="font-semibold" :class="isDark ? 'text-gray-100' : 'text-gray-800'">{{ task.articleTitle || `文章 #${task.articleId}` }}</span>
                    <span class="ml-2 px-2 py-1 text-xs rounded-full" :class="getRemoteStateClass(task.state)">
                      {{ getRemoteStateLabel(task.state) }}
                    </span>
                    <span v-if="task.selectionMode === 'publisher_select'" class="ml-1 px-2 py-1 text-xs rounded-full bg-purple-100 text-purple-700">选平台下发</span>
                    <span v-else class="ml-1 px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-700">锁定平台</span>
                  </div>
                  <div class="flex gap-2">
                    <button
                      v-if="task.selectionMode === 'publisher_select' && !task.jobId"
                      @click="showDispatchDialog(task)"
                      class="px-3 py-1 text-sm bg-green-600 text-white rounded hover:bg-green-700"
                    >
                      选择平台并发布
                    </button>
                    <button
                      v-else-if="!task.jobId"
                      @click="dispatchRemoteTask(task)"
                      class="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
                    >
                      立即发布
                    </button>
                    <button
                      v-if="task.jobId"
                      @click="refreshRemoteTask(task)"
                      class="px-3 py-1 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700"
                    >
                      刷新状态
                    </button>
                  </div>
                </div>
                <div class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-600'">
                  目标平台：{{ formatRemoteTargets(task) }}
                </div>
                <div v-if="task.resultSummary" class="text-sm mt-1" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
                  {{ task.resultSummary }}
                </div>
                <div v-if="task.error" class="mt-1 text-sm text-red-500">错误：{{ task.error }}</div>
                <div class="text-xs mt-1" :class="isDark ? 'text-gray-500' : 'text-gray-500'">{{ formatRemoteTime(task.updatedAt) }}</div>
                <div v-if="task.results.length" class="text-sm mt-1" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
                  结果：{{ formatRemoteResults(task.results) }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 平台选择对话框 -->
    <div v-if="showDispatchDialogFor" class="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]" style="pointer-events: auto;">
      <div class="rounded-lg shadow-xl p-6 w-96 max-h-[80vh] overflow-y-auto"
        :class="isDark ? 'bg-gray-800' : 'bg-white'" style="pointer-events: auto;">
        <h3 class="text-lg font-bold mb-4" :class="isDark ? 'text-gray-100' : 'text-gray-800'">
          选择发布平台
        </h3>
        <p class="text-sm mb-3" :class="isDark ? 'text-gray-400' : 'text-gray-600'">
          文章：{{ showDispatchDialogFor.articleTitle }}
        </p>
        <div v-if="showDispatchDialogFor.targets.length === 0" class="space-y-2 mb-4">
          <p class="text-sm mb-2" :class="isDark ? 'text-gray-400' : 'text-gray-600'">
            （审核员未指定平台，请自行选择发布平台）
          </p>
          <label
            v-for="p in ALL_PLATFORMS"
            :key="p.value"
            class="flex items-center gap-2 p-2 rounded hover:bg-gray-100 cursor-pointer"
            :class="isDark ? 'hover:bg-gray-700' : 'hover:bg-gray-100'"
            @click.prevent="togglePlatform(p.value)"
          >
            <input
              type="checkbox"
              :checked="selectedPlatforms.includes(p.value)"
              class="w-4 h-4 pointer-events-none"
            />
            <span class="text-sm" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
              {{ p.label }}
            </span>
          </label>
        </div>
        <div v-else class="space-y-2 mb-4">
          <label
            v-for="(target, idx) in showDispatchDialogFor.targets"
            :key="target.platform"
            class="flex items-center gap-2 p-2 rounded hover:bg-gray-100 cursor-pointer"
            :class="isDark ? 'hover:bg-gray-700' : 'hover:bg-gray-100'"
            @click.prevent="togglePlatform(target.platform)"
          >
            <input
              type="checkbox"
              :checked="selectedPlatforms.includes(target.platform)"
              class="w-4 h-4 pointer-events-none"
            />
            <span class="text-sm" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
              {{ getTargetLabel(showDispatchDialogFor, target.platform) }}
            </span>
          </label>
        </div>
        <div class="flex justify-end gap-2">
          <button
            @click="showDispatchDialogFor = null"
            class="px-4 py-2 rounded text-sm transition-colors"
            :class="isDark ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'"
          >
            取消
          </button>
          <button
            @click="dispatchRemoteWithSelected"
            :disabled="selectedPlatforms.length === 0 || dispatching"
            class="px-4 py-2 bg-green-600 text-white rounded text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {{ dispatching ? '下发中...' : '确认发布' }}
          </button>
        </div>
      </div>
    </div>
    <!-- 登录对话框 -->
    <ModerationLoginDialog
      :visible="showLoginDialog"
      :isDark="isDark ?? false"
      @close="showLoginDialog = false"
      @success="onLoginSuccess"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { db } from '@synccaster/core';
import type { ModerationTask, ModerationTaskTarget, EnvironmentInfo } from '@/background/moderation-api';
import ModerationLoginDialog from '../components/ModerationLoginDialog.vue';

defineProps<{ isDark?: boolean }>();

// 全部可用平台列表（用于 publisher_select 模式且 targets 为空时）
const ALL_PLATFORMS = [
  { value: 'csdn', label: 'CSDN' },
  { value: 'juejin', label: '掘金' },
  { value: 'zhihu', label: '知乎' },
  { value: 'wechat', label: '微信公众号' },
  { value: 'jianshu', label: '简书' },
  { value: 'cnblogs', label: '博客园' },
  { value: '51cto', label: '51CTO' },
  { value: 'segmentfault', label: '思否' },
  { value: 'bilibili', label: 'B站专栏' },
  { value: 'oschina', label: '开源中国' },
  { value: 'toutiao', label: '今日头条' },
  { value: 'baijiahao', label: '百家号' },
  { value: 'sohu', label: '搜狐号' },
  { value: 'wangyihao', label: '网易号' },
  { value: 'weibo', label: '新浪微博' },
];

// ========== 本地任务 (原有) ==========
const allJobs = ref<any[]>([]);
const posts = ref<Map<string, any>>(new Map());
const selectedIds = ref<string[]>([]);
const selectAll = ref(false);
const currentPage = ref(1);
const pageSize = ref(10);
let refreshInterval: number | null = null;

const pageCount = computed(() => Math.ceil(allJobs.value.length / pageSize.value));
const paginatedJobs = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return allJobs.value.slice(start, start + pageSize.value);
});

watch(pageSize, () => { currentPage.value = 1; });

// ========== Tab 切换 ==========
const tabs = [
  { key: 'local', label: '本地任务' },
  { key: 'remote', label: '待领任务' },
];
const activeTab = ref<'local' | 'remote'>('local');

// ========== 远程任务 ==========
const remoteTasks = ref<ModerationTask[]>([]);
const remoteLoading = ref(false);
const remoteError = ref('');

// 环境选择
const envList = ref<EnvironmentInfo[]>([]);
const selectedEnv = ref('prod');
const showEnvSwitcher = ref(false);

// 认证状态
const authLoggedIn = ref(false);
const authUserId = ref<number | null>(null);

// API 配置（保留用于兼容，但不再直接暴露输入框）
const connectivityOk = ref(false);
const testingConnectivity = ref(false);

// 登录对话框
const showLoginDialog = ref(false);

async function onEnvChange() {
  try {
    await chrome.runtime.sendMessage({
      type: 'MODERATION_SET_ENV',
      data: { envKey: selectedEnv.value },
    });
  } catch (e) {
    console.error('切换环境失败:', e);
  }
}

function onLoginSuccess() {
  showLoginDialog.value = false;
  checkAuthStatus();
  loadRemoteTasks();
}

async function doLogout() {
  await chrome.runtime.sendMessage({ type: 'MODERATION_LOGOUT' });
  authLoggedIn.value = false;
  authUserId.value = null;
}

async function checkAuthStatus() {
  try {
    const result = await chrome.runtime.sendMessage({ type: 'MODERATION_AUTH_STATUS' });
    if (result) {
      authLoggedIn.value = result.loggedIn ?? false;
      authUserId.value = result.userId ?? null;
    }
  } catch {
    // ignore
  }
}

async function loadEnvList() {
  try {
    const result = await chrome.runtime.sendMessage({ type: 'MODERATION_ENV_LIST' });
    if (result?.success) {
      envList.value = result.environments || [];
    }
  } catch {
    // ignore
  }
  // 读取当前选择的环境
  try {
    const result = await chrome.runtime.sendMessage({ type: 'GET_API_CONFIG', data: { keys: [] } });
    if (result?.env) {
      selectedEnv.value = result.env;
    }
  } catch {
    // ignore
  }
}

async function loadDevMode() {
  try {
    const result = await chrome.storage.local.get(['devMode']);
    showEnvSwitcher.value = result['devMode'] === true;
  } catch {
    // ignore
  }
}

// 平台选择对话框
const showDispatchDialogFor = ref<ModerationTask | null>(null);
const selectedPlatforms = ref<string[]>([]);
const dispatching = ref(false);

async function loadRemoteTasks() {
  remoteLoading.value = true;
  remoteError.value = '';
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'FETCH_MODERATION_TASKS',
      data: { days: 7 },
    });
    if (result?.success) {
      remoteTasks.value = result.items || [];
    } else {
      remoteError.value = result?.error || '加载失败';
    }
  } catch (e: any) {
    remoteError.value = e?.message || '通信失败';
  } finally {
    remoteLoading.value = false;
  }
}

async function dispatchRemoteTask(task: ModerationTask) {
  // reviewer_locked 模式：使用任务中已有的平台
  const platforms = task.targets.map(t => t.platform);
  if (platforms.length === 0) {
    alert('任务未指定平台，无法发布');
    return;
  }
  await doDispatch(task.id, platforms, task);
}

function showDispatchDialog(task: ModerationTask) {
  showDispatchDialogFor.value = task;
  selectedPlatforms.value = [];
}

function togglePlatform(platform: string) {
  const idx = selectedPlatforms.value.indexOf(platform);
  if (idx >= 0) {
    selectedPlatforms.value.splice(idx, 1);
  } else {
    selectedPlatforms.value.push(platform);
  }
}

async function dispatchRemoteWithSelected() {
  if (!showDispatchDialogFor.value || selectedPlatforms.value.length === 0) return;
  await doDispatch(showDispatchDialogFor.value.id, selectedPlatforms.value, showDispatchDialogFor.value);
}

async function doDispatch(taskId: number, platforms: string[], task: ModerationTask) {
  try {
    // 1. 先调用 mod_pl-api 下发到桥接
    const dispatchResult = await chrome.runtime.sendMessage({
      type: 'DISPATCH_MODERATION_TASK',
      data: { taskId, platforms },
    });
    if (!dispatchResult?.success) {
      alert('下发失败：' + (dispatchResult?.error || '未知错误'));
      return;
    }

    // 2. 创建本地 Job 并执行发布
    dispatching.value = true;
    const execResult = await chrome.runtime.sendMessage({
      type: 'EXECUTE_REMOTE_TASK',
      data: { task, platforms },
    });
    if (execResult?.success) {
      await loadRemoteTasks();
      // 切换到本地任务 Tab 查看执行状态
      activeTab.value = 'local';
      alert('任务已创建并开始发布，请在「本地任务」Tab 查看进度');
    } else {
      alert('桥接下发成功，但本地执行失败：' + (execResult?.error || '未知错误'));
    }
  } catch (e: any) {
    alert('通信失败：' + (e?.message || String(e)));
  } finally {
    dispatching.value = false;
    showDispatchDialogFor.value = null;
  }
}

async function refreshRemoteTask(task: ModerationTask) {
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'REFRESH_MODERATION_TASK',
      data: { taskId: task.id },
    });
    if (result?.success) {
      await loadRemoteTasks();
    }
  } catch (e) {
    console.error('刷新任务失败:', e);
  }
}

async function testConnectivity() {
  testingConnectivity.value = true;
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'CHECK_MODERATION_CONNECTIVITY',
    });
    connectivityOk.value = result?.ok || false;
  } catch {
    connectivityOk.value = false;
  } finally {
    testingConnectivity.value = false;
  }
}

function getTargetLabel(task: ModerationTask, platform: string): string {
  const idx = task.targets.findIndex(t => t.platform === platform);
  if (idx >= 0 && task.targetLabels[idx]) return task.targetLabels[idx];
  return platform;
}

function formatRemoteTargets(task: ModerationTask): string {
  if (!task.targets.length) return '无';
  return task.targetLabels.join('、') || task.targets.map(t => t.platform).join('、');
}

function formatRemoteResults(results: any[]): string {
  if (!results.length) return '';
  const icon = (status: string) =>
    status === 'published' ? '✅' : status === 'failed' ? '❌' : '⏳';
  return results.map(r => `${r.platform}${icon(r.status || '')}`).join('、');
}

function formatRemoteTime(updatedAt: string): string {
  try {
    const diff = Date.now() - new Date(updatedAt).getTime();
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
    return new Date(updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getRemoteTaskClass(state: string, dark?: boolean) {
  if (dark) {
    return {
      pending_manual_confirm: 'border-yellow-500 bg-yellow-900/30',
      published: 'border-green-500 bg-green-900/30',
      failed: 'border-red-500 bg-red-900/30',
      dispatching: 'border-blue-500 bg-blue-900/30',
    }[state] || 'border-gray-600';
  }
  return {
    pending_manual_confirm: 'border-yellow-500 bg-yellow-50',
    published: 'border-green-500 bg-green-50',
    failed: 'border-red-500 bg-red-50',
    dispatching: 'border-blue-500 bg-blue-50',
  }[state] || '';
}

function getRemoteStateClass(state: string) {
  return {
    pending_manual_confirm: 'bg-yellow-600 text-white',
    published: 'bg-green-600 text-white',
    failed: 'bg-red-600 text-white',
    dispatching: 'bg-blue-600 text-white',
  }[state] || '';
}

function getRemoteStateLabel(state: string) {
  return {
    pending_manual_confirm: '待发布',
    published: '已发布',
    failed: '失败',
    dispatching: '下发中',
  }[state] || state;
}

async function refreshAll() {
  if (activeTab.value === 'local') {
    await loadJobs();
  } else {
    await loadRemoteTasks();
  }
}

// ========== 本地任务方法 (原有) ==========
onMounted(async () => {
  // 加载环境列表、开发模式设置和认证状态
  await loadEnvList();
  await loadDevMode();
  await checkAuthStatus();

  await loadJobs();
  refreshInterval = window.setInterval(loadJobs, 5000);
});
onUnmounted(() => { if (refreshInterval) clearInterval(refreshInterval); });

async function loadJobs() {
  try {
    const jobs = await db.jobs.toArray();
    allJobs.value = jobs.sort((a, b) => b.createdAt - a.createdAt);
    const postIds = [...new Set(jobs.map(j => j.postId))];
    for (const id of postIds) {
      if (!posts.value.has(id)) {
        const post = await db.posts.get(id);
        if (post) posts.value.set(id, post);
      }
    }
  } catch (e) { console.error('Failed to load jobs:', e); }
}

function toggleSelect(id: string) {
  const idx = selectedIds.value.indexOf(id);
  if (idx >= 0) selectedIds.value.splice(idx, 1);
  else selectedIds.value.push(id);
  selectAll.value = selectedIds.value.length === paginatedJobs.value.length && paginatedJobs.value.length > 0;
}

function toggleSelectAll() {
  selectedIds.value = selectAll.value ? paginatedJobs.value.map(j => j.id) : [];
}

async function startJob(jobId: string) {
  try {
    await chrome.runtime.sendMessage({ type: 'START_JOB', data: { jobId } });
    await loadJobs();
  } catch (e) { console.error('Failed to start job:', e); }
}

async function verifyJob(jobId: string) {
  try {
    await chrome.runtime.sendMessage({ type: 'VERIFY_JOB_RESULT', data: { jobId } });
    await loadJobs();
  } catch (e) { console.error('Failed to verify job:', e); }
}

async function promoteReviewing(jobId: string) {
  try {
    await chrome.runtime.sendMessage({ type: 'PROMOTE_JOB_TO_REVIEWING', data: { jobId } });
    await loadJobs();
  } catch (e) { console.error('Failed to promote job reviewing:', e); }
}

async function deleteJob(jobId: string) {
  if (!confirm('确定要删除这个任务吗？')) return;
  await db.jobs.delete(jobId);
  await loadJobs();
}

async function deleteSelected() {
  if (selectedIds.value.length === 0) return;
  if (!confirm(`确定要删除选中的 ${selectedIds.value.length} 个任务吗？`)) return;
  await db.jobs.bulkDelete(selectedIds.value);
  selectedIds.value = [];
  selectAll.value = false;
  await loadJobs();
}

function getPostTitle(postId: string) { return posts.value.get(postId)?.title || '未命名文章'; }
function getStateLabel(state: string) {
  return {
    PENDING: '待执行',
    RUNNING: '进行中',
    REVIEWING: '发布中',
    SUCCESS: '发布成功',
    DONE: '已完成',
    FAILED: '失败',
    PAUSED: '待确认',
  }[state] || state;
}
function getJobClass(state: string, dark?: boolean) {
  if (dark) {
    return {
      RUNNING: 'border-blue-500 bg-blue-900/30',
      REVIEWING: 'border-indigo-500 bg-indigo-900/30',
      SUCCESS: 'border-emerald-500 bg-emerald-900/30',
      DONE: 'border-green-500 bg-green-900/30',
      PENDING: 'border-yellow-500 bg-yellow-900/30',
      FAILED: 'border-red-500 bg-red-900/30',
      PAUSED: 'border-yellow-500 bg-yellow-900/30'
    }[state] || 'border-gray-600';
  }
  return {
    RUNNING: 'border-blue-500 bg-blue-50',
    REVIEWING: 'border-indigo-500 bg-indigo-50',
    SUCCESS: 'border-emerald-500 bg-emerald-50',
    DONE: 'border-green-500 bg-green-50',
    PENDING: 'border-yellow-500 bg-yellow-50',
    FAILED: 'border-red-500 bg-red-50',
    PAUSED: 'border-yellow-500 bg-yellow-50'
  }[state] || '';
}
function getStateClass(state: string) {
  return {
    RUNNING: 'bg-blue-600 text-white',
    REVIEWING: 'bg-indigo-600 text-white',
    SUCCESS: 'bg-emerald-600 text-white',
    DONE: 'bg-green-600 text-white',
    PENDING: 'bg-yellow-600 text-white',
    FAILED: 'bg-red-600 text-white',
    PAUSED: 'bg-yellow-600 text-white'
  }[state] || '';
}

function platformName(id: string) {
  return ({
    juejin: '掘金',
    csdn: 'CSDN',
    zhihu: '知乎',
    wechat: '微信公众号',
    jianshu: '简书',
    cnblogs: '博客园',
    '51cto': '51CTO',
    'tencent-cloud': '腾讯云开发者社区',
    aliyun: '阿里云开发者社区',
    segmentfault: 'SegmentFault',
    bilibili: 'B站专栏',
    oschina: '开源中国',
  } as Record<string, string>)[id] || id;
}

function formatTargetPlatforms(targets: any[]) {
  if (!targets.length) return '无';
  const counts = new Map<string, number>();
  for (const t of targets) {
    const id = t.platform;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([id, c]) => (c > 1 ? `${platformName(id)}×${c}` : platformName(id)))
    .join('、');
}

function formatResults(results: any[]) {
  const icon = (status: string) =>
    status === 'PUBLISHED' ? '✅' : status === 'FAILED' ? '❌' : '⏳';
  const byPlatform = new Map<string, { ok: number; fail: number; pending: number }>();
  for (const r of results) {
    const id = r.platform;
    if (!byPlatform.has(id)) byPlatform.set(id, { ok: 0, fail: 0, pending: 0 });
    const cur = byPlatform.get(id)!;
    if (r.status === 'PUBLISHED') cur.ok++;
    else if (r.status === 'FAILED') cur.fail++;
    else cur.pending++;
  }
  return Array.from(byPlatform.entries())
    .map(([id, s]) => {
      if (s.ok && !s.fail && !s.pending) return `${platformName(id)}${icon('PUBLISHED')}`;
      if (s.fail && !s.ok && !s.pending) return `${platformName(id)}${icon('FAILED')}`;
      if (s.pending && !s.ok && !s.fail) return `${platformName(id)}${icon('UNCONFIRMED')}`;
      const parts: string[] = [];
      if (s.ok) parts.push(`✅${s.ok}`);
      if (s.fail) parts.push(`❌${s.fail}`);
      if (s.pending) parts.push(`⏳${s.pending}`);
      return `${platformName(id)}(${parts.join('/')})`;
    })
    .join('、');
}
function formatTime(ts: number) {
  const diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return new Date(ts).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// 切换到远程任务 Tab 时自动加载
watch(activeTab, (tab) => {
  if (tab === 'remote') {
    // 每次都重新加载远程任务，避免导航后数据丢失
    loadRemoteTasks();
  }
});
</script>
