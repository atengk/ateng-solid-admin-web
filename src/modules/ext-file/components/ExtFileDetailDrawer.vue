<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { ElButton, ElSkeleton } from 'element-plus';
import { CopyDocument, Download, View } from '@element-plus/icons-vue';
import {
  AtengDescriptions,
  AtengDrawer,
  type DescriptionsItemConfig,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { withDictPreload } from '@/utils/dict';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { getExtFileAccessUrl, getExtFileDetail, type ExtFileVO } from '../api/file';
import {
  copyFileAccessUrlText,
  formatFileSize,
  isFilePreviewSupported,
  parseFileSize,
  resolveBizScopeMeta,
  triggerBrowserFileOpen,
} from '../fileHelper';

/**
 * 不可变附件台账只读详情抽屉（720px）：
 * 展示完整存储元数据、业务归属与上传审计快照，并提供受权限控制的预览、下载与外链复制入口。
 *
 * @author Ateng
 * @since 2026-12-04
 */
defineOptions({ name: 'ExtFileDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标附件主键 ID。 */
  fileId?: string;
  /** 是否拥有访问与下载权限（ext:file:download）。 */
  canDownload?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'preview', file: ExtFileVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const { detailLoadFailed, detailReady, submitError, resetDialogState, runDetailLoad } =
  useDetailDialogState();
const detail = reactive<Partial<ExtFileVO>>({});

const hasLoadedDetail = computed<boolean>(() => Boolean(detail.id));
const canPreview = computed<boolean>(
  () => Boolean(props.canDownload) && isFilePreviewSupported(detail as ExtFileVO),
);

const detailItems: DescriptionsItemConfig<Partial<ExtFileVO>>[] = [
  { prop: 'id', label: '文件 ID', className: 'font-mono-data' },
  { prop: 'originalName', label: '原始文件名' },
  { prop: 'fileCategory', label: '文件分类', dictCode: 'fileCategory' },
  { prop: 'accessLevel', label: '访问级别', dictCode: 'fileAccessLevel' },
  {
    prop: 'bizScope',
    label: '文件来源',
    formatter: val => resolveBizScopeMeta(val as string | null | undefined).label,
  },
  { prop: 'fileExt', label: '扩展名', className: 'font-mono-data' },
  {
    prop: 'fileSize',
    label: '文件大小',
    className: 'tabular-nums',
    formatter: val => {
      const numeric = parseFileSize(val as number | string | null | undefined);
      return numeric !== null ? `${formatFileSize(numeric)} (${numeric.toLocaleString()} B)` : '--';
    },
  },
  { prop: 'storageType', label: '存储驱动', className: 'font-mono-data' },
  { prop: 'contentType', label: 'MIME 类型', className: 'font-mono-data' },
  { prop: 'uploadUserName', label: '上传人' },
  { prop: 'createTime', label: '上传时间', className: 'tabular-nums' },
  { prop: 'bizType', label: '业务类型', emptyText: '--' },
  { prop: 'bizId', label: '业务主键', className: 'font-mono-data', emptyText: '--' },
  { prop: 'objectKey', label: '对象存储键', span: 2, className: 'font-mono-data', copyable: true },
  {
    prop: 'contentSha256',
    label: 'SHA-256 摘要',
    span: 2,
    className: 'font-mono-data',
    copyable: true,
    emptyText: '--',
  },
  { prop: 'etag', label: 'ETag 校验标签', span: 2, className: 'font-mono-data', emptyText: '--' },
  { prop: 'remark', label: '备注说明', span: 2, emptyText: '--' },
];

function clearDetailState(): void {
  resetDialogState();
  Object.keys(detail).forEach(key => {
    delete detail[key as keyof ExtFileVO];
  });
}

async function loadFileDetail(): Promise<void> {
  clearDetailState();
  const targetId = props.fileId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () =>
      withDictPreload(['fileCategory', 'fileAccessLevel'], () => getExtFileDetail(targetId)),
    onLoaded: data => {
      Object.assign(detail, data);
    },
    errorFallback: '加载附件档案详情失败，请关闭重试',
  });
}

async function handleCopyUrl(): Promise<void> {
  if (!detail.id) {
    return;
  }
  try {
    const access = await getExtFileAccessUrl(detail.id, 'inline');
    await copyFileAccessUrlText(access);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      submitError.value = resolveContextualErrorMessage(error, '签发访问链接失败，请稍后重试');
    }
  }
}

async function handleDownload(): Promise<void> {
  if (!detail.id) {
    return;
  }
  try {
    const access = await getExtFileAccessUrl(detail.id, 'attachment');
    triggerBrowserFileOpen(access.url, detail.originalName, false);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      submitError.value = resolveContextualErrorMessage(error, '签发下载链接失败，请稍后重试');
    }
  }
}

function handlePreview(): void {
  if (!detail.id || !canPreview.value) {
    return;
  }
  emit('preview', { ...(detail as ExtFileVO) });
}

watch(
  () => [props.modelValue, props.fileId] as const,
  ([opened]) => {
    if (opened) {
      void loadFileDetail();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="文件档案详情"
    size="720px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="clearDetailState"
  >
    <div data-testid="ext-file-detail-body" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="ext-file-detail-error" />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="8" animated />

      <template v-else-if="detailReady && hasLoadedDetail">
        <div
          v-if="canDownload"
          class="flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2"
        >
          <el-button
            data-testid="ext-file-detail-preview-btn"
            type="primary"
            plain
            size="small"
            :icon="View"
            :disabled="!canPreview"
            @click="handlePreview"
          >
            在线预览
          </el-button>
          <el-button
            data-testid="ext-file-detail-download-btn"
            type="primary"
            size="small"
            :icon="Download"
            @click="handleDownload"
          >
            下载文件
          </el-button>
          <el-button
            data-testid="ext-file-detail-copy-btn"
            size="small"
            :icon="CopyDocument"
            @click="handleCopyUrl"
          >
            复制访问链接
          </el-button>
        </div>

        <AtengDescriptions
          :data="detail"
          :items="detailItems"
          :column="2"
          border
          empty-text="--"
        />
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
