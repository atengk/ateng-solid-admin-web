<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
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
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  downloadDocRecordArtifact,
  getAvailableDocSeals,
  getDocTemplateDetail,
  renderDocTemplate,
  type DocCapabilitiesVO,
  type DocOperationResultVO,
  type DocSealOptionVO,
  type DocTemplateDetailVO,
  type DocTemplateFieldSchema,
  type DocTemplatePageItemVO,
  type DocumentGovernanceSpec,
  type DocumentOutputFormat,
  type DocumentRetentionPolicy,
  type DocumentWatermarkLayer,
} from '../api/document';
import {
  DEFAULT_WATERMARK_COLOR_HEX,
  DOC_PERMS,
  RETENTION_POLICY_OPTIONS,
  WATERMARK_MACRO_CHIPS,
  formatDocFileSize,
  resolveDocErrorMessage,
  resolveSealScopeLabel,
  truncateSha256,
} from '../documentHelper';

/**
 * 单份文档模板试渲染 / 正式套打弹窗：
 * 依据 template fieldSchema 动态生成表单（图片/浮动印章仅限从受权视觉印章下拉选择 sealId）；
 * 支持在启用 Gotenberg 时一步转 PDF 并叠加防泄密水印、视觉印章与 256-AES 加密保护。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocTemplateRenderDialog' });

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
  (e: 'completed', result: DocOperationResultVO): void;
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
const latestResult = ref<DocOperationResultVO | null>(null);

const textVariables = reactive<Record<string, string>>({});
const boolVariables = reactive<Record<string, boolean>>({});
const sealBindings = reactive<Record<string, string>>({});
const loopVariables = reactive<Record<string, Record<string, string>[]>>({});

const trial = ref<boolean>(true);
const outputFormat = ref<DocumentOutputFormat>('ORIGINAL');
const retentionPolicy = ref<DocumentRetentionPolicy>('STANDARD');
const bizType = ref<string>('');
const bizNo = ref<string>('');

const governCollapsed = ref<string[]>([]);
const enableWatermark = ref<boolean>(false);
const watermarkText = ref<string>('');
const watermarkLayer = ref<DocumentWatermarkLayer>('OVERLAY');
const watermarkOpacity = ref<number>(0.22);
const enableEncrypt = ref<boolean>(false);
const ownerPassword = ref<string>('');
const userPassword = ref<string>('');
const allowPrint = ref<boolean>(true);
const allowCopy = ref<boolean>(false);

const canUsePermanent = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.RECORD_PERMANENT),
);
const isWordTemplate = computed<boolean>(() => props.templateItem?.templateType === 'WORD_DOCX');
const canConvertToPdf = computed<boolean>(
  () => !isWordTemplate.value || props.capabilities.pdfConvertAvailable,
);
const effectivePdfOutput = computed<boolean>(
  () => !isWordTemplate.value || outputFormat.value === 'PDF',
);

function resetState(): void {
  detail.value = null;
  latestResult.value = null;
  errorMessage.value = '';
  for (const key of Object.keys(textVariables)) delete textVariables[key];
  for (const key of Object.keys(boolVariables)) delete boolVariables[key];
  for (const key of Object.keys(sealBindings)) delete sealBindings[key];
  for (const key of Object.keys(loopVariables)) delete loopVariables[key];
  trial.value = true;
  outputFormat.value = 'ORIGINAL';
  retentionPolicy.value = props.templateItem?.defaultRetentionPolicy ?? 'STANDARD';
  bizType.value = '';
  bizNo.value = '';
  enableWatermark.value = false;
  watermarkText.value = '';
  watermarkLayer.value = 'OVERLAY';
  watermarkOpacity.value = 0.22;
  enableEncrypt.value = false;
  ownerPassword.value = '';
  userPassword.value = '';
  allowPrint.value = true;
  allowCopy.value = false;
}

function initVariableDefaults(fields: DocTemplateFieldSchema[]): void {
  for (const field of fields) {
    const kind = field.renderKind ?? 'TEXT';
    if (kind === 'IMAGE' || kind === 'FLOATING_SEAL') {
      sealBindings[field.name] = '';
    } else if (kind === 'CONDITION') {
      boolVariables[field.name] = field.defaultValue === 'true';
    } else if (kind === 'LOOP_ROW' || kind === 'LOOP_COLUMN') {
      const sampleRow: Record<string, string> = {};
      for (const child of field.childFields ?? []) {
        sampleRow[child.name] = child.exampleValue ?? '';
      }
      loopVariables[field.name] = [sampleRow];
    } else {
      textVariables[field.name] = field.defaultValue ?? field.exampleValue ?? '';
    }
  }
}

async function loadRenderContext(): Promise<void> {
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
    initVariableDefaults(tplDetail.fieldSchema ?? []);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '加载模板参数定义失败，请稍后重试');
    }
  } finally {
    loading.value = false;
  }
}

function addLoopRow(field: DocTemplateFieldSchema): void {
  if (!loopVariables[field.name]) {
    loopVariables[field.name] = [];
  }
  const row: Record<string, string> = {};
  for (const child of field.childFields ?? []) {
    row[child.name] = '';
  }
  loopVariables[field.name]?.push(row);
}

function removeLoopRow(fieldName: string, rowIdx: number): void {
  loopVariables[fieldName]?.splice(rowIdx, 1);
}

function appendMacro(token: string): void {
  watermarkText.value = `${watermarkText.value}${watermarkText.value ? ' ' : ''}${token}`.slice(
    0,
    props.capabilities.maxWatermarkTextLength,
  );
}

function buildGovernancePayload(): DocumentGovernanceSpec | null {
  if (!effectivePdfOutput.value) {
    return null;
  }
  const hasWatermark = enableWatermark.value && Boolean(watermarkText.value.trim());
  const hasSecurity =
    enableEncrypt.value && Boolean(ownerPassword.value.trim() || userPassword.value.trim());
  if (!hasWatermark && !hasSecurity) {
    return null;
  }
  return {
    watermark: hasWatermark
      ? {
          text: watermarkText.value.trim(),
          layer: watermarkLayer.value,
          opacity: watermarkOpacity.value,
          rotation: -30,
          fontSize: 22,
          colorHex: DEFAULT_WATERMARK_COLOR_HEX,
        }
      : undefined,
    security: hasSecurity
      ? {
          ownerPassword: ownerPassword.value.trim() || undefined,
          userPassword: userPassword.value.trim() || undefined,
          allowPrint: allowPrint.value,
          allowCopy: allowCopy.value,
          allowModify: false,
        }
      : undefined,
  };
}

async function handleSubmit(): Promise<void> {
  if (!props.templateItem?.id || submitting.value) {
    return;
  }
  errorMessage.value = '';
  const variables: Record<string, unknown> = {};
  const bindings: Record<string, string> = {};
  for (const field of detail.value?.fieldSchema ?? []) {
    const kind = field.renderKind ?? 'TEXT';
    if (kind === 'IMAGE' || kind === 'FLOATING_SEAL') {
      const selectedSeal = sealBindings[field.name]?.trim();
      if (field.required && !selectedSeal) {
        errorMessage.value = `请选择必填视觉印章字段「${field.label || field.name}」`;
        return;
      }
      if (selectedSeal) {
        bindings[field.name] = selectedSeal;
      }
    } else if (kind === 'CONDITION') {
      variables[field.name] = Boolean(boolVariables[field.name]);
    } else if (kind === 'LOOP_ROW' || kind === 'LOOP_COLUMN') {
      variables[field.name] = loopVariables[field.name] ?? [];
    } else {
      const val = textVariables[field.name] ?? '';
      if (field.required && !val.trim()) {
        errorMessage.value = `请填写必填变量「${field.label || field.name}」`;
        return;
      }
      variables[field.name] = val;
    }
  }

  submitting.value = true;
  try {
    const result = await renderDocTemplate(props.templateItem.id, {
      variables,
      sealBindings: Object.keys(bindings).length > 0 ? bindings : undefined,
      outputFormat: isWordTemplate.value ? outputFormat.value : 'ORIGINAL',
      governance: buildGovernancePayload(),
      trial: trial.value,
      retentionPolicy: trial.value ? 'TRIAL_TEMP' : retentionPolicy.value,
      bizType: bizType.value.trim() || undefined,
      bizNo: bizNo.value.trim() || undefined,
    });
    latestResult.value = result;
    ElMessage.success(`套打生成完成，记录号：${result.recordNo}`);
    emit('completed', result);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '模板套打渲染失败，请核对变量与印章配置');
    }
  } finally {
    submitting.value = false;
  }
}

async function handleDownloadLatest(): Promise<void> {
  if (!latestResult.value) {
    return;
  }
  try {
    await downloadDocRecordArtifact(latestResult.value.recordId, latestResult.value.filename);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '下载产物失败，请稍后在台账页重试'));
    }
  }
}

watch(
  () => [props.modelValue, props.templateItem?.id] as const,
  ([opened]) => {
    if (!opened) {
      return;
    }
    resetState();
    void loadRenderContext();
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="`模板套打：${templateItem?.templateName ?? ''}`"
    width="720px"
    :show-confirm="false"
    :show-cancel="false"
    @closed="resetState"
  >
    <div data-testid="doc-render-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="errorMessage" />
      <el-skeleton v-if="loading" :rows="6" animated />

      <template v-else>
        <el-alert
          v-if="isWordTemplate && !capabilities.pdfConvertAvailable"
          type="warning"
          :closable="false"
          show-icon
          title="当前未连接外置文档转换器（Gotenberg），Word 模板仅支持输出 .docx 原格式。"
        />

        <el-form label-position="top" class="max-h-[58vh] overflow-y-auto pr-1">
          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="模式">
              <el-radio-group v-model="trial" class="flex flex-nowrap whitespace-nowrap">
                <el-radio-button :value="true">试渲染 (24h)</el-radio-button>
                <el-radio-button :value="false">正式归档</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item v-if="isWordTemplate" label="输出格式">
              <el-radio-group v-model="outputFormat">
                <el-radio-button value="ORIGINAL">原格式 (.docx)</el-radio-button>
                <el-radio-button value="PDF" :disabled="!canConvertToPdf">
                  一步转 PDF
                </el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item label="产物保留策略">
              <el-select
                v-model="retentionPolicy"
                :disabled="trial"
                class="w-full"
              >
                <el-option
                  v-for="item in RETENTION_POLICY_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.value === 'PERMANENT' && !canUsePermanent"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="业务单据号（可选）">
              <el-input v-model="bizNo" maxlength="64" placeholder="如 HT-2026-001" />
            </el-form-item>
          </div>

          <div
            v-if="(detail?.fieldSchema?.length ?? 0) > 0"
            class="mb-3 flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
          >
            <span class="text-xs font-semibold text-ink">模板变量填报</span>

            <template v-for="field in detail?.fieldSchema ?? []" :key="field.name">
              <el-form-item
                :label="`${field.label || field.name} (${field.name})`"
                :required="Boolean(field.required)"
                class="!mb-2"
              >
                <el-select
                  v-if="field.renderKind === 'IMAGE' || field.renderKind === 'FLOATING_SEAL'"
                  v-model="sealBindings[field.name]"
                  clearable
                  class="w-full"
                  placeholder="仅限选择受权视觉印章（禁传外部 URL）"
                >
                  <el-option
                    v-for="seal in availableSeals"
                    :key="seal.id"
                    :label="`${seal.sealName}（${resolveSealScopeLabel(seal.sealScope)}）`"
                    :value="seal.id"
                  />
                </el-select>

                <el-switch
                  v-else-if="field.renderKind === 'CONDITION'"
                  v-model="boolVariables[field.name]"
                  inline-prompt
                  active-text="是"
                  inactive-text="否"
                />

                <div
                  v-else-if="field.renderKind === 'LOOP_ROW' || field.renderKind === 'LOOP_COLUMN'"
                  class="flex w-full flex-col gap-2"
                >
                  <div
                    v-for="(row, rowIdx) in loopVariables[field.name] ?? []"
                    :key="rowIdx"
                    class="flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface p-2"
                  >
                    <el-input
                      v-for="child in field.childFields ?? []"
                      :key="child.name"
                      v-model="row[child.name]"
                      size="small"
                      class="max-w-[160px]"
                      :placeholder="child.label || child.name"
                    />
                    <el-button
                      native-type="button"
                      link
                      type="danger"
                      size="small"
                      @click="removeLoopRow(field.name, rowIdx)"
                    >
                      删除行
                    </el-button>
                  </div>
                  <el-button
                    native-type="button"
                    size="small"
                    plain
                    @click="addLoopRow(field)"
                  >
                    + 新增一行明细
                  </el-button>
                </div>

                <el-input
                  v-else
                  v-model="textVariables[field.name]"
                  :placeholder="field.exampleValue || `请输入 ${field.label || field.name}`"
                />
              </el-form-item>
            </template>
          </div>

          <el-collapse v-if="effectivePdfOutput" v-model="governCollapsed">
            <el-collapse-item title="可选：输出 PDF 时一步叠加防泄密水印与 256-AES 加密" name="gov">
              <div class="flex flex-col gap-3">
                <div class="flex items-center gap-2">
                  <el-switch v-model="enableWatermark" />
                  <span class="text-xs font-medium text-ink">叠加物理水印</span>
                </div>
                <template v-if="enableWatermark">
                  <el-input
                    v-model="watermarkText"
                    :maxlength="capabilities.maxWatermarkTextLength"
                    show-word-limit
                    placeholder="水印文案，如 内部机密 #{user.username} #{now}"
                  />
                  <div class="flex flex-wrap gap-1.5">
                    <el-button
                      v-for="chip in WATERMARK_MACRO_CHIPS"
                      :key="chip.token"
                      native-type="button"
                      size="small"
                      plain
                      @click="appendMacro(chip.token)"
                    >
                      + {{ chip.label }}
                    </el-button>
                  </div>
                </template>

                <div class="flex items-center gap-2">
                  <el-switch v-model="enableEncrypt" />
                  <span class="text-xs font-medium text-ink">256-AES 权限与口令加密</span>
                </div>
                <div v-if="enableEncrypt" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <el-input
                    v-model="ownerPassword"
                    type="password"
                    show-password
                    autocomplete="new-password"
                    placeholder="管理口令（可选）"
                  />
                  <el-input
                    v-model="userPassword"
                    type="password"
                    show-password
                    autocomplete="new-password"
                    placeholder="打开口令（可选）"
                  />
                  <div class="flex items-center gap-3 text-xs text-ink-secondary">
                    <el-switch v-model="allowPrint" size="small" active-text="允许打印" />
                    <el-switch v-model="allowCopy" size="small" active-text="允许复制" />
                  </div>
                </div>
              </div>
            </el-collapse-item>
          </el-collapse>
        </el-form>

        <div
          v-if="latestResult"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-medium text-ink">已生成：{{ latestResult.filename }}</span>
            <span class="font-mono-data text-ink-secondary">
              {{ formatDocFileSize(latestResult.fileSize) }}
            </span>
            <span class="font-mono-data text-ink-muted">
              SHA-256: {{ truncateSha256(latestResult.sha256) }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <el-button
              native-type="button"
              link
              type="primary"
              size="small"
              @click="emit('preview', latestResult)"
            >
              在线预览
            </el-button>
            <el-button
              native-type="button"
              link
              type="primary"
              size="small"
              @click="handleDownloadLatest"
            >
              下载产物
            </el-button>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <el-button native-type="button" @click="visible = false">关闭</el-button>
          <el-button
            data-testid="doc-render-submit-btn"
            native-type="button"
            type="primary"
            :loading="submitting"
            @click="handleSubmit"
          >
            {{ trial ? '执行试渲染' : '正式套打生成' }}
          </el-button>
        </div>
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
