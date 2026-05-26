<template>
  <div>
    <div class="content-library-header">
      <h2 class="content-header-title">文件库</h2>
    </div>
    <el-table
      :data="docs"
      border
      stripe
      style="width: 100%; background: #fff; border-radius: 8px; overflow: hidden"
    >
      <el-table-column prop="fileName" label="文档名称" min-width="220">
        <template #default="scope">
          <span style="font-weight: 500; color: #1f2937">{{ scope.row.fileName }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="uploadTime" label="上传时间" width="180" />
      <el-table-column prop="status" label="状态" width="120">
        <template #default="scope">
          <el-tag v-if="scope.row.status === '待审核'" type="warning" size="small">待审核</el-tag>
          <el-tag v-else-if="scope.row.status === '已通过'" type="success" size="small"
            >已通过</el-tag
          >
          <el-tag v-else-if="scope.row.status === '已驳回'" type="danger" size="small"
            >已驳回</el-tag
          >
        </template>
      </el-table-column>
      <el-table-column prop="uploader" label="上传者" width="120" />
      <el-table-column label="反馈" min-width="220">
        <template #default="scope">
          <span v-if="scope.row.rejectReason" style="color: #b91c1c">{{ scope.row.rejectReason }}</span>
          <span v-else-if="scope.row.aiPreReviewError" style="color: #b45309">预审失败：{{ scope.row.aiPreReviewError }}</span>
          <span v-else-if="scope.row.aiPreReviewStatus === 'processing'" style="color: #1d4ed8">AI 预审处理中</span>
          <span v-else style="color: #6b7280">—</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="220">
        <template #default="scope">
          <el-button size="small" type="primary" @click="emit('view', scope.row)">查看</el-button>
          <el-button size="small" type="warning" @click="emit('feedback', scope.row)">反馈</el-button>
          <el-button size="small" type="danger" @click="emit('delete', scope.row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup lang="ts">
import type { ContentLibraryDoc } from '@/composables/useModeration'

defineProps<{
  docs: ContentLibraryDoc[]
}>()

const emit = defineEmits<{
  view: [doc: ContentLibraryDoc]
  feedback: [doc: ContentLibraryDoc]
  delete: [doc: ContentLibraryDoc]
}>()
</script>
