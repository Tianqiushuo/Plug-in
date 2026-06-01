<template>
  <div class="accounts-page">
    <h2 class="content-header-title accounts-title">账号管理</h2>

    <!-- 桥接状态 -->
    <div class="bridge-row">
      <span class="bridge-label">SyncCaster Bridge：</span>
      <el-tag :type="bridgeTagType" size="small" effect="light">{{ bridgeStatusText }}</el-tag>
      <button type="button" class="btn-filter" :disabled="bridgeChecking" @click="checkBridge">
        {{ bridgeChecking ? '检查中…' : '检查桥接' }}
      </button>
    </div>

    <p class="accounts-hint">
      账号数据通过浏览器扩展的 SyncCaster 桥接实时读取。扩展端绑定的平台账号会自动同步到管理端；
      「检测」由 mod_pl-api 直接向平台登录端点发起校验，不依赖扩展。
    </p>

    <!-- 已绑定账号 -->
    <section class="accounts-section">
      <div class="accounts-section-head">
        <div class="accounts-section-head-left">
          <span class="accounts-section-title">已绑定账号</span>
          <span class="accounts-count">{{ demoAccounts.length }}</span>
        </div>
        <button
          v-if="demoAccounts.length > 0"
          type="button"
          class="btn-filter"
          :disabled="refreshing"
          @click="onRefreshAll"
        >
          {{ refreshing ? '刷新中…' : '刷新' }}
        </button>
      </div>

      <div v-if="demoAccounts.length === 0" class="accounts-empty">
        暂无绑定账号，请在扩展端（浏览器插件）中绑定平台账号
      </div>

      <div v-else class="account-grid">
        <div v-for="account in demoAccounts" :key="account.id" class="account-row">
          <div class="account-left">
            <div class="account-avatar">
              <span class="avatar-text">{{ getAccountInitial(account) }}</span>
            </div>
            <span
              class="account-name"
              :title="`访问 ${account.nickname} 的主页`"
              @click="goToUserProfile(account)"
            >
              {{ account.nickname }}
            </span>
            <el-tag size="small" effect="plain">{{ getPlatformName(account.platform) }}</el-tag>
          </div>
          <div class="account-right">
            <el-tag v-if="isDefaultPublishAccount(account)" type="success" size="small" effect="light">
              默认发布
            </el-tag>
            <button
              v-else
              type="button"
              class="btn-linkish"
              @click="onSetDefault(account)"
            >
              设为默认
            </button>

            <el-tooltip
              v-if="account.status === 'expired'"
              :content="account.lastError || '登录已失效'"
              placement="top"
            >
              <span class="status-dot status-error" />
            </el-tooltip>
            <el-tooltip
              v-else-if="isAccountExpiringSoon(account)"
              :content="`登录将在 ${formatExpiresIn(account.cookieExpiresAt)} 后过期`"
              placement="top"
            >
              <span class="status-dot status-warning" />
            </el-tooltip>
            <span v-else class="status-dot status-success" />

            <button
              v-if="account.status === 'expired' || isAccountExpiringSoon(account)"
              type="button"
              class="btn-filter"
              @click="onRelogin(account)"
            >
              重新登录
            </button>
            <button
              type="button"
              class="btn-linkish"
              @click="onSwitch(account)"
            >
              切换账号
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- 未绑定平台 -->
    <section class="accounts-section">
      <div class="accounts-section-head">
        <div class="accounts-section-head-left">
          <span class="accounts-section-title">未绑定平台</span>
          <span class="accounts-count">{{ unboundPlatforms.length }}</span>
        </div>
      </div>

      <div v-if="unboundPlatforms.length === 0" class="accounts-empty">所有平台均已绑定账号</div>

      <div v-else class="platform-grid">
        <div v-for="platform in unboundPlatforms" :key="platform.id" class="platform-row">
          <div class="platform-left">
            <div class="platform-avatar-sm">
              <span>{{ platform.name.slice(0, 1) }}</span>
            </div>
            <span class="platform-name">{{ platform.name }}</span>
          </div>
          <button type="button" class="btn-upload btn-upload--sm" @click="onBind(platform.id)">
            去绑定
          </button>
        </div>
      </div>
    </section>

    <!-- 绑定对话框 -->
    <el-dialog
      v-model="bindDialogVisible"
      :title="bindDialogTitle"
      width="440px"
      destroy-on-close
      align-center
      @closed="onBindDialogClosed"
    >
      <el-form ref="bindFormRef" :model="bindForm" :rules="bindRules" label-position="top" @submit.prevent>
        <el-form-item label="登录账号" prop="loginId">
          <el-input
            v-model="bindForm.loginId"
            autocomplete="username"
            placeholder="请输入该平台登录账号"
            clearable
          />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input
            v-model="bindForm.password"
            type="password"
            show-password
            autocomplete="current-password"
            placeholder="请输入密码"
            clearable
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="bind-footer">
          <el-button :loading="bindChecking" @click="checkBindCredentials">检测</el-button>
          <div class="bind-footer-right">
            <el-button @click="bindDialogVisible = false">取消</el-button>
            <el-button type="primary" :loading="bindSubmitting" @click="submitBind">确定绑定</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import { useDemoPlatformAccounts, type DemoBoundAccount } from '@/composables/useDemoPlatformAccounts'
import { isRemoteAgentAvailable, SyncCasterAgentError } from '@/services/syncCasterAgent'
import { platformUserUrls } from '@/synccaster/platformsCatalog'

const {
  demoAccounts,
  unboundPlatforms,
  getPlatformName,
  isDefaultPublishAccount,
  setDefaultPublishAccount,
  bindDemoPlatform,
  verifyDemoPlatformCredentials,
  reloginDemoAccount,
  switchDemoAccount,
  refreshAllDemo,
} = useDemoPlatformAccounts()

const refreshing = ref(false)
const bridgeStatus = ref<'unknown' | 'ok' | 'down'>('unknown')
const bridgeChecking = ref(false)

const bridgeStatusText = computed(() => {
  if (bridgeStatus.value === 'ok') return '已连接'
  if (bridgeStatus.value === 'down') return '未连接'
  return '未检测'
})

const bridgeTagType = computed(() => {
  if (bridgeStatus.value === 'ok') return 'success'
  if (bridgeStatus.value === 'down') return 'danger'
  return 'info'
})

/** 绑定对话框 */
const bindDialogVisible = ref(false)
const bindTargetPlatformId = ref('')
const bindForm = reactive({ loginId: '', password: '' })
const bindFormRef = ref<FormInstance>()
const bindSubmitting = ref(false)
const bindChecking = ref(false)

const bindDialogTitle = computed(() => {
  const id = bindTargetPlatformId.value
  if (!id) return '绑定平台账号'
  return `绑定「${getPlatformName(id)}」账号`
})

const bindRules: FormRules = {
  loginId: [{ required: true, message: '请输入登录账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

function getAccountInitial(account: DemoBoundAccount): string {
  return (account.nickname || '?').slice(0, 1).toUpperCase()
}

function isAccountExpiringSoon(account: DemoBoundAccount): boolean {
  if (!account.cookieExpiresAt) return false
  const threshold = 24 * 60 * 60 * 1000
  const d = account.cookieExpiresAt - Date.now()
  return d > 0 && d < threshold
}

function formatExpiresIn(expiresAt?: number): string {
  if (!expiresAt) return '未知'
  const diff = expiresAt - Date.now()
  if (diff <= 0) return '已过期'
  const hours = Math.floor(diff / (60 * 60 * 1000))
  const minutes = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000))
  return hours > 0 ? `${hours}小时${minutes}分钟` : `${minutes}分钟`
}

async function onRefreshAll() {
  refreshing.value = true
  try {
    await refreshAllDemo()
  } finally {
    refreshing.value = false
  }
}

async function onSetDefault(account: DemoBoundAccount) {
  await setDefaultPublishAccount(account)
}

async function onRelogin(account: DemoBoundAccount) {
  await reloginDemoAccount(account)
}

async function onSwitch(account: DemoBoundAccount) {
  await switchDemoAccount(account)
}

/** 去个人主页 */
function goToUserProfile(account: DemoBoundAccount) {
  const urlFn = platformUserUrls[account.platform]
  if (!urlFn) return
  const uid = account.loginId || ''
  const url = urlFn(uid)
  if (url) window.open(url, '_blank')
}

/** 打开绑定对话框 */
function onBind(platformId: string) {
  bindTargetPlatformId.value = platformId
  bindForm.loginId = ''
  bindForm.password = ''
  bindDialogVisible.value = true
}

function onBindDialogClosed() {
  bindTargetPlatformId.value = ''
  bindForm.loginId = ''
  bindForm.password = ''
  bindFormRef.value?.resetFields()
}

/** 检测凭证 */
async function checkBindCredentials() {
  if (!bindFormRef.value || !bindTargetPlatformId.value) return
  try {
    await bindFormRef.value.validate()
  } catch {
    return
  }
  bindChecking.value = true
  try {
    await verifyDemoPlatformCredentials(bindTargetPlatformId.value, {
      loginId: bindForm.loginId,
      password: bindForm.password,
    })
  } finally {
    bindChecking.value = false
  }
}

/** 提交绑定 */
async function submitBind() {
  if (!bindFormRef.value || !bindTargetPlatformId.value) return
  try {
    await bindFormRef.value.validate()
  } catch {
    return
  }
  bindSubmitting.value = true
  try {
    await bindDemoPlatform(bindTargetPlatformId.value, {
      loginId: bindForm.loginId,
      password: bindForm.password,
    })
    bindDialogVisible.value = false
  } finally {
    bindSubmitting.value = false
  }
}

async function checkBridge() {
  bridgeChecking.value = true
  try {
    const available = await isRemoteAgentAvailable()
    if (!available) {
      bridgeStatus.value = 'down'
      ElMessage.warning('扩展未连接到服务器，请确保扩展已安装并登录')
      return
    }
    bridgeStatus.value = 'ok'
    ElMessage.success('扩展已连接')
  } catch (e: unknown) {
    bridgeStatus.value = 'down'
    const msg = e instanceof SyncCasterAgentError ? e.message : '连接检查失败'
    ElMessage.warning(msg)
  } finally {
    bridgeChecking.value = false
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  void checkBridge()
  // 每 5 秒从 bridge 轮询账号变更
  pollTimer = setInterval(() => {
    void refreshAllDemo(true)
  }, 5000)
})

onUnmounted(() => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
})
</script>

<style scoped>
.accounts-page {
  max-width: 960px;
}

.accounts-title {
  margin-bottom: 8px;
}

.bridge-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.bridge-label {
  font-size: 13px;
  color: var(--text-secondary);
}

.accounts-hint {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 22px;
  line-height: 1.55;
}

.accounts-section {
  margin-bottom: 28px;
}

.accounts-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border-color);
}

.accounts-section-head-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.accounts-section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.accounts-count {
  font-size: 12px;
  color: var(--text-muted);
  background: #f3f4f6;
  padding: 2px 8px;
  border-radius: 10px;
}

.accounts-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 14px;
  background: #fafbfc;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-color);
}

.account-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

@media (max-width: 720px) {
  .account-grid {
    grid-template-columns: 1fr;
  }
}

.account-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  box-shadow: var(--shadow-sm);
}

.account-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.account-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f6ef7, #6c8cff);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-text {
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.account-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 140px;
  cursor: pointer;
}

.account-name:hover {
  color: #4f6ef7;
}

.account-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.btn-linkish {
  border: none;
  background: none;
  color: #4f6ef7;
  font-size: 13px;
  cursor: pointer;
  padding: 4px 6px;
}

.btn-linkish:hover {
  text-decoration: underline;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.status-success {
  background: #22c55e;
}

.status-warning {
  background: #f59e0b;
}

.status-error {
  background: #ef4444;
}

.platform-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

@media (max-width: 900px) {
  .platform-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 560px) {
  .platform-grid {
    grid-template-columns: 1fr;
  }
}

.platform-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  background: var(--card-bg);
  border: 1px solid var(--border-color);
}

.platform-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.platform-avatar-sm {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #e5e7eb;
  font-size: 11px;
  font-weight: 600;
  color: #4b5563;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.platform-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
}

.btn-upload--sm {
  padding: 6px 14px;
  font-size: 12px;
}

.bind-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}

.bind-footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
