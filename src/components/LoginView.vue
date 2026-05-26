<template>
  <div class="login-screen">
    <div class="login-card">
      <div class="login-card-header">
        <div class="login-logo">稿</div>
        <div class="login-title">文章管理中心</div>
        <p class="login-sub">登录后可在本页上传稿件并管理文件库</p>
      </div>
      <form class="login-form" @submit.prevent="$emit('submit')">
        <div class="field">
          <label for="login-id">账号 ID</label>
          <input
            id="login-id"
            v-model.trim="loginForm.id"
            type="text"
            autocomplete="username"
            placeholder="请输入账号"
          />
        </div>
        <div class="field">
          <label for="login-pw">密码</label>
          <input
            id="login-pw"
            v-model="loginForm.password"
            type="password"
            autocomplete="current-password"
            placeholder="请输入密码"
          />
        </div>
        <div class="login-error">{{ loginError }}</div>
        <button type="submit" class="btn-login">登 录</button>
        <div class="login-register-row">
          <button type="button" class="btn-register-link" @click="openRegister">注册</button>
        </div>
      </form>
    </div>

    <el-dialog
      v-model="registerVisible"
      title="注册写手账号"
      width="400px"
      align-center
      destroy-on-close
      class="login-register-dialog"
      @open="emit('register-dialog-open')"
      @closed="resetRegisterForm"
    >
      <p class="register-dialog-hint">未登录仅可注册「写手」角色；审核员账号需由已登录审核员在后台创建。</p>
      <div class="login-form register-dialog-form">
        <div class="field">
          <label for="reg-id">账号 ID</label>
          <input
            id="reg-id"
            v-model.trim="regForm.id"
            type="text"
            autocomplete="off"
            placeholder="请输入账号"
          />
        </div>
        <div class="field">
          <label for="reg-pw">密码</label>
          <input
            id="reg-pw"
            v-model="regForm.password"
            type="password"
            autocomplete="new-password"
            placeholder="请输入密码"
          />
        </div>
        <div class="field">
          <label for="reg-pw2">确认密码</label>
          <input
            id="reg-pw2"
            v-model="regForm.password2"
            type="password"
            autocomplete="new-password"
            placeholder="请再次输入密码"
          />
        </div>
        <div class="login-error">{{ registerError }}</div>
      </div>
      <template #footer>
        <div class="register-dialog-footer">
          <el-button @click="registerVisible = false">取消</el-button>
          <el-button type="primary" :loading="registerLoading" @click="confirmRegister"> 注册 </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

const props = defineProps<{
  loginForm: { id: string; password: string }
  loginError: string
  registerError: string
  registerSubmit: (payload: { loginId: string; password: string }) => Promise<boolean>
}>()

const emit = defineEmits<{
  submit: []
  'register-dialog-open': []
}>()

const registerVisible = ref(false)
const registerLoading = ref(false)
const regForm = reactive({
  id: '',
  password: '',
  password2: '',
})

function openRegister() {
  emit('register-dialog-open')
  registerVisible.value = true
}

function resetRegisterForm() {
  regForm.id = ''
  regForm.password = ''
  regForm.password2 = ''
  registerLoading.value = false
}

async function confirmRegister() {
  const id = regForm.id.trim()
  if (!id) {
    ElMessage.warning('请输入账号 ID')
    return
  }
  if (!regForm.password) {
    ElMessage.warning('请输入密码')
    return
  }
  if (regForm.password !== regForm.password2) {
    ElMessage.warning('两次输入的密码不一致')
    return
  }
  registerLoading.value = true
  try {
    const ok = await props.registerSubmit({ loginId: id, password: regForm.password })
    if (ok) {
      registerVisible.value = false
      resetRegisterForm()
    }
  } finally {
    registerLoading.value = false
  }
}
</script>

<style scoped>
.login-register-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.btn-register-link {
  padding: 0;
  border: none;
  background: none;
  font-size: 14px;
  font-weight: 500;
  color: #4f6ef7;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.btn-register-link:hover {
  color: #3d5ae6;
}

.register-dialog-hint {
  font-size: 12px;
  color: var(--text-muted, #9ca3af);
  line-height: 1.5;
  margin: -6px 0 16px;
}

.register-dialog-form {
  margin-bottom: 0;
}

.register-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
