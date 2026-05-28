<template>
  <!-- 使用 template 包裹，避免 v-if / v-else 之间空白节点导致 v-else 失效、已登录时整页空白 -->
  <template v-if="!isLoggedIn">
    <LoginView
      :login-form="loginForm"
      :login-error="loginError"
      :register-error="registerError"
      :register-submit="registerSubmit"
      @submit="submitLogin"
      @register-dialog-open="clearRegisterDialogError"
    />
  </template>
  <template v-else>
    <div class="app-shell">
      <PlatformHeader
        :current-user-id="currentUserId"
        :avatar-letter="avatarLetter"
        :unread-count="unreadNotificationCount"
        @logout="logout"
        @create-account="openCreateAccountDialog"
        @change-password="goToChangePassword"
        @open-notifications="openNotificationsDrawer"
      />

      <div class="platform-body">
        <PlatformSidebar
          :current-view="currentView"
          :user-role="userRole"
          :current-user-id="currentUserId"
          :avatar-letter="avatarLetter"
          @select-dashboard="goToDashboard"
          @select-workbench="goToWorkbench"
          @select-library="goToContentLibrary"
          @select-publish-tasks="goToPublishTasks"
          @select-accounts="goToAccounts"
        />

        <main class="platform-main">
          <div class="main-inner">
            <DashboardView
              v-if="currentView === 'dashboard'"
              :total-posts="dashboardStats.totalPosts"
              :published-posts="dashboardStats.publishedPosts"
              :accounts="dashboardStats.accounts"
              :pending-jobs="dashboardStats.pendingJobs"
              :activities="dashboardActivities"
              @go-workbench="goToWorkbench"
              @go-publish-tasks="goToPublishTasks"
              @go-library="goToContentLibrary"
              @go-accounts="goToAccounts"
              @refresh-activities="refreshDashboardActivities"
            />

            <AccountsManageView v-else-if="currentView === 'accounts'" />

            <WorkbenchList
              v-else-if="currentView === 'list'"
              :user-role="userRole"
              :active-tab="activeTab"
              :search-query="searchQuery"
              :show-filter="showFilter"
              :filter-category="filterCategory"
              :filter-date-range="filterDateRange"
              :total-pending-count="totalPendingCount"
              :pending-tab-count="articleStats.pending"
              :approved-tab-count="articleStats.approved"
              :rejected-tab-count="articleStats.rejected"
              :pending-articles="pendingArticles"
              :approved-articles="approvedArticles"
              :rejected-articles="rejectedArticles"
              :filtered-articles="filteredArticles"
              :highlight-title="highlightTitle"
              :highlight-author="highlightAuthor"
              @update:active-tab="activeTab = $event"
              @update:search-query="searchQuery = $event"
              @update:filter-category="filterCategory = $event"
              @update:filter-date-range="filterDateRange = $event"
              @toggle-filter="showFilter = !showFilter"
              @open-upload="openUploadDialog"
              @reset-filter="resetFilter"
              @go-detail="goToDetail"
            />

            <ReviewDetail
              v-else-if="currentView === 'detail' && detailArticle"
              :article="detailArticle"
              :user-role="userRole"
              :selected-platforms="selectedPlatforms"
              :platform-options="platformOptions"
              :publish-bundles="publishBundles"
              :selected-bundle-id="selectedBundleId"
              :refreshing-ai="reviewRefreshingAi"
              @back="goToWorkbench"
              @update:selected-platforms="selectedPlatforms = $event"
              @apply-bundle="applyBundlePlatforms"
              @approve="approveArticle"
              @reject="rejectArticle"
              @refresh-ai-review="refreshReviewAiPreReview"
            />

            <WriterArticleDetail
              v-else-if="currentView === 'writerArticleDetail' && (writerArticleDetail || writerUploadDraft)"
              :article="writerArticleDetail"
              :upload-draft="writerUploadDraft"
              :author-label="currentUserId"
              :submitting="writerSubmitting"
              :confirming-upload="writerUploadConfirming"
              :user-role="userRole"
              @back="goToContentLibrary"
              @refresh="refreshWriterArticleDetail"
              @submit="submitWriterArticle"
              @confirm-upload="confirmWriterUploadDraft"
            />

            <template v-else-if="currentView === 'contentLibrary'">
              <div class="content-library-header">
                <h2 class="content-header-title">内容库</h2>
                <p class="content-subtitle">上传的稿件与状态一览，支持查看与删除。</p>
                <button type="button" class="btn-upload" @click="openUploadDialog">
                  <span>📤</span> 上传文件
                </button>
              </div>
              <ContentLibraryTable
                :docs="contentLibraryDocs"
                @view="openDocumentFromLibrary"
                @feedback="viewFeedback"
                @delete="deleteDocument"
              />
            </template>

            <PublishTasksView
              v-else-if="currentView === 'publishTasks'"
              :tasks="publishTasks"
              :loading="publishTasksLoading"
              :user-role="userRole"
              @refresh="refreshPublishTasks"
              @retry="retryPublishTask"
              @dispatch="dispatchPublishTask"
              @cancel="cancelPublishTask"
            />

            <ChangePasswordView
              v-else-if="currentView === 'changePassword'"
              :current-user-id="currentUserId"
              :error="changePasswordError"
              :submit="changeCurrentPassword"
              :clear-error="clearChangePasswordError"
              @back="goToDashboard"
            />
          </div>
        </main>
      </div>

      <UploadDialog
        :visible="uploadDialogVisible"
        :writer-skips-dialog-submit="userRole === 'writer'"
        :form="uploadForm"
        @update:visible="uploadDialogVisible = $event"
        @file-change="handleFileChange"
        @submit="submitUpload"
      />

      <el-drawer
        v-model="notificationsDrawerVisible"
        title="通知中心"
        size="420px"
        destroy-on-close
        @open="refreshNotifications"
      >
        <div class="notifications-toolbar">
          <el-button link type="primary" :disabled="unreadNotificationCount === 0" @click="markAllNotificationsAsRead">
            全部已读
          </el-button>
        </div>
        <el-empty v-if="!notificationsLoading && notifications.length === 0" description="暂无通知" />
        <el-skeleton v-else-if="notificationsLoading" :rows="4" animated />
        <ul v-else class="notify-list">
          <li
            v-for="item in notifications"
            :key="item.id"
            class="notify-item"
            :class="{ 'notify-item--unread': !item.isRead }"
            @click="handleNotificationClick(item)"
          >
            <div class="notify-item-title">
              <span>{{ item.title }}</span>
              <span class="notify-item-time">{{ formatNotifyTime(item.createdAt) }}</span>
            </div>
            <p class="notify-item-message">{{ item.message }}</p>
          </li>
        </ul>
      </el-drawer>

      <el-dialog
        v-model="createAccountDialogVisible"
        title="创建新账户"
        width="420px"
        align-center
        destroy-on-close
        @open="clearCreateAccountError"
        @closed="resetCreateAccountForm"
      >
        <div class="login-form register-dialog-form">
          <div class="field">
            <label for="header-create-id">账号 ID</label>
            <input
              id="header-create-id"
              v-model.trim="createAccountForm.loginId"
              type="text"
              autocomplete="off"
              placeholder="请输入账号"
            />
          </div>
          <div class="field">
            <label for="header-create-pw">密码</label>
            <input
              id="header-create-pw"
              v-model="createAccountForm.password"
              type="password"
              autocomplete="new-password"
              placeholder="请输入密码"
            />
          </div>
          <div class="field">
            <label for="header-create-role">角色</label>
            <select id="header-create-role" v-model="createAccountForm.role">
              <option value="writer">写手</option>
              <option value="reviewer">审核员</option>
            </select>
          </div>
          <div class="login-error">{{ createAccountError }}</div>
        </div>
        <template #footer>
          <div class="register-dialog-footer">
            <el-button @click="createAccountDialogVisible = false">取消</el-button>
            <el-button type="primary" :loading="createAccountSubmitting" @click="submitCreateAccount">
              创建
            </el-button>
          </div>
        </template>
      </el-dialog>
    </div>
  </template>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useModeration } from '@/composables/useModeration'
import AccountsManageView from '@/components/AccountsManageView.vue'
import ChangePasswordView from '@/components/ChangePasswordView.vue'
import ContentLibraryTable from '@/components/ContentLibraryTable.vue'
import DashboardView from '@/components/DashboardView.vue'
import LoginView from '@/components/LoginView.vue'
import PlatformHeader from '@/components/PlatformHeader.vue'
import PlatformSidebar from '@/components/PlatformSidebar.vue'
import PublishTasksView from '@/components/PublishTasksView.vue'
import ReviewDetail from '@/components/ReviewDetail.vue'
import WriterArticleDetail from '@/components/WriterArticleDetail.vue'
import UploadDialog from '@/components/UploadDialog.vue'
import WorkbenchList from '@/components/WorkbenchList.vue'

const {
  isLoggedIn,
  loginForm,
  loginError,
  registerError,
  registerSubmit,
  clearRegisterDialogError,
  createAccountError,
  createAccountByReviewer,
  clearCreateAccountError,
  changePasswordError,
  changeCurrentPassword,
  clearChangePasswordError,
  submitLogin,
  currentUserId,
  avatarLetter,
  logout,
  userRole,
  currentView,
  detailArticle,
  writerArticleDetail,
  writerUploadDraft,
  writerSubmitting,
  writerUploadConfirming,
  activeTab,
  searchQuery,
  showFilter,
  filterCategory,
  filterDateRange,
  platformOptions,
  selectedPlatforms,
  publishBundles,
  selectedBundleId,
  applyBundlePlatforms,
  pendingArticles,
  approvedArticles,
  rejectedArticles,
  totalPendingCount,
  articleStats,
  filteredArticles,
  highlightTitle,
  highlightAuthor,
  resetFilter,
  goToDetail,
  goToWorkbench,
  goToDashboard,
  goToChangePassword,
  goToAccounts,
  goToContentLibrary,
  goToPublishTasks,
  dashboardStats,
  dashboardActivities,
  refreshDashboardActivities,
  notifications,
  notificationsLoading,
  unreadNotificationCount,
  refreshNotifications,
  markAllNotificationsAsRead,
  jumpByNotification,
  publishTasks,
  publishTasksLoading,
  refreshPublishTasks,
  retryPublishTask,
  dispatchPublishTask,
  cancelPublishTask,
  approveArticle,
  rejectArticle,
  contentLibraryDocs,
  viewFeedback,
  openDocumentFromLibrary,
  refreshWriterArticleDetail,
  submitWriterArticle,
  confirmWriterUploadDraft,
  deleteDocument,
  uploadDialogVisible,
  uploadForm,
  openUploadDialog,
  handleFileChange,
  submitUpload,
  refreshReviewAiPreReview,
  reviewRefreshingAi,
} = useModeration()

const notificationsDrawerVisible = ref(false)
const createAccountDialogVisible = ref(false)
const createAccountSubmitting = ref(false)
const createAccountForm = reactive({
  loginId: '',
  password: '',
  role: 'writer' as 'writer' | 'reviewer',
})

function resetCreateAccountForm() {
  createAccountForm.loginId = ''
  createAccountForm.password = ''
  createAccountForm.role = 'writer'
  createAccountSubmitting.value = false
}

function openCreateAccountDialog() {
  if (userRole.value !== 'reviewer') {
    ElMessage.warning('仅审核员可创建新账户')
    return
  }
  clearCreateAccountError()
  createAccountDialogVisible.value = true
}

function openNotificationsDrawer() {
  notificationsDrawerVisible.value = true
}

async function handleNotificationClick(item: (typeof notifications.value)[number]) {
  await jumpByNotification(item)
  notificationsDrawerVisible.value = false
}

function formatNotifyTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function submitCreateAccount() {
  const loginId = createAccountForm.loginId.trim()
  if (!loginId) {
    ElMessage.warning('请输入账号 ID')
    return
  }
  if (!createAccountForm.password) {
    ElMessage.warning('请输入密码')
    return
  }
  createAccountSubmitting.value = true
  try {
    const ok = await createAccountByReviewer({
      loginId,
      password: createAccountForm.password,
      role: createAccountForm.role,
    })
    if (ok) {
      createAccountDialogVisible.value = false
      resetCreateAccountForm()
    }
  } finally {
    createAccountSubmitting.value = false
  }
}
</script>
