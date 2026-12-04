<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElProgress,
  ElSelect,
  ElTag,
  ElUpload,
  type UploadFile,
} from 'element-plus';
import { Close, Delete, RefreshRight, UploadFilled } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import type { ExtFileVO, FileAccessLevel } from '../api/file';
import { useExtFileUpload, type ExtFileUploadTask } from '../composables/useExtFileUpload';
import { formatFileSize } from '../fileHelper';

/**
 * 三态并发文件上传队列弹窗（680px）：
 * 支持配置访问级别、业务类型与备注，展示并发队列总进度、单项取消与重试，并在切换工作租户时自动中止保护。
 *
 * @author Ateng
 * @since 2026-12-04
 */
defineOptions({ name: 'ExtFileUploadDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'uploaded', file: ExtFileVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const uploadOptions = reactive<{
  accessLevel: FileAccessLevel;
  bizType: string;
  remark: string;
}>({
  accessLevel: 'PRIVATE',
  bizType: '',
  remark: '',
});

const tenantAbortedNotice = ref<boolean>(false);

const {
  tasks,
  hasActiveTasks,
  overallProgress,
  enqueueFiles,
  cancelTask,
  retryTask,
  removeTask,
  clearFinishedTasks,
  abortAllActiveTasks,
} = useExtFileUpload({
  onFileSuccess: file => {
    emit('uploaded', file);
  },
  onTenantChangedAbort: () => {
    tenantAbortedNotice.value = true;
    ElMessage.warning('检测到工作租户切换，进行中的上传任务已自动中止');
  },
});

const MODE_LABELS: Record<string, string> = {
  PRESIGNED_SINGLE: '直传',
  PRESIGNED_MULTIPART: '分片直传',
  SERVER_PROXY: '服务端代理',
};

function handleUploadChange(uploadFile: UploadFile): void {
  const rawFile = uploadFile.raw;
  if (!rawFile) {
    return;
  }
  tenantAbortedNotice.value = false;
  enqueueFiles([rawFile], {
    accessLevel: uploadOptions.accessLevel,
    bizType: uploadOptions.bizType,
    remark: uploadOptions.remark,
  });
}

function handleNativeFileInputChange(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const files = input?.files ? Array.from(input.files) : [];
  if (files.length === 0) {
    return;
  }
  tenantAbortedNotice.value = false;
  enqueueFiles(files, {
    accessLevel: uploadOptions.accessLevel,
    bizType: uploadOptions.bizType,
    remark: uploadOptions.remark,
  });
  if (input) {
    input.value = '';
  }
}

function resolveStatusLabel(task: ExtFileUploadTask): string {
  switch (task.status) {
    case 'queued':
      return '排队等待中';
    case 'initializing':
      return '正在初始化会话';
    case 'uploading':
      return task.totalParts > 1
        ? `上传中 (${task.completedParts}/${task.totalParts} 片)`
        : '上传传输中';
    case 'confirming':
      return '安全核验与入库中';
    case 'success':
      return '上传完成';
    case 'canceled':
      return task.errorMessage || '已取消';
    case 'error':
      return task.errorMessage || '上传失败';
    default:
      return '';
  }
}

function resolveProgressStatus(task: ExtFileUploadTask): '' | 'success' | 'exception' | 'warning' {
  if (task.status === 'success') {
    return 'success';
  }
  if (task.status === 'error') {
    return 'exception';
  }
  if (task.status === 'canceled') {
    return 'warning';
  }
  return '';
}

function handleBeforeClose(done: () => void): void {
  if (!hasActiveTasks.value) {
    done();
    return;
  }
  void ElMessageBox.confirm(
    '仍有文件正在上传，关闭弹窗将中止未完成的上传并清理服务端会话，确认继续吗？',
    '关闭上传队列',
    {
      type: 'warning',
      confirmButtonText: '中止并关闭',
      cancelButtonText: '继续上传',
    },
  )
    .then(() => {
      abortAllActiveTasks('DIALOG_CLOSED');
      done();
    })
    .catch(() => {
      // 用户选择继续上传，保留当前弹窗
    });
}

function resetMetaOnClosed(): void {
  tenantAbortedNotice.value = false;
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      tenantAbortedNotice.value = false;
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="上传文件与附件"
    width="680px"
    :show-confirm="false"
    :before-close="handleBeforeClose"
    cancel-text="关闭"
    @closed="resetMetaOnClosed"
  >
    <div data-testid="ext-file-upload-dialog-body" class="flex flex-col gap-3.5">
      <el-alert
        v-if="tenantAbortedNotice"
        data-testid="ext-file-upload-tenant-alert"
        type="warning"
        show-icon
        :closable="false"
        title="工作租户上下文已变更，原先进行中的上传会话已自动中止，避免跨租户误归档。"
      />

      <el-form
        :model="uploadOptions"
        label-width="76px"
        class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
      >
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <el-form-item label="访问级别" class="!mb-0">
            <el-select
              v-model="uploadOptions.accessLevel"
              data-testid="ext-file-upload-access-level"
              class="w-full"
            >
              <el-option value="PRIVATE" label="私有（仅短效预签名访问）" />
              <el-option value="PUBLIC" label="公开（支持公开直链分发）" />
            </el-select>
          </el-form-item>
          <el-form-item label="业务类型" class="!mb-0">
            <el-input
              v-model="uploadOptions.bizType"
              data-testid="ext-file-upload-biz-type"
              maxlength="64"
              clearable
              placeholder="可选（如 contract / notice）"
            />
          </el-form-item>
        </div>
        <el-form-item label="备注说明" class="!mb-0 !mt-3">
          <el-input
            v-model="uploadOptions.remark"
            data-testid="ext-file-upload-remark"
            maxlength="200"
            clearable
            placeholder="可选附件用途说明（入库后不可变更）"
          />
        </el-form-item>
      </el-form>

      <el-upload
        data-testid="ext-file-upload-dropzone"
        drag
        multiple
        :auto-upload="false"
        :show-file-list="false"
        :on-change="handleUploadChange"
        class="w-full"
      >
        <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
        <div class="el-upload__text">
          拖拽文件到此处，或 <em>点击选择文件</em>（支持多选）
        </div>
        <template #tip>
          <div class="el-upload__tip flex flex-wrap items-center justify-between gap-2">
            <span>最多同时上传 2 个文件（单文件最多 3 并发分片）；严禁上传脚本与可执行文件</span>
            <label class="cursor-pointer text-xs text-primary hover:underline">
              <span>快速添加</span>
              <input
                data-testid="ext-file-upload-native-input"
                type="file"
                multiple
                class="hidden"
                @change="handleNativeFileInputChange"
              />
            </label>
          </div>
        </template>
      </el-upload>

      <div
        v-if="tasks.length > 0"
        data-testid="ext-file-upload-queue"
        class="flex flex-col gap-2.5 rounded-[var(--solid-radius-md)] border border-border bg-surface p-3"
      >
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <span>
            队列共 {{ tasks.length }} 项 · 总体进度
            <strong class="tabular-nums text-ink">{{ overallProgress }}%</strong>
          </span>
          <el-button
            data-testid="ext-file-upload-clear-btn"
            type="primary"
            link
            size="small"
            :disabled="tasks.every(t => ['queued', 'initializing', 'uploading', 'confirming'].includes(t.status))"
            @click="clearFinishedTasks"
          >
            清理已完成/失败项
          </el-button>
        </div>

        <div class="flex max-h-[260px] flex-col gap-2 overflow-y-auto pr-1">
          <div
            v-for="task in tasks"
            :key="task.id"
            :data-testid="`ext-file-upload-task-${task.id}`"
            class="flex flex-col gap-1.5 rounded border border-border bg-surface-subtle px-3 py-2"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-2">
                <span class="truncate text-[13px] font-medium text-ink">{{ task.fileName }}</span>
                <span class="shrink-0 text-xs tabular-nums text-ink-secondary">
                  {{ formatFileSize(task.fileSize) }}
                </span>
                <el-tag size="small" effect="plain">
                  {{ task.accessLevel === 'PUBLIC' ? '公开' : '私有' }}
                </el-tag>
                <el-tag v-if="task.uploadMode" size="small" type="info" effect="plain">
                  {{ MODE_LABELS[task.uploadMode] ?? task.uploadMode }}
                </el-tag>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <el-button
                  v-if="['queued', 'initializing', 'uploading', 'confirming'].includes(task.status)"
                  :data-testid="`ext-file-upload-cancel-${task.id}`"
                  type="warning"
                  link
                  size="small"
                  :icon="Close"
                  @click="cancelTask(task.id)"
                >
                  取消
                </el-button>
                <el-button
                  v-if="task.status === 'error' || task.status === 'canceled'"
                  :data-testid="`ext-file-upload-retry-${task.id}`"
                  type="primary"
                  link
                  size="small"
                  :icon="RefreshRight"
                  @click="retryTask(task.id)"
                >
                  重试
                </el-button>
                <el-button
                  v-if="!['queued', 'initializing', 'uploading', 'confirming'].includes(task.status)"
                  :data-testid="`ext-file-upload-remove-${task.id}`"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="removeTask(task.id)"
                >
                  移除
                </el-button>
              </div>
            </div>

            <el-progress
              :percentage="task.progress"
              :status="resolveProgressStatus(task)"
              :stroke-width="6"
            />

            <div
              class="text-xs leading-snug"
              :class="task.status === 'error' ? 'text-[var(--solid-danger)]' : 'text-ink-secondary'"
            >
              {{ resolveStatusLabel(task) }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
