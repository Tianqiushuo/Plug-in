<template>
  <header class="platform-header">
    <div class="header-left">
      <div class="header-logo">稿</div>
      <span class="header-title">文章管理中心</span>
    </div>
    <div class="header-right">
      <div class="header-notify" title="通知" @click="emit('open-notifications')">
        📬
        <span v-if="unreadCount > 0" class="header-notify-dot"></span>
        <span v-if="unreadCount > 0" class="header-notify-badge">
          {{ unreadCount > 99 ? '99+' : unreadCount }}
        </span>
      </div>
      <el-dropdown trigger="click" @command="onMenuCommand">
        <div
          class="header-avatar"
          :title="'当前用户：' + currentUserId"
        >
          {{ avatarLetter }}
        </div>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="create-account">创建新账户</el-dropdown-item>
            <el-dropdown-item command="change-password">修改密码</el-dropdown-item>
            <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </header>
</template>

<script setup lang="ts">
defineProps<{
  currentUserId: string
  avatarLetter: string
  unreadCount: number
}>()

const emit = defineEmits<{
  logout: []
  'create-account': []
  'change-password': []
  'open-notifications': []
}>()

function onMenuCommand(command: string) {
  if (command === 'logout') {
    emit('logout')
    return
  }
  if (command === 'create-account') {
    emit('create-account')
    return
  }
  if (command === 'change-password') {
    emit('change-password')
  }
}
</script>
