<template>
  <div>
    <button class="back-btn" type="button" @click="emit('back')">← 返回审核列表</button>
    <div v-if="article" class="detail-card">
      <div class="article-meta-row">
        <h2>{{ article.title }}</h2>
        <div class="meta-info">
          <span>👤 {{ article.author }}</span>
          <span class="article-meta-dot"></span>
          <span>{{ article.date }} {{ article.time }}</span>
        </div>
      </div>
      <div class="platform-select-area">
        <label>发布平台（多选）</label>
        <el-select
          v-if="publishBundles.length > 0"
          :model-value="selectedBundleId"
          clearable
          placeholder="可选：套用平台套餐"
          style="width: 100%; margin-bottom: 8px"
          @update:model-value="emit('apply-bundle', $event ?? null)"
        >
          <el-option
            v-for="bundle in publishBundles"
            :key="bundle.id"
            :label="bundle.name"
            :value="bundle.id"
          />
        </el-select>
        <el-select
          :model-value="selectedPlatforms"
          multiple
          filterable
          placeholder="请选择希望发布的平台"
          style="width: 100%"
          @update:model-value="emit('update:selectedPlatforms', $event)"
        >
          <el-option
            v-for="platform in platformOptions"
            :key="platform.value"
            :label="platform.label"
            :value="platform.value"
          />
        </el-select>
        <p v-if="!extensionPublish" class="platform-hint">
          可不选平台直接通过：不选时由发布端在插件里二次选择。已选平台时将按审核指定平台下发。
        </p>
      </div>
      <div class="content-split">
        <div class="content-split-col">
          <label>文章内容（原文）</label>
          <div class="markdown-preview-wrap">
            <div
              v-if="article.content?.trim()"
              class="markdown-preview content-textarea-like"
              v-html="renderedArticleHtml"
            />
            <div v-else class="markdown-preview markdown-preview--empty content-textarea-like">
              （暂无正文）
            </div>
          </div>
        </div>
        <div class="content-split-col">
          <label class="content-split-label-ai">
            AI 预审意见
            <button
              v-if="userRole === 'reviewer'"
              type="button"
              class="refresh-ai-btn"
              :disabled="refreshingAi"
              @click="emit('refresh-ai-review')"
            >
              {{ refreshingAi ? '生成中…' : '刷新预审' }}
            </button>
          </label>
          <div class="markdown-preview-wrap">
            <div
              v-if="article.aiPreReviewStatus === 'processing' && !article.aiPreReview"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai reviewer-ai-placeholder"
            >
              AI 预审处理中，请稍候。
            </div>
            <div
              v-else-if="article.aiPreReviewStatus === 'processing'"
              class="markdown-preview markdown-preview--ai content-textarea-like content-textarea-like--ai reviewer-ai-streaming"
            >
              <pre class="ai-streaming-text">{{ article.aiPreReview }}<span class="ai-cursor">▊</span></pre>
            </div>
            <div
              v-else-if="article.aiPreReviewError?.trim()"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai reviewer-ai-placeholder"
            >
              <strong>预审失败</strong>
              <p class="reviewer-ai-error">{{ article.aiPreReviewError }}</p>
            </div>
            <div
              v-else-if="article.aiPreReview?.trim()"
              class="markdown-preview markdown-preview--ai content-textarea-like content-textarea-like--ai"
              v-html="renderedAiHtml"
            />
            <div
              v-else
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai"
            >
              （暂无 AI 预审内容）
            </div>
          </div>
        </div>
      </div>
      <div v-if="userRole === 'reviewer'" class="action-btns">
        <div class="featured-check">
          <el-checkbox v-model="markAsFeatured" label="⭐ 标记为精品" size="large" />
        </div>
        <button class="btn-reject" type="button" @click="emit('reject')">驳回</button>
        <button class="btn-approve" type="button" @click="emit('approve', markAsFeatured)">通过</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import MarkdownIt from 'markdown-it'
import type { Article } from '@/composables/useModeration'

const markAsFeatured = ref(false)

const props = withDefaults(
  defineProps<{
    article: Article | null
    userRole: 'reviewer' | 'writer'
    selectedPlatforms: string[]
    platformOptions: { label: string; value: string }[]
    publishBundles: { id: number; name: string }[]
    selectedBundleId: number | null
    /** 为 true 时表示由 SyncCaster 扩展托管，可真实发布 */
    extensionPublish?: boolean
    /** AI 预审刷新加载状态 */
    refreshingAi?: boolean
  }>(),
  { extensionPublish: false, publishBundles: () => [], selectedBundleId: null, refreshingAi: false }
)

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: true,
})

const renderedArticleHtml = computed(() => {
  const src = props.article?.content ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

const renderedAiHtml = computed(() => {
  const src = props.article?.aiPreReview ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

const emit = defineEmits<{
  back: []
  approve: [isFeatured: boolean]
  reject: []
  'refresh-ai-review': []
  'update:selectedPlatforms': [v: string[]]
  'apply-bundle': [bundleId: number | null]
}>()
</script>

<style scoped>
.content-split-label-ai {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.refresh-ai-btn {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #d1d5db;
  background: #fff;
  color: #6b7280;
  cursor: pointer;
  transition: all 0.15s;
  flex-shrink: 0;
}

.refresh-ai-btn:hover:not(:disabled) {
  background: #f3f4f6;
  color: #1f2937;
  border-color: #9ca3af;
}

.refresh-ai-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.platform-hint {
  margin-top: 8px;
  font-size: 12px;
  color: var(--text-muted, #9ca3af);
  line-height: 1.5;
}

.markdown-preview-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 260px;
  max-height: min(52vh, 480px);
}

.content-textarea-like {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: var(--radius-md, 8px);
  padding: 14px 16px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text-primary, #1f2937);
  background: #fafbfc;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

.content-textarea-like--ai {
  background: #faf5ff;
  border-color: #e9d5ff;
  color: #4b286d;
}

.markdown-preview--empty {
  color: var(--text-muted, #9ca3af);
  font-style: italic;
}

.markdown-preview--ai.markdown-preview--empty {
  color: #7c3a9e;
  opacity: 0.85;
}

/* 审核端 AI 流式输出样式 */
.reviewer-ai-streaming :deep(pre.ai-streaming-text) {
  font-family: ui-monospace, 'Cascadia Code', 'SF Mono', Consolas, monospace;
  font-size: 13px;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.6;
  margin: 0;
  color: #1e293b;
  background: #f8fafc;
  padding: 12px 16px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
}

.ai-cursor {
  display: inline-block;
  animation: ai-cursor-blink 0.8s step-end infinite;
  color: #3b82f6;
  font-weight: bold;
}

@keyframes ai-cursor-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.reviewer-ai-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
}

.reviewer-ai-error {
  margin: 4px 0 0;
  font-size: 12px;
  color: #dc2626;
  line-height: 1.5;
}

/* AI 栏 Markdown：与紫色主题协调 */
.markdown-preview--ai :deep(h1),
.markdown-preview--ai :deep(h2),
.markdown-preview--ai :deep(h3),
.markdown-preview--ai :deep(h4) {
  color: #3d1f55;
}

.markdown-preview--ai :deep(h1) {
  border-bottom-color: #e9d5ff;
}

.markdown-preview--ai :deep(blockquote) {
  border-left-color: #a78bfa;
  background: rgba(139, 92, 246, 0.08);
  color: #5b3574;
}

.markdown-preview--ai :deep(p code),
.markdown-preview--ai :deep(li code) {
  background: #ede9fe;
  color: #5b21b6;
}

.markdown-preview--ai :deep(a) {
  color: #7c3aed;
}

.markdown-preview--ai :deep(a:hover) {
  color: #6d28d9;
}

.markdown-preview--ai :deep(hr) {
  border-top-color: #e9d5ff;
}

.markdown-preview--ai :deep(th),
.markdown-preview--ai :deep(td) {
  border-color: #e9d5ff;
}

.markdown-preview--ai :deep(th) {
  background: #f3e8ff;
}

/* Markdown 正文排版（:deep 作用于 v-html） */
.markdown-preview :deep(h1),
.markdown-preview :deep(h2),
.markdown-preview :deep(h3),
.markdown-preview :deep(h4) {
  margin: 1.1em 0 0.5em;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text-primary, #1f2937);
}

.markdown-preview :deep(h1) {
  font-size: 1.35rem;
  border-bottom: 1px solid var(--border-color, #e5e7eb);
  padding-bottom: 0.35em;
}

.markdown-preview :deep(h2) {
  font-size: 1.2rem;
}

.markdown-preview :deep(h3) {
  font-size: 1.05rem;
}

.markdown-preview :deep(p) {
  margin: 0.65em 0;
}

.markdown-preview :deep(p:first-child) {
  margin-top: 0;
}

.markdown-preview :deep(p:last-child) {
  margin-bottom: 0;
}

.markdown-preview :deep(ul),
.markdown-preview :deep(ol) {
  margin: 0.5em 0;
  padding-left: 1.35em;
}

.markdown-preview :deep(li) {
  margin: 0.25em 0;
}

.markdown-preview :deep(blockquote) {
  margin: 0.75em 0;
  padding: 0.35em 0 0.35em 0.9em;
  border-left: 4px solid #c7d2fe;
  background: rgba(79, 110, 247, 0.06);
  color: var(--text-secondary, #6b7280);
}

.markdown-preview :deep(pre) {
  margin: 0.75em 0;
  padding: 12px 14px;
  border-radius: var(--radius-sm, 6px);
  background: #1e293b;
  color: #e2e8f0;
  overflow-x: auto;
  font-size: 13px;
  line-height: 1.55;
}

.markdown-preview :deep(code) {
  font-family: ui-monospace, 'Cascadia Code', 'SF Mono', Consolas, monospace;
  font-size: 0.92em;
}

.markdown-preview :deep(p code),
.markdown-preview :deep(li code) {
  padding: 0.12em 0.35em;
  border-radius: 4px;
  background: #eef2ff;
  color: #4338ca;
  font-size: 0.9em;
}

.markdown-preview :deep(pre code) {
  padding: 0;
  background: transparent;
  color: inherit;
  font-size: inherit;
}

.markdown-preview :deep(a) {
  color: #4f6ef7;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.markdown-preview :deep(a:hover) {
  color: #3d5ae6;
}

.markdown-preview :deep(hr) {
  margin: 1.25em 0;
  border: none;
  border-top: 1px solid var(--border-color, #e5e7eb);
}

.markdown-preview :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.75em 0;
  font-size: 13px;
}

.markdown-preview :deep(th),
.markdown-preview :deep(td) {
  border: 1px solid var(--border-color, #e5e7eb);
  padding: 8px 10px;
  text-align: left;
}

.markdown-preview :deep(th) {
  background: #f3f4f6;
  font-weight: 600;
}

.markdown-preview :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius-sm, 6px);
  margin: 0.5em 0;
}
</style>
