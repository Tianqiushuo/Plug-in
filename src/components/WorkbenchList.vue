<template>
  <div>
    <div class="content-header">
      <h2 class="content-header-title">审核工作台</h2>
      <div class="content-header-actions">
        <button class="btn-filter" type="button" @click="emit('toggle-filter')">🔍 高级筛选</button>
        <button class="btn-upload" type="button" @click="emit('open-upload')">
          <span>📤</span> 上传新文
        </button>
      </div>
    </div>
    <p class="content-subtitle">
      处理并审核平台待发布文章内容，共<span class="subtitle-count">{{ totalPendingCount }}条记录</span>
    </p>

    <div v-if="showFilter" class="filter-panel">
      <label>文章分类：</label>
      <select :value="filterCategory" @change="onCategoryChange($event)">
        <option value="">全部分类</option>
        <option value="科技趋势">科技趋势</option>
        <option value="社会经济">社会经济</option>
        <option value="人工智能">人工智能</option>
      </select>
      <label>日期范围：</label>
      <select :value="filterDateRange" @change="onDateChange($event)">
        <option value="">全部时间</option>
        <option value="7">近7天</option>
        <option value="30">近30天</option>
      </select>
      <button class="btn-filter-reset" type="button" @click="emit('reset-filter')">重置</button>
    </div>

    <div class="tabs-wrapper">
      <div class="custom-tabs-header">
        <div
          class="custom-tab"
          :class="{ active: activeTab === 'pending' }"
          @click="emit('update:activeTab', 'pending')"
        >
          待审核 <span class="tab-badge">{{ pendingTabCount }}</span>
        </div>
        <div
          class="custom-tab"
          :class="{ active: activeTab === 'approved' }"
          @click="emit('update:activeTab', 'approved')"
        >
          已通过 <span class="tab-badge">{{ approvedTabCount }}</span>
        </div>
        <div
          class="custom-tab"
          :class="{ active: activeTab === 'rejected' }"
          @click="emit('update:activeTab', 'rejected')"
        >
          已驳回 <span class="tab-badge">{{ rejectedTabCount }}</span>
        </div>
      </div>

      <div class="search-bar-wrap">
        <div class="search-input-wrapper">
          <span class="search-icon-inline">🔍</span>
          <input
            :value="searchQuery"
            type="text"
            placeholder="搜索标题或作者..."
            @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="search-clear-btn"
            @click="emit('update:searchQuery', '')"
          >
            ✕
          </button>
        </div>
        <span style="font-size: 12px; color: #9ca3af">找到 {{ filteredArticles.length }} 条</span>
      </div>

      <div class="article-list">
        <div v-if="filteredArticles.length === 0" class="article-list-empty">📭 暂无相关内容</div>
        <div v-for="article in filteredArticles" :key="article.id" class="article-item">
          <div class="article-tag-area">
            <span class="article-num">#{{ article.displayNumber }}</span>
            <span
              class="article-category-tag"
              :class="{
                'category-tech': article.category === '科技趋势',
                'category-social': article.category === '社会经济',
                'category-ai': article.category === '人工智能',
              }"
              >{{ article.category }}</span
            >
          </div>
          <div class="article-info">
            <div class="article-title" v-html="highlightTitle(article.title)"></div>
            <div class="article-meta">
              <span>👤 <span v-html="highlightAuthor(article.author)"></span></span>
              <span class="article-meta-dot"></span>
              <span>{{ article.date }} {{ article.time }}</span>
            </div>
          </div>
          <div v-if="userRole === 'reviewer' && article.status === 'pending'" class="article-action">
            <button class="btn-review" type="button" @click="emit('go-detail', article)">
              立即审核
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Article } from '@/composables/useModeration'

defineProps<{
  userRole: 'reviewer' | 'writer'
  activeTab: 'pending' | 'approved' | 'rejected'
  searchQuery: string
  showFilter: boolean
  filterCategory: string
  filterDateRange: string
  totalPendingCount: number
  /** 各 Tab 角标（与列表分页无关，来自服务端统计） */
  pendingTabCount: number
  approvedTabCount: number
  rejectedTabCount: number
  pendingArticles: Article[]
  approvedArticles: Article[]
  rejectedArticles: Article[]
  filteredArticles: Article[]
  highlightTitle: (title: string) => string
  highlightAuthor: (author: string) => string
}>()

const emit = defineEmits<{
  'update:activeTab': [tab: 'pending' | 'approved' | 'rejected']
  'update:searchQuery': [q: string]
  'update:filterCategory': [v: string]
  'update:filterDateRange': [v: string]
  'toggle-filter': []
  'open-upload': []
  'reset-filter': []
  'go-detail': [article: Article]
}>()

function onCategoryChange(e: Event) {
  emit('update:filterCategory', (e.target as HTMLSelectElement).value)
}
function onDateChange(e: Event) {
  emit('update:filterDateRange', (e.target as HTMLSelectElement).value)
}
</script>
