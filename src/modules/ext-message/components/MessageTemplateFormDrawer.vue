<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { TemplateValidationResult } from '@atengk/core';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { ArrowDown, ArrowUp, Delete, Plus, View } from '@element-plus/icons-vue';
import {
  AtengDrawer,
  AtengTemplateEditor,
  type TemplateVariableItem,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useTenantStore } from '@/stores/tenant';
import { DEFAULT_TENANT_ID, isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createMessageTemplate,
  getMessageTemplateDetail,
  previewMessageTemplate,
  updateMessageTemplate,
  type CardButtonOrientation,
  type CardButtonType,
  type CardHeaderColor,
  type MessageBinaryFlag,
  type MessageCardButtonItem,
  type MessageCardConfig,
  type MessageChannelOptionVO,
  type MessageChannelType,
  type MessageContentType,
  type MessageTemplateCreateRequest,
  type MessageTemplateDetailVO,
  type MessageTemplatePreviewVO,
  type MessageTemplateUpdateRequest,
  type MessageTemplateVariableSchema,
} from '../api/message';
import {
  CARD_BTN_ORIENTATION_OPTIONS,
  CARD_BTN_TYPE_OPTIONS,
  CARD_HEADER_COLOR_OPTIONS,
  CHANNEL_TYPE_OPTIONS,
  CONTENT_TYPE_OPTIONS,
  MESSAGE_CODE_PATTERN,
  MESSAGE_VARIABLE_KEY_PATTERN,
  getAllowedContentTypes,
  isContentTypeAllowed,
  isRobotChannelType,
  supportsPlatformShared,
  validateTemplateDraftVariables,
} from '../messageHelper';

/**
 * 消息模板新建、编辑与后端权威实时预览抽屉：
 * 集成 U29 `<AtengTemplateEditor>`（锁定 dollar-brace 与扁平变量校验）及变量芯片光标插入，
 * HTML 邮件预览强制隔离在 `<iframe sandbox="" :srcdoc="...">` 中渲染，严禁前端本地拼接替换。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageTemplateFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标模板主键。 */
  templateId?: string;
  /** 当前租户启用态渠道下拉选项。 */
  channelOptions: readonly MessageChannelOptionVO[];
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const tenantStore = useTenantStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loadedDetail = ref<MessageTemplateDetailVO | null>(null);
const editorValidation = ref<TemplateValidationResult | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface VariableSchemaDraftRow {
  key: string;
  label: string;
  required: boolean;
  exampleValue: string;
  defaultValue: string;
}

interface CardButtonDraftRow {
  text: string;
  url: string;
  type: CardButtonType;
}

interface TemplateFormState {
  templateName: string;
  templateCode: string;
  channelType: MessageChannelType;
  channelId: string;
  contentType: MessageContentType;
  providerTemplateId: string;
  titleTemplate: string;
  contentTemplate: string;
  variableSchema: VariableSchemaDraftRow[];
  allowMentionAll: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark: string;
  cardHeaderColor: CardHeaderColor;
  cardBtnOrientation: CardButtonOrientation;
  cardMainImageUrl: string;
  cardSingleActionText: string;
  cardSingleActionUrl: string;
  cardButtons: CardButtonDraftRow[];
}

const form = reactive<TemplateFormState>({
  templateName: '',
  templateCode: '',
  channelType: 'WECOM',
  channelId: '',
  contentType: 'TEXT',
  providerTemplateId: '',
  titleTemplate: '',
  contentTemplate: '',
  variableSchema: [],
  allowMentionAll: 0,
  platformShared: 0,
  status: 0,
  remark: '',
  cardHeaderColor: 'BLUE',
  cardBtnOrientation: 'VERTICAL',
  cardMainImageUrl: '',
  cardSingleActionText: '',
  cardSingleActionUrl: '',
  cardButtons: [],
});

const previewVariables = reactive<Record<string, string>>({});
const previewLoading = ref<boolean>(false);
const previewError = ref<string>('');
const previewResult = ref<MessageTemplatePreviewVO | null>(null);

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const isRobot = computed<boolean>(() => isRobotChannelType(form.channelType));
const isPlatformTenant = computed<boolean>(() => tenantStore.activeTenantId === DEFAULT_TENANT_ID);
const showPlatformSharedSwitch = computed<boolean>(
  () => isPlatformTenant.value && supportsPlatformShared(form.channelType),
);
const requiresTitle = computed<boolean>(
  () => form.channelType === 'EMAIL' || form.contentType === 'CARD',
);
const drawerTitle = computed<string>(() =>
  isEditMode.value ? '编辑消息模板' : '新建消息模板',
);

const allowedContentTypeOptions = computed(() => {
  const allowed = getAllowedContentTypes(form.channelType);
  return CONTENT_TYPE_OPTIONS.filter(item => allowed.includes(item.value));
});

const filteredChannelOptions = computed(() =>
  props.channelOptions.filter(item => item.channelType === form.channelType),
);

const declaredKeys = computed<string[]>(() => {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const row of form.variableSchema) {
    const trimmed = row.key.trim();
    if (trimmed && MESSAGE_VARIABLE_KEY_PATTERN.test(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      keys.push(trimmed);
    }
  }
  return keys;
});

const editorVariables = computed<TemplateVariableItem[]>(() => {
  const seen = new Set<string>();
  const list: TemplateVariableItem[] = [];
  for (const row of form.variableSchema) {
    const key = row.key.trim();
    if (!key || !MESSAGE_VARIABLE_KEY_PATTERN.test(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const label = row.label.trim();
    const example = row.exampleValue.trim();
    list.push({
      key,
      label: label || undefined,
      description: example ? `示例值: ${example}` : undefined,
    });
  }
  return list;
});

const cardDraftConfig = computed<MessageCardConfig | null>(() => {
  if (form.contentType !== 'CARD') {
    return null;
  }
  const buttons: MessageCardButtonItem[] = form.cardButtons.map(btn => ({
    text: btn.text.trim(),
    url: btn.url.trim(),
    type: btn.type,
  }));
  return {
    headerColor: form.cardHeaderColor,
    btnOrientation: form.cardBtnOrientation,
    singleActionText: form.cardSingleActionText.trim() || null,
    singleActionUrl: form.cardSingleActionUrl.trim() || null,
    mainImageUrl: form.cardMainImageUrl.trim() || null,
    buttons,
  };
});

const draftValidation = computed(() =>
  validateTemplateDraftVariables({
    titleTemplate: form.titleTemplate,
    contentTemplate: form.contentTemplate,
    contentType: form.contentType,
    cardConfig: cardDraftConfig.value,
    declaredKeys: declaredKeys.value,
  }),
);

const diagnosticIssues = computed<string[]>(() => {
  const issues: string[] = [];
  if (draftValidation.value.nestedPaths.length > 0) {
    issues.push(
      `禁止使用嵌套点号路径（仅支持扁平 \${var}）：${draftValidation.value.nestedPaths.join('、')}`,
    );
  }
  if (draftValidation.value.unsafeSyntaxTokens.length > 0) {
    issues.push(
      `存在非法或高危占位符语法：${draftValidation.value.unsafeSyntaxTokens.join('、')}`,
    );
  }
  if (draftValidation.value.undeclared.length > 0) {
    issues.push(
      `存在未在变量声明表定义的占位符：${draftValidation.value.undeclared.map(k => `\${${k}}`).join('、')}`,
    );
  }
  if (editorValidation.value && editorValidation.value.nestedPaths.length > 0) {
    const first = editorValidation.value.nestedPaths[0];
    if (first && !issues.some(item => item.includes(first))) {
      issues.push(`正文包含非法嵌套路径：${editorValidation.value.nestedPaths.join('、')}`);
    }
  }
  return issues;
});

const formRules = computed<FormRules<TemplateFormState>>(() => ({
  templateName: [
    { required: true, message: '请输入模板名称', trigger: 'blur' },
    { max: 120, message: '模板名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  templateCode: isEditMode.value
    ? []
    : [
        { required: true, message: '请输入模板编码', trigger: 'blur' },
        {
          pattern: MESSAGE_CODE_PATTERN,
          message: '仅允许小写字母、数字、下划线或短横线，且以字母或数字开头',
          trigger: 'blur',
        },
      ],
  channelType: [{ required: true, message: '请选择适用通道类型', trigger: 'change' }],
  contentType: [{ required: true, message: '请选择正文体裁', trigger: 'change' }],
  titleTemplate: requiresTitle.value
    ? [
        {
          required: true,
          message: form.channelType === 'EMAIL' ? '邮件模板必须填写邮件主题' : '交互卡片必须填写主标题',
          trigger: 'blur',
        },
        { max: 255, message: '标题模板长度不能超过 255 个字符', trigger: 'blur' },
      ]
    : [{ max: 255, message: '标题模板长度不能超过 255 个字符', trigger: 'blur' }],
  contentTemplate: [{ required: true, message: '请输入模板正文内容', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
}));

function clearPreviewVariables(): void {
  for (const key of Object.keys(previewVariables)) {
    delete previewVariables[key];
  }
}

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  editorValidation.value = null;
  form.templateName = '';
  form.templateCode = '';
  form.channelType = 'WECOM';
  form.channelId = '';
  form.contentType = 'TEXT';
  form.providerTemplateId = '';
  form.titleTemplate = '';
  form.contentTemplate = '';
  form.variableSchema = [];
  form.allowMentionAll = 0;
  form.platformShared = 0;
  form.status = 0;
  form.remark = '';
  form.cardHeaderColor = 'BLUE';
  form.cardBtnOrientation = 'VERTICAL';
  form.cardMainImageUrl = '';
  form.cardSingleActionText = '';
  form.cardSingleActionUrl = '';
  form.cardButtons = [];
  clearPreviewVariables();
  previewError.value = '';
  previewResult.value = null;
  formRef.value?.clearValidate();
}

function handleChannelTypeChange(nextType: MessageChannelType): void {
  const allowed = getAllowedContentTypes(nextType);
  if (!isContentTypeAllowed(nextType, form.contentType)) {
    form.contentType = allowed[0] ?? 'TEXT';
  }
  if (
    form.channelId &&
    !props.channelOptions.some(
      opt => opt.id === form.channelId && opt.channelType === nextType,
    )
  ) {
    form.channelId = '';
  }
  if (!isRobotChannelType(nextType)) {
    form.allowMentionAll = 0;
  }
  if (!supportsPlatformShared(nextType)) {
    form.platformShared = 0;
  }
  previewResult.value = null;
  previewError.value = '';
  formRef.value?.clearValidate();
}

function handleEditorValidationChange(result: TemplateValidationResult): void {
  editorValidation.value = result;
}

function addVariableRow(): void {
  form.variableSchema.push({
    key: '',
    label: '',
    required: true,
    exampleValue: '',
    defaultValue: '',
  });
}

function removeVariableRow(index: number): void {
  const removed = form.variableSchema[index];
  form.variableSchema.splice(index, 1);
  if (removed?.key) {
    delete previewVariables[removed.key];
  }
}

function moveVariableRow(index: number, delta: -1 | 1): void {
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= form.variableSchema.length) {
    return;
  }
  const current = form.variableSchema[index];
  const target = form.variableSchema[targetIndex];
  if (!current || !target) {
    return;
  }
  form.variableSchema.splice(index, 1, target);
  form.variableSchema.splice(targetIndex, 1, current);
}

function addCardButton(): void {
  form.cardButtons.push({
    text: '',
    url: '',
    type: 'DEFAULT',
  });
}

function removeCardButton(index: number): void {
  form.cardButtons.splice(index, 1);
}

function applyDetailToForm(detail: MessageTemplateDetailVO): void {
  loadedDetail.value = detail;
  form.templateName = detail.templateName ?? '';
  form.templateCode = detail.templateCode ?? '';
  form.channelType = detail.channelType;
  form.channelId = detail.channelId ?? '';
  form.contentType = detail.contentType;
  form.providerTemplateId = detail.providerTemplateId ?? '';
  form.titleTemplate = detail.titleTemplate ?? '';
  form.contentTemplate = detail.contentTemplate ?? '';
  form.variableSchema = (detail.variableSchema ?? []).map(item => ({
    key: item.key ?? '',
    label: item.label ?? '',
    required: item.required !== false,
    exampleValue: item.exampleValue ?? '',
    defaultValue: item.defaultValue ?? '',
  }));
  form.allowMentionAll = detail.allowMentionAll;
  form.platformShared = detail.platformShared;
  form.status = detail.status;
  form.remark = detail.remark ?? '';

  const card = detail.cardConfig;
  form.cardHeaderColor = ((card?.headerColor || 'BLUE').toUpperCase() as CardHeaderColor) || 'BLUE';
  form.cardBtnOrientation =
    ((card?.btnOrientation || 'VERTICAL').toUpperCase() as CardButtonOrientation) || 'VERTICAL';
  form.cardMainImageUrl = card?.mainImageUrl ?? '';
  form.cardSingleActionText = card?.singleActionText ?? '';
  form.cardSingleActionUrl = card?.singleActionUrl ?? '';
  form.cardButtons = (card?.buttons ?? []).map(btn => ({
    text: btn.text ?? '',
    url: btn.url ?? '',
    type: ((btn.type || 'DEFAULT').toUpperCase() as CardButtonType) || 'DEFAULT',
  }));
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.templateId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getMessageTemplateDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载消息模板详情失败，请关闭重试',
  });
}

function validateVariableSchemaRows():
  | { ok: true; list: MessageTemplateVariableSchema[] }
  | { ok: false; message: string } {
  const seen = new Set<string>();
  const list: MessageTemplateVariableSchema[] = [];

  for (let i = 0; i < form.variableSchema.length; i += 1) {
    const row = form.variableSchema[i];
    if (!row) {
      continue;
    }
    const key = row.key.trim();
    if (!key) {
      return { ok: false, message: `第 ${i + 1} 行变量键名不能为空` };
    }
    if (!MESSAGE_VARIABLE_KEY_PATTERN.test(key)) {
      return {
        ok: false,
        message: `变量键名 "${key}" 不合法（仅允许字母/下划线开头，含字母/数字/下划线）`,
      };
    }
    if (seen.has(key)) {
      return { ok: false, message: `存在重复的变量声明键名：${key}` };
    }
    seen.add(key);
    list.push({
      key,
      label: row.label.trim() || null,
      required: row.required,
      defaultValue: row.defaultValue,
      exampleValue: row.exampleValue,
    });
  }

  return { ok: true, list };
}

function isValidTemplateUrlPattern(rawUrl: string): boolean {
  const replaced = rawUrl.replace(/\$\{[^}]*\}/g, 'placeholder').toLowerCase();
  return replaced.startsWith('https://') || replaced.startsWith('http://');
}

function validateCardInputs(): string | null {
  if (form.contentType !== 'CARD') {
    return null;
  }
  const mainImage = form.cardMainImageUrl.trim();
  if (mainImage && !isValidTemplateUrlPattern(mainImage)) {
    return '卡片主图链接仅允许 http:// 或 https:// 协议';
  }
  const singleUrl = form.cardSingleActionUrl.trim();
  if (singleUrl && !isValidTemplateUrlPattern(singleUrl)) {
    return '单行动按钮跳转链接仅允许 http:// 或 https:// 协议';
  }
  for (let i = 0; i < form.cardButtons.length; i += 1) {
    const btn = form.cardButtons[i];
    if (!btn) {
      continue;
    }
    const text = btn.text.trim();
    const url = btn.url.trim();
    if (!text || !url) {
      return `第 ${i + 1} 个卡片交互按钮的文案与跳转链接均不能为空`;
    }
    if (!isValidTemplateUrlPattern(url)) {
      return `第 ${i + 1} 个卡片交互按钮链接仅允许 http:// 或 https:// 协议`;
    }
  }
  return null;
}

function validateDraftForAction(): MessageTemplateVariableSchema[] | null {
  if (!isContentTypeAllowed(form.channelType, form.contentType)) {
    const msg = `通道类型 ${form.channelType} 不支持正文体裁 ${form.contentType}`;
    submitError.value = msg;
    previewError.value = msg;
    return null;
  }
  if (requiresTitle.value && !form.titleTemplate.trim()) {
    const msg = form.channelType === 'EMAIL' ? '邮件模板必须填写主题' : '交互卡片必须填写主标题';
    submitError.value = msg;
    previewError.value = msg;
    return null;
  }
  if (!form.contentTemplate.trim()) {
    const msg = '正文模板内容不能为空';
    submitError.value = msg;
    previewError.value = msg;
    return null;
  }
  const schemaCheck = validateVariableSchemaRows();
  if (!schemaCheck.ok) {
    submitError.value = schemaCheck.message;
    previewError.value = schemaCheck.message;
    return null;
  }
  const cardError = validateCardInputs();
  if (cardError) {
    submitError.value = cardError;
    previewError.value = cardError;
    return null;
  }
  if (diagnosticIssues.value.length > 0) {
    const msg = diagnosticIssues.value[0] ?? '模板占位符校验未通过';
    submitError.value = msg;
    previewError.value = msg;
    return null;
  }
  return schemaCheck.list;
}

function buildPreviewVariablesMap(schema: readonly MessageTemplateVariableSchema[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const item of schema) {
    const val = previewVariables[item.key];
    if (typeof val === 'string' && val.length > 0) {
      vars[item.key] = val;
    }
  }
  return vars;
}

async function handlePreview(): Promise<void> {
  if (previewLoading.value || detailLoading.value) {
    return;
  }
  previewError.value = '';
  const schemaList = validateDraftForAction();
  if (!schemaList) {
    return;
  }

  previewLoading.value = true;
  try {
    previewResult.value = await previewMessageTemplate({
      channelType: form.channelType,
      contentType: form.contentType,
      titleTemplate: form.titleTemplate.trim() || null,
      contentTemplate: form.contentTemplate.trim(),
      variableSchema: schemaList,
      cardConfig: cardDraftConfig.value,
      variables: buildPreviewVariablesMap(schemaList),
    });
  } catch (error) {
    previewError.value = resolveContextualErrorMessage(error, '权威预览渲染失败，请检查模板语法');
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(previewError.value);
    }
  } finally {
    previewLoading.value = false;
  }
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const schemaList = validateDraftForAction();
  if (!schemaList) {
    return false;
  }

  const allowMentionAllValue: MessageBinaryFlag = isRobot.value ? form.allowMentionAll : 0;
  const platformSharedValue: MessageBinaryFlag = showPlatformSharedSwitch.value
    ? form.platformShared
    : 0;

  try {
    if (!isEditMode.value) {
      const createPayload: MessageTemplateCreateRequest = {
        templateName: form.templateName.trim(),
        templateCode: form.templateCode.trim(),
        channelType: form.channelType,
        channelId: form.channelId.trim() || null,
        contentType: form.contentType,
        providerTemplateId:
          form.channelType === 'SMS' ? form.providerTemplateId.trim() || null : null,
        titleTemplate: form.titleTemplate.trim() || null,
        contentTemplate: form.contentTemplate.trim(),
        variableSchema: schemaList,
        cardConfig: cardDraftConfig.value,
        allowMentionAll: allowMentionAllValue,
        platformShared: platformSharedValue,
        status: form.status,
        remark: form.remark.trim() || null,
      };
      await createMessageTemplate(createPayload);
      ElMessage.success('已创建消息模板');
      emit('saved');
      return true;
    }

    const targetId = props.templateId?.trim();
    if (!targetId) {
      return false;
    }
    const updatePayload: MessageTemplateUpdateRequest = {
      templateName: form.templateName.trim(),
      channelId: form.channelId.trim() || null,
      contentType: form.contentType,
      providerTemplateId:
        form.channelType === 'SMS' ? form.providerTemplateId.trim() || null : null,
      titleTemplate: form.titleTemplate.trim() || null,
      contentTemplate: form.contentTemplate.trim(),
      variableSchema: schemaList,
      cardConfig: cardDraftConfig.value,
      allowMentionAll: allowMentionAllValue,
      platformShared: platformSharedValue,
      remark: form.remark.trim() || null,
      version: loadedDetail.value?.version,
    };
    await updateMessageTemplate(targetId, updatePayload);
    ElMessage.success('已保存消息模板配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存消息模板失败，请检查输入' : '创建消息模板失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.templateId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="min(1040px, 96vw)"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="message-template-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="message-template-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="10" animated />

      <div
        v-else
        class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.22fr)_minmax(0,0.78fr)]"
      >
        <div class="flex min-w-0 flex-col gap-3">
          <div
            v-if="isEditMode && loadedDetail"
            class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
          >
            <span class="inline-flex items-center gap-1.5">
              <span>模板编码（不可变）：</span>
              <code class="font-mono-data text-ink">{{ loadedDetail.templateCode }}</code>
            </span>
            <span class="inline-flex items-center gap-2">
              <span>适用通道：</span>
              <el-tag size="small" type="primary" effect="plain">
                {{ loadedDetail.channelType }}
              </el-tag>
            </span>
          </div>

          <el-form
            ref="formRef"
            :model="form"
            :rules="formRules"
            :validate-on-rule-change="false"
            label-width="112px"
          >
            <div class="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
              <el-form-item label="模板名称" prop="templateName">
                <el-input
                  v-model="form.templateName"
                  data-testid="message-template-name-input"
                  maxlength="120"
                  clearable
                  placeholder="例如：订单异常告警"
                />
              </el-form-item>

              <el-form-item label="模板编码" prop="templateCode">
                <el-input
                  v-model="form.templateCode"
                  data-testid="message-template-code-input"
                  :disabled="isEditMode"
                  maxlength="64"
                  clearable
                  class="font-mono-data"
                  placeholder="如 order_alert_tpl"
                />
              </el-form-item>

              <el-form-item label="适用通道" prop="channelType">
                <el-select
                  v-model="form.channelType"
                  data-testid="message-template-channel-type-select"
                  :disabled="isEditMode"
                  class="w-full"
                  @change="val => handleChannelTypeChange(val as MessageChannelType)"
                >
                  <el-option
                    v-for="item in CHANNEL_TYPE_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="正文体裁" prop="contentType">
                <el-select
                  v-model="form.contentType"
                  data-testid="message-template-content-type-select"
                  class="w-full"
                >
                  <el-option
                    v-for="item in allowedContentTypeOptions"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="绑定默认渠道" prop="channelId">
                <el-select
                  v-model="form.channelId"
                  clearable
                  class="w-full"
                  placeholder="留空按租户默认渠道路由"
                >
                  <el-option
                    v-for="ch in filteredChannelOptions"
                    :key="ch.id"
                    :label="`${ch.channelName} (${ch.channelCode})`"
                    :value="ch.id"
                  />
                </el-select>
              </el-form-item>

              <el-form-item
                v-if="form.channelType === 'SMS'"
                label="厂商模板ID"
                prop="providerTemplateId"
              >
                <el-input
                  v-model="form.providerTemplateId"
                  clearable
                  class="font-mono-data"
                  placeholder="云短信审核模板 ID"
                />
              </el-form-item>

              <el-form-item v-if="isRobot" label="允许 @所有人" prop="allowMentionAll">
                <el-switch
                  v-model="form.allowMentionAll"
                  :active-value="1"
                  :inactive-value="0"
                  aria-label="允许正式发送触发 @所有人"
                />
              </el-form-item>

              <el-form-item
                v-if="showPlatformSharedSwitch"
                label="平台共享模板"
                prop="platformShared"
              >
                <el-switch
                  v-model="form.platformShared"
                  :active-value="1"
                  :inactive-value="0"
                  aria-label="允许业务租户复用该平台模板"
                />
              </el-form-item>

              <el-form-item v-if="!isEditMode" label="初始状态" prop="status">
                <el-switch
                  v-model="form.status"
                  :active-value="0"
                  :inactive-value="1"
                  inline-prompt
                  active-text="启用"
                  inactive-text="停用"
                  aria-label="模板初始状态"
                />
              </el-form-item>
            </div>

            <el-form-item label="变量声明表">
              <div class="flex w-full flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs text-ink-secondary">
                    {{
                      form.channelType === 'SMS'
                        ? '仅允许 ^[A-Za-z_][A-Za-z0-9_]*$；SMS 通道将按下列顺序映射位置参数'
                        : '正文与标题引用的全部 ${var} 占位符必须在此显式声明（禁止点号路径）'
                    }}
                  </span>
                  <el-button
                    data-testid="message-template-add-var-btn"
                    type="primary"
                    link
                    size="small"
                    :icon="Plus"
                    @click="addVariableRow"
                  >
                    新增变量
                  </el-button>
                </div>

                <div
                  v-if="form.variableSchema.length === 0"
                  class="py-1 text-xs text-ink-muted"
                >
                  暂无声明变量；若模板为静态文案可直接留空。
                </div>

                <div v-else class="flex flex-col gap-2">
                  <div
                    v-for="(row, index) in form.variableSchema"
                    :key="index"
                    class="grid grid-cols-1 gap-1.5 rounded-[var(--solid-radius-sm)] border border-border bg-surface p-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]"
                  >
                    <el-input
                      v-model="row.key"
                      size="small"
                      class="font-mono-data"
                      maxlength="64"
                      placeholder="变量键名如 orderNo"
                      aria-label="变量键名"
                    />
                    <el-input
                      v-model="row.label"
                      size="small"
                      maxlength="64"
                      placeholder="中文标签如 订单号"
                      aria-label="变量中文标签"
                    />
                    <el-input
                      v-model="row.exampleValue"
                      size="small"
                      maxlength="500"
                      placeholder="预览示例值"
                      aria-label="变量示例值"
                    />
                    <el-input
                      v-model="row.defaultValue"
                      size="small"
                      maxlength="500"
                      placeholder="缺省默认值"
                      aria-label="变量默认值"
                    />
                    <div class="flex items-center justify-end gap-1">
                      <el-checkbox v-model="row.required" size="small">必填</el-checkbox>
                      <el-button
                        link
                        size="small"
                        :icon="ArrowUp"
                        :disabled="index === 0"
                        aria-label="上移变量"
                        @click="moveVariableRow(index, -1)"
                      />
                      <el-button
                        link
                        size="small"
                        :icon="ArrowDown"
                        :disabled="index === form.variableSchema.length - 1"
                        aria-label="下移变量"
                        @click="moveVariableRow(index, 1)"
                      />
                      <el-button
                        type="danger"
                        link
                        size="small"
                        :icon="Delete"
                        aria-label="删除变量"
                        @click="removeVariableRow(index)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </el-form-item>

            <el-form-item label="标题/邮件主题" prop="titleTemplate">
              <el-input
                v-model="form.titleTemplate"
                data-testid="message-template-title-input"
                maxlength="255"
                clearable
                :placeholder="
                  requiresTitle
                    ? '必填，支持 ${var} 占位符（禁止 CRLF 换行）'
                    : '可选，Markdown/文本消息标题'
                "
              />
            </el-form-item>

            <el-form-item label="正文模板" prop="contentTemplate">
              <div class="flex w-full flex-col gap-2">
                <AtengTemplateEditor
                  v-model="form.contentTemplate"
                  data-testid="message-template-editor"
                  syntax="dollar-brace"
                  :allow-nested-path="false"
                  :variables="editorVariables"
                  :rows="6"
                  :show-toolbar="true"
                  :show-stats="true"
                  placeholder="请输入模板正文，使用 ${varName} 占位符或点击上方变量芯片插入光标位置"
                  @validation-change="handleEditorValidationChange"
                >
                  <template #toolbar="{ variables, insertVariable, disabled }">
                    <div class="flex w-full flex-wrap items-center justify-between gap-2">
                      <span class="text-xs font-medium text-ink-secondary">
                        可用变量（点击插入光标）
                      </span>
                      <span v-if="variables.length === 0" class="text-xs text-ink-muted">
                        请先在上方变量声明表添加变量
                      </span>
                      <div v-else class="flex flex-wrap items-center gap-1.5">
                        <button
                          v-for="item in variables"
                          :key="item.key"
                          :data-testid="`message-template-var-chip-${item.key}`"
                          type="button"
                          :disabled="disabled || item.disabled"
                          :title="item.description || `点击插入 \${${item.key}}`"
                          class="inline-flex items-center gap-1 rounded-[var(--solid-radius-sm)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] px-2 py-0.5 text-xs text-[var(--solid-primary)] transition hover:opacity-85 focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)] disabled:cursor-not-allowed disabled:opacity-50"
                          @mousedown.prevent
                          @click="insertVariable(item.key)"
                        >
                          <code class="font-mono-data">{{ '${' + item.key + '}' }}</code>
                          <span v-if="item.label" class="text-ink-secondary">{{ item.label }}</span>
                        </button>
                      </div>
                    </div>
                  </template>
                </AtengTemplateEditor>

                <div
                  v-if="diagnosticIssues.length > 0"
                  data-testid="message-template-var-diagnostic"
                  role="alert"
                  class="flex flex-col gap-1 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
                >
                  <span v-for="issue in diagnosticIssues" :key="issue">{{ issue }}</span>
                </div>
              </div>
            </el-form-item>

            <template v-if="form.contentType === 'CARD'">
              <div class="mb-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
                <div class="mb-2 flex items-center justify-between">
                  <span class="text-xs font-semibold text-ink">交互卡片结构配置</span>
                  <el-button
                    type="primary"
                    link
                    size="small"
                    :icon="Plus"
                    @click="addCardButton"
                  >
                    添加动作按钮
                  </el-button>
                </div>

                <div class="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
                  <el-form-item label="卡片主题色">
                    <el-select v-model="form.cardHeaderColor" class="w-full">
                      <el-option
                        v-for="item in CARD_HEADER_COLOR_OPTIONS"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                  </el-form-item>

                  <el-form-item label="按钮排列">
                    <el-select v-model="form.cardBtnOrientation" class="w-full">
                      <el-option
                        v-for="item in CARD_BTN_ORIENTATION_OPTIONS"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                  </el-form-item>

                  <el-form-item label="单行动文本">
                    <el-input
                      v-model="form.cardSingleActionText"
                      clearable
                      placeholder="可选，如 查看工单"
                    />
                  </el-form-item>

                  <el-form-item label="单行动链接">
                    <el-input
                      v-model="form.cardSingleActionUrl"
                      clearable
                      placeholder="可选，https://..."
                    />
                  </el-form-item>
                </div>

                <el-form-item label="卡片主图URL">
                  <el-input
                    v-model="form.cardMainImageUrl"
                    clearable
                    placeholder="可选，https://... 图片地址"
                  />
                </el-form-item>

                <div v-if="form.cardButtons.length > 0" class="flex flex-col gap-2">
                  <div
                    v-for="(btn, idx) in form.cardButtons"
                    :key="idx"
                    class="grid grid-cols-1 gap-1.5 rounded-[var(--solid-radius-sm)] border border-border bg-surface p-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_118px_auto]"
                  >
                    <el-input
                      v-model="btn.text"
                      size="small"
                      placeholder="按钮文案"
                      aria-label="卡片按钮文案"
                    />
                    <el-input
                      v-model="btn.url"
                      size="small"
                      placeholder="https://... 跳转链接"
                      aria-label="卡片按钮链接"
                    />
                    <el-select v-model="btn.type" size="small" aria-label="卡片按钮样式">
                      <el-option
                        v-for="opt in CARD_BTN_TYPE_OPTIONS"
                        :key="opt.value"
                        :label="opt.label"
                        :value="opt.value"
                      />
                    </el-select>
                    <el-button
                      type="danger"
                      link
                      size="small"
                      :icon="Delete"
                      aria-label="删除卡片按钮"
                      @click="removeCardButton(idx)"
                    />
                  </div>
                </div>
              </div>
            </template>

            <el-form-item label="备注说明" prop="remark">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="可选，描述模板适用业务场景"
              />
            </el-form-item>
          </el-form>
        </div>

        <section
          aria-label="后端权威预览面板"
          class="flex min-w-0 flex-col gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface-subtle p-3.5"
        >
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="m-0 text-sm font-semibold text-ink">后端实时权威预览</h3>
              <p class="m-0 mt-0.5 text-xs text-ink-secondary">
                调用后端权威转义与渲染引擎（HTML 强制沙箱隔离）
              </p>
            </div>
            <el-button
              data-testid="message-template-preview-btn"
              type="primary"
              plain
              size="small"
              :icon="View"
              :loading="previewLoading"
              @click="handlePreview"
            >
              权威预览
            </el-button>
          </div>

          <div
            v-if="declaredKeys.length > 0"
            class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface p-2.5"
          >
            <span class="text-xs font-medium text-ink-secondary">
              调试变量覆盖（留空将自动采用示例值 &gt; 默认值）
            </span>
            <div class="flex flex-col gap-1.5">
              <div
                v-for="row in form.variableSchema.filter(item => MESSAGE_VARIABLE_KEY_PATTERN.test(item.key.trim()))"
                :key="row.key"
                class="flex items-center gap-2"
              >
                <code class="w-24 shrink-0 truncate font-mono-data text-xs text-ink">
                  {{ row.key.trim() }}
                </code>
                <el-input
                  v-model="previewVariables[row.key.trim()]"
                  size="small"
                  clearable
                  :placeholder="
                    row.exampleValue || row.defaultValue || `输入 ${row.label || row.key}`
                  "
                  :aria-label="`调试变量 ${row.key.trim()}`"
                />
              </div>
            </div>
          </div>

          <el-alert
            v-if="previewError"
            type="error"
            :closable="false"
            show-icon
            :title="previewError"
          />

          <div v-if="previewResult" class="flex min-w-0 flex-col gap-2.5">
            <el-alert
              v-if="previewResult.missingVariables.length > 0"
              data-testid="message-template-preview-missing"
              type="warning"
              :closable="false"
              show-icon
              :title="`未解析变量（保留占位符）：${previewResult.missingVariables.join('、')}`"
            />

            <div
              v-if="previewResult.renderedSubject"
              class="rounded-[var(--solid-radius-md)] border border-border bg-surface px-3 py-2 text-xs"
            >
              <span class="font-medium text-ink-secondary">主题/标题：</span>
              <span class="text-ink">{{ previewResult.renderedSubject }}</span>
            </div>

            <iframe
              v-if="form.contentType === 'HTML'"
              data-testid="message-template-preview-iframe"
              title="HTML 邮件安全预览"
              sandbox=""
              referrerpolicy="no-referrer"
              :srcdoc="previewResult.renderedContent"
              class="h-72 w-full rounded-[var(--solid-radius-md)] border border-border bg-surface"
            />

            <pre
              v-else
              data-testid="message-template-preview-text"
              class="m-0 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[var(--solid-radius-md)] border border-border bg-surface p-3 font-sans text-[13px] leading-relaxed text-ink"
            >{{ previewResult.renderedContent }}</pre>

            <div
              v-if="previewResult.renderedCard"
              class="flex flex-col gap-1 rounded-[var(--solid-radius-md)] border border-border bg-surface p-2.5 text-xs text-ink-secondary"
            >
              <span>卡片主题色：{{ previewResult.renderedCard.headerColor }}</span>
              <span v-if="previewResult.renderedCard.singleActionText">
                单行动：{{ previewResult.renderedCard.singleActionText }}
                <template v-if="previewResult.renderedCard.singleActionUrl">
                  （{{ previewResult.renderedCard.singleActionUrl }}）
                </template>
              </span>
              <div
                v-if="(previewResult.renderedCard.buttons?.length ?? 0) > 0"
                class="flex flex-wrap gap-1.5 pt-1"
              >
                <el-tag
                  v-for="(btn, idx) in previewResult.renderedCard.buttons"
                  :key="idx"
                  size="small"
                  effect="plain"
                >
                  {{ btn.text }} -> {{ btn.url }}
                </el-tag>
              </div>
            </div>
          </div>

          <div
            v-else
            class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface p-6 text-center text-xs text-ink-muted"
          >
            点击右上角「权威预览」查看后端转义后的真实渲染结果
          </div>
        </section>
      </div>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="message-template-form-submit"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存修改' : '创建模板' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
