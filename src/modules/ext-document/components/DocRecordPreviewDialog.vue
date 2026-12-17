<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { ElButton, ElEmpty, ElMessage, ElTag } from 'element-plus';
import { Download, Printer } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import { downloadDocRecordArtifact, type DocRecordPageItemVO } from '../api/document';
import {
  DEFAULT_DOC_CAPABILITIES,
  buildSameOriginPreviewHeaders,
  formatDocFileSize,
  isInlinePreviewableFormat,
  resolveDocErrorMessage,
  resolvePreviewFileType,
} from '../documentHelper';

/**
 * 同源零凭据文档预览与轻量打印弹窗：
 * 按需异步挂载 @atengk/file-viewer-vue（启用 auth="auto"、流式 maxSize 与本地 /file-viewer/ 资产）；
 * 轻量打印按需导入 @atengk/print-vue 主入口 BrowserIframeDriver，严禁静态引入 ./pdf 或 ./lodop。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocRecordPreviewDialog' });

const AsyncAtengFileViewer = defineAsyncComponent(async () => {
  await import('@atengk/file-viewer-vue/style.css');
  const mod = await import('@atengk/file-viewer-vue');
  return mod.AtengFileViewer;
});

const props = defineProps<{
  /** 弹窗显隐状态。 */
  modelValue: boolean;
  /** 待预览的归档台账记录。 */
  record: DocRecordPageItemVO | null;
  /** 流式预览体积上限（字节）。 */
  maxPreviewBytes?: number;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const printing = ref<boolean>(false);
const downloading = ref<boolean>(false);
const printMetaRef = ref<HTMLElement | null>(null);
const viewerRef = ref<{ print?: () => void } | null>(null);
const previewHeaders = ref<Record<string, string>>({});

const previewUrl = computed<string>(() =>
  props.record?.id ? `/admin/ext/document/records/${encodeURIComponent(props.record.id)}/preview` : '',
);
const previewFileName = computed<string>(
  () => props.record?.artifactFilename || props.record?.recordNo || 'document',
);
const previewFileType = computed<string>(() =>
  resolvePreviewFileType(props.record?.artifactFilename, props.record?.artifactContentType),
);
const isPreviewable = computed<boolean>(() =>
  isInlinePreviewableFormat(props.record?.artifactFilename, props.record?.artifactContentType),
);
const effectiveMaxBytes = computed<number>(
  () => props.maxPreviewBytes || DEFAULT_DOC_CAPABILITIES.maxPdfInputBytes,
);
const previewWatermark = computed<string>(() => {
  const userLabel = authStore.user?.username || '受权用户';
  return `${userLabel} · 内部文档 · 请勿外泄`;
});

watch(
  () => [props.modelValue, props.record?.id] as const,
  ([opened]) => {
    if (opened) {
      previewHeaders.value = buildSameOriginPreviewHeaders();
    }
  },
  { immediate: true },
);

async function handleDownload(): Promise<void> {
  if (!props.record || downloading.value) {
    return;
  }
  downloading.value = true;
  try {
    await downloadDocRecordArtifact(props.record.id, previewFileName.value);
    ElMessage.success(`已触发下载：${previewFileName.value}`);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '下载文档失败，请稍后重试'));
    }
  } finally {
    downloading.value = false;
  }
}

async function handleLightPrint(): Promise<void> {
  if (!props.record?.canDownload || printing.value) {
    return;
  }
  printing.value = true;
  try {
    if (isPreviewable.value && viewerRef.value && typeof viewerRef.value.print === 'function') {
      viewerRef.value.print();
      return;
    }
    if (!printMetaRef.value) {
      return;
    }
    const { BrowserIframeDriver } = await import('@atengk/print-vue');
    const driver = new BrowserIframeDriver();
    await driver.print(printMetaRef.value, {
      taskName: previewFileName.value,
    });
  } catch (error) {
    ElMessage.error(resolveDocErrorMessage(error, '调用轻量浏览器打印失败'));
  } finally {
    printing.value = false;
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="`文档预览：${previewFileName}`"
    width="86vw"
    :show-confirm="false"
    cancel-text="关闭"
    destroy-on-close
  >
    <div data-testid="doc-preview-dialog" class="flex flex-col gap-3">
      <div
        v-if="record"
        ref="printMetaRef"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
      >
        <div class="flex flex-wrap items-center gap-2">
          <el-tag size="small" effect="plain">{{ previewFileType.toUpperCase() }}</el-tag>
          <span class="font-mono-data">{{ record.recordNo }}</span>
          <span class="tabular-nums">{{ formatDocFileSize(record.artifactFileSize) }}</span>
          <span v-if="record.pageCount > 0" class="tabular-nums">{{ record.pageCount }} 页</span>
        </div>

        <div class="flex items-center gap-2">
          <el-button
            v-if="record.canDownload"
            native-type="button"
            size="small"
            plain
            :icon="Printer"
            :loading="printing"
            @click="handleLightPrint"
          >
            轻量打印
          </el-button>
          <el-button
            v-if="record.canDownload"
            native-type="button"
            size="small"
            type="primary"
            plain
            :icon="Download"
            :loading="downloading"
            @click="handleDownload"
          >
            下载原文件
          </el-button>
        </div>
      </div>

      <div
        v-if="record && isPreviewable"
        class="h-[68vh] min-h-[420px] w-full overflow-hidden rounded-[var(--solid-radius-md)] border border-border bg-surface"
      >
        <AsyncAtengFileViewer
          ref="viewerRef"
          :url="previewUrl"
          :file-name="previewFileName"
          :file-type="previewFileType"
          auth="auto"
          :headers="previewHeaders"
          :max-size="effectiveMaxBytes"
          asset-base-url="/file-viewer/"
          :watermark="previewWatermark"
          :downloadable="Boolean(record.canDownload)"
          :printable="Boolean(record.canDownload)"
          :copyable="false"
          :context-menu="false"
          theme="auto"
          height="100%"
        />
      </div>

      <div
        v-else-if="record"
        class="flex min-h-[260px] flex-col items-center justify-center rounded-[var(--solid-radius-md)] border border-border bg-surface p-8"
      >
        <el-empty :description="`当前格式（${previewFileType.toUpperCase()}）建议直接下载查看`">
          <el-button
            v-if="record.canDownload"
            native-type="button"
            type="primary"
            :icon="Download"
            :loading="downloading"
            @click="handleDownload"
          >
            立即下载文件
          </el-button>
        </el-empty>
      </div>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
