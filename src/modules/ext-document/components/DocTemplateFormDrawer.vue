<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { DEFAULT_TENANT_ID, isGlobalHandledHttpError } from '@/utils/http';
import {
  createDocTemplate,
  getDocTemplateDetail,
  updateDocTemplate,
  type DocCapabilitiesVO,
  type DocPrintPresetDTO,
  type DocTemplateDetailVO,
  type DocTemplateFieldSchema,
  type DocumentRetentionPolicy,
  type DocumentTemplateType,
} from '../api/document';
import {
  DEFAULT_DOC_PRINT_PRESET,
  DOC_PERMS,
  DOC_PRINT_COPIES_MAX,
  DOC_PRINT_COPIES_MIN,
  DOC_PRINT_MARGIN_MAX,
  DOC_PRINT_MARGIN_MIN,
  DOC_PRINT_MAX_COUNT_MAX,
  DOC_PRINT_MAX_COUNT_MIN,
  FIELD_RENDER_KIND_OPTIONS,
  PRINT_ORIENTATION_OPTIONS,
  PRINT_PAPER_SIZE_OPTIONS,
  RETENTION_POLICY_OPTIONS,
  formatDocFileSize,
  formatDocPrintPresetSummary,
  normalizeDocPrintPreset,
  resolveDocErrorMessage,
  validateTemplateUploadFile,
} from '../documentHelper';

/**
 * 文档模板创建与变量 Schema 元数据配置抽屉：
 * 新建上传（<=5MB .docx/.pdf）后自动切换至编辑态回显服务端逆向抽取的变量清单，
 * 允许逐项调整中文标签、动态渲染策略（renderKind）、必填、默认值与示例值。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocTemplateFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标模板主键。 */
  templateId?: string;
  /** 文档中心能力快照。 */
  capabilities: DocCapabilitiesVO;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const internalMode = ref<'create' | 'edit'>('create');
const activeDetail = ref<DocTemplateDetailVO | null>(null);
const loading = ref<boolean>(false);
const submitting = ref<boolean>(false);
const errorMessage = ref<string>('');
const fileInputRef = ref<HTMLInputElement | null>(null);
const selectedFile = ref<File | null>(null);
const printPresetExpanded = ref<boolean>(false);

const canUsePermanent = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.RECORD_PERMANENT),
);
const canTogglePlatformShared = computed<boolean>(
  () => tenantStore.activeTenantId === DEFAULT_TENANT_ID,
);

const form = reactive<{
  templateCode: string;
  templateName: string;
  templateType: DocumentTemplateType;
  category: string;
  description: string;
  defaultRetentionPolicy: DocumentRetentionPolicy;
  platformShared: boolean;
  printPresetEnabled: boolean;
  printPreset: DocPrintPresetDTO;
  fieldSchema: DocTemplateFieldSchema[];
}>({
  templateCode: '',
  templateName: '',
  templateType: 'WORD_DOCX',
  category: '',
  description: '',
  defaultRetentionPolicy: 'STANDARD',
  platformShared: false,
  printPresetEnabled: false,
  printPreset: { ...DEFAULT_DOC_PRINT_PRESET },
  fieldSchema: [],
});

const drawerTitle = computed<string>(() =>
  internalMode.value === 'create'
    ? '上传新建文档模板'
    : `配置模板元数据（v${activeDetail.value?.templateRevision ?? 1}）`,
);

const printPresetSummary = computed<string>(() =>
  form.printPresetEnabled ? formatDocPrintPresetSummary(form.printPreset) : '未启用（按默认打印）',
);

function togglePrintPresetSection(): void {
  printPresetExpanded.value = !printPresetExpanded.value;
}

function buildPrintPresetPayload(): DocPrintPresetDTO {
  return normalizeDocPrintPreset({
    paperSize: form.printPreset.paperSize,
    orientation: form.printPreset.orientation,
    marginTopMm: form.printPreset.marginTopMm,
    marginRightMm: form.printPreset.marginRightMm,
    marginBottomMm: form.printPreset.marginBottomMm,
    marginLeftMm: form.printPreset.marginLeftMm,
    defaultCopies: form.printPreset.defaultCopies,
    maxPrintCount: form.printPreset.maxPrintCount ?? null,
  });
}

function validatePrintPresetForm(): string {
  if (!form.printPresetEnabled) {
    return '';
  }
  const margins = [
    form.printPreset.marginTopMm,
    form.printPreset.marginRightMm,
    form.printPreset.marginBottomMm,
    form.printPreset.marginLeftMm,
  ];
  if (
    margins.some(
      val => !Number.isFinite(val) || val < DOC_PRINT_MARGIN_MIN || val > DOC_PRINT_MARGIN_MAX,
    )
  ) {
    return `四边打印边距须介于 ${DOC_PRINT_MARGIN_MIN} ~ ${DOC_PRINT_MARGIN_MAX} mm 之间`;
  }
  if (
    !Number.isFinite(form.printPreset.defaultCopies) ||
    form.printPreset.defaultCopies < DOC_PRINT_COPIES_MIN ||
    form.printPreset.defaultCopies > DOC_PRINT_COPIES_MAX
  ) {
    return `默认打印份数须介于 ${DOC_PRINT_COPIES_MIN} ~ ${DOC_PRINT_COPIES_MAX} 之间`;
  }
  if (
    form.printPreset.maxPrintCount !== null &&
    form.printPreset.maxPrintCount !== undefined &&
    (!Number.isFinite(form.printPreset.maxPrintCount) ||
      form.printPreset.maxPrintCount < DOC_PRINT_MAX_COUNT_MIN ||
      form.printPreset.maxPrintCount > DOC_PRINT_MAX_COUNT_MAX)
  ) {
    return `打印次数硬上限须介于 ${DOC_PRINT_MAX_COUNT_MIN} ~ ${DOC_PRINT_MAX_COUNT_MAX} 之间`;
  }
  return '';
}

function resetForm(): void {
  internalMode.value = props.mode;
  activeDetail.value = null;
  errorMessage.value = '';
  selectedFile.value = null;
  printPresetExpanded.value = false;
  form.templateCode = '';
  form.templateName = '';
  form.templateType = 'WORD_DOCX';
  form.category = '';
  form.description = '';
  form.defaultRetentionPolicy = 'STANDARD';
  form.platformShared = false;
  form.printPresetEnabled = false;
  form.printPreset = { ...DEFAULT_DOC_PRINT_PRESET };
  form.fieldSchema = [];
}

function hydrateDetail(detail: DocTemplateDetailVO): void {
  internalMode.value = 'edit';
  activeDetail.value = detail;
  form.templateCode = detail.templateCode;
  form.templateName = detail.templateName;
  form.templateType = detail.templateType;
  form.category = detail.category ?? '';
  form.description = detail.description ?? '';
  form.defaultRetentionPolicy = detail.defaultRetentionPolicy;
  form.platformShared = Boolean(detail.platformShared);
  if (detail.printPreset) {
    form.printPresetEnabled = true;
    form.printPreset = normalizeDocPrintPreset(detail.printPreset);
  } else {
    form.printPresetEnabled = false;
    form.printPreset = { ...DEFAULT_DOC_PRINT_PRESET };
  }
  form.fieldSchema = (detail.fieldSchema ?? []).map(item => ({
    name: item.name,
    label: item.label ?? '',
    renderKind: item.renderKind ?? 'TEXT',
    required: Boolean(item.required),
    defaultValue: item.defaultValue ?? '',
    exampleValue: item.exampleValue ?? '',
    childFields: item.childFields ? item.childFields.map(child => ({ ...child })) : [],
  }));
}

async function loadTemplateDetail(): Promise<void> {
  if (!props.templateId) {
    return;
  }
  loading.value = true;
  errorMessage.value = '';
  try {
    const detail = await getDocTemplateDetail(props.templateId);
    hydrateDetail(detail);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '读取文档模板详情失败，请稍后重试');
    }
  } finally {
    loading.value = false;
  }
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
  const msg = validateTemplateUploadFile(file, props.capabilities.maxTemplateBytes);
  if (msg) {
    errorMessage.value = msg;
    return;
  }
  errorMessage.value = '';
  selectedFile.value = file;
  form.templateType = file.name.toLowerCase().endsWith('.pdf') ? 'PDF_FORM' : 'WORD_DOCX';
}

function addChildField(parent: DocTemplateFieldSchema): void {
  if (!parent.childFields) {
    parent.childFields = [];
  }
  parent.childFields.push({
    name: '',
    label: '',
    renderKind: 'TEXT',
    required: false,
  });
}

function removeChildField(parent: DocTemplateFieldSchema, index: number): void {
  parent.childFields?.splice(index, 1);
}

async function handleSubmit(): Promise<void> {
  errorMessage.value = '';
  if (!form.templateName.trim()) {
    errorMessage.value = '请填写模板显示名称';
    return;
  }
  const presetError = validatePrintPresetForm();
  if (presetError) {
    errorMessage.value = presetError;
    printPresetExpanded.value = true;
    return;
  }

  submitting.value = true;
  try {
    if (internalMode.value === 'create') {
      if (!form.templateCode.trim()) {
        errorMessage.value = '请填写租户内唯一模板编码';
        return;
      }
      if (!selectedFile.value) {
        errorMessage.value = '请先上传 .docx 或 .pdf 模板源文件';
        return;
      }
      const fd = new FormData();
      fd.append('file', selectedFile.value);
      fd.append('templateCode', form.templateCode.trim());
      fd.append('templateName', form.templateName.trim());
      fd.append('templateType', form.templateType);
      if (form.category.trim()) {
        fd.append('category', form.category.trim());
      }
      if (form.description.trim()) {
        fd.append('description', form.description.trim());
      }
      fd.append('defaultRetentionPolicy', form.defaultRetentionPolicy);
      if (canTogglePlatformShared.value && form.platformShared) {
        fd.append('platformShared', 'true');
      }
      if (form.printPresetEnabled) {
        fd.append('printPresetJson', JSON.stringify(buildPrintPresetPayload()));
      }
      const created = await createDocTemplate(fd);
      hydrateDetail(created);
      ElMessage.success(
        `模板创建成功，已自动提取 ${created.fieldSchema?.length ?? 0} 个变量，可继续完善字段标签与渲染策略`,
      );
      emit('saved');
      return;
    }

    if (!activeDetail.value?.id) {
      return;
    }
    const cleanSchema: DocTemplateFieldSchema[] = form.fieldSchema.map(item => ({
      name: item.name,
      label: item.label?.trim() || undefined,
      renderKind: item.renderKind ?? 'TEXT',
      required: Boolean(item.required),
      defaultValue: item.defaultValue?.trim() || undefined,
      exampleValue: item.exampleValue?.trim() || undefined,
      childFields: (item.childFields ?? [])
        .filter(child => child.name.trim())
        .map(child => ({
          name: child.name.trim(),
          label: child.label?.trim() || undefined,
          renderKind: child.renderKind ?? 'TEXT',
          required: Boolean(child.required),
        })),
    }));

    const updated = await updateDocTemplate(activeDetail.value.id, {
      templateName: form.templateName.trim(),
      category: form.category.trim() || null,
      description: form.description.trim() || null,
      defaultRetentionPolicy: form.defaultRetentionPolicy,
      platformShared: canTogglePlatformShared.value ? form.platformShared : undefined,
      fieldSchema: cleanSchema,
      printPreset: form.printPresetEnabled ? buildPrintPresetPayload() : null,
      version: activeDetail.value.version,
    });
    hydrateDetail(updated);
    ElMessage.success('模板元数据与变量 Schema 已保存');
    emit('saved');
    visible.value = false;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '保存文档模板失败，请核对输入内容');
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.templateId] as const,
  ([opened]) => {
    if (!opened) {
      return;
    }
    resetForm();
    if (props.mode === 'edit' && props.templateId) {
      void loadTemplateDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    data-testid="doc-tpl-drawer"
    :title="drawerTitle"
    size="680px"
    :confirm-loading="submitting"
    :confirm-text="internalMode === 'create' ? '上传并解析变量' : '保存配置'"
    cancel-text="关闭"
    @confirm="handleSubmit"
    @closed="resetForm"
  >
    <el-skeleton v-if="loading" :rows="8" animated />

    <div v-else class="flex flex-col gap-4">
      <FormErrorBanner :message="errorMessage" />

      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="安全约束：Word 模板强制禁用 SpringEL 表达式执行；图片与浮动印章字段仅允许运行时选择受权视觉印章 ID，严禁传入外部 URL。"
      />

      <el-form label-position="top">
        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="模板编码" required>
            <el-input
              v-model="form.templateCode"
              :disabled="internalMode === 'edit'"
              maxlength="64"
              class="font-mono-data"
              placeholder="如 contract_sales_v1（创建后不可变）"
            />
          </el-form-item>

          <el-form-item label="模板名称" required>
            <el-input
              v-model="form.templateName"
              maxlength="120"
              placeholder="请输入清晰业务名称"
            />
          </el-form-item>

          <el-form-item label="模板格式">
            <el-input
              :model-value="form.templateType === 'PDF_FORM' ? 'PDF 表单 (.pdf)' : 'Word 文档 (.docx)'"
              disabled
            />
          </el-form-item>

          <el-form-item label="业务分类">
            <el-input v-model="form.category" maxlength="64" placeholder="如合同、证明、票据" />
          </el-form-item>

          <el-form-item label="默认保留策略">
            <el-select v-model="form.defaultRetentionPolicy" class="w-full">
              <el-option
                v-for="item in RETENTION_POLICY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.value === 'PERMANENT' && !canUsePermanent"
              />
            </el-select>
          </el-form-item>

          <el-form-item v-if="canTogglePlatformShared" label="平台共享（仅租户 0 可开启）">
            <el-switch
              v-model="form.platformShared"
              inline-prompt
              active-text="共享"
              inactive-text="私有"
            />
          </el-form-item>
        </div>

        <el-form-item label="说明摘要">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="可选，简述适用单据场景与排版规范"
          />
        </el-form-item>

        <el-form-item v-if="internalMode === 'create'" label="上传模板文件（.docx / .pdf）" required>
          <input
            ref="fileInputRef"
            type="file"
            accept=".docx,.pdf"
            class="sr-only"
            aria-label="选择文档模板源文件"
            @change="handleFileChange"
          />
          <button
            type="button"
            class="flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle px-4 py-6 text-center transition-colors hover:border-primary"
            @click="triggerFilePick"
          >
            <UploadFilled class="h-7 w-7 text-primary" aria-hidden="true" />
            <span class="text-sm font-medium text-ink">
              {{ selectedFile ? selectedFile.name : '点击选择 Word (.docx) 或 PDF 表单 (.pdf)' }}
            </span>
            <span class="text-xs text-ink-secondary">
              {{
                selectedFile
                  ? `已选大小：${formatDocFileSize(selectedFile.size)}（点击可重新选择）`
                  : `单文件上限 ${formatDocFileSize(capabilities.maxTemplateBytes)}，上传后自动逆向提取变量清单`
              }}
            </span>
          </button>
        </el-form-item>

        <details
          data-testid="doc-tpl-print-preset-section"
          class="doc-print-preset-details mb-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle"
          :open="printPresetExpanded"
        >
          <summary
            data-testid="doc-tpl-print-preset-toggle"
            class="doc-print-preset-summary flex cursor-pointer select-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-ink"
            @click.prevent="togglePrintPresetSection"
          >
            <span class="inline-flex items-center gap-2">
              <span class="doc-print-preset-chevron" aria-hidden="true" />
              <span>本机打印预设</span>
            </span>
            <el-tag
              data-testid="doc-tpl-print-preset-badge"
              size="small"
              :type="form.printPresetEnabled ? 'primary' : 'info'"
              effect="plain"
            >
              {{ printPresetSummary }}
            </el-tag>
          </summary>

          <div
            data-testid="doc-tpl-print-preset-body"
            class="flex flex-col gap-3 border-t border-border px-3 pt-3 pb-1"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-ink-secondary">
                用于桌面端本机原生 PDF 直打默认版式及可选打印份数硬上限控制。
              </span>
              <el-switch
                v-model="form.printPresetEnabled"
                data-testid="doc-tpl-print-preset-enabled"
                inline-prompt
                active-text="启用"
                inactive-text="未启用"
              />
            </div>

            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="纸张规格">
                <el-select
                  v-model="form.printPreset.paperSize"
                  data-testid="doc-tpl-print-paper-size"
                  :disabled="!form.printPresetEnabled"
                  class="w-full"
                >
                  <el-option
                    v-for="item in PRINT_PAPER_SIZE_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="打印方向">
                <el-select
                  v-model="form.printPreset.orientation"
                  data-testid="doc-tpl-print-orientation"
                  :disabled="!form.printPresetEnabled"
                  class="w-full"
                >
                  <el-option
                    v-for="item in PRINT_ORIENTATION_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="默认打印份数">
                <el-input-number
                  v-model="form.printPreset.defaultCopies"
                  data-testid="doc-tpl-print-default-copies"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_COPIES_MIN"
                  :max="DOC_PRINT_COPIES_MAX"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>

              <el-form-item label="打印次数硬上限（可选）">
                <el-input-number
                  v-model="form.printPreset.maxPrintCount"
                  data-testid="doc-tpl-print-max-count"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_MAX_COUNT_MIN"
                  :max="DOC_PRINT_MAX_COUNT_MAX"
                  :precision="0"
                  :value-on-clear="null"
                  controls-position="right"
                  placeholder="留空表示不限"
                  class="w-full"
                />
              </el-form-item>
            </div>

            <div class="grid grid-cols-2 gap-x-3 sm:grid-cols-4">
              <el-form-item label="上边距 (mm)">
                <el-input-number
                  v-model="form.printPreset.marginTopMm"
                  data-testid="doc-tpl-print-margin-top"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_MARGIN_MIN"
                  :max="DOC_PRINT_MARGIN_MAX"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>

              <el-form-item label="右边距 (mm)">
                <el-input-number
                  v-model="form.printPreset.marginRightMm"
                  data-testid="doc-tpl-print-margin-right"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_MARGIN_MIN"
                  :max="DOC_PRINT_MARGIN_MAX"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>

              <el-form-item label="下边距 (mm)">
                <el-input-number
                  v-model="form.printPreset.marginBottomMm"
                  data-testid="doc-tpl-print-margin-bottom"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_MARGIN_MIN"
                  :max="DOC_PRINT_MARGIN_MAX"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>

              <el-form-item label="左边距 (mm)">
                <el-input-number
                  v-model="form.printPreset.marginLeftMm"
                  data-testid="doc-tpl-print-margin-left"
                  :disabled="!form.printPresetEnabled"
                  :min="DOC_PRINT_MARGIN_MIN"
                  :max="DOC_PRINT_MARGIN_MAX"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>
            </div>
          </div>
        </details>
      </el-form>

      <div v-if="internalMode === 'edit'" class="flex flex-col gap-3">
        <div class="flex items-center justify-between border-b border-border pb-2">
          <h2 class="m-0 text-sm font-semibold text-ink">变量元数据 Schema</h2>
          <el-tag size="small" type="info" effect="plain">共 {{ form.fieldSchema.length }} 项</el-tag>
        </div>

        <p v-if="form.fieldSchema.length === 0" class="m-0 text-xs text-ink-secondary">
          当前模板未提取到动态占位符或 AcroForm 域，直接套打将输出原样文档。
        </p>

        <div
          v-for="(field, idx) in form.fieldSchema"
          :key="`${field.name}-${idx}`"
          class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-mono-data text-xs font-semibold text-ink">{{ field.name }}</span>
            <div class="flex items-center gap-2">
              <span class="text-xs text-ink-secondary">必填</span>
              <el-switch
                :model-value="Boolean(field.required)"
                size="small"
                @update:model-value="
                  val => {
                    field.required = Boolean(val);
                  }
                "
              />
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <el-input v-model="field.label" size="small" placeholder="中文展示标签" />
            <el-select v-model="field.renderKind" size="small" placeholder="渲染策略">
              <el-option
                v-for="opt in FIELD_RENDER_KIND_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
            <el-input
              v-model="field.defaultValue"
              size="small"
              :disabled="field.renderKind === 'IMAGE' || field.renderKind === 'FLOATING_SEAL'"
              :placeholder="
                field.renderKind === 'IMAGE' || field.renderKind === 'FLOATING_SEAL'
                  ? '印章字段运行时下拉绑定 sealId'
                  : '默认值（可选）'
              "
            />
            <el-input
              v-model="field.exampleValue"
              size="small"
              :disabled="field.renderKind === 'IMAGE' || field.renderKind === 'FLOATING_SEAL'"
              placeholder="示例值（可选）"
            />
          </div>

          <div
            v-if="field.renderKind === 'LOOP_ROW' || field.renderKind === 'LOOP_COLUMN'"
            class="flex flex-col gap-1.5 border-t border-border-subtle pt-2"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs text-ink-secondary">循环明细子字段</span>
              <el-button
                native-type="button"
                size="small"
                link
                type="primary"
                @click="addChildField(field)"
              >
                + 新增列字段
              </el-button>
            </div>
            <div
              v-for="(child, cIdx) in field.childFields ?? []"
              :key="cIdx"
              class="flex items-center gap-2"
            >
              <el-input
                v-model="child.name"
                size="small"
                class="font-mono-data"
                placeholder="列键名"
              />
              <el-input v-model="child.label" size="small" placeholder="列标题" />
              <el-button
                native-type="button"
                size="small"
                link
                type="danger"
                @click="removeChildField(field, cIdx)"
              >
                移除
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped>
.doc-print-preset-summary {
  list-style: none;
}

.doc-print-preset-summary::-webkit-details-marker {
  display: none;
}

.doc-print-preset-chevron {
  display: inline-block;
  inline-size: 0.45rem;
  block-size: 0.45rem;
  border-inline-end: 1.5px solid currentColor;
  border-block-end: 1.5px solid currentColor;
  rotate: -45deg;
  opacity: 0.7;
}

.doc-print-preset-details[open] .doc-print-preset-chevron {
  rotate: 45deg;
}

@media (prefers-reduced-motion: no-preference) {
  .doc-print-preset-chevron {
    transition: rotate 0.2s ease;
  }
}
</style>
