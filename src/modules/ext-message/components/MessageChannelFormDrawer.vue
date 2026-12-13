<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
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
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Connection } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useTenantStore } from '@/stores/tenant';
import { DEFAULT_TENANT_ID, isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createMessageChannel,
  getMessageChannelDetail,
  testMessageChannel,
  updateMessageChannel,
  type EmailAuthMode,
  type MessageBinaryFlag,
  type MessageChannelCreateRequest,
  type MessageChannelDetailVO,
  type MessageChannelPublicConfig,
  type MessageChannelSecretConfig,
  type MessageChannelTestRequest,
  type MessageChannelTestResultVO,
  type MessageChannelType,
  type MessageChannelUpdateRequest,
} from '../api/message';
import {
  CHANNEL_TYPE_OPTIONS,
  EMAIL_AUTH_MODE_OPTIONS,
  MESSAGE_CODE_PATTERN,
  SMS_SUPPLIER_OPTIONS,
  formatDurationMs,
  isRobotChannelType,
  supportsPlatformShared,
} from '../messageHelper';

/**
 * 消息渠道新建、编辑与连通性测试抽屉（680px）：
 * 按五类通道动态切换公开配置与敏感凭据字段，编辑态凭据零明文回显且支持留空不变/显式清除，
 * 并内置未保存直测与编辑态合并库内凭据的「测试连通性 / 试发」诊断面板。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageChannelFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标渠道主键。 */
  channelId?: string;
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
const loadedDetail = ref<MessageChannelDetailVO | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface ChannelFormState {
  channelName: string;
  channelCode: string;
  channelType: MessageChannelType;
  providerCode: string;
  isDefault: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark: string;
  // 群机器人公开与敏感配置
  permitsPerMinute: number | undefined;
  burstPermitsPerSecond: number | undefined;
  connectTimeoutMs: number | undefined;
  readTimeoutMs: number | undefined;
  webhookUrl: string;
  webhookSecret: string;
  clearWebhookSecret: boolean;
  // 云短信公开与敏感配置
  supplier: string;
  accessKeyId: string;
  accessKeySecret: string;
  clearAccessKeySecret: boolean;
  signName: string;
  signId: string;
  extCode: string;
  appId: string;
  region: string;
  endpoint: string;
  defaultTemplateId: string;
  statusCallback: string;
  dailyQuota: number;
  // 邮件公开与敏感配置
  host: string;
  port: number;
  username: string;
  authMode: EmailAuthMode;
  protocol: string;
  ssl: boolean;
  starttls: boolean;
  sslTrust: string;
  defaultFrom: string;
  defaultFromName: string;
  archiveBcc: string;
  password: string;
  clearPassword: boolean;
  accessToken: string;
  clearAccessToken: boolean;
}

const form = reactive<ChannelFormState>({
  channelName: '',
  channelCode: '',
  channelType: 'WECOM',
  providerCode: '',
  isDefault: 0,
  platformShared: 0,
  status: 0,
  remark: '',
  permitsPerMinute: 20,
  burstPermitsPerSecond: undefined,
  connectTimeoutMs: undefined,
  readTimeoutMs: undefined,
  webhookUrl: '',
  webhookSecret: '',
  clearWebhookSecret: false,
  supplier: 'ALIYUN',
  accessKeyId: '',
  accessKeySecret: '',
  clearAccessKeySecret: false,
  signName: '',
  signId: '',
  extCode: '',
  appId: '',
  region: '',
  endpoint: '',
  defaultTemplateId: '',
  statusCallback: '',
  dailyQuota: 0,
  host: '',
  port: 465,
  username: '',
  authMode: 'AUTO',
  protocol: 'smtp',
  ssl: true,
  starttls: false,
  sslTrust: '',
  defaultFrom: '',
  defaultFromName: '',
  archiveBcc: '',
  password: '',
  clearPassword: false,
  accessToken: '',
  clearAccessToken: false,
});

const testState = reactive({
  testReceiver: '',
  providerTemplateId: '',
  variablesText: '',
  testSubject: '',
  testContent: '',
});
const testing = ref<boolean>(false);
const testError = ref<string>('');
const testResult = ref<MessageChannelTestResultVO | null>(null);

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const isRobot = computed<boolean>(() => isRobotChannelType(form.channelType));
const isPlatformTenant = computed<boolean>(() => tenantStore.activeTenantId === DEFAULT_TENANT_ID);
const showPlatformSharedSwitch = computed<boolean>(
  () => isPlatformTenant.value && supportsPlatformShared(form.channelType),
);
const drawerTitle = computed<string>(() =>
  isEditMode.value ? '编辑消息渠道' : '新建消息渠道',
);
const secretStatus = computed(() => loadedDetail.value?.secretStatus);

const formRules = computed<FormRules<ChannelFormState>>(() => ({
  channelName: [
    { required: true, message: '请输入渠道名称', trigger: 'blur' },
    { max: 120, message: '渠道名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  channelCode: isEditMode.value
    ? []
    : [
        { required: true, message: '请输入渠道编码', trigger: 'blur' },
        {
          pattern: MESSAGE_CODE_PATTERN,
          message: '仅允许小写字母、数字、下划线或短横线，且以字母或数字开头',
          trigger: 'blur',
        },
      ],
  channelType: [{ required: true, message: '请选择通道类型', trigger: 'change' }],
  webhookUrl:
    isRobot.value && !isEditMode.value
      ? [{ required: true, message: '请输入群机器人 Webhook 地址', trigger: 'blur' }]
      : [],
  supplier:
    form.channelType === 'SMS'
      ? [{ required: true, message: '请选择云短信厂商', trigger: 'change' }]
      : [],
  accessKeySecret:
    form.channelType === 'SMS' && !isEditMode.value && form.supplier !== 'CUSTOM'
      ? [{ required: true, message: '请输入 AccessKeySecret', trigger: 'blur' }]
      : [],
  host:
    form.channelType === 'EMAIL'
      ? [{ required: true, message: '请输入 SMTP 服务器主机', trigger: 'blur' }]
      : [],
  port:
    form.channelType === 'EMAIL'
      ? [
          { required: true, message: '请输入 SMTP 端口', trigger: 'blur' },
          { type: 'number', min: 1, max: 65535, message: '端口须在 1 ~ 65535 之间', trigger: 'blur' },
        ]
      : [],
  password:
    form.channelType === 'EMAIL' && !isEditMode.value && form.authMode === 'PASSWORD'
      ? [{ required: true, message: 'PASSWORD 认证模式下密码不能为空', trigger: 'blur' }]
      : [],
  accessToken:
    form.channelType === 'EMAIL' && !isEditMode.value && form.authMode === 'XOAUTH2'
      ? [{ required: true, message: 'XOAUTH2 认证模式下访问令牌不能为空', trigger: 'blur' }]
      : [],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
}));

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  form.channelName = '';
  form.channelCode = '';
  form.channelType = 'WECOM';
  form.providerCode = '';
  form.isDefault = 0;
  form.platformShared = 0;
  form.status = 0;
  form.remark = '';
  form.permitsPerMinute = 20;
  form.burstPermitsPerSecond = undefined;
  form.connectTimeoutMs = undefined;
  form.readTimeoutMs = undefined;
  form.webhookUrl = '';
  form.webhookSecret = '';
  form.clearWebhookSecret = false;
  form.supplier = 'ALIYUN';
  form.accessKeyId = '';
  form.accessKeySecret = '';
  form.clearAccessKeySecret = false;
  form.signName = '';
  form.signId = '';
  form.extCode = '';
  form.appId = '';
  form.region = '';
  form.endpoint = '';
  form.defaultTemplateId = '';
  form.statusCallback = '';
  form.dailyQuota = 0;
  form.host = '';
  form.port = 465;
  form.username = '';
  form.authMode = 'AUTO';
  form.protocol = 'smtp';
  form.ssl = true;
  form.starttls = false;
  form.sslTrust = '';
  form.defaultFrom = '';
  form.defaultFromName = '';
  form.archiveBcc = '';
  form.password = '';
  form.clearPassword = false;
  form.accessToken = '';
  form.clearAccessToken = false;

  testState.testReceiver = '';
  testState.providerTemplateId = '';
  testState.variablesText = '';
  testState.testSubject = '';
  testState.testContent = '';
  testError.value = '';
  testResult.value = null;

  formRef.value?.clearValidate();
}

function handleChannelTypeChange(nextType: MessageChannelType): void {
  if (!supportsPlatformShared(nextType)) {
    form.platformShared = 0;
  }
  if (nextType === 'FEISHU' && (!form.permitsPerMinute || form.permitsPerMinute === 20)) {
    form.permitsPerMinute = 100;
  } else if ((nextType === 'WECOM' || nextType === 'DINGTALK') && form.permitsPerMinute === 100) {
    form.permitsPerMinute = 20;
  }
  testResult.value = null;
  testError.value = '';
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: MessageChannelDetailVO): void {
  loadedDetail.value = detail;
  form.channelName = detail.channelName ?? '';
  form.channelCode = detail.channelCode ?? '';
  form.channelType = detail.channelType;
  form.providerCode = detail.providerCode ?? '';
  form.isDefault = detail.isDefault;
  form.platformShared = detail.platformShared;
  form.status = detail.status;
  form.remark = detail.remark ?? '';

  const pub = detail.publicConfig ?? {};
  form.permitsPerMinute = pub.permitsPerMinute ?? undefined;
  form.burstPermitsPerSecond = pub.burstPermitsPerSecond ?? undefined;
  form.connectTimeoutMs = pub.connectTimeoutMs ?? undefined;
  form.readTimeoutMs = pub.readTimeoutMs ?? undefined;

  form.supplier = (pub.supplier || 'ALIYUN').toUpperCase();
  form.accessKeyId = pub.accessKeyId ?? '';
  form.signName = pub.signName ?? '';
  form.signId = pub.signId ?? '';
  form.extCode = pub.extCode ?? '';
  form.appId = pub.appId ?? '';
  form.region = pub.region ?? '';
  form.endpoint = pub.endpoint ?? '';
  form.defaultTemplateId = pub.defaultTemplateId ?? '';
  form.statusCallback = pub.statusCallback ?? '';
  form.dailyQuota = pub.dailyQuota ?? 0;

  form.host = pub.host ?? '';
  form.port = pub.port ?? 465;
  form.username = pub.username ?? '';
  form.authMode = ((pub.authMode || 'AUTO').toUpperCase() as EmailAuthMode) || 'AUTO';
  form.protocol = pub.protocol ?? 'smtp';
  form.ssl = pub.ssl !== false;
  form.starttls = Boolean(pub.starttls);
  form.sslTrust = pub.sslTrust ?? '';
  form.defaultFrom = pub.defaultFrom ?? '';
  form.defaultFromName = pub.defaultFromName ?? '';
  form.archiveBcc = pub.archiveBcc ?? '';

  // 编辑态敏感字段绝对保持为空，不回显密文或明文
  form.webhookUrl = '';
  form.webhookSecret = '';
  form.accessKeySecret = '';
  form.password = '';
  form.accessToken = '';
  form.clearWebhookSecret = false;
  form.clearAccessKeySecret = false;
  form.clearPassword = false;
  form.clearAccessToken = false;
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.channelId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getMessageChannelDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载消息渠道详情失败，请关闭重试',
  });
}

function trimOrUndefined(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function buildPublicConfig(): MessageChannelPublicConfig {
  if (isRobot.value) {
    return {
      permitsPerMinute: form.permitsPerMinute ?? null,
      burstPermitsPerSecond: form.burstPermitsPerSecond ?? null,
      connectTimeoutMs: form.connectTimeoutMs ?? null,
      readTimeoutMs: form.readTimeoutMs ?? null,
    };
  }
  if (form.channelType === 'SMS') {
    return {
      supplier: form.supplier.trim(),
      providerCode: trimOrUndefined(form.providerCode) ?? null,
      accessKeyId: trimOrUndefined(form.accessKeyId) ?? null,
      signName: trimOrUndefined(form.signName) ?? null,
      signId: trimOrUndefined(form.signId) ?? null,
      extCode: trimOrUndefined(form.extCode) ?? null,
      appId: trimOrUndefined(form.appId) ?? null,
      region: trimOrUndefined(form.region) ?? null,
      endpoint: trimOrUndefined(form.endpoint) ?? null,
      defaultTemplateId: trimOrUndefined(form.defaultTemplateId) ?? null,
      statusCallback: trimOrUndefined(form.statusCallback) ?? null,
      dailyQuota: Number.isFinite(form.dailyQuota) ? Math.max(0, Math.trunc(form.dailyQuota)) : 0,
    };
  }
  return {
    host: form.host.trim(),
    port: Number.isFinite(form.port) ? Math.trunc(form.port) : 465,
    username: trimOrUndefined(form.username) ?? null,
    authMode: form.authMode,
    protocol: trimOrUndefined(form.protocol) ?? 'smtp',
    ssl: form.ssl,
    starttls: form.starttls,
    sslTrust: trimOrUndefined(form.sslTrust) ?? null,
    defaultFrom: trimOrUndefined(form.defaultFrom) ?? null,
    defaultFromName: trimOrUndefined(form.defaultFromName) ?? null,
    archiveBcc: trimOrUndefined(form.archiveBcc) ?? null,
  };
}

function buildSecretConfig(): MessageChannelSecretConfig {
  if (isRobot.value) {
    return {
      webhookUrl: trimOrUndefined(form.webhookUrl) ?? null,
      webhookSecret:
        form.channelType === 'WECOM' ? null : (trimOrUndefined(form.webhookSecret) ?? null),
    };
  }
  if (form.channelType === 'SMS') {
    return {
      accessKeySecret: trimOrUndefined(form.accessKeySecret) ?? null,
    };
  }
  return {
    password: trimOrUndefined(form.password) ?? null,
    accessToken: trimOrUndefined(form.accessToken) ?? null,
  };
}

function parseTestVariables(raw: string): Record<string, string> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON 参数必须为扁平对象格式，如 {"code":"123456"}');
    }
    const map: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      map[key] = val === null || val === undefined ? '' : String(val);
    }
    return map;
  }
  const map: Record<string, string> = {};
  for (const line of trimmed.split(/\r?\n/)) {
    const lineTrimmed = line.trim();
    if (!lineTrimmed) {
      continue;
    }
    const sepIndex = lineTrimmed.indexOf('=');
    if (sepIndex <= 0) {
      throw new Error(`变量行格式不合法（请使用 key=value）：${lineTrimmed}`);
    }
    const key = lineTrimmed.slice(0, sepIndex).trim();
    const val = lineTrimmed.slice(sepIndex + 1).trim();
    if (key) {
      map[key] = val;
    }
  }
  return Object.keys(map).length > 0 ? map : undefined;
}

async function handleTestConnection(): Promise<void> {
  if (testing.value || detailLoading.value) {
    return;
  }
  testError.value = '';
  testResult.value = null;

  let variables: Record<string, string> | undefined;
  if (form.channelType === 'SMS') {
    try {
      variables = parseTestVariables(testState.variablesText);
    } catch (error) {
      testError.value = error instanceof Error ? error.message : '测试模板参数格式不合法';
      return;
    }
    if (!testState.testReceiver.trim()) {
      testError.value = '短信试发必须填写测试手机号码';
      return;
    }
    const tplId = testState.providerTemplateId.trim() || form.defaultTemplateId.trim();
    if (!tplId) {
      testError.value = '短信试发请填写厂商模板 ID 或上方渠道默认模板 ID';
      return;
    }
  }

  const payload: MessageChannelTestRequest = {
    channelId: isEditMode.value ? (props.channelId?.trim() ?? null) : null,
    channelType: form.channelType,
    providerCode: trimOrUndefined(form.providerCode) ?? null,
    publicConfig: buildPublicConfig(),
    secretConfig: buildSecretConfig(),
    testReceiver: trimOrUndefined(testState.testReceiver) ?? null,
    providerTemplateId: trimOrUndefined(testState.providerTemplateId) ?? null,
    variables,
    testSubject: trimOrUndefined(testState.testSubject) ?? null,
    testContent: trimOrUndefined(testState.testContent) ?? null,
  };

  testing.value = true;
  try {
    testResult.value = await testMessageChannel(payload);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      testError.value = resolveContextualErrorMessage(error, '通道连通性测试失败，请核对配置后重试');
    } else {
      testError.value = resolveContextualErrorMessage(error, '通道连通性测试未通过');
    }
  } finally {
    testing.value = false;
  }
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const platformSharedValue: MessageBinaryFlag = showPlatformSharedSwitch.value
    ? form.platformShared
    : 0;
  const publicConfig = buildPublicConfig();
  const secretConfig = buildSecretConfig();

  try {
    if (!isEditMode.value) {
      const createPayload: MessageChannelCreateRequest = {
        channelName: form.channelName.trim(),
        channelCode: form.channelCode.trim(),
        channelType: form.channelType,
        providerCode: trimOrUndefined(form.providerCode) ?? null,
        publicConfig,
        secretConfig,
        isDefault: form.isDefault,
        platformShared: platformSharedValue,
        status: form.status,
        remark: trimOrUndefined(form.remark) ?? null,
      };
      await createMessageChannel(createPayload);
      ElMessage.success('已创建消息渠道');
      emit('saved');
      return true;
    }

    const targetId = props.channelId?.trim();
    if (!targetId) {
      return false;
    }
    const updatePayload: MessageChannelUpdateRequest = {
      channelName: form.channelName.trim(),
      providerCode: trimOrUndefined(form.providerCode) ?? null,
      publicConfig,
      secretConfig,
      clearWebhookSecret: form.clearWebhookSecret,
      clearAccessKeySecret: form.clearAccessKeySecret,
      clearPassword: form.clearPassword,
      clearAccessToken: form.clearAccessToken,
      isDefault: form.isDefault,
      platformShared: platformSharedValue,
      remark: trimOrUndefined(form.remark) ?? null,
      version: loadedDetail.value?.version,
    };
    await updateMessageChannel(targetId, updatePayload);
    ElMessage.success('已保存消息渠道配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存消息渠道失败，请检查输入' : '创建消息渠道失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.channelId] as const,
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
    size="680px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="message-channel-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="message-channel-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <div v-else class="flex flex-col gap-4">
        <div
          v-if="isEditMode && loadedDetail"
          data-testid="message-channel-readonly-meta"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
        >
          <span class="inline-flex items-center gap-1.5">
            <span>渠道编码（不可变）：</span>
            <code class="font-mono-data text-ink">{{ loadedDetail.channelCode }}</code>
          </span>
          <span class="inline-flex items-center gap-2">
            <span>通道类型：</span>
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
          label-width="126px"
        >
          <el-form-item label="渠道名称" prop="channelName">
            <el-input
              v-model="form.channelName"
              data-testid="message-channel-name-input"
              maxlength="120"
              clearable
              placeholder="例如：运维告警企微群"
            />
          </el-form-item>

          <el-form-item label="渠道编码" prop="channelCode">
            <el-input
              v-model="form.channelCode"
              data-testid="message-channel-code-input"
              :disabled="isEditMode"
              maxlength="64"
              clearable
              class="font-mono-data"
              placeholder="小写字母/数字开头，如 ops_wecom_alert"
            />
          </el-form-item>

          <el-form-item label="通道类型" prop="channelType">
            <el-select
              v-model="form.channelType"
              data-testid="message-channel-type-select"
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

          <template v-if="isRobot">
            <el-form-item label="Webhook 地址" prop="webhookUrl">
              <div class="flex w-full flex-col gap-1">
                <el-input
                  v-model="form.webhookUrl"
                  data-testid="message-channel-webhook-url-input"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="
                    isEditMode && secretStatus?.webhookUrlConfigured
                      ? `已配置（${secretStatus.webhookUrlMasked || '已加密存储'}），留空保持不变`
                      : '请输入官方 https:// Webhook 完整地址'
                  "
                />
                <span
                  v-if="isEditMode && secretStatus?.webhookUrlConfigured"
                  class="text-xs text-ink-secondary"
                >
                  当前已存脱敏摘要：<code class="font-mono-data">{{ secretStatus.webhookUrlMasked }}</code>
                </span>
              </div>
            </el-form-item>

            <el-form-item v-if="form.channelType !== 'WECOM'" label="加签密钥" prop="webhookSecret">
              <div class="flex w-full flex-col gap-1.5">
                <el-input
                  v-model="form.webhookSecret"
                  data-testid="message-channel-webhook-secret-input"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :disabled="form.clearWebhookSecret"
                  :placeholder="
                    isEditMode && secretStatus?.webhookSecretConfigured
                      ? '已配置（留空保持不变）'
                      : '可选，如钉钉 SEC 开头密钥或飞书签名密钥'
                  "
                />
                <el-checkbox
                  v-if="isEditMode && secretStatus?.webhookSecretConfigured"
                  v-model="form.clearWebhookSecret"
                >
                  清除已有加签密钥
                </el-checkbox>
              </div>
            </el-form-item>

            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="每分钟限流" prop="permitsPerMinute">
                <el-input-number
                  v-model="form.permitsPerMinute"
                  :min="1"
                  :max="10000"
                  controls-position="right"
                  class="w-full"
                  placeholder="企微/钉钉建议 20"
                />
              </el-form-item>

              <el-form-item label="每秒突发令牌" prop="burstPermitsPerSecond">
                <el-input-number
                  v-model="form.burstPermitsPerSecond"
                  :min="1"
                  :max="1000"
                  controls-position="right"
                  class="w-full"
                  placeholder="可选"
                />
              </el-form-item>

              <el-form-item label="连接超时(ms)" prop="connectTimeoutMs">
                <el-input-number
                  v-model="form.connectTimeoutMs"
                  :min="500"
                  :max="60000"
                  :step="500"
                  controls-position="right"
                  class="w-full"
                  placeholder="可选"
                />
              </el-form-item>

              <el-form-item label="读取超时(ms)" prop="readTimeoutMs">
                <el-input-number
                  v-model="form.readTimeoutMs"
                  :min="500"
                  :max="60000"
                  :step="500"
                  controls-position="right"
                  class="w-full"
                  placeholder="可选"
                />
              </el-form-item>
            </div>
          </template>

          <template v-else-if="form.channelType === 'SMS'">
            <el-form-item label="短信云厂商" prop="supplier">
              <el-select
                v-model="form.supplier"
                data-testid="message-channel-sms-supplier-select"
                class="w-full"
                filterable
              >
                <el-option
                  v-for="item in SMS_SUPPLIER_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="AccessKeyId" prop="accessKeyId">
                <el-input
                  v-model="form.accessKeyId"
                  clearable
                  class="font-mono-data"
                  placeholder="云厂商 AccessKeyId"
                />
              </el-form-item>

              <el-form-item label="短信签名" prop="signName">
                <el-input
                  v-model="form.signName"
                  clearable
                  placeholder="例如：阿腾科技"
                />
              </el-form-item>
            </div>

            <el-form-item label="AccessKeySecret" prop="accessKeySecret">
              <div class="flex w-full flex-col gap-1.5">
                <el-input
                  v-model="form.accessKeySecret"
                  data-testid="message-channel-sms-secret-input"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :disabled="form.clearAccessKeySecret"
                  :placeholder="
                    isEditMode && secretStatus?.accessKeySecretConfigured
                      ? '已配置（留空保持不变）'
                      : '请输入云厂商 AccessKeySecret'
                  "
                />
                <el-checkbox
                  v-if="isEditMode && secretStatus?.accessKeySecretConfigured"
                  v-model="form.clearAccessKeySecret"
                >
                  清除已有 AccessKeySecret
                </el-checkbox>
              </div>
            </el-form-item>

            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="默认厂商模板ID" prop="defaultTemplateId">
                <el-input
                  v-model="form.defaultTemplateId"
                  clearable
                  class="font-mono-data"
                  placeholder="如 SMS_123456789"
                />
              </el-form-item>

              <el-form-item label="每日发送上限" prop="dailyQuota">
                <el-input-number
                  v-model="form.dailyQuota"
                  :min="0"
                  :max="10000000"
                  controls-position="right"
                  class="w-full"
                  placeholder="0 表示继承全局默认"
                />
              </el-form-item>

              <el-form-item label="应用 AppId" prop="appId">
                <el-input v-model="form.appId" clearable placeholder="腾讯云等厂商必填" />
              </el-form-item>

              <el-form-item label="地域 Region" prop="region">
                <el-input v-model="form.region" clearable placeholder="可选，如 cn-hangzhou" />
              </el-form-item>
            </div>

            <el-form-item label="自定义 Endpoint" prop="endpoint">
              <el-input v-model="form.endpoint" clearable placeholder="可选，专有云/网关接入点" />
            </el-form-item>
          </template>

          <template v-else>
            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="SMTP 主机" prop="host">
                <el-input
                  v-model="form.host"
                  data-testid="message-channel-email-host-input"
                  clearable
                  class="font-mono-data"
                  placeholder="例如：smtp.exmail.qq.com"
                />
              </el-form-item>

              <el-form-item label="SMTP 端口" prop="port">
                <el-input-number
                  v-model="form.port"
                  data-testid="message-channel-email-port-input"
                  :min="1"
                  :max="65535"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>

              <el-form-item label="认证模式" prop="authMode">
                <el-select v-model="form.authMode" class="w-full">
                  <el-option
                    v-for="item in EMAIL_AUTH_MODE_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="认证用户名" prop="username">
                <el-input v-model="form.username" clearable placeholder="通常为发件邮箱账号" />
              </el-form-item>
            </div>

            <el-form-item
              v-if="form.authMode === 'AUTO' || form.authMode === 'PASSWORD'"
              label="SMTP 口令/授权码"
              prop="password"
            >
              <div class="flex w-full flex-col gap-1.5">
                <el-input
                  v-model="form.password"
                  data-testid="message-channel-email-password-input"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :disabled="form.clearPassword"
                  :placeholder="
                    isEditMode && secretStatus?.passwordConfigured
                      ? '已配置（留空保持不变）'
                      : '请输入 SMTP 密码或授权码'
                  "
                />
                <el-checkbox
                  v-if="isEditMode && secretStatus?.passwordConfigured"
                  v-model="form.clearPassword"
                >
                  清除已有 SMTP 口令
                </el-checkbox>
              </div>
            </el-form-item>

            <el-form-item
              v-if="form.authMode === 'AUTO' || form.authMode === 'XOAUTH2'"
              label="XOAUTH2 令牌"
              prop="accessToken"
            >
              <div class="flex w-full flex-col gap-1.5">
                <el-input
                  v-model="form.accessToken"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :disabled="form.clearAccessToken"
                  :placeholder="
                    isEditMode && secretStatus?.accessTokenConfigured
                      ? '已配置（留空保持不变）'
                      : '可选，OAuth2 访问令牌'
                  "
                />
                <el-checkbox
                  v-if="isEditMode && secretStatus?.accessTokenConfigured"
                  v-model="form.clearAccessToken"
                >
                  清除已有 XOAUTH2 令牌
                </el-checkbox>
              </div>
            </el-form-item>

            <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <el-form-item label="默认发件邮箱" prop="defaultFrom">
                <el-input
                  v-model="form.defaultFrom"
                  clearable
                  placeholder="noreply@example.com"
                />
              </el-form-item>

              <el-form-item label="发件人昵称" prop="defaultFromName">
                <el-input v-model="form.defaultFromName" clearable placeholder="系统通知中心" />
              </el-form-item>

              <el-form-item label="启用 SSL" prop="ssl">
                <el-switch v-model="form.ssl" aria-label="启用 SMTP SSL 加密" />
              </el-form-item>

              <el-form-item label="启用 STARTTLS" prop="starttls">
                <el-switch v-model="form.starttls" aria-label="启用 SMTP STARTTLS" />
              </el-form-item>
            </div>
          </template>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="设为默认渠道" prop="isDefault">
              <el-switch
                v-model="form.isDefault"
                :active-value="1"
                :inactive-value="0"
                aria-label="设为同通道默认渠道"
              />
            </el-form-item>

            <el-form-item
              v-if="showPlatformSharedSwitch"
              label="平台共享兜底"
              prop="platformShared"
            >
              <el-switch
                v-model="form.platformShared"
                data-testid="message-channel-platform-shared-switch"
                :active-value="1"
                :inactive-value="0"
                aria-label="允许作为平台共享兜底渠道"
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
                aria-label="初始启用状态"
              />
            </el-form-item>
          </div>

          <el-form-item label="备注说明" prop="remark">
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="2"
              maxlength="500"
              show-word-limit
              placeholder="可选，记录渠道负责人或使用范围"
            />
          </el-form-item>
        </el-form>

        <section
          aria-label="渠道连通性测试面板"
          class="rounded-[var(--solid-radius-lg)] border border-border bg-surface-subtle p-3.5"
        >
          <div class="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 class="m-0 text-sm font-semibold text-ink">测试连通性 / 试发</h3>
              <p class="m-0 mt-0.5 text-xs text-ink-secondary">
                {{
                  isEditMode
                    ? '未重新输入密钥时，服务端会自动合并库内已加密凭据执行试发并写入测试台账'
                    : '无需提前保存，直接使用当前表单配置发起实时探针或试发测试'
                }}
              </p>
            </div>
            <el-button
              data-testid="message-channel-test-btn"
              type="primary"
              plain
              size="small"
              :icon="Connection"
              :loading="testing"
              @click="handleTestConnection"
            >
              测试连通性
            </el-button>
          </div>

          <div class="flex flex-col gap-2.5">
            <div v-if="form.channelType === 'SMS'" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <el-input
                v-model="testState.testReceiver"
                clearable
                placeholder="测试手机号（必填）"
                aria-label="短信测试手机号"
              />
              <el-input
                v-model="testState.providerTemplateId"
                clearable
                class="font-mono-data"
                placeholder="厂商模板 ID（留空用渠道默认模板）"
                aria-label="测试短信厂商模板 ID"
              />
              <el-input
                v-model="testState.variablesText"
                type="textarea"
                :rows="2"
                class="sm:col-span-2"
                placeholder="可选模板参数（每行 key=value 或 JSON，如 code=123456）"
                aria-label="短信测试模板参数"
              />
            </div>

            <div v-else-if="form.channelType === 'EMAIL'" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <el-input
                v-model="testState.testReceiver"
                clearable
                placeholder="可选测试收件邮箱（留空仅测 SMTP 握手）"
                aria-label="测试收件邮箱"
              />
              <el-input
                v-model="testState.testSubject"
                clearable
                placeholder="可选测试邮件主题"
                aria-label="测试邮件主题"
              />
              <el-input
                v-model="testState.testContent"
                type="textarea"
                :rows="2"
                class="sm:col-span-2"
                placeholder="可选测试邮件正文"
                aria-label="测试邮件正文"
              />
            </div>

            <div v-else class="flex flex-col gap-1.5">
              <el-input
                v-model="testState.testContent"
                type="textarea"
                :rows="2"
                placeholder="可选测试文本消息（留空发送默认连通性测试文案；测试模式已禁用 @all）"
                aria-label="群机器人测试消息内容"
              />
            </div>

            <el-alert
              v-if="testError"
              type="error"
              :closable="false"
              show-icon
              :title="testError"
            />

            <div
              v-if="testResult"
              data-testid="message-channel-test-result"
              aria-live="polite"
              class="flex flex-col gap-1.5 rounded-[var(--solid-radius-md)] border border-border bg-surface px-3 py-2 text-xs"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <el-tag :type="testResult.success ? 'success' : 'danger'" size="small" effect="light">
                    {{ testResult.success ? '连通性测试通过' : '测试未通过' }}
                  </el-tag>
                  <span class="tabular-nums text-ink-secondary">
                    耗时 {{ formatDurationMs(testResult.durationMs) }}
                  </span>
                </div>
                <span class="font-mono-data text-ink-secondary">
                  台账 ID: {{ testResult.logId }}
                </span>
              </div>
              <div v-if="testResult.errorMessage" class="text-ink-regular">
                {{ testResult.errorMessage }}
              </div>
              <div v-if="testResult.providerMsgId" class="font-mono-data text-ink-secondary">
                回执 ID: {{ testResult.providerMsgId }}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="message-channel-form-submit"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存修改' : '创建渠道' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
