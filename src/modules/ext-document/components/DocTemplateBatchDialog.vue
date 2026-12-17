<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  ElSwitch,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { notifyAsyncTaskAttached } from '@/extensions/asyncTaskBridge';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  batchRenderDocTemplate,
  batchRenderDocTemplateFile,
  getAvailableDocSeals,
  getDocTemplateDetail,
  type DocBatchRenderResultVO,
  type DocCapabilitiesVO,
  type DocOperationResultVO,
  type DocSealOptionVO,
  type DocTemplateDetailVO,
  type DocTemplateFieldSchema,
  type DocTemplatePageItemVO,
  type DocumentOutputFormat,
  type DocumentRetentionPolicy,
} from '../api/document';
import {
  DOC_PERMS,
  RETENTION_POLICY_OPTIONS,
  formatDocFileSize,
  resolveDocErrorMessage,
  resolveSealScopeLabel,
  validateBatchDataFile,
} from '../documentHelper';

/**
 * 批量文档套打打包 ZIP 弹窗：
 * 支持「动态表格行录入（JSON）」与「.xlsx / .csv 上传按首行表头匹配」双模式；
 * 未接异步任务中心强限同步 <= 20 份，接入后开放异步 <= 200 份且强制禁用 PDF 口令传递。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocTemplateBatchDialog' });

const props = defineProps<{
  /** 弹窗显隐状态。 */
  modelValue: boolean;
  /** 目标模板分页项。 */
  templateItem: DocTemplatePageItemVO | null;
  /** 文档中心能力快照。 */
  capabilities: DocCapabilitiesVO;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'completed'): void;
  (e: 'preview', result: DocOperationResultVO): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const loading = ref<boolean>(false);
const submitting = ref<boolean>(false);
const errorMessage = ref<string>('');
const detail = ref<DocTemplateDetailVO | null>(null);
const availableSeals = ref<DocSealOptionVO[]>([]);
const latestBatchResult = ref<DocBatchRenderResultVO | null>(null);

const inputMode = ref<'table' | 'file'>('table');
const tableRows = ref<Record<string, string>[]>([]);
const batchFile = ref<File | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const sealBindings = reactive<Record<string, string>>({});
const outputFormat = ref<DocumentOutputFormat>('ORIGINAL');
const retentionPolicy = ref<DocumentRetentionPolicy>('STANDARD');
const asyncEnabled = ref<boolean>(false);
const ownerPassword = ref<string>('');
const userPassword = ref<string>('');

const canUsePermanent = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.RECORD_PERMANENT),
);
const isWordTemplate = computed<boolean>(() => props.templateItem?.templateType === 'WORD_DOCX');
const canConvertToPdf = computed<boolean>(
  () => !isWordTemplate.value || props.capabilities.pdfConvertAvailable,
);
const textFields = computed<DocTemplateFieldSchema[]>(() =>
  (detail.value?.fieldSchema ?? []).filter(
    f => f.renderKind !== 'IMAGE' && f.renderKind !== 'FLOATING_SEAL',
  ),
);
const sealFields = computed<DocTemplateFieldSchema[]>(() =>
  (detail.value?.fieldSchema ?? []).filter(
    f => f.renderKind === 'IMAGE' || f.renderKind === 'FLOATING_SEAL',
  ),
);
const passwordDisabledByAsync = computed<boolean>(() => asyncEnabled.value);
const maxAllowedRows = computed<number>(() =>
  asyncEnabled.value ? props.capabilities.asyncBatchMaxCount : props.capabilities.syncBatchMaxCount,
);

function createEmptyRow(): Record<string, string> {
  const row: Record<string, string> = {};
  for (const field of textFields.value) {
    row[field.name] = '';
  }
  return row;
}

function resetState(): void {
  detail.value = null;
  latestBatchResult.value = null;
  errorMessage.value = '';
  inputMode.value = 'table';
  tableRows.value = [];
  batchFile.value = null;
  outputFormat.value = 'ORIGINAL';
  retentionPolicy.value = props.templateItem?.defaultRetentionPolicy ?? 'STANDARD';
  asyncEnabled.value = false;
  ownerPassword.value = '';
  userPassword.value = '';
  for (const key of Object.keys(sealBindings)) delete sealBindings[key];
}

async function loadContext(): Promise<void> {
  if (!props.templateItem?.id) {
    return;
  }
  loading.value = true;
  errorMessage.value = '';
  try {
    const [tplDetail, seals] = await Promise.all([
      getDocTemplateDetail(props.templateItem.id),
      getAvailableDocSeals().catch(() => []),
    ]);
    detail.value = tplDetail;
    availableSeals.value = seals;
    retentionPolicy.value = tplDetail.defaultRetentionPolicy;
    tableRows.value = [createEmptyRow()];
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '加载模板批量参数定义失败');
    }
  } finally {
    loading.value = false;
  }
}

function addRow(): void {
  if (tableRows.value.length >= maxAllowedRows.value) {
    ElMessage.warning(`当前模式最多支持 ${maxAllowedRows.value} 份`);
    return;
  }
  tableRows.value.push(createEmptyRow());
}

function removeRow(index: number): void {
  tableRows.value.splice(index, 1);
}

function triggerFilePick(): void {
  fileInputRef.value?.click();
}

function handleFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  const msg = validateBatchDataFile(file, props.capabilities.maxTemplateBytes);
  if (msg) {
    errorMessage.value = msg;
    return;
  }
  errorMessage.value = '';
  batchFile.value = file;
}

watch(asyncEnabled, nextVal => {
  if (nextVal) {
    ownerPassword.value = '';
    userPassword.value = '';
  }
});

async function handleSubmit(): Promise<void> {
  if (!props.templateItem?.id || submitting.value) {
    return;
  }
  errorMessage.value = '';
  const bindings: Record<string, string> = {};
  for (const [k, v] of Object.entries(sealBindings)) {
    if (v?.trim()) {
      bindings[k] = v.trim();
    }
  }

  submitting.value = true;
  try {
    let result: DocBatchRenderResultVO;
    if (inputMode.value === 'file') {
      if (!batchFile.value) {
        errorMessage.value = '请先选择 .xlsx 或 UTF-8 .csv 批量数据文件';
        return;
      }
      const fd = new FormData();
      fd.append('file', batchFile.value);
      fd.append('outputFormat', isWordTemplate.value ? outputFormat.value : 'ORIGINAL');
      fd.append('retentionPolicy', retentionPolicy.value);
      fd.append('async', String(asyncEnabled.value));
      if (Object.keys(bindings).length > 0) {
        fd.append('sealBindingsJson', JSON.stringify(bindings));
      }
      result = await batchRenderDocTemplateFile(props.templateItem.id, fd);
    } else {
      if (tableRows.value.length === 0) {
        errorMessage.value = '请至少录入一行批量套打数据';
        return;
      }
      if (tableRows.value.length > maxAllowedRows.value) {
        errorMessage.value = `当前模式批量份数不能超过 ${maxAllowedRows.value} 份`;
        return;
      }
      const hasPassword =
        !asyncEnabled.value && Boolean(ownerPassword.value.trim() || userPassword.value.trim());
      result = await batchRenderDocTemplate(props.templateItem.id, {
        rows: tableRows.value,
        sealBindings: Object.keys(bindings).length > 0 ? bindings : undefined,
        outputFormat: isWordTemplate.value ? outputFormat.value : 'ORIGINAL',
        retentionPolicy: retentionPolicy.value,
        async: asyncEnabled.value,
        governance: hasPassword
          ? {
              security: {
                ownerPassword: ownerPassword.value.trim() || undefined,
                userPassword: userPassword.value.trim() || undefined,
                allowPrint: true,
                allowCopy: false,
                allowModify: false,
              },
            }
          : undefined,
      });
    }

    latestBatchResult.value = result;
    if (result.asyncSubmitted && result.asyncTaskId) {
      ElMessage.success(`已提交异步批量套打任务（共 ${result.totalCount} 份）`);
      await notifyAsyncTaskAttached(result.asyncTaskId, { openDrawer: false });
    } else {
      ElMessage.success(`批量套打完成（共 ${result.totalCount} 份），已打包 ZIP 归档`);
    }
    emit('completed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '批量套打提交失败，请核对数据行与限制');
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.templateItem?.id] as const,
  ([opened]) => {
    if (!opened) {
      return;
    }
    resetState();
    void loadContext();
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="`批量套打打包：${templateItem?.templateName ?? ''}`"
    width="760px"
    :show-confirm="false"
    :show-cancel="false"
    @closed="resetState"
  >
    <div data-testid="doc-batch-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="errorMessage" />
      <el-skeleton v-if="loading" :rows="6" animated />

      <template v-else>
        <el-alert
          :type="capabilities.asyncBatchAvailable ? 'info' : 'warning'"
          :closable="false"
          show-icon
          :title="
            capabilities.asyncBatchAvailable
              ? `同步上限 ${capabilities.syncBatchMaxCount} 份；开启异步模式上限 ${capabilities.asyncBatchMaxCount} 份（异步模式禁止传递 PDF 加密口令）。`
              : `当前未启用异步任务中心，强制走同步打包模式，单次上限 ${capabilities.syncBatchMaxCount} 份。`
          "
        />

        <el-form label-position="top">
          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="数据录入方式">
              <el-radio-group v-model="inputMode">
                <el-radio-button value="table">表格多行直编</el-radio-button>
                <el-radio-button value="file">上传 .xlsx / .csv</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item label="异步批量模式">
              <div class="flex items-center gap-2">
                <el-switch
                  v-model="asyncEnabled"
                  data-testid="doc-batch-async-switch"
                  :disabled="!capabilities.asyncBatchAvailable"
                />
                <span class="text-xs text-ink-secondary">
                  {{ asyncEnabled ? `已开启（<= ${capabilities.asyncBatchMaxCount} 份）` : '同步打包' }}
                </span>
              </div>
            </el-form-item>

            <el-form-item v-if="isWordTemplate" label="输出格式">
              <el-radio-group v-model="outputFormat">
                <el-radio-button value="ORIGINAL">原格式 (.docx)</el-radio-button>
                <el-radio-button value="PDF" :disabled="!canConvertToPdf">
                  转 PDF
                </el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item label="产物保留策略">
              <el-select v-model="retentionPolicy" class="w-full">
                <el-option
                  v-for="item in RETENTION_POLICY_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.value === 'PERMANENT' && !canUsePermanent"
                />
              </el-select>
            </el-form-item>
          </div>

          <div
            v-if="sealFields.length > 0"
            class="mb-3 grid grid-cols-1 gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 sm:grid-cols-2"
          >
            <el-form-item
              v-for="field in sealFields"
              :key="field.name"
              :label="`共享印章：${field.label || field.name}`"
              class="!mb-0"
            >
              <el-select
                v-model="sealBindings[field.name]"
                clearable
                class="w-full"
                placeholder="选择受权视觉印章"
              >
                <el-option
                  v-for="seal in availableSeals"
                  :key="seal.id"
                  :label="`${seal.sealName}（${resolveSealScopeLabel(seal.sealScope)}）`"
                  :value="seal.id"
                />
              </el-select>
            </el-form-item>
          </div>

          <div v-if="inputMode === 'table'" class="mb-3 flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-medium text-ink">
                数据行（{{ tableRows.length }} / {{ maxAllowedRows }}）
              </span>
              <el-button native-type="button" size="small" plain @click="addRow">
                + 添加一行
              </el-button>
            </div>
            <div class="flex max-h-[240px] flex-col gap-2 overflow-y-auto pr-1">
              <div
                v-for="(row, rIdx) in tableRows"
                :key="rIdx"
                class="flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-2"
              >
                <span class="font-mono-data w-6 text-xs text-ink-secondary">#{{ rIdx + 1 }}</span>
                <el-input
                  v-for="field in textFields"
                  :key="field.name"
                  v-model="row[field.name]"
                  size="small"
                  class="max-w-[160px]"
                  :placeholder="field.label || field.name"
                />
                <el-button
                  native-type="button"
                  size="small"
                  link
                  type="danger"
                  @click="removeRow(rIdx)"
                >
                  移除
                </el-button>
              </div>
            </div>
          </div>

          <div v-else class="mb-3">
            <input
              ref="fileInputRef"
              data-testid="doc-batch-file-upload"
              type="file"
              accept=".xlsx,.csv"
              class="sr-only"
              aria-label="选择批量套打表格数据文件"
              @change="handleFileChange"
            />
            <button
              type="button"
              class="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle px-4 py-6 text-center transition-colors hover:border-primary"
              @click="triggerFilePick"
            >
              <UploadFilled class="h-7 w-7 text-primary" aria-hidden="true" />
              <span class="text-sm font-medium text-ink">
                {{ batchFile ? batchFile.name : '点击上传 .xlsx 或 UTF-8 .csv 数据文件' }}
              </span>
              <span class="text-xs text-ink-secondary">
                {{
                  batchFile
                    ? `文件大小：${formatDocFileSize(batchFile.size)}（首行表头须与模板变量名匹配）`
                    : `上限 ${formatDocFileSize(capabilities.maxTemplateBytes)}，按首行表头自动匹配变量`
                }}
              </span>
            </button>
          </div>

          <div
            v-if="inputMode === 'table' && (!isWordTemplate || outputFormat === 'PDF')"
            class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
          >
            <div class="mb-2 text-xs font-medium text-ink">
              可选 PDF 统一口令保护
              <span v-if="passwordDisabledByAsync" class="ml-1 text-warning">
                （异步模式已强制禁用口令输入）
              </span>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <el-input
                v-model="ownerPassword"
                type="password"
                show-password
                autocomplete="new-password"
                :disabled="passwordDisabledByAsync"
                placeholder="管理口令（异步模式禁传）"
              />
              <el-input
                v-model="userPassword"
                type="password"
                show-password
                autocomplete="new-password"
                :disabled="passwordDisabledByAsync"
                placeholder="打开口令（异步模式禁传）"
              />
            </div>
          </div>
        </el-form>

        <div
          v-if="latestBatchResult"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs"
        >
          <span v-if="latestBatchResult.asyncSubmitted" class="text-ink">
            异步批量任务已入队（任务 ID：<span class="font-mono-data">{{ latestBatchResult.asyncTaskId }}</span>，共
            {{ latestBatchResult.totalCount }} 份）
          </span>
          <template v-else-if="latestBatchResult.record">
            <span class="text-ink">
              同步打包完成：{{ latestBatchResult.record.filename }}（共
              {{ latestBatchResult.totalCount }} 份）
            </span>
            <el-button
              native-type="button"
              link
              type="primary"
              size="small"
              @click="emit('preview', latestBatchResult.record)"
            >
              查看摘要
            </el-button>
          </template>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <el-button native-type="button" @click="visible = false">关闭</el-button>
          <el-button
            native-type="button"
            type="primary"
            :loading="submitting"
            @click="handleSubmit"
          >
            {{ asyncEnabled ? '提交异步批量任务' : '开始同步打包' }}
          </el-button>
        </div>
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
