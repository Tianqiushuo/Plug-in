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
      <el-form-item label="上传文件夹">
        <!-- 隐藏的原生 input 用于文件夹选择 -->
        <input
          ref="folderInputRef"
          type="file"
          webkitdirectory
          directory
          multiple
          style="display: none"
          @change="onFolderChange"
        />
        <el-button type="success" @click="triggerFolderSelect">
          📁 选择文件夹（自动过滤 .md 文件）
        </el-button>
        <template #tip>
          <div class="el-upload__tip">
            选择一个文件夹，系统将自动提取其中所有 .md 文件（最多 20 个）
          </div>
        </template>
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
const folderInputRef = ref<HTMLInputElement>()

const triggerFolderSelect = () => {
  folderInputRef.value?.click()
}

const onFolderChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const files = target.files
  if (!files || files.length === 0) return

  // 过滤出 .md 文件，最多 20 个
  const mdFiles = Array.from(files)
    .filter(f => f.name.toLowerCase().endsWith('.md'))
    .slice(0, 20)

  if (mdFiles.length === 0) {
    // 使用 Element Plus 的消息提示（如果可用）
    alert('所选文件夹中没有找到 .md 文件')
    return
  }

  if (mdFiles.length < files.length) {
    alert(`已自动过滤非 .md 文件，共找到 ${mdFiles.length} 个 Markdown 文件`)
  }

  // 将文件添加到上传列表
  mdFiles.forEach(file => {
    const uploadFile: UploadUserFile = {
      name: file.name,
      raw: file,
      status: 'ready' as const,
      uid: Date.now() + Math.random(),
    }
    props.form.fileList.push(uploadFile)
    props.form.rawFiles.push(file)
    emit('file-change', uploadFile, props.form.fileList)
  })

  // 重置 input 以便下次选择相同文件夹也能触发
  target.value = ''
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
