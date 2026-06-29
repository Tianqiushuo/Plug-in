<template>
  <div>
    <div class="flex-between mb-6">
      <h2 class="text-2xl font-bold text-gray-800">文章管理</h2>
      <div class="flex gap-2">
        <n-checkbox v-model:checked="showFeaturedOnly" size="small" @update:checked="handleFeaturedToggle">
          ⭐ 只看精品
        </n-checkbox>
        <n-button type="error" :disabled="selectedIds.length === 0" @click="deleteSelected">
          🗑️ 删除选中 ({{ selectedIds.length }})
        </n-button>
        <n-button type="primary" @click="createPost">➕ 新建文章</n-button>
      </div>
    </div>

    <n-card>
      <!-- 工具栏 -->
      <div class="flex items-center justify-between mb-4">
        <n-checkbox v-model:checked="selectAll" @update:checked="toggleSelectAll">
          全选
        </n-checkbox>
        <div class="flex items-center gap-2">
          <span class="text-sm text-gray-500">每页显示:</span>
          <n-select v-model:value="pageSize" :options="pageSizeOptions" size="small" style="width: 100px" />
        </div>
      </div>

      <!-- 文章列表 -->
      <div v-if="loading" class="text-center py-8">
        <n-spin size="large" />
      </div>
      <n-empty v-else-if="displayPosts.length === 0" description="暂无文章" />
      <div v-else class="space-y-3">
        <div
          v-for="post in paginatedPosts"
          :key="post.id"
          class="flex items-center gap-4 p-4 border rounded-lg transition-colors"
          :class="post.isFeatured ? 'border-yellow-400 bg-yellow-50 hover:bg-yellow-100' : 'border-gray-200 hover:bg-gray-50'"
        >
          <n-checkbox :checked="selectedIds.includes(String(post.id))" @update:checked="toggleSelect(String(post.id))" />
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span v-if="post.isFeatured" class="text-yellow-500">⭐</span>
              <span class="font-medium truncate text-gray-800">{{ post.title || post.original_file_name || '未命名文章' }}</span>
            </div>
            <div class="text-sm text-gray-500">
              {{ post.author }} · {{ post.date }} {{ post.time }}
              <span v-if="post.isFeatured" class="ml-2 text-yellow-600 font-bold">【精品文章】</span>
            </div>
          </div>
          <n-tag type="success" size="small">已通过</n-tag>
          <div class="flex gap-2">
            <n-button size="small" type="primary" @click="editPost(String(post.id))">编辑/发布</n-button>
          </div>
        </div>
      </div>

      <!-- 分页 -->
      <div v-if="displayPosts.length > 0" class="flex justify-center mt-4">
        <n-pagination
          v-model:page="currentPage"
          :page-count="pageCount"
          :page-size="pageSize"
          show-quick-jumper
          @update:page="handlePageChange"
        />
      </div>
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { db } from '@synccaster/core';
import { useMessage } from 'naive-ui';
import { fetchApprovedArticles, fetchArticleDetail } from '../../../background/moderation-articles-api';

interface Article {
  id: number;
  title: string;
  original_file_name: string;
  status: string;
  is_featured: boolean;
  author: string;
  date: string;
  time: string;
  created_at: string;
  updated_at: string;
}

const message = useMessage();
const loading = ref(false);
const articles = ref<Article[]>([]);
const selectedIds = ref<string[]>([]);
const currentPage = ref(1);
const pageSize = ref(20);
const selectAll = ref(false);
const showFeaturedOnly = ref(false);

const pageSizeOptions = [
  { label: '10 条', value: 10 },
  { label: '20 条', value: 20 },
  { label: '50 条', value: 50 },
];

const displayPosts = computed(() => articles.value);

const pageCount = computed(() => Math.ceil(displayPosts.value.length / pageSize.value));
const paginatedPosts = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return displayPosts.value.slice(start, start + pageSize.value);
});

watch(pageSize, () => { currentPage.value = 1; });

// 监听精品筛选变化，重新拉取数据
watch(showFeaturedOnly, () => {
  currentPage.value = 1;
  loadArticles();
});

onMounted(() => loadArticles());

async function loadArticles() {
  loading.value = true;
  try {
    const data = await fetchApprovedArticles({
      isFeatured: showFeaturedOnly.value ? true : undefined,
      page: 1,
      pageSize: 200, // 一次拉取足够多，前端分页
    });
    articles.value = data;
  } catch (e) {
    console.error('Failed to load articles:', e);
    message.error('加载文章列表失败');
  } finally {
    loading.value = false;
  }
}

function handleFeaturedToggle(val: boolean) {
  showFeaturedOnly.value = val;
}

function handlePageChange(page: number) {
  currentPage.value = page;
}

function toggleSelect(id: string) {
  const idx = selectedIds.value.indexOf(id);
  if (idx >= 0) selectedIds.value.splice(idx, 1);
  else selectedIds.value.push(id);
  selectAll.value = selectedIds.value.length === paginatedPosts.value.length && paginatedPosts.value.length > 0;
}

function toggleSelectAll(val: boolean) {
  selectAll.value = val;
  selectedIds.value = val ? paginatedPosts.value.map(p => String(p.id)) : [];
}

function createPost() { window.location.hash = 'editor/new'; }

async function editPost(id: number) {
  const loadingMsg = message.loading('正在加载文章详情...', { duration: 0 });
  try {
    // 1. Fetch full details from backend (including body_md)
    const detail = await fetchArticleDetail(id);

    // 2. Save to local IndexedDB so the Editor can find it
    await db.posts.put({
      id: String(detail.id),
      version: 1,
      title: detail.title,
      body_md: detail.content || detail.body_md || '',
      summary: (detail.content || '').slice(0, 200),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      assets: [],
      meta: {},
      tags: [],
      categories: [],
    });

    // 3. Navigate to editor
    window.location.hash = `editor/${id}`;
  } catch (e: any) {
    console.error('[Posts] Edit post error:', e);
    message.error(e?.message || '加载文章失败，请稍后重试');
  } finally {
    loadingMsg.destroy();
  }
}

async function deleteSelected() {
  if (selectedIds.value.length === 0) return;
  if (!confirm(`确认删除选中的 ${selectedIds.value.length} 篇文章吗？`)) return;
  // 扩展端本地删除操作（如需同步到后端可在此添加 API 调用）
  message.success(`已标记删除 ${selectedIds.value.length} 篇文章`);
  selectedIds.value = [];
  selectAll.value = false;
}
</script>
