<template>
  <aside class="platform-sidebar">
    <nav class="sidebar-menu">
      <div
        class="sidebar-menu-item"
        :class="{ active: currentView === 'dashboard' }"
        @click="emit('select-dashboard')"
      >
        <span class="menu-icon">📊</span> 仪表盘
      </div>
      <div
        class="sidebar-menu-item"
        :class="{ active: currentView === 'list' || currentView === 'detail' }"
        @click="emit('select-workbench')"
      >
        <span class="menu-icon">📋</span> 文章审核工作台
      </div>
      <div
        class="sidebar-menu-item"
        :class="{ active: currentView === 'contentLibrary' || currentView === 'writerArticleDetail' }"
        @click="emit('select-library')"
      >
        <span class="menu-icon">📁</span> 内容库
      </div>
      <div
        class="sidebar-menu-item"
        :class="{ active: currentView === 'publishTasks' }"
        @click="emit('select-publish-tasks')"
      >
        <span class="menu-icon">🚀</span> 发布任务中心
      </div>
      <div
        class="sidebar-menu-item"
        :class="{ active: currentView === 'accounts' }"
        @click="emit('select-accounts')"
      >
        <span class="menu-icon">👤</span> 账号管理
      </div>
    </nav>
    <div class="sidebar-user-area">
      <span class="sidebar-user-dept">内容运营部</span>
      <span class="sidebar-user-name">
        <span class="sidebar-user-avatar">{{ avatarLetter }}</span>
        {{ userRole === 'reviewer' ? '管理员' : '写手' }} · {{ currentUserId }}
      </span>
    </div>
  </aside>
</template>

<script setup lang="ts">
import type { ViewId } from '@/composables/useModeration'

defineProps<{
  currentView: ViewId
  userRole: 'reviewer' | 'writer'
  currentUserId: string
  avatarLetter: string
}>()

const emit = defineEmits<{
  'select-dashboard': []
  'select-workbench': []
  'select-library': []
  'select-publish-tasks': []
  'select-accounts': []
}>()
</script>
