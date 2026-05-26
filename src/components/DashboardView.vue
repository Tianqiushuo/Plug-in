<template>
  <div class="dashboard-page">
    <h2 class="content-header-title dashboard-title">仪表盘</h2>

    <div class="dash-stat-grid">
      <div v-for="card in statCards" :key="card.key" class="dash-stat-card">
        <div class="dash-stat-label">{{ card.label }}</div>
        <div class="dash-stat-value">{{ card.value }}</div>
      </div>
    </div>

    <div class="dash-panel">
      <div class="dash-panel-header">
        <span class="dash-panel-title">最近活动</span>
        <button type="button" class="btn-filter" @click="emit('refresh-activities')">🔄 刷新</button>
      </div>
      <div v-if="activities.length === 0" class="dash-empty">暂无活动记录</div>
      <ul v-else class="dash-timeline">
        <li
          v-for="a in activities"
          :key="a.id"
          class="dash-timeline-item"
          :class="`dash-timeline-item--${a.type}`"
        >
          <span class="dash-timeline-icon">{{ a.icon }}</span>
          <div class="dash-timeline-body">
            <p class="dash-timeline-msg">{{ a.message }}</p>
            <time class="dash-timeline-time">{{ formatTime(a.timestamp) }}</time>
          </div>
        </li>
      </ul>
    </div>

    <div class="dash-panel">
      <div class="dash-panel-header">
        <span class="dash-panel-title">快速操作</span>
      </div>
      <div class="dash-quick-actions">
        <button type="button" class="btn-upload" @click="emit('go-workbench')">📋 前往审核</button>
        <button type="button" class="btn-filter" @click="emit('go-publish-tasks')">🚀 发布任务</button>
        <button type="button" class="btn-filter" @click="emit('go-library')">📁 内容库</button>
        <button type="button" class="btn-filter" @click="emit('go-accounts')">👤 账号管理</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DashboardActivity } from '@/composables/useModeration'

const props = defineProps<{
  totalPosts: number
  publishedPosts: number
  accounts: number
  pendingJobs: number
  activities: DashboardActivity[]
}>()

const emit = defineEmits<{
  'go-workbench': []
  'go-publish-tasks': []
  'go-library': []
  'go-accounts': []
  'refresh-activities': []
}>()

const statCards = computed(() => [
  { key: 'posts', label: '内容库稿件', value: props.totalPosts },
  { key: 'pub', label: '已通过审核', value: props.publishedPosts },
  { key: 'acc', label: '绑定账号', value: props.accounts },
  { key: 'pend', label: '待审核', value: props.pendingJobs },
])

function formatTime(ts: number) {
  const diff = Date.now() - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<style scoped>
.dashboard-page {
  max-width: 1100px;
}

.dashboard-title {
  margin-bottom: 20px;
}

.dash-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

@media (max-width: 900px) {
  .dash-stat-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.dash-stat-card {
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 18px 20px;
  border: 1px solid var(--border-color);
}

.dash-stat-label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.dash-stat-value {
  font-size: 26px;
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.dash-panel {
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  border: 1px solid var(--border-color);
  margin-bottom: 20px;
  overflow: hidden;
}

.dash-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-color);
  background: #fafbfc;
}

.dash-panel-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.dash-empty {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-muted);
  font-size: 14px;
}

.dash-timeline {
  list-style: none;
  margin: 0;
  padding: 12px 0;
}

.dash-timeline-item {
  display: flex;
  gap: 14px;
  padding: 12px 18px;
  border-bottom: 1px solid #f3f4f6;
}

.dash-timeline-item:last-child {
  border-bottom: none;
}

.dash-timeline-icon {
  font-size: 18px;
  line-height: 1.4;
  flex-shrink: 0;
}

.dash-timeline-body {
  min-width: 0;
}

.dash-timeline-msg {
  font-size: 14px;
  color: var(--text-primary);
  line-height: 1.5;
  margin-bottom: 4px;
}

.dash-timeline-time {
  font-size: 12px;
  color: var(--text-muted);
}

.dash-timeline-item--success .dash-timeline-msg {
  color: #15803d;
}

.dash-timeline-item--warning .dash-timeline-msg {
  color: #b45309;
}

.dash-timeline-item--error .dash-timeline-msg {
  color: #b91c1c;
}

.dash-quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 18px;
}
</style>
