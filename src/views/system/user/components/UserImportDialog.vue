<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElButton, ElIcon, ElMessage, type UploadRequestOptions } from 'element-plus';
import { Download, UploadFilled } from '@element-plus/icons-vue';
import { isAbortError } from '@atengk/core';
import { AtengDialog, AtengExcelFeedback, AtengUpload } from '@atengk/element-plus';
import {
  downloadImportFeedback,
  downloadUserImportTemplate,
  importUsers,
  type ImportErrorVO,
} from '@/api/system/user';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import {
  notifyAsyncTaskAttached,
  uploadAndSubmitAsyncTaskViaBridge,
  type AsyncTaskUploadProgress,
} from '@/extensions/asyncTaskBridge';
import { useAuthStore } from '@/stores/auth';
import {
  isGlobalHandledHttpError,
  resolveContextualErrorMessage,
  resolveErrorMessage,
} from '@/utils/http';
import {
  ASYNC_IMPORT_MAX_BYTES,
  ASYNC_IMPORT_MAX_ROWS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  isSyncImportRowLimitError,
  USER_ASYNC_IMPORT_TASK_CODE,
} from '@/views/system/user/userHelper';

/**
 * 用户 Excel 批量导入弹窗（560px）与 Fesod 标红批注反馈弹窗（AtengExcelFeedback 720px）：
 * - 默认强制通过 adminHttpClient（timeout: 120_000）执行整批原子同步导入（<= 2MB / <= 500 行）；
 * - 当后端启用 `task-center` 扩展时，按扩展无关桥接器开放「同步 / 大批量异步（<= 50MB / <= 10 万行）」分段切换与超限一键转异步引导。
 *
 * @author Ateng
 * @since 2026-11-25
 */
defineOptions({ name: 'UserImportDialog' });

type ImportMode = 'sync' | 'async';

const props = defineProps<{
  /** 导入上传弹窗显示状态（v-model）。 */
  modelValue: boolean;
}>();

const emit = defineEmits<{
  /** 导入上传弹窗显示状态更新事件。 */
  (e: 'update:modelValue', value: boolean): void;
  /** 批量导入成功入库通知事件。 */
  (e: 'imported'): void;
}>();

const authStore = useAuthStore();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const hasTaskCenter = computed<boolean>(() => authStore.hasExtension('task-center'));
const importMode = ref<ImportMode>('sync');
const effectiveMode = computed<ImportMode>(() => (hasTaskCenter.value ? importMode.value : 'sync'));
const activeMaxBytes = computed<number>(() =>
  effectiveMode.value === 'async' ? ASYNC_IMPORT_MAX_BYTES : IMPORT_MAX_BYTES,
);

const importUploadRef = ref<InstanceType<typeof AtengUpload>>();
const uploading = ref<boolean>(false);
const templateDownloading = ref<boolean>(false);
const uploadError = ref<string>('');
const suggestAsyncHint = ref<boolean>(false);
const asyncHintMessage = ref<string>('');
const pendingAsyncFile = ref<File | null>(null);
const asyncProgress = ref<AsyncTaskUploadProgress | null>(null);
let asyncUploadAbortController: AbortController | null = null;

const feedbackVisible = ref<boolean>(false);
const feedbackTotalCount = ref<number>(0);
const feedbackErrors = ref<ImportErrorVO[]>([]);
const feedbackToken = ref<string>('');

const feedbackTitle = computed<string>(
  () =>
    `导入校验失败（共解析 ${feedbackTotalCount.value} 行，校验失败 ${feedbackErrors.value.length} 条）`,
);

const asyncStageText = computed<string>(() => {
  const progress = asyncProgress.value;
  if (!progress) {
    return '正在准备异步导入上传...';
  }
  if (progress.phase === 'init') {
    return '正在初始化大文件上传会话...';
  }
  if (progress.phase === 'submitting') {
    return '文件已上传，正在入队校验并生成异步任务...';
  }
  return `正在安全上传源文件（${progress.percent}%）...`;
});

function abortActiveAsyncUpload(): void {
  if (asyncUploadAbortController) {
    asyncUploadAbortController.abort();
    asyncUploadAbortController = null;
  }
}

function clearAsyncSuggestion(): void {
  suggestAsyncHint.value = false;
  asyncHintMessage.value = '';
  pendingAsyncFile.value = null;
}

function resetUploadInteractionState(): void {
  abortActiveAsyncUpload();
  uploading.value = false;
  uploadError.value = '';
  asyncProgress.value = null;
  clearAsyncSuggestion();
  importMode.value = 'sync';
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetUploadInteractionState();
    } else {
      abortActiveAsyncUpload();
    }
  },
);

watch(hasTaskCenter, enabled => {
  if (!enabled) {
    importMode.value = 'sync';
    clearAsyncSuggestion();
  }
});

onBeforeUnmount(() => {
  abortActiveAsyncUpload();
});

function clearFeedbackState(): void {
  feedbackTotalCount.value = 0;
  feedbackErrors.value = [];
  feedbackToken.value = '';
}

function handleModeChange(mode: ImportMode): void {
  if (uploading.value || !hasTaskCenter.value) {
    return;
  }
  importMode.value = mode;
  uploadError.value = '';
  if (mode === 'async') {
    suggestAsyncHint.value = false;
    asyncHintMessage.value = '';
  } else {
    clearAsyncSuggestion();
  }
}

function handleImportActionError(error: unknown, fallback: string): void {
  const message = resolveContextualErrorMessage(error, fallback);
  uploadError.value = message;
  if (!isGlobalHandledHttpError(error)) {
    ElMessage.error(message);
  }
}

async function handleDownloadTemplate(): Promise<void> {
  if (templateDownloading.value) {
    return;
  }
  templateDownloading.value = true;
  uploadError.value = '';
  try {
    await downloadUserImportTemplate();
  } catch (error) {
    handleImportActionError(error, '下载导入模板失败，请稍后重试');
  } finally {
    templateDownloading.value = false;
  }
}

function handleUploadTypeReject(): void {
  clearAsyncSuggestion();
  uploadError.value = '仅支持上传 .xlsx 格式的 Excel 工作簿';
}

function handleUploadSizeExceed(file?: File): void {
  if (
    effectiveMode.value === 'sync' &&
    hasTaskCenter.value &&
    (!file || file.size <= ASYNC_IMPORT_MAX_BYTES)
  ) {
    pendingAsyncFile.value = file ?? null;
    suggestAsyncHint.value = true;
    asyncHintMessage.value =
      '当前文件超过同步导入 2MB 上限（50MB 以内支持后台大批量异步导入），可直接一键切换异步提交。';
    uploadError.value = '同步导入上传文件体积不能超过 2MB';
    return;
  }
  clearAsyncSuggestion();
  uploadError.value =
    effectiveMode.value === 'async' ? '异步导入源文件体积不能超过 50MB' : '上传文件体积不能超过 2MB';
}

async function submitAsyncImportFile(file: File): Promise<unknown> {
  abortActiveAsyncUpload();
  const controller = new AbortController();
  asyncUploadAbortController = controller;
  uploading.value = true;
  uploadError.value = '';
  clearAsyncSuggestion();
  asyncProgress.value = {
    loaded: 0,
    total: file.size,
    percent: 0,
    phase: 'init',
  };

  try {
    const receipt = await uploadAndSubmitAsyncTaskViaBridge({
      taskCode: USER_ASYNC_IMPORT_TASK_CODE,
      taskName: '用户数据异步导入',
      file,
      signal: controller.signal,
      onProgress: progress => {
        asyncProgress.value = progress;
      },
    });
    if (controller.signal.aborted) {
      return undefined;
    }
    await notifyAsyncTaskAttached(receipt.taskId);
    ElMessage.success(receipt.message?.trim() || '已提交后台异步导入任务，请在右上角任务中心查看进度');
    visible.value = false;
    return receipt;
  } catch (error) {
    if (controller.signal.aborted || isAbortError(error)) {
      uploadError.value = '已取消大文件异步上传';
      return undefined;
    }
    handleImportActionError(error, '异步导入提交失败，请核对源文件格式与体积上限');
    importUploadRef.value?.clearFiles();
    return undefined;
  } finally {
    if (asyncUploadAbortController === controller) {
      asyncUploadAbortController = null;
    }
    uploading.value = false;
    asyncProgress.value = null;
  }
}

async function handleSwitchAndSubmitAsync(): Promise<void> {
  if (!hasTaskCenter.value || uploading.value) {
    return;
  }
  const cachedFile = pendingAsyncFile.value;
  importMode.value = 'async';
  suggestAsyncHint.value = false;
  asyncHintMessage.value = '';
  uploadError.value = '';
  if (cachedFile) {
    pendingAsyncFile.value = null;
    await submitAsyncImportFile(cachedFile);
  }
}

async function handleImportRequest(options: UploadRequestOptions): Promise<unknown> {
  if (effectiveMode.value === 'async') {
    return submitAsyncImportFile(options.file);
  }

  uploading.value = true;
  uploadError.value = '';
  clearAsyncSuggestion();
  try {
    const result = await importUsers(options.file);
    if (result.failCount > 0) {
      feedbackTotalCount.value = result.totalCount;
      feedbackErrors.value = result.errors;
      feedbackToken.value = result.feedbackToken ?? '';
      visible.value = false;
      feedbackVisible.value = true;
      return result;
    }

    ElMessage.success(`已成功批量导入 ${result.successCount} 条用户数据`);
    visible.value = false;
    emit('imported');
    return result;
  } catch (error) {
    if (hasTaskCenter.value && isSyncImportRowLimitError(error)) {
      pendingAsyncFile.value = options.file;
      suggestAsyncHint.value = true;
      asyncHintMessage.value =
        '检测到数据量超过同步 500 行上限，推荐直接切换为「大批量异步导入」并立即提交。';
    }
    handleImportActionError(error, '批量导入用户失败，请核对模板表头及行数限制');
    // UI 内联横幅与 ElMessage 已消费错误，清空队列并正常返回，避免 el-upload 输出 console.error 红字
    importUploadRef.value?.clearFiles();
    return;
  } finally {
    uploading.value = false;
  }
}

async function downloadFeedbackBlob(): Promise<Blob> {
  return downloadImportFeedback(feedbackToken.value);
}

function handleFeedbackDownloadError(error: unknown): void {
  const message = resolveErrorMessage(error, '批注文件已过期或无权下载，请重新执行导入');
  if (!isGlobalHandledHttpError(error)) {
    ElMessage.error(message);
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="批量导入用户"
    width="560px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="resetUploadInteractionState"
  >
    <div class="flex flex-col gap-3">
      <div
        v-if="hasTaskCenter"
        data-testid="user-import-mode-switch"
        role="group"
        aria-label="用户导入模式切换"
        class="grid grid-cols-2 gap-1.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-1"
      >
        <button
          type="button"
          data-testid="user-import-mode-sync"
          :aria-pressed="effectiveMode === 'sync'"
          :disabled="uploading"
          :class="[
            'cursor-pointer rounded-[var(--solid-radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]',
            effectiveMode === 'sync'
              ? 'bg-surface text-brand shadow-xs'
              : 'bg-transparent text-ink-secondary hover:text-ink',
          ]"
          @click="handleModeChange('sync')"
        >
          极速同步导入（≤ 2MB / ≤ 500 行）
        </button>
        <button
          type="button"
          data-testid="user-import-mode-async"
          :aria-pressed="effectiveMode === 'async'"
          :disabled="uploading"
          :class="[
            'cursor-pointer rounded-[var(--solid-radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]',
            effectiveMode === 'async'
              ? 'bg-surface text-brand shadow-xs'
              : 'bg-transparent text-ink-secondary hover:text-ink',
          ]"
          @click="handleModeChange('async')"
        >
          大批量异步导入（≤ 50MB / ≤ 10 万行）
        </button>
      </div>

      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-regular"
      >
        <span v-if="effectiveMode === 'sync'">
          最多支持 {{ IMPORT_MAX_ROWS }} 行 · 文件不超过 2MB（仅 `.xlsx`）· 统一预置默认密码 ·
          任一行校验失败整批不入库
        </span>
        <span v-else>
          支持最多 {{ ASYNC_IMPORT_MAX_ROWS.toLocaleString() }} 行 · 文件不超过 50MB（仅 `.xlsx`）·
          每批分块部分提交，出错行生成《纠错清单.xlsx》
        </span>
        <el-button
          data-testid="user-import-template-btn"
          type="primary"
          link
          size="small"
          :icon="Download"
          :loading="templateDownloading"
          @click="handleDownloadTemplate"
        >
          下载导入模板
        </el-button>
      </div>

      <FormErrorBanner :message="uploadError" test-id="user-import-error" />

      <div
        v-if="hasTaskCenter && suggestAsyncHint"
        data-testid="user-import-switch-async-hint"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2 text-xs text-ink"
      >
        <span class="flex-1 leading-relaxed">{{ asyncHintMessage }}</span>
        <el-button
          data-testid="user-import-switch-async-action"
          type="primary"
          size="small"
          @click="handleSwitchAndSubmitAsync"
        >
          {{ pendingAsyncFile ? '一键切换异步并提交' : '切换为异步模式' }}
        </el-button>
      </div>

      <div
        v-if="uploading && effectiveMode === 'async'"
        class="flex flex-col gap-1.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5"
      >
        <div class="flex items-center justify-between gap-2 text-xs">
          <span role="status" aria-live="polite" class="font-medium text-ink">
            {{ asyncStageText }}
          </span>
          <div class="flex items-center gap-2">
            <span class="tabular-nums font-mono-data text-ink-secondary">
              {{ asyncProgress?.percent ?? 0 }}%
            </span>
            <el-button
              data-testid="user-import-async-cancel-upload-btn"
              type="danger"
              link
              size="small"
              @click="abortActiveAsyncUpload"
            >
              取消上传
            </el-button>
          </div>
        </div>
        <progress
          class="import-native-progress"
          max="100"
          :value="asyncProgress?.percent ?? 0"
          :aria-label="`异步导入源文件上传进度 ${asyncProgress?.percent ?? 0}%`"
        />
      </div>

      <AtengUpload
        ref="importUploadRef"
        data-testid="user-import-upload"
        :chunk="false"
        drag
        accept=".xlsx"
        :max-size="activeMaxBytes"
        :show-file-list="false"
        :disabled="uploading"
        :http-request="handleImportRequest"
        @type-reject="handleUploadTypeReject"
        @size-exceed="handleUploadSizeExceed"
      >
        <div class="flex flex-col items-center justify-center gap-2 py-6 text-center">
          <el-icon :size="36" class="text-brand"><UploadFilled /></el-icon>
          <p class="m-0 text-sm font-medium text-ink">
            {{
              uploading
                ? effectiveMode === 'async'
                  ? '正在上传并创建异步导入任务...'
                  : '正在校验并并行导入，请耐心等待...'
                : '将 .xlsx 文件拖到此处，或点击选取文件'
            }}
          </p>
          <p class="m-0 text-xs text-ink-muted">
            {{
              effectiveMode === 'async'
                ? `支持 9 列标准用户模板（单次最多 ${ASYNC_IMPORT_MAX_ROWS.toLocaleString()} 行 · 最大 50MB）`
                : `支持 9 列标准用户模板（单次最多 ${IMPORT_MAX_ROWS} 行 · 最大 2MB）`
            }}
          </p>
        </div>
      </AtengUpload>
    </div>
  </AtengDialog>

  <AtengExcelFeedback
    v-model="feedbackVisible"
    :title="feedbackTitle"
    width="720px"
    :errors="feedbackErrors"
    :download-action="feedbackToken ? downloadFeedbackBlob : undefined"
    csv-file-name="用户导入错误清单.csv"
    download-text="下载标红批注 Excel"
    :page-size="10"
    :allow-csv-fallback="true"
    @download-error="handleFeedbackDownloadError"
    @closed="clearFeedbackState"
  />
</template>

<style scoped>
.import-native-progress {
  appearance: none;
  border: 0 solid;
  border-radius: 9999px;
  inline-size: 100%;
  block-size: 6px;
  overflow: clip;
  background-color: var(--solid-border);
}

.import-native-progress::-webkit-progress-bar {
  background: transparent;
}

.import-native-progress::-webkit-progress-value {
  background-color: var(--solid-primary);
  border-radius: 9999px;
  transition: inline-size 0.2s ease;
}

.import-native-progress::-moz-progress-bar {
  background-color: var(--solid-primary);
  border-radius: 9999px;
  transition: inline-size 0.2s ease;
}
</style>
