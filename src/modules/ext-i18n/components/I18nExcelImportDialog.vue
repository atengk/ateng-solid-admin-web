<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElMessage,
  ElOption,
  ElSelect,
  type UploadRequestOptions,
} from 'element-plus';
import { Download, UploadFilled } from '@element-plus/icons-vue';
import {
  AtengDialog,
  AtengExcelFeedback,
  AtengUpload,
  type ExcelFeedbackItem,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import {
  downloadI18nImportFeedback,
  exportI18nExcel,
  importI18nExcel,
  type I18nImportErrorVO,
  type I18nLanguageVO,
} from '../api/i18n';
import {
  I18N_CONFLICT_STRATEGY_OPTIONS,
  MAX_EXCEL_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  resolveUnhandledI18nErrorMessage,
  type I18nImportConflictStrategy,
} from '../i18nHelper';

/**
 * 多语言词条 Excel 批量导入弹窗（560px）与标红批注反馈弹窗（AtengExcelFeedback 720px）：
 * 强制通过 `adminHttpClient` 提交 `.xlsx`（<= 5MB / <= 5,000 行）并整批原子校验，
 * 失败时自动零入库并弹出 `AtengExcelFeedback` 支持标红批注工作簿下载与 CSV 兜底导出。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nExcelImportDialog' });

const props = defineProps<{
  /** 弹窗显示状态（v-model）。 */
  modelValue: boolean;
  /** 可选语种清单。 */
  languages: I18nLanguageVO[];
  /** 当前目标语种。 */
  defaultLocaleCode?: string;
  /** 当前基准对照语种。 */
  baseLocaleCode?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'imported'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const uploadRef = ref<InstanceType<typeof AtengUpload>>();
const uploading = ref<boolean>(false);
const templateDownloading = ref<boolean>(false);
const uploadError = ref<string>('');

const feedbackVisible = ref<boolean>(false);
const feedbackTotalCount = ref<number>(0);
const feedbackFailCount = ref<number>(0);
const feedbackErrors = ref<I18nImportErrorVO[]>([]);
const feedbackToken = ref<string>('');

const form = reactive({
  defaultLocale: '',
  conflictStrategy: 'OVERWRITE' as I18nImportConflictStrategy,
});

const mappedFeedbackItems = computed<ExcelFeedbackItem[]>(() =>
  feedbackErrors.value.map(item => ({
    rowNum: item.rowNum ?? '-',
    columnName: item.columnName ?? item.keyPath ?? undefined,
    errorMessage: item.errorMessage,
    rawValue: item.rawValue ?? undefined,
  })),
);

const feedbackTitle = computed<string>(
  () =>
    `多语言词条导入校验失败（共解析 ${feedbackTotalCount.value} 行，失败 ${feedbackFailCount.value || feedbackErrors.value.length} 条）`,
);

function resetUploadState(): void {
  uploading.value = false;
  uploadError.value = '';
  form.defaultLocale =
    props.defaultLocaleCode ||
    props.languages.find(item => item.status === 0)?.localeCode ||
    'zh-CN';
  form.conflictStrategy = 'OVERWRITE';
}

function clearFeedbackState(): void {
  feedbackTotalCount.value = 0;
  feedbackFailCount.value = 0;
  feedbackErrors.value = [];
  feedbackToken.value = '';
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetUploadState();
    }
  },
);

async function handleDownloadMissingTemplate(): Promise<void> {
  if (templateDownloading.value) {
    return;
  }
  templateDownloading.value = true;
  uploadError.value = '';
  try {
    await exportI18nExcel({
      targetLocale: form.defaultLocale || undefined,
      baseLocale: props.baseLocaleCode || undefined,
      mode: 'MISSING_TEMPLATE',
    });
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '下载缺失待补译模板失败，请稍后重试');
    if (msg) {
      uploadError.value = msg;
    }
  } finally {
    templateDownloading.value = false;
  }
}

async function handleImportRequest(options: UploadRequestOptions): Promise<unknown> {
  if (uploading.value) {
    return;
  }
  uploading.value = true;
  uploadError.value = '';
  try {
    const result = await importI18nExcel(options.file, {
      defaultLocale: form.defaultLocale || undefined,
      conflictStrategy: form.conflictStrategy,
    });
    if (result.failCount > 0) {
      feedbackTotalCount.value = result.totalCount;
      feedbackFailCount.value = result.failCount;
      feedbackErrors.value = result.errors;
      feedbackToken.value = result.feedbackToken ?? '';
      visible.value = false;
      feedbackVisible.value = true;
      return result;
    }
    ElMessage.success(
      `Excel 导入成功：新增 ${result.createdCount} 条，更新 ${result.updatedCount} 条，跳过 ${result.skippedCount} 条`,
    );
    visible.value = false;
    emit('imported');
    return result;
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '导入 Excel 词条失败，请核对表头与数据规范');
    if (msg) {
      uploadError.value = msg;
    }
    uploadRef.value?.clearFiles();
    return undefined;
  } finally {
    uploading.value = false;
  }
}

async function downloadFeedbackBlob(): Promise<Blob> {
  return downloadI18nImportFeedback(feedbackToken.value);
}

function handleFeedbackDownloadError(error: unknown): void {
  const msg = resolveUnhandledI18nErrorMessage(error, '批注文件已过期或无权下载，请重新导入');
  if (msg) {
    ElMessage.error(msg);
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="批量导入 Excel 词条"
    width="560px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="resetUploadState"
  >
    <div class="flex flex-col gap-3">
      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-regular"
      >
        <span>
          支持 `.xlsx`（≤ 5MB / ≤ {{ MAX_IMPORT_ROWS }} 行）· 任一行校验失败整批原子回滚
        </span>
        <el-button
          type="primary"
          link
          size="small"
          :icon="Download"
          :loading="templateDownloading"
          @click="handleDownloadMissingTemplate"
        >
          下载待补译模板
        </el-button>
      </div>

      <el-form :model="form" label-position="top">
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="缺省目标语种兜底">
            <el-select v-model="form.defaultLocale" class="!w-full">
              <el-option
                v-for="lang in languages"
                :key="lang.localeCode"
                :label="`${lang.displayName} (${lang.localeCode})`"
                :value="lang.localeCode"
                :disabled="lang.status !== 0"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="冲突策略">
            <el-select v-model="form.conflictStrategy" class="!w-full">
              <el-option
                v-for="item in I18N_CONFLICT_STRATEGY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </div>
      </el-form>

      <FormErrorBanner :message="uploadError" test-id="i18n-excel-import-error" />

      <AtengUpload
        ref="uploadRef"
        data-testid="i18n-excel-upload"
        :chunk="false"
        drag
        accept=".xlsx"
        :max-size="MAX_EXCEL_IMPORT_BYTES"
        :show-file-list="false"
        :disabled="uploading"
        :http-request="handleImportRequest"
        @type-reject="uploadError = '仅支持上传 .xlsx 格式的 Excel 工作簿'"
        @size-exceed="uploadError = 'Excel 导入文件体积不能超过 5MB'"
      >
        <div class="flex flex-col items-center justify-center gap-2 py-6 text-center">
          <el-icon :size="36" class="text-brand"><UploadFilled /></el-icon>
          <p class="m-0 text-sm font-medium text-ink">
            {{ uploading ? '正在整批校验并原子导入词条...' : '将 .xlsx 文件拖到此处，或点击选取文件' }}
          </p>
          <p class="m-0 text-xs text-ink-muted">
            列含语种编码、分类、词条键名、目标译文、状态及备注（≤ 5MB）
          </p>
        </div>
      </AtengUpload>
    </div>
  </AtengDialog>

  <AtengExcelFeedback
    v-model="feedbackVisible"
    :title="feedbackTitle"
    width="720px"
    :errors="mappedFeedbackItems"
    :total-fail-count="feedbackFailCount"
    :download-action="feedbackToken ? downloadFeedbackBlob : undefined"
    csv-file-name="多语言词条导入错误清单.csv"
    download-text="下载标红批注 Excel"
    :page-size="10"
    :allow-csv-fallback="true"
    @download-error="handleFeedbackDownloadError"
    @closed="clearFeedbackState"
  />
</template>

<style scoped></style>
