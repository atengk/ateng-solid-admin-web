<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { ElButton, ElIcon, ElMessage, ElProgress, ElUpload, type UploadRequestOptions } from 'element-plus';
import { Delete, Download, Paperclip, UploadFilled } from '@element-plus/icons-vue';
import type { FormUploadFileItem, FormWidget } from '@atengk/form-designer-vue/renderer';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  downloadWorkflowAttachment,
  uploadWorkflowAttachment,
} from '../composables/useWorkflowAttachmentUpload';
import { formatFileSize } from '../workflowHelper';

/**
 * 规范表单受控附件适配器（file-upload）：
 * 经 /admin/ext/workflow/attachments/** 三模自适应上传并落盘精简 FormUploadFileItem[]（仅含 fileId 等脱敏元信息）；
 * 只读态保留附件列表与现签短链下载按钮，隐藏上传与删除入口。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowFileUploadField' });

const props = defineProps<{
  widget: FormWidget;
  modelValue: unknown;
  disabled?: boolean;
  readonly?: boolean;
  onBlur?: () => void;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
}>();

const uploading = ref(false);
const uploadPercent = ref(0);
const downloadingId = ref('');
const activeControllers = new Set<AbortController>();

onUnmounted(() => {
  for (const controller of activeControllers) {
    controller.abort();
  }
  activeControllers.clear();
});

const fileItems = computed<FormUploadFileItem[]>(() => {
  if (!Array.isArray(props.modelValue)) {
    return [];
  }
  return props.modelValue.filter(
    (item): item is FormUploadFileItem =>
      Boolean(item) && typeof item === 'object' && typeof (item as FormUploadFileItem).fileName === 'string',
  );
});

const maxLimit = computed<number>(() => {
  const raw = Number(props.widget.props?.limit ?? 5);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 5;
});

const accept = computed<string>(() => {
  const raw = props.widget.props?.accept;
  return typeof raw === 'string' && raw.trim()
    ? raw.trim()
    : '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.png,.jpg,.jpeg,.webp,.zip';
});

const canAddMore = computed<boolean>(
  () => !props.disabled && !props.readonly && fileItems.value.length < maxLimit.value,
);

function resolveItemKey(item: FormUploadFileItem, index: number): string {
  return item.fileId || `${item.fileName}-${index}`;
}

async function handleCustomUpload(options: UploadRequestOptions): Promise<void> {
  if (fileItems.value.length >= maxLimit.value) {
    const err = new Error(`最多允许上传 ${maxLimit.value} 个附件`);
    ElMessage.warning(err.message);
    options.onError(err as never);
    return;
  }

  const controller = new AbortController();
  activeControllers.add(controller);
  uploading.value = true;
  uploadPercent.value = 0;

  try {
    const uploaded = await uploadWorkflowAttachment({
      file: options.file,
      signal: controller.signal,
      onProgress: percent => {
        uploadPercent.value = percent;
        options.onProgress?.({ percent } as never);
      },
    });
    const nextList = [...fileItems.value, uploaded];
    emit('update:modelValue', nextList);
    props.onBlur?.();
    options.onSuccess?.(uploaded);
    ElMessage.success(`已上传附件「${uploaded.fileName}」`);
  } catch (error) {
    const msg = resolveContextualErrorMessage(error, '附件上传失败，请检查文件格式与大小后重试');
    ElMessage.error(msg);
    options.onError?.(new Error(msg) as never);
  } finally {
    activeControllers.delete(controller);
    uploading.value = false;
    uploadPercent.value = 0;
  }
}

async function handleDownload(item: FormUploadFileItem): Promise<void> {
  const fileId = item.fileId?.trim();
  if (!fileId) {
    ElMessage.warning('当前附件缺少受控文件编号，无法下载');
    return;
  }
  downloadingId.value = fileId;
  try {
    await downloadWorkflowAttachment(fileId);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '获取附件下载链接失败'));
  } finally {
    downloadingId.value = '';
  }
}

function handleRemove(index: number): void {
  const nextList = fileItems.value.filter((_, idx) => idx !== index);
  emit('update:modelValue', nextList);
  props.onBlur?.();
}
</script>

<template>
  <div class="w-full space-y-2">
    <el-upload
      v-if="!readonly"
      :show-file-list="false"
      :http-request="handleCustomUpload"
      :accept="accept"
      :disabled="!canAddMore || uploading"
      :multiple="maxLimit > 1"
    >
      <el-button
        type="primary"
        plain
        size="small"
        :loading="uploading"
        :disabled="!canAddMore"
      >
        <el-icon v-if="!uploading" class="mr-1"><UploadFilled /></el-icon>
        上传附件（{{ fileItems.length }}/{{ maxLimit }}）
      </el-button>
    </el-upload>

    <el-progress
      v-if="uploading"
      :percentage="uploadPercent"
      :stroke-width="6"
      status="success"
    />

    <ul v-if="fileItems.length > 0" class="wf-file-list">
      <li
        v-for="(item, index) in fileItems"
        :key="resolveItemKey(item, index)"
        class="wf-file-item"
      >
        <div class="flex min-w-0 items-center gap-2">
          <el-icon class="shrink-0 text-ink-muted"><Paperclip /></el-icon>
          <span class="truncate text-sm text-ink-primary">{{ item.fileName }}</span>
          <span v-if="item.size" class="shrink-0 text-xs text-ink-muted tabular-nums">
            {{ formatFileSize(item.size) }}
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <el-button
            v-if="item.fileId"
            type="primary"
            link
            size="small"
            :loading="downloadingId === item.fileId"
            :aria-label="`下载附件 ${item.fileName}`"
            @click="handleDownload(item)"
          >
            <el-icon class="mr-0.5"><Download /></el-icon>
            下载
          </el-button>
          <el-button
            v-if="!readonly && !disabled"
            type="danger"
            link
            size="small"
            :aria-label="`移除附件 ${item.fileName}`"
            @click="handleRemove(index)"
          >
            <el-icon><Delete /></el-icon>
          </el-button>
        </div>
      </li>
    </ul>

    <span v-else-if="readonly" class="wf-empty-text">暂无附件</span>
  </div>
</template>

<style scoped>
.wf-file-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wf-file-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-subtle);
}

.wf-empty-text {
  color: var(--solid-text-muted);
  font-size: 13px;
}
</style>
