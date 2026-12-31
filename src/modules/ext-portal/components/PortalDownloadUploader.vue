<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import {
  ElButton,
  ElIcon,
  ElMessage,
  ElProgress,
  ElTag,
  ElUpload,
  type UploadRequestOptions,
} from 'element-plus';
import { Delete, Document, Upload } from '@element-plus/icons-vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { uploadPortalDownloadStream, type PortalDownloadUploadVO } from '../api/portal';
import { formatFileSize, validatePortalDownloadFile } from '../portalHelper';

/**
 * 门户 50MB 公开资料原始二进制流直传组件（PUT /admin/ext/portal/downloads/upload，application/octet-stream）：
 * 前端前置校验 pdf/docx/xlsx/pptx/zip 白名单与 50MB 上限，支持实时进度展示与卸载自动中断。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalDownloadUploader' });

const props = withDefaults(
  defineProps<{
    /** 持久化对象键（v-model）。 */
    modelValue: string;
    /** 原始文件名。 */
    fileName?: string;
    /** 文件扩展名。 */
    fileExt?: string;
    /** 文件字节数。 */
    fileSize?: number;
    /** 是否禁用交互。 */
    disabled?: boolean;
    /** 测试定位前缀。 */
    testId?: string;
  }>(),
  {
    fileName: '',
    fileExt: '',
    fileSize: 0,
    disabled: false,
    testId: 'portal-download-uploader',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'uploaded', payload: PortalDownloadUploadVO): void;
  (e: 'clear'): void;
}>();

const uploading = ref<boolean>(false);
const progressPercent = ref<number>(0);
let abortController: AbortController | null = null;

const hasFile = computed<boolean>(() => Boolean(props.modelValue?.trim()));

onUnmounted(() => {
  abortController?.abort();
  abortController = null;
});

async function handleStreamUpload(options: UploadRequestOptions): Promise<void> {
  const file = options.file;
  const validationError = validatePortalDownloadFile(file);
  if (validationError) {
    ElMessage.warning(validationError);
    return;
  }

  abortController?.abort();
  abortController = new AbortController();
  uploading.value = true;
  progressPercent.value = 0;

  try {
    const result = await uploadPortalDownloadStream(file, {
      signal: abortController.signal,
      onUploadProgress: percent => {
        progressPercent.value = percent;
      },
    });
    progressPercent.value = 100;
    emit('update:modelValue', result.objectKey);
    emit('uploaded', result);
    ElMessage.success('公开资料流式上传成功');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '公开资料上传失败，请稍后重试'));
    }
  } finally {
    uploading.value = false;
    abortController = null;
  }
}

function handleClear(): void {
  emit('update:modelValue', '');
  emit('clear');
}
</script>

<template>
  <div :data-testid="testId" class="flex w-full flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2">
      <el-upload
        :show-file-list="false"
        :disabled="disabled || uploading"
        :http-request="handleStreamUpload"
        accept=".pdf,.docx,.xlsx,.pptx,.zip"
      >
        <el-button
          :data-testid="`${testId}-trigger`"
          native-type="button"
          type="primary"
          plain
          :icon="Upload"
          :loading="uploading"
          :disabled="disabled || uploading"
        >
          {{ hasFile ? '重新上传资料文件' : '选择资料文件（原始流直传）' }}
        </el-button>
      </el-upload>

      <el-button
        v-if="hasFile && !disabled && !uploading"
        :data-testid="`${testId}-clear`"
        native-type="button"
        type="danger"
        link
        :icon="Delete"
        @click="handleClear"
      >
        清除文件
      </el-button>
    </div>

    <el-progress v-if="uploading" :percentage="progressPercent" :stroke-width="6" />

    <div
      v-if="hasFile"
      class="flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink"
    >
      <el-icon class="text-brand"><Document /></el-icon>
      <span class="font-medium">{{ fileName || modelValue }}</span>
      <el-tag v-if="fileExt" size="small" effect="plain">{{ fileExt.toUpperCase() }}</el-tag>
      <span v-if="fileSize > 0" class="tabular-nums text-ink-muted">
        {{ formatFileSize(fileSize) }}
      </span>
    </div>

    <span class="text-xs text-ink-muted">
      支持 pdf / docx / xlsx / pptx / zip，单文件上限 50MB，采用 application/octet-stream 原始二进制流直传。
    </span>
  </div>
</template>

<style scoped></style>
