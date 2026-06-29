<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40" @click.self="close">
    <div class="rounded-xl shadow-lg border p-6 w-80 transition-colors"
      :class="isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'">
      <h3 class="text-lg font-semibold mb-4" :class="isDark ? 'text-gray-100' : 'text-gray-900'">
        登录管理端
      </h3>

      <div class="space-y-3">
        <div>
          <label class="block text-sm mb-1" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
            账号
          </label>
          <input
            v-model="loginId"
            @keyup.enter="doLogin"
            class="w-full border rounded px-3 py-2 text-sm transition-colors"
            :class="isDark ? 'bg-gray-700 border-gray-600 text-gray-200' : 'bg-white border-gray-300 text-gray-700'"
            placeholder="输入 loginId"
            autofocus
          />
        </div>
        <div>
          <label class="block text-sm mb-1" :class="isDark ? 'text-gray-300' : 'text-gray-700'">
            密码
          </label>
          <input
            v-model="password"
            type="password"
            @keyup.enter="doLogin"
            class="w-full border rounded px-3 py-2 text-sm transition-colors"
            :class="isDark ? 'bg-gray-700 border-gray-600 text-gray-200' : 'bg-white border-gray-300 text-gray-700'"
            placeholder="输入密码"
          />
        </div>

        <div v-if="error" class="text-sm text-red-500">{{ error }}</div>

        <div class="flex gap-2 pt-2">
          <button
            @click="close"
            class="flex-1 px-3 py-2 text-sm rounded transition-colors"
            :class="isDark ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'"
          >
            取消
          </button>
          <button
            @click="doLogin"
            :disabled="loggingIn || !loginId || !password"
            class="flex-1 px-3 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {{ loggingIn ? '登录中...' : '登录' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{
  visible: boolean;
  isDark: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'success'): void;
}>();

const loginId = ref('');
const password = ref('');
const loggingIn = ref(false);
const error = ref('');

function close() {
  emit('close');
  loginId.value = '';
  password.value = '';
  error.value = '';
}

async function doLogin() {
  if (!loginId.value || !password.value) return;
  loggingIn.value = true;
  error.value = '';

  try {
    const result = await chrome.runtime.sendMessage({
      type: 'MODERATION_LOGIN',
      data: { loginId: loginId.value, password: password.value },
    });

    if (result?.ok) {
      close();
      emit('success');
    } else {
      error.value = result?.error || '登录失败';
    }
  } catch (e: any) {
    error.value = e?.message || '通信失败';
  } finally {
    loggingIn.value = false;
  }
}
</script>
