<template>
  <div class="task-page">
    <div class="task-header">
      <div>
        <h2 class="content-header-title">发布任务中心</h2>
        <p class="content-subtitle">统一查看桥接发布任务状态，支持刷新、重试与取消。</p>
      </div>
      <button type="button" class="btn-filter" :disabled="loading" @click="emit('refresh')">
        {{ loading ? '刷新中...' : '🔄 刷新任务' }}
      </button>
    </div>

    <div class="task-filter-row">
      <label class="task-filter-item">
        状态：
        <select v-model="stateFilter">
          <option value="all">全部</option>
          <option value="dispatching">下发中</option>
          <option value="pending_manual_confirm">待人工确认</option>
          <option value="failed">失败</option>
          <option value="published">已发布</option>
        </select>
      </label>
      <label class="task-filter-item">
        时间：
        <select v-model="dateRangeFilter">
          <option value="all">全部时间</option>
          <option value="1">最近 1 天</option>
          <option value="3">最近 3 天</option>
          <option value="7">最近 7 天</option>
          <option value="30">最近 30 天</option>
        </select>
      </label>
      <span class="task-filter-count">当前 {{ filteredTasks.length }} / {{ tasks.length }} 条</span>
    </div>

    <div v-if="filteredTasks.length === 0" class="task-empty">
      <p class="task-empty-main">
        暂无匹配任务。可调整筛选条件，或确认已在<strong>文章审核工作台</strong>通过审核并下发发布。
      </p>
      <p class="task-empty-hint">
        说明：本页只读 <strong>mod_pl-api 数据库</strong>里的发布任务（审核通过时写入）。浏览器插件里的「任务中心」读的是
        <strong>本机 SyncCaster 桥接</strong>上的任务，两边不是同一份列表；仅在插件里创建、或未连上当前后端时，这里可能为空。
      </p>
      <p class="task-empty-hint">
        若以「写手」账号登录，仅展示<strong>本人稿件</strong>对应的任务；审核员可查看全部。
      </p>
      <p v-if="tasks.length > 0" class="task-empty-hint">
        当前已加载 {{ tasks.length }} 条，均被上方「状态 / 时间」筛选排除，请改为「全部」或扩大时间范围。
      </p>
    </div>

    <div v-else class="task-list">
      <article v-for="task in filteredTasks" :key="task.id" class="task-card">
        <div class="task-card-top">
          <div class="task-main">
            <h3 class="task-title">{{ task.articleTitle || `文章 #${task.articleId ?? '-'}` }}</h3>
            <p class="task-meta">
              <span>ReqKey: {{ task.clientRequestId || '-' }}</span>
              <span>Job: {{ task.jobId || '-' }}</span>
              <span>Post: {{ task.postId || '-' }}</span>
              <span>平台: {{ task.targetLabels.join('、') || '-' }}</span>
            </p>
            <p
              class="task-trace"
              :class="bridgeTraceClass(task)"
            >
              桥接追踪：{{ bridgeTraceText(task) }}
            </p>
          </div>
          <span class="task-state" :class="`task-state--${task.state}`">{{ stateText(task.state) }}</span>
        </div>

        <p class="task-summary">{{ task.resultSummary }}</p>
        <p v-if="task.state === 'failed' && task.error" class="task-error">错误：{{ task.error }}</p>

        <div v-if="task.results.length" class="platform-results">
          <div v-for="r in sortedResults(task)" :key="`${task.id}_${r.platform}`" class="platform-row">
            <div class="platform-main">
              <span class="platform-name">{{ platformName(task, r.platform) }}</span>
              <span class="platform-state" :class="`platform-state--${r.status}`">{{ resultText(r.status) }}</span>
              <span v-if="r.accountId" class="platform-account">账号: {{ r.accountId }}</span>
            </div>
            <div class="platform-actions">
              <span v-if="task.state === 'failed' && r.error" class="platform-error">{{ r.error }}</span>
            </div>
          </div>
        </div>

        <div class="task-footer">
          <span class="task-time">更新时间：{{ formatTime(task.updatedAt) }}</span>
          <div class="task-actions">
            <button
              type="button"
              class="btn-filter"
              :disabled="props.userRole !== 'reviewer'"
              @click="emit('retry', task)"
            >
              重试
            </button>
            <button
              v-if="task.selectionMode === 'publisher_select' && !task.jobId"
              type="button"
              class="btn-filter"
              :disabled="props.userRole !== 'reviewer'"
              @click="emit('dispatch', task)"
            >
              选平台下发
            </button>
            <button
              type="button"
              class="btn-filter"
              :disabled="props.userRole !== 'reviewer' || task.state !== 'pending_manual_confirm'"
              @click="emit('cancel', task)"
            >
              取消
            </button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PublishTask } from '@/composables/useModeration'

const props = defineProps<{
  tasks: PublishTask[]
  loading: boolean
  userRole: 'reviewer' | 'writer'
}>()

const emit = defineEmits<{
  refresh: []
  retry: [task: PublishTask]
  dispatch: [task: PublishTask]
  cancel: [task: PublishTask]
}>()

const stateFilter = ref<'all' | PublishTask['state']>('all')
const dateRangeFilter = ref<'all' | '1' | '3' | '7' | '30'>('30')

const filteredTasks = computed(() => {
  const days = dateRangeFilter.value === 'all' ? 0 : Number(dateRangeFilter.value)
  const cutoff = days > 0 ? Date.now() - days * 24 * 60 * 60 * 1000 : 0
  return props.tasks.filter((t) => {
    const stateOk = stateFilter.value === 'all' || t.state === stateFilter.value
    const created = t.createdAt
    const timeOk =
      cutoff === 0 || !Number.isFinite(created) || created >= cutoff
    return stateOk && timeOk
  })
})

function stateText(state: PublishTask['state']) {
  if (state === 'published') return '已发布'
  if (state === 'failed') return '失败'
  if (state === 'dispatching') return '下发中'
  return '待人工确认'
}

function resultText(status: PublishTask['results'][number]['status']) {
  if (status === 'published') return '已发布'
  if (status === 'failed') return '失败'
  return '待人工确认'
}

function platformName(task: PublishTask, platformId: string) {
  const idx = task.targets.findIndex((t) => t.platform === platformId)
  if (idx >= 0 && task.targetLabels[idx]) return task.targetLabels[idx]
  return platformId
}

function sortedResults(task: PublishTask) {
  const order = task.targets.map((t) => t.platform)
  return [...task.results].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform))
}

function hasBridgeJob(task: PublishTask) {
  return Boolean(task.jobId && task.jobId.trim() && task.postId && task.postId.trim())
}

function isEmbeddedBridgeId(id: string | undefined) {
  if (!id) return false
  return id.startsWith('job_') || id.startsWith('post_')
}

function hasJobMissingError(task: PublishTask) {
  const text = `${task.error || ''} ${task.resultSummary || ''}`.toLowerCase()
  return text.includes('job not found') || text.includes('job_not_found')
}

function bridgeTraceClass(task: PublishTask) {
  // 新流程：审核通过待发布，无 jobId 是正常状态
  if (task.state === 'pending_manual_confirm' && !hasBridgeJob(task)) {
    return 'task-trace--ready'
  }
  if (task.traceSource === 'recovered') return 'task-trace--warn'
  if (!hasBridgeJob(task)) return 'task-trace--missing'
  if (task.traceSource === 'missing') return 'task-trace--missing'
  if (isEmbeddedBridgeId(task.jobId) || isEmbeddedBridgeId(task.postId) || hasJobMissingError(task)) {
    return 'task-trace--warn'
  }
  return 'task-trace--ready'
}

function bridgeTraceText(task: PublishTask) {
  // 新流程：审核通过，尚未下发到桥接，等待发布端执行
  if (task.state === 'pending_manual_confirm' && !hasBridgeJob(task)) {
    return '审核通过，等待发布端领取并执行发布'
  }
  if (task.traceSource === 'recovered') {
    return '已恢复（首次下发未返回 jobId，后续补偿绑定成功）'
  }
  if (!hasBridgeJob(task)) {
    return '未建立（仅创建草稿，未生成可追踪任务）'
  }
  if (task.traceSource === 'missing') {
    return '未建立（桥接任务尚未绑定，系统将继续自动对账）'
  }
  if (isEmbeddedBridgeId(task.jobId) || isEmbeddedBridgeId(task.postId)) {
    return '演示桥接任务（job_/post_），不与浏览器插件任务联动'
  }
  if (hasJobMissingError(task)) {
    return '追踪已断开（桥接返回 job not found），请重试重建追踪'
  }
  return '已建立（可同步插件端最终状态）'
}

function formatTime(ts: number) {
  const d = new Date(ts)
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<style scoped>
.task-page {
  max-width: 1100px;
}

.task-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.task-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.task-filter-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}

.task-filter-item select {
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 5px 8px;
  background: #fff;
}

.task-filter-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-muted);
}

.task-empty {
  background: var(--card-bg);
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-lg);
  color: var(--text-muted);
  padding: 32px 20px;
  text-align: center;
}

.task-empty-main {
  margin: 0 0 12px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
}

.task-empty-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-muted);
  text-align: left;
  max-width: 640px;
  margin-left: auto;
  margin-right: auto;
}

.task-empty-hint + .task-empty-hint {
  margin-top: 10px;
}

.task-list {
  display: grid;
  gap: 14px;
}

.task-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 14px 16px;
}

.task-card-top {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.task-main {
  min-width: 0;
}

.task-title {
  margin: 0 0 4px;
  font-size: 15px;
  color: var(--text-primary);
}

.task-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
}

.task-trace {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.4;
}

.task-trace--ready {
  color: #166534;
}

.task-trace--missing {
  color: #92400e;
}

.task-trace--warn {
  color: #b45309;
}

.task-state {
  flex-shrink: 0;
  align-self: flex-start;
  font-size: 12px;
  border-radius: 999px;
  padding: 4px 10px;
  background: #e5e7eb;
  color: #374151;
}

.task-state--published {
  background: #dcfce7;
  color: #166534;
}

.task-state--failed {
  background: #fee2e2;
  color: #991b1b;
}

.task-state--pending_manual_confirm {
  background: #fef3c7;
  color: #92400e;
}

.task-state--dispatching {
  background: #dbeafe;
  color: #1d4ed8;
}

.task-summary {
  margin: 10px 0 6px;
  color: var(--text-primary);
  font-size: 13px;
}

.task-error {
  margin: 0 0 10px;
  color: #b91c1c;
  font-size: 12px;
}

.platform-results {
  border: 1px solid #eef2f7;
  border-radius: 10px;
  padding: 8px 10px;
  margin: 10px 0 12px;
  background: #fafcff;
}

.platform-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px dashed #ebeff5;
}

.platform-row:last-child {
  border-bottom: none;
}

.platform-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.platform-name {
  font-weight: 600;
  font-size: 13px;
  color: var(--text-primary);
}

.platform-state {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #e5e7eb;
  color: #374151;
}

.platform-state--published {
  background: #dcfce7;
  color: #166534;
}

.platform-state--failed {
  background: #fee2e2;
  color: #991b1b;
}

.platform-state--pending_manual_confirm {
  background: #fef3c7;
  color: #92400e;
}

.platform-account {
  font-size: 12px;
  color: var(--text-secondary);
}

.platform-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.platform-link {
  text-decoration: none;
}

.platform-error {
  font-size: 12px;
  color: #b91c1c;
}

.task-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.task-time {
  font-size: 12px;
  color: var(--text-muted);
}

.task-actions {
  display: flex;
  gap: 10px;
}
</style>
