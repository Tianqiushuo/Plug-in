<template>
  <el-dialog
    :model-value="visible"
    title="上传稿件"
    width="500px"
    :close-on-click-modal="false"
    @update:model-value="emit('update:visible', $event)"
  >
    <el-form :model="form" label-width="80px">
      <el-form-item label="文章标题">
        <el-input v-model="form.title" placeholder="留空则默认使用上传文件的文件名" />
      </el-form-item>
      <el-form-item label="上传文件">
        <el-upload
          ref="uploadRef"
          :auto-upload="false"
          :on-change="onFileChange"
          :limit="20"
          multiple
          accept=".md"
          :file-list="form.fileList"
        >
          <el-button type="primary">选择 .md 文件（可批量，最多20个）</el-button>
          <template #tip>
            <div class="el-upload__tip">
              仅支持 .md 格式的 Markdown 文件，可一次选择多个（最多 20 个）
              <template v-if="writerSkipsDialogSubmit">；选择后将进入预审预览页，确认后再正式上传。</template>
            </div>
          </template>
        </el-upload>
      </el-form-item>
    </el-form>
    <template #footer>
      <span class="dialog-footer">
        <el-button @click="emit('update:visible', false)">取消</el-button>
        <el-button v-if="!writerSkipsDialogSubmit" type="primary" @click="emit('submit')">确认上传</el-button>
      </span>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { UploadInstance, UploadProps, UploadUserFile } from 'element-plus'

const props = defineProps<{
  visible: boolean
  /** 写手：选文件后直接跳转预览，不在此对话框点「确认上传」 */
  writerSkipsDialogSubmit?: boolean
  form: {
    title: string
    fileList: UploadUserFile[]
    rawFiles: File[]
  }
}>()

const emit = defineEmits<{
  (e: 'update:visible', v: boolean): void
  (e: 'submit'): void
  (e: 'file-change', ...args: Parameters<NonNullable<UploadProps['onChange']>>): void
}>()

const uploadRef = ref<UploadInstance>()

const onFileChange: NonNullable<UploadProps['onChange']> = (uploadFile, uploadFiles) => {
  emit('file-change', uploadFile, uploadFiles)
}

watch(
  () => props.visible,
  (v) => {
    if (!v) {
      nextTick(() => {
        uploadRef.value?.clearFiles()
      })
    }
  }
)
</script>
