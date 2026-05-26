<template>
  <div class="change-password-page">
    <div class="content-header change-password-header">
      <div>
        <h2 class="content-header-title">修改密码</h2>
        <p class="change-password-subtitle">为当前账号更新登录密码，提交前请确认两次新密码一致。</p>
      </div>
      <button type="button" class="btn-filter" @click="emit('back')">返回</button>
    </div>

    <section class="change-password-card">
      <div class="change-password-account">
        <div class="change-password-avatar">{{ currentUserId.slice(0, 1).toUpperCase() }}</div>
        <div>
          <div class="change-password-account-label">当前账号</div>
          <div class="change-password-account-id">{{ currentUserId }}</div>
        </div>
      </div>

      <form class="login-form change-password-form" @submit.prevent="confirmChange">
        <div class="field">
          <label for="change-current-password">原密码</label>
          <input
            id="change-current-password"
            v-model="form.currentPassword"
            type="password"
            autocomplete="current-password"
            placeholder="请输入原密码"
            @input="clearMessages"
          />
        </div>
        <div class="field">
          <label for="change-new-password">新密码</label>
          <input
            id="change-new-password"
            v-model="form.newPassword"
            type="password"
            autocomplete="new-password"
            placeholder="请输入新密码"
            @input="clearMessages"
          />
        </div>
        <div class="field">
          <label for="change-confirm-password">确认新密码</label>
          <input
            id="change-confirm-password"
            v-model="form.confirmNewPassword"
            type="password"
            autocomplete="new-password"
            placeholder="请再次输入新密码"
            @input="clearMessages"
          />
        </div>

        <div class="login-error">{{ localError || error }}</div>

        <div class="change-password-actions">
          <button type="button" class="btn-filter" :disabled="submitting" @click="emit('back')">
            取消
          </button>
          <button type="submit" class="btn-upload" :disabled="submitting">
            {{ submitting ? '提交中...' : '保存修改' }}
          </button>
        </div>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'

const props = defineProps<{
  currentUserId: string
  error: string
  submit: (payload: {
    currentPassword: string
    newPassword: string
    confirmNewPassword: string
  }) => Promise<boolean>
  clearError: () => void
}>()

const emit = defineEmits<{
  back: []
}>()

const submitting = ref(false)
const localError = ref('')
const form = reactive({
  currentPassword: '',
  newPassword: '',
  confirmNewPassword: '',
})

function clearMessages() {
  localError.value = ''
  props.clearError()
}

function resetForm() {
  form.currentPassword = ''
  form.newPassword = ''
  form.confirmNewPassword = ''
}

async function confirmChange() {
  clearMessages()
  if (!form.currentPassword) {
    localError.value = '请输入原密码'
    return
  }
  if (!form.newPassword) {
    localError.value = '请输入新密码'
    return
  }
  if (form.newPassword !== form.confirmNewPassword) {
    localError.value = '两次输入的新密码不一致'
    return
  }

  submitting.value = true
  try {
    const ok = await props.submit({ ...form })
    if (ok) {
      resetForm()
      emit('back')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.change-password-page {
  max-width: 760px;
}

.change-password-header {
  margin-bottom: 18px;
}

.change-password-subtitle {
  margin-top: 6px;
  color: var(--text-muted);
  font-size: 13px;
}

.change-password-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 28px;
}

.change-password-account {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 20px;
  margin-bottom: 22px;
  border-bottom: 1px solid var(--border-color);
}

.change-password-avatar {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f6ef7, #6c8cff);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 700;
  font-size: 18px;
}

.change-password-account-label {
  color: var(--text-muted);
  font-size: 12px;
  margin-bottom: 4px;
}

.change-password-account-id {
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.change-password-form {
  max-width: 420px;
}

.change-password-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.change-password-actions .btn-upload,
.change-password-actions .btn-filter {
  min-width: 96px;
  justify-content: center;
}

.change-password-actions button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
  box-shadow: none;
  transform: none;
}
</style>
