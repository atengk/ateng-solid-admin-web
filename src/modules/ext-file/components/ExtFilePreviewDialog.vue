<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElImage, ElMessage, ElSkeleton, ElTag } from 'element-plus';
import { CopyDocument, Download, TopRight } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getExtFileAccessUrl,
  getExtFileTextPreview,
  type ExtFileVO,
  type FileAccessUrlVO,
  type FileTextPreviewVO,
} from '../api/file';
import {
  copyFileAccessUrlText,
  formatFileSize,
  resolveFilePreviewKind,
  triggerBrowserFileOpen,
  type FilePreviewKind,
} from '../fileHelper';

/**
 * 原生安全预览弹窗（800px）：
 * 按文件类型分流至图片预览、内联 PDF Iframe 或纯文本安全转义渲染（严禁原始 HTML 注入渲染）。
 *
 * @author Ateng
 * @since 2026-12-04
 */
defineOptions({ name: 'ExtFilePreviewDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标附件档案。 */
  file: ExtFileVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const loading = ref<boolean>(false);
const errorMessage = ref<string>('');
const accessInfo = ref<FileAccessUrlVO | null>(null);
const textPreview = ref<FileTextPreviewVO | null>(null);

const previewKind = computed<FilePreviewKind>(() => resolveFilePreviewKind(props.file));
const dialogTitle = computed<string>(() =>
  props.file?.originalName ? `文件预览 - ${props.file.originalName}` : '文件预览',
);

function resetPreviewState(): void {
  loading.value = false;
  errorMessage.value = '';
  accessInfo.value = null;
  textPreview.value = null;
}

async function loadPreviewPayload(): Promise<void> {
  resetPreviewState();
  const target = props.file;
  if (!target?.id) {
    return;
  }
  const kind = resolveFilePreviewKind(target);
  if (kind === 'unsupported') {
    errorMessage.value = '当前文件类型或体积不支持在线原生预览，请下载后本地查看';
    return;
  }

  loading.value = true;
  try {
    if (kind === 'text') {
      textPreview.value = await getExtFileTextPreview(target.id);
    } else {
      accessInfo.value = await getExtFileAccessUrl(target.id, 'inline');
    }
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveContextualErrorMessage(error, '加载文件预览内容失败，请稍后重试');
    }
  } finally {
    loading.value = false;
  }
}

async function handleCopyUrl(): Promise<void> {
  if (!props.file?.id) {
    return;
  }
  try {
    const info = accessInfo.value ?? (await getExtFileAccessUrl(props.file.id, 'inline'));
    accessInfo.value = info;
    await copyFileAccessUrlText(info);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发访问链接失败，请稍后重试'));
    }
  }
}

async function handleDownloadOriginal(): Promise<void> {
  if (!props.file?.id) {
    return;
  }
  try {
    const downloadAccess = await getExtFileAccessUrl(props.file.id, 'attachment');
    triggerBrowserFileOpen(downloadAccess.url, props.file.originalName, false);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发下载链接失败，请稍后重试'));
    }
  }
}

watch(
  () => [props.modelValue, props.file?.id] as const,
  ([opened]) => {
    if (opened) {
      void loadPreviewPayload();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="800px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="resetPreviewState"
  >
    <div data-testid="ext-file-preview-body" class="flex flex-col gap-3">
      <div
        v-if="file"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
      >
        <div class="flex flex-wrap items-center gap-2">
          <el-tag size="small" effect="plain">{{ (file.fileExt || 'file').toUpperCase() }}</el-tag>
          <span class="tabular-nums">{{ formatFileSize(file.fileSize) }}</span>
          <span v-if="textPreview" class="font-mono-data">编码：{{ textPreview.charset }}</span>
          <span v-if="accessInfo?.urlType === 'PUBLIC_DIRECT'">永久公开直链</span>
          <span v-else-if="accessInfo?.expireAt">临时链接至 {{ accessInfo.expireAt }}</span>
        </div>
        <div class="flex items-center gap-2">
          <el-button
            data-testid="ext-file-preview-copy-btn"
            size="small"
            link
            type="primary"
            :icon="CopyDocument"
            @click="handleCopyUrl"
          >
            复制链接
          </el-button>
          <el-button
            data-testid="ext-file-preview-download-btn"
            size="small"
            link
            type="primary"
            :icon="Download"
            @click="handleDownloadOriginal"
          >
            下载原文件
          </el-button>
          <el-button
            v-if="accessInfo?.url"
            size="small"
            link
            type="primary"
            :icon="TopRight"
            @click="triggerBrowserFileOpen(accessInfo.url, file.originalName, true)"
          >
            新窗口打开
          </el-button>
        </div>
      </div>

      <FormErrorBanner :message="errorMessage" test-id="ext-file-preview-error" />

      <el-skeleton v-if="loading" :rows="8" animated />

      <template v-else-if="!errorMessage">
        <div
          v-if="previewKind === 'image' && accessInfo?.url"
          data-testid="ext-file-image-preview"
          class="flex min-h-[260px] items-center justify-center rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
        >
          <el-image
            :src="accessInfo.url"
            :preview-src-list="[accessInfo.url]"
            fit="contain"
            class="max-h-[460px] w-full"
          />
        </div>

        <iframe
          v-else-if="previewKind === 'pdf' && accessInfo?.url"
          data-testid="ext-file-pdf-preview"
          :src="accessInfo.url"
          :title="dialogTitle"
          class="h-[520px] w-full rounded-[var(--solid-radius-md)] border border-border bg-surface"
        />

        <pre
          v-else-if="previewKind === 'text' && textPreview"
          data-testid="ext-file-text-preview"
          class="font-mono-data m-0 max-h-[520px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--solid-radius-md)] border border-border bg-surface p-3.5 text-xs leading-relaxed text-ink"
          >{{ textPreview.content }}</pre
        >
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
