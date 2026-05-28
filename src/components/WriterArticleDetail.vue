<template>
  <div>
    <button class="back-btn" type="button" @click="emit('back')">← 返回内容库</button>
    <div v-if="uploadDraft" class="detail-card">
      <div class="article-meta-row writer-meta">
        <div class="writer-title-block">
          <el-input
            v-model="uploadDraft.title"
            maxlength="200"
            show-word-limit
            placeholder="标题"
            class="writer-title-input"
          />
        </div>
        <div class="meta-info">
          <span>👤 {{ authorLabel }}</span>
          <span class="article-meta-dot"></span>
          <span>上传前预览</span>
          <span class="article-meta-dot"></span>
          <el-tag type="info" size="small">确认后入库</el-tag>
        </div>
      </div>

      <div class="content-split">
        <div class="content-split-col">
          <div class="source-col-header">
            <label>正文（Markdown，可编辑）</label>
            <div class="view-toggle">
              <el-button-group size="small">
                <el-button :type="sourceViewMode === 'source' ? 'primary' : 'default'" @click="sourceViewMode = 'source'">源码</el-button>
                <el-button :type="sourceViewMode === 'preview' ? 'primary' : 'default'" @click="sourceViewMode = 'preview'">预览</el-button>
              </el-button-group>
            </div>
          </div>
          <div class="markdown-preview-wrap writer-source-wrap">
            <textarea
              v-if="sourceViewMode === 'source'"
              v-model="uploadDraft.content"
              class="writer-md-textarea-scroll"
              placeholder="在此编辑 Markdown 正文…"
              spellcheck="false"
            />
            <div
              v-else
              class="markdown-preview content-textarea-like"
              v-html="renderedUploadSourceHtml"
            />
          </div>
        </div>
        <div class="content-split-col writer-ai-col">
          <label class="content-split-label-ai">AI 预审意见</label>
          <div class="markdown-preview-wrap writer-ai-scroll">
            <div
              v-if="uploadDraft.aiPreReviewStatus === 'processing' && !uploadDraft.aiPreReview"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai writer-ai-placeholder"
            >
              AI 预审处理中，请稍候或点击「刷新」重试。
            </div>
            <div
              v-else-if="uploadDraft.aiPreReviewStatus === 'processing'"
              class="markdown-preview markdown-preview--ai content-textarea-like content-textarea-like--ai writer-ai-streaming"
            >
              <pre class="ai-streaming-text">{{ uploadDraft.aiPreReview }}<span class="ai-cursor">▊</span></pre>
            </div>
            <div
              v-else-if="uploadDraft.aiPreReviewError?.trim()"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai writer-ai-placeholder"
            >
              <strong>预审失败</strong>
              <p class="writer-ai-error">{{ uploadDraft.aiPreReviewError }}</p>
            </div>
            <div
              v-else-if="uploadDraft.aiPreReview?.trim()"
              class="markdown-preview markdown-preview--ai content-textarea-like content-textarea-like--ai"
              v-html="renderedUploadAiHtml"
            />
            <div
              v-else
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai"
            >
              （暂无 AI 预审内容）
            </div>
          </div>
          <div v-if="userRole !== 'reviewer'" class="writer-upload-confirm-wrap">
            <el-button
              type="primary"
              size="large"
              :loading="confirmingUpload"
              :disabled="uploadDraft.aiPreReviewStatus === 'processing'"
              @click="emit('confirm-upload')"
            >
              确认上传
            </el-button>
          </div>
        </div>
      </div>

      <div class="writer-detail-actions writer-detail-actions--draft">
        <el-button @click="emit('refresh')">刷新预审</el-button>
      </div>
    </div>

    <div v-else-if="article" class="detail-card">
      <div class="article-meta-row writer-meta">
        <div class="writer-title-block">
          <el-input
            v-if="editable"
            v-model="draft.title"
            maxlength="200"
            show-word-limit
            placeholder="标题"
            class="writer-title-input"
          />
          <h2 v-else>{{ article.title }}</h2>
        </div>
        <div class="meta-info">
          <span>👤 {{ article.author }}</span>
          <span class="article-meta-dot"></span>
          <span>{{ article.date }} {{ article.time }}</span>
          <span class="article-meta-dot"></span>
          <el-tag v-if="article.status === 'pending'" type="warning" size="small">待审核</el-tag>
          <el-tag v-else-if="article.status === 'approved'" type="success" size="small">已通过</el-tag>
          <el-tag v-else type="danger" size="small">已驳回</el-tag>
        </div>
      </div>

      <el-alert
        v-if="article.rejectReason?.trim()"
        type="error"
        :closable="false"
        show-icon
        class="writer-reject-alert"
        title="审核驳回原因"
        :description="article.rejectReason"
      />

      <div class="content-split">
        <div class="content-split-col">
          <div class="source-col-header">
            <label>{{ editable ? '正文（Markdown，可编辑）' : '文章内容（原文）' }}</label>
            <div v-if="editable" class="view-toggle">
              <el-button-group size="small">
                <el-button :type="sourceViewMode === 'source' ? 'primary' : 'default'" @click="sourceViewMode = 'source'">源码</el-button>
                <el-button :type="sourceViewMode === 'preview' ? 'primary' : 'default'" @click="sourceViewMode = 'preview'">预览</el-button>
              </el-button-group>
            </div>
          </div>
          <div class="markdown-preview-wrap writer-source-wrap">
            <textarea
              v-if="editable && sourceViewMode === 'source'"
              v-model="draft.content"
              class="writer-md-textarea-scroll"
              placeholder="在此编辑 Markdown 正文…"
              spellcheck="false"
            />
            <template v-else-if="editable && sourceViewMode === 'preview'">
              <div
                v-if="draft.content?.trim()"
                class="markdown-preview content-textarea-like"
                v-html="renderedDraftHtml"
              />
              <div v-else class="markdown-preview markdown-preview--empty content-textarea-like">
                （暂无正文）
              </div>
            </template>
            <template v-else>
              <div
                v-if="article.content?.trim()"
                class="markdown-preview content-textarea-like"
                v-html="renderedArticleHtml"
              />
              <div v-else class="markdown-preview markdown-preview--empty content-textarea-like">
                （暂无正文）
              </div>
            </template>
          </div>
        </div>
        <div class="content-split-col writer-ai-col">
          <label class="content-split-label-ai">AI 预审意见</label>
          <div class="markdown-preview-wrap writer-ai-scroll">
            <div
              v-if="aiPreReviewProcessing"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai writer-ai-placeholder"
            >
              AI 预审处理中，请稍后点击「刷新」查看结果。
            </div>
            <div
              v-else-if="article.aiPreReviewError?.trim()"
              class="markdown-preview markdown-preview--ai markdown-preview--empty content-textarea-like content-textarea-like--ai writer-ai-placeholder"
            >
              <strong>预审失败</strong>
              <p class="writer-ai-error">{{ article.aiPreReviewError }}</p>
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

      <div class="writer-detail-actions">
        <el-button @click="emit('refresh')">刷新</el-button>
        <el-button
          v-if="userRole !== 'reviewer' && editable"
          type="primary"
          :loading="submitting"
          @click="onSubmit"
        >
          保存并提交审核
        </el-button>
        <p v-else-if="userRole !== 'reviewer'" class="writer-readonly-hint">已通过审核的稿件暂不可在此修改正文；如需修改请联系审核员。</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch, ref } from 'vue'
import MarkdownIt from 'markdown-it'
import type { Article, WriterUploadDraft } from '@/composables/useModeration'

const props = defineProps<{
  article: Article | null
  uploadDraft: WriterUploadDraft | null
  authorLabel: string
  submitting?: boolean
  confirmingUpload?: boolean
  userRole?: 'reviewer' | 'writer'
}>()

const emit = defineEmits<{
  back: []
  refresh: []
  submit: [payload: { title: string; content: string }]
  'confirm-upload': []
}>()

const draft = reactive({ title: '', content: '' })
const sourceViewMode = ref<'source' | 'preview'>('source')

watch(
  () => props.article?.id,
  () => {
    const a = props.article
    if (a) {
      draft.title = a.title
      draft.content = a.content
    }
  },
  { immediate: true }
)

const editable = computed(
  () =>
    props.article != null &&
    (props.article.status === 'pending' || props.article.status === 'rejected')
)

const aiPreReviewProcessing = computed(() => props.article?.aiPreReviewStatus === 'processing')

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

const renderedDraftHtml = computed(() => {
  const src = draft.content ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

const renderedUploadSourceHtml = computed(() => {
  const src = props.uploadDraft?.content ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

const renderedAiHtml = computed(() => {
  const src = props.article?.aiPreReview ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

const renderedUploadAiHtml = computed(() => {
  const src = props.uploadDraft?.aiPreReview ?? ''
  if (!src.trim()) return ''
  return md.render(src)
})

function onSubmit() {
  emit('submit', { title: draft.title, content: draft.content })
}
</script>

<style scoped>
.writer-meta {
  flex-wrap: wrap;
  gap: 12px;
}

.writer-title-block {
  flex: 1;
  min-width: 0;
}

.writer-title-block h2 {
  margin: 0;
}

.writer-title-input :deep(.el-input__wrapper) {
  border-radius: var(--radius-md, 8px);
}

.writer-reject-alert {
  margin-bottom: 16px;
}

/* 与审核页一致：固定高度 + 内部滚动 */
.writer-source-wrap {
  display: flex;
  flex-direction: column;
  min-height: 260px;
  max-height: min(52vh, 480px);
}

.source-col-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.source-col-header label {
  margin: 0;
}

.view-toggle {
  flex-shrink: 0;
}

.writer-ai-scroll {
  min-height: 200px;
  max-height: min(52vh, 480px);
}

.writer-md-textarea-scroll {
  box-sizing: border-box;
  width: 100%;
  flex: 1;
  min-height: 0;
  margin: 0;
  resize: none;
  border: 1px solid #d1d5db;
  border-radius: var(--radius-md, 8px);
  padding: 14px 16px;
  font-family: ui-monospace, 'Cascadia Code', 'SF Mono', Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-primary, #1f2937);
  background: #fafbfc;
  overflow-y: auto;
}

.writer-ai-col {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.writer-ai-col .markdown-preview-wrap {
  flex: 1;
  min-height: 0;
}

.writer-upload-confirm-wrap {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  padding-top: 14px;
  margin-top: 8px;
  border-top: 1px solid #e9d5ff;
}

.writer-detail-actions--draft {
  margin-top: 16px;
}

.writer-ai-placeholder {
  font-style: normal;
}

.writer-ai-streaming {
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-streaming-text {
  margin: 0;
  padding: 0;
  background: transparent;
  border: none;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
  white-space: pre-wrap;
  overflow: visible;
}

.ai-cursor {
  display: inline;
  animation: ai-cursor-blink 0.8s step-end infinite;
  color: #7c3aed;
  font-weight: bold;
}

@keyframes ai-cursor-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

.writer-ai-error {
  margin: 8px 0 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.writer-detail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 20px;
}

.writer-readonly-hint {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted, #9ca3af);
}

.markdown-preview-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 260px;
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
