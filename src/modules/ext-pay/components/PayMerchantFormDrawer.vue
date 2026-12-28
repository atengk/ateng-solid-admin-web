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
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createPayMerchant,
  getPayMerchantDetail,
  updatePayMerchant,
  type PayChannelType,
  type PayMerchantCreateRequest,
  type PayMerchantDetailVO,
  type PayMerchantPublicConfig,
  type PayMerchantSecretConfig,
  type PayMerchantUpdateRequest,
  type PaySecretFieldName,
  type PayWechatVerifyMode,
} from '../api/pay';
import {
  ALIPAY_PROD_GATEWAY_URL,
  ALIPAY_SANDBOX_GATEWAY_URL,
  APP_PAY_APP_ID_PATTERN,
  MERCHANT_CODE_PATTERN,
  PAY_CHANNEL_OPTIONS,
  copyTextToClipboard,
  countUtf8Bytes,
  resolvePayChannelMeta,
} from '../payHelper';

/**
 * 支付商户新建与编辑只写/掩码抽屉（680px）：
 * 严格按租户隔离（无跨租户全局共享选项），创建态锁定渠道类型与商户编码，
 * 编辑态所有敏感凭据置空并展示已配置徽标/掩码与可选清除复选，
 * 微信/支付宝验签与证书模式切换时明确提示将清理废弃模式的旧密文。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayMerchantFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标商户主键。 */
  merchantId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loadedDetail = ref<PayMerchantDetailVO | null>(null);
const initialWechatVerifyMode = ref<PayWechatVerifyMode | null>(null);
const initialAlipayCertMode = ref<boolean | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface MerchantFormState {
  merchantName: string;
  merchantCode: string;
  channelType: PayChannelType;
  isDefault: boolean;
  enabled: boolean;
  remark: string;
  notifyBaseUrl: string;
  // 微信公开配置
  wechatAppId: string;
  wechatAppPayAppId: string;
  mchId: string;
  merchantSerialNumber: string;
  verifyMode: PayWechatVerifyMode;
  wechatPayPublicKeyId: string;
  // 微信敏感凭据
  privateKeyPem: string;
  apiV3Key: string;
  wechatPayPublicKey: string;
  // 支付宝公开配置
  alipayAppId: string;
  signType: string;
  certMode: boolean;
  serverUrl: string;
  returnUrl: string;
  // 支付宝敏感凭据
  privateKey: string;
  alipayPublicKey: string;
  appCertContent: string;
  alipayCertContent: string;
  alipayRootCertContent: string;
  // MOCK 公开与敏感配置
  defaultExpireMinutes: number | undefined;
  mockSecret: string;
}

const form = reactive<MerchantFormState>({
  merchantName: '',
  merchantCode: '',
  channelType: 'WECHAT_PAY',
  isDefault: false,
  enabled: true,
  remark: '',
  notifyBaseUrl: '',
  wechatAppId: '',
  wechatAppPayAppId: '',
  mchId: '',
  merchantSerialNumber: '',
  verifyMode: 'PUBLIC_KEY',
  wechatPayPublicKeyId: '',
  privateKeyPem: '',
  apiV3Key: '',
  wechatPayPublicKey: '',
  alipayAppId: '',
  signType: 'RSA2',
  certMode: false,
  serverUrl: ALIPAY_PROD_GATEWAY_URL,
  returnUrl: '',
  privateKey: '',
  alipayPublicKey: '',
  appCertContent: '',
  alipayCertContent: '',
  alipayRootCertContent: '',
  defaultExpireMinutes: 30,
  mockSecret: '',
});

const clearFlags = reactive<Record<PaySecretFieldName, boolean>>({
  privateKeyPem: false,
  apiV3Key: false,
  wechatPayPublicKey: false,
  privateKey: false,
  alipayPublicKey: false,
  appCertContent: false,
  alipayCertContent: false,
  alipayRootCertContent: false,
  mockSecret: false,
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const drawerTitle = computed<string>(() =>
  isEditMode.value ? '编辑支付商户配置' : '新增支付商户配置',
);
const secretStatus = computed(() => loadedDetail.value?.secretStatus);
const apiV3KeyBytes = computed<number>(() => countUtf8Bytes(form.apiV3Key));

const showWechatModeSwitchWarning = computed<boolean>(() => {
  if (!isEditMode.value || form.channelType !== 'WECHAT_PAY') {
    return false;
  }
  if (initialWechatVerifyMode.value && form.verifyMode !== initialWechatVerifyMode.value) {
    return true;
  }
  return (
    form.verifyMode === 'AUTO_CERT' && Boolean(secretStatus.value?.wechatPayPublicKeyConfigured)
  );
});

const showAlipayModeSwitchWarning = computed<boolean>(() => {
  if (!isEditMode.value || form.channelType !== 'ALIPAY') {
    return false;
  }
  if (initialAlipayCertMode.value !== null && form.certMode !== initialAlipayCertMode.value) {
    return true;
  }
  if (form.certMode && Boolean(secretStatus.value?.alipayPublicKeyConfigured)) {
    return true;
  }
  return (
    !form.certMode &&
    Boolean(
      secretStatus.value?.appCertConfigured ||
        secretStatus.value?.alipayCertConfigured ||
        secretStatus.value?.alipayRootCertConfigured,
    )
  );
});

function validateOptionalApiV3Key(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) {
    if (!isEditMode.value || clearFlags.apiV3Key || !secretStatus.value?.apiV3KeyConfigured) {
      callback(new Error('请输入 32 字节微信 APIv3 密钥'));
      return;
    }
    callback();
    return;
  }
  if (countUtf8Bytes(trimmed) !== 32) {
    callback(new Error('微信 APIv3 密钥长度必须严格为 32 字节'));
    return;
  }
  callback();
}

const formRules = computed<FormRules<MerchantFormState>>(() => ({
  merchantName: [
    { required: true, message: '请输入商户名称', trigger: 'blur' },
    { max: 120, message: '商户名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  merchantCode: isEditMode.value
    ? []
    : [
        { required: true, message: '请输入商户编码', trigger: 'blur' },
        {
          pattern: MERCHANT_CODE_PATTERN,
          message: '须以字母或数字开头，仅限字母、数字、点、下划线或连字符',
          trigger: 'blur',
        },
      ],
  channelType: [{ required: true, message: '请选择支付渠道类型', trigger: 'change' }],
  wechatAppId:
    form.channelType === 'WECHAT_PAY'
      ? [{ required: true, message: '请输入微信应用 AppId', trigger: 'blur' }]
      : [],
  wechatAppPayAppId:
    form.channelType === 'WECHAT_PAY'
      ? [
          { max: 64, message: 'App 支付附加 AppID 长度不能超过 64 个字符', trigger: 'blur' },
          {
            validator: (_rule, value: string, callback) => {
              const trimmed = value?.trim() ?? '';
              if (trimmed && !APP_PAY_APP_ID_PATTERN.test(trimmed)) {
                callback(
                  new Error('须以字母或数字开头，仅限字母、数字、点、下划线或连字符'),
                );
                return;
              }
              callback();
            },
            trigger: 'blur',
          },
        ]
      : [],
  mchId:
    form.channelType === 'WECHAT_PAY'
      ? [{ required: true, message: '请输入微信直连商户号 mchId', trigger: 'blur' }]
      : [],
  merchantSerialNumber:
    form.channelType === 'WECHAT_PAY'
      ? [{ required: true, message: '请输入商户 API 证书序列号', trigger: 'blur' }]
      : [],
  wechatPayPublicKeyId:
    form.channelType === 'WECHAT_PAY' && form.verifyMode === 'PUBLIC_KEY'
      ? [{ required: true, message: '请输入微信支付平台公钥 ID', trigger: 'blur' }]
      : [],
  privateKeyPem:
    form.channelType === 'WECHAT_PAY' &&
    (!isEditMode.value || clearFlags.privateKeyPem || !secretStatus.value?.privateKeyPemConfigured)
      ? [{ required: true, message: '请输入 PKCS#8 格式微信商户私钥 PEM', trigger: 'blur' }]
      : [],
  apiV3Key:
    form.channelType === 'WECHAT_PAY'
      ? [{ validator: validateOptionalApiV3Key, trigger: 'blur' }]
      : [],
  wechatPayPublicKey:
    form.channelType === 'WECHAT_PAY' &&
    form.verifyMode === 'PUBLIC_KEY' &&
    (!isEditMode.value ||
      clearFlags.wechatPayPublicKey ||
      !secretStatus.value?.wechatPayPublicKeyConfigured)
      ? [{ required: true, message: '请输入微信支付平台公钥 PEM', trigger: 'blur' }]
      : [],
  alipayAppId:
    form.channelType === 'ALIPAY'
      ? [{ required: true, message: '请输入支付宝应用 AppId', trigger: 'blur' }]
      : [],
  privateKey:
    form.channelType === 'ALIPAY' &&
    (!isEditMode.value || clearFlags.privateKey || !secretStatus.value?.privateKeyConfigured)
      ? [{ required: true, message: '请输入 PKCS#8 格式支付宝应用私钥', trigger: 'blur' }]
      : [],
  alipayPublicKey:
    form.channelType === 'ALIPAY' &&
    !form.certMode &&
    (!isEditMode.value ||
      clearFlags.alipayPublicKey ||
      !secretStatus.value?.alipayPublicKeyConfigured)
      ? [{ required: true, message: '请输入支付宝公钥内容', trigger: 'blur' }]
      : [],
  appCertContent:
    form.channelType === 'ALIPAY' &&
    form.certMode &&
    (!isEditMode.value || clearFlags.appCertContent || !secretStatus.value?.appCertConfigured)
      ? [{ required: true, message: '请粘贴应用公钥证书 PEM 内容', trigger: 'blur' }]
      : [],
  alipayCertContent:
    form.channelType === 'ALIPAY' &&
    form.certMode &&
    (!isEditMode.value || clearFlags.alipayCertContent || !secretStatus.value?.alipayCertConfigured)
      ? [{ required: true, message: '请粘贴支付宝公钥证书 PEM 内容', trigger: 'blur' }]
      : [],
  alipayRootCertContent:
    form.channelType === 'ALIPAY' &&
    form.certMode &&
    (!isEditMode.value ||
      clearFlags.alipayRootCertContent ||
      !secretStatus.value?.alipayRootCertConfigured)
      ? [{ required: true, message: '请粘贴支付宝根证书 PEM 内容', trigger: 'blur' }]
      : [],
  mockSecret:
    form.channelType === 'MOCK' && isEditMode.value && clearFlags.mockSecret
      ? [{ required: true, message: '清除原密钥后必须填写新的 MOCK 签名密钥', trigger: 'blur' }]
      : [],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
}));

function resetClearFlags(): void {
  const keys = Object.keys(clearFlags) as PaySecretFieldName[];
  for (const key of keys) {
    clearFlags[key] = false;
  }
}

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  initialWechatVerifyMode.value = null;
  initialAlipayCertMode.value = null;
  form.merchantName = '';
  form.merchantCode = '';
  form.channelType = 'WECHAT_PAY';
  form.isDefault = false;
  form.enabled = true;
  form.remark = '';
  form.notifyBaseUrl = '';
  form.wechatAppId = '';
  form.wechatAppPayAppId = '';
  form.mchId = '';
  form.merchantSerialNumber = '';
  form.verifyMode = 'PUBLIC_KEY';
  form.wechatPayPublicKeyId = '';
  form.privateKeyPem = '';
  form.apiV3Key = '';
  form.wechatPayPublicKey = '';
  form.alipayAppId = '';
  form.signType = 'RSA2';
  form.certMode = false;
  form.serverUrl = ALIPAY_PROD_GATEWAY_URL;
  form.returnUrl = '';
  form.privateKey = '';
  form.alipayPublicKey = '';
  form.appCertContent = '';
  form.alipayCertContent = '';
  form.alipayRootCertContent = '';
  form.defaultExpireMinutes = 30;
  form.mockSecret = '';
  resetClearFlags();
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: PayMerchantDetailVO): void {
  loadedDetail.value = detail;
  form.merchantName = detail.merchantName ?? '';
  form.merchantCode = detail.merchantCode ?? '';
  form.channelType = detail.channelType;
  form.isDefault = Boolean(detail.isDefault);
  form.enabled = Boolean(detail.enabled);
  form.remark = detail.remark ?? '';

  const pub = detail.publicConfig ?? {};
  form.notifyBaseUrl = pub.notifyBaseUrl ?? '';

  const wechatMode: PayWechatVerifyMode =
    pub.verifyMode === 'AUTO_CERT' ? 'AUTO_CERT' : 'PUBLIC_KEY';
  form.wechatAppId = pub.appId ?? detail.appId ?? '';
  form.wechatAppPayAppId = pub.appPayAppId ?? '';
  form.mchId = pub.mchId ?? detail.externalMchId ?? '';
  form.merchantSerialNumber = pub.merchantSerialNumber ?? '';
  form.verifyMode = wechatMode;
  form.wechatPayPublicKeyId = pub.wechatPayPublicKeyId ?? '';
  initialWechatVerifyMode.value = detail.channelType === 'WECHAT_PAY' ? wechatMode : null;

  const certMode = Boolean(pub.certMode);
  form.alipayAppId = pub.appId ?? detail.appId ?? '';
  form.signType = pub.signType ?? 'RSA2';
  form.certMode = certMode;
  form.serverUrl = pub.serverUrl ?? ALIPAY_PROD_GATEWAY_URL;
  form.returnUrl = pub.returnUrl ?? '';
  initialAlipayCertMode.value = detail.channelType === 'ALIPAY' ? certMode : null;

  form.defaultExpireMinutes = pub.defaultExpireMinutes ?? 30;

  // 编辑态所有敏感凭据严格保持为空，零明文回显
  form.privateKeyPem = '';
  form.apiV3Key = '';
  form.wechatPayPublicKey = '';
  form.privateKey = '';
  form.alipayPublicKey = '';
  form.appCertContent = '';
  form.alipayCertContent = '';
  form.alipayRootCertContent = '';
  form.mockSecret = '';
  resetClearFlags();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.merchantId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getPayMerchantDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载支付商户详情失败，请关闭后重试',
  });
}

function handleChannelTypeChange(): void {
  resetClearFlags();
  formRef.value?.clearValidate();
}

function handleModeChange(): void {
  formRef.value?.clearValidate();
}

function fillAlipayGateway(url: string): void {
  form.serverUrl = url;
}

async function handleCopyNotifyUrl(): Promise<void> {
  const notifyUrl = loadedDetail.value?.notifyUrl?.trim();
  if (!notifyUrl) {
    return;
  }
  const copied = await copyTextToClipboard(notifyUrl);
  if (copied) {
    ElMessage.success('已复制完整异步回调地址');
  } else {
    ElMessage.warning('剪贴板不可用，请手动选择复制回调地址');
  }
}

function trimOrNull(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function buildPublicConfig(): PayMerchantPublicConfig {
  const notifyBaseUrl = trimOrNull(form.notifyBaseUrl);
  if (form.channelType === 'WECHAT_PAY') {
    return {
      appId: trimOrNull(form.wechatAppId),
      appPayAppId: trimOrNull(form.wechatAppPayAppId),
      mchId: trimOrNull(form.mchId),
      merchantSerialNumber: trimOrNull(form.merchantSerialNumber),
      verifyMode: form.verifyMode,
      wechatPayPublicKeyId:
        form.verifyMode === 'PUBLIC_KEY' ? trimOrNull(form.wechatPayPublicKeyId) : null,
      notifyBaseUrl,
    };
  }
  if (form.channelType === 'ALIPAY') {
    return {
      appId: trimOrNull(form.alipayAppId),
      signType: trimOrNull(form.signType) ?? 'RSA2',
      certMode: form.certMode,
      serverUrl: trimOrNull(form.serverUrl) ?? ALIPAY_PROD_GATEWAY_URL,
      returnUrl: trimOrNull(form.returnUrl),
      notifyBaseUrl,
    };
  }
  return {
    defaultExpireMinutes: form.defaultExpireMinutes ?? null,
    notifyBaseUrl,
  };
}

function buildSecretConfig(): PayMerchantSecretConfig {
  if (form.channelType === 'WECHAT_PAY') {
    return {
      privateKeyPem: trimOrNull(form.privateKeyPem),
      apiV3Key: trimOrNull(form.apiV3Key),
      wechatPayPublicKey:
        form.verifyMode === 'PUBLIC_KEY' ? trimOrNull(form.wechatPayPublicKey) : null,
    };
  }
  if (form.channelType === 'ALIPAY') {
    return {
      privateKey: trimOrNull(form.privateKey),
      alipayPublicKey: !form.certMode ? trimOrNull(form.alipayPublicKey) : null,
      appCertContent: form.certMode ? trimOrNull(form.appCertContent) : null,
      alipayCertContent: form.certMode ? trimOrNull(form.alipayCertContent) : null,
      alipayRootCertContent: form.certMode ? trimOrNull(form.alipayRootCertContent) : null,
    };
  }
  return {
    mockSecret: trimOrNull(form.mockSecret),
  };
}

function buildClearSecretFields(): PaySecretFieldName[] {
  const candidates: Array<[PaySecretFieldName, boolean, string]> =
    form.channelType === 'WECHAT_PAY'
      ? [
          ['privateKeyPem', clearFlags.privateKeyPem, form.privateKeyPem],
          ['apiV3Key', clearFlags.apiV3Key, form.apiV3Key],
          ['wechatPayPublicKey', clearFlags.wechatPayPublicKey, form.wechatPayPublicKey],
        ]
      : form.channelType === 'ALIPAY'
        ? [
            ['privateKey', clearFlags.privateKey, form.privateKey],
            ['alipayPublicKey', clearFlags.alipayPublicKey, form.alipayPublicKey],
            ['appCertContent', clearFlags.appCertContent, form.appCertContent],
            ['alipayCertContent', clearFlags.alipayCertContent, form.alipayCertContent],
            ['alipayRootCertContent', clearFlags.alipayRootCertContent, form.alipayRootCertContent],
          ]
        : [['mockSecret', clearFlags.mockSecret, form.mockSecret]];

  return candidates
    .filter(([, cleared, rawValue]) => cleared && !rawValue.trim())
    .map(([field]) => field);
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const publicConfig = buildPublicConfig();
  const secretConfig = buildSecretConfig();

  try {
    if (!isEditMode.value) {
      const payload: PayMerchantCreateRequest = {
        merchantName: form.merchantName.trim(),
        merchantCode: form.merchantCode.trim(),
        channelType: form.channelType,
        publicConfig,
        secretConfig,
        isDefault: form.isDefault,
        enabled: form.enabled,
        remark: trimOrNull(form.remark),
      };
      await createPayMerchant(payload);
      ElMessage.success('已创建支付商户');
      emit('saved');
      return true;
    }

    const targetId = props.merchantId?.trim();
    if (!targetId) {
      return false;
    }
    const clearSecretFields = buildClearSecretFields();
    const payload: PayMerchantUpdateRequest = {
      merchantName: form.merchantName.trim(),
      publicConfig,
      secretConfig,
      clearSecretFields: clearSecretFields.length > 0 ? clearSecretFields : undefined,
      isDefault: form.isDefault,
      remark: trimOrNull(form.remark),
    };
    await updatePayMerchant(targetId, payload);
    ElMessage.success('已保存支付商户配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存支付商户配置失败，请检查输入' : '创建支付商户失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.merchantId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
  { immediate: true },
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
    <div data-testid="pay-merchant-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="pay-merchant-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <div v-else class="flex flex-col gap-4">
        <div
          v-if="isEditMode && loadedDetail"
          data-testid="pay-merchant-readonly-meta"
          class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs text-ink-secondary"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5">
              <span>商户编码（不可变）：</span>
              <code class="font-mono-data text-ink">{{ loadedDetail.merchantCode }}</code>
            </span>
            <span class="inline-flex items-center gap-2">
              <span>支付渠道：</span>
              <el-tag
                size="small"
                :type="resolvePayChannelMeta(loadedDetail.channelType).tagType"
                :effect="resolvePayChannelMeta(loadedDetail.channelType).effect"
              >
                {{ resolvePayChannelMeta(loadedDetail.channelType).label }}
              </el-tag>
            </span>
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-ink-muted">完整异步回调 URL（只读，请配置至渠道商户后台）：</span>
            <div class="flex items-center gap-2">
              <el-input :model-value="loadedDetail.notifyUrl" readonly size="small" class="font-mono-data" />
              <el-button
                native-type="button"
                size="small"
                plain
                :icon="CopyDocument"
                aria-label="复制完整异步回调 URL"
                @click="handleCopyNotifyUrl"
              >
                复制
              </el-button>
            </div>
          </div>
        </div>

        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :validate-on-rule-change="false"
          label-width="148px"
        >
          <el-form-item label="商户名称" prop="merchantName">
            <el-input
              v-model="form.merchantName"
              maxlength="120"
              clearable
              placeholder="例如：商城直连微信主商户"
            />
          </el-form-item>

          <el-form-item label="商户编码" prop="merchantCode">
            <el-input
              v-model="form.merchantCode"
              :disabled="isEditMode"
              maxlength="64"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="租户内唯一且创建后不可变，如 wechat_main"
            />
          </el-form-item>

          <el-form-item label="支付渠道类型" prop="channelType">
            <el-select
              v-model="form.channelType"
              :disabled="isEditMode"
              class="w-full"
              @change="handleChannelTypeChange"
            >
              <el-option
                v-for="item in PAY_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <!-- 微信支付直连双模配置 -->
          <template v-if="form.channelType === 'WECHAT_PAY'">
            <el-form-item label="应用 AppId" prop="wechatAppId">
              <el-input
                v-model="form.wechatAppId"
                class="font-mono-data"
                clearable
                placeholder="例如：wx1234567890abcdef"
              />
            </el-form-item>

            <el-form-item label="App 支付附加 AppID" prop="wechatAppPayAppId">
              <div class="flex w-full flex-col gap-1">
                <el-input
                  v-model="form.wechatAppPayAppId"
                  data-testid="pay-merchant-wechat-app-pay-appid-input"
                  maxlength="64"
                  class="font-mono-data"
                  clearable
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  placeholder="可选，原生移动应用 AppID（如 wx9876543210fedcba）"
                />
                <span class="text-xs text-ink-muted">
                  同一微信商户号同时支持小程序与原生 App 支付时填写；留空自动回退主 AppId。
                </span>
              </div>
            </el-form-item>

            <el-form-item label="直连商户号" prop="mchId">
              <el-input
                v-model="form.mchId"
                class="font-mono-data"
                clearable
                placeholder="微信商户平台 10 位 mchId"
              />
            </el-form-item>

            <el-form-item label="证书序列号" prop="merchantSerialNumber">
              <el-input
                v-model="form.merchantSerialNumber"
                class="font-mono-data"
                clearable
                placeholder="商户 API 证书序列号"
              />
            </el-form-item>

            <el-form-item label="验签模式" prop="verifyMode">
              <el-radio-group v-model="form.verifyMode" @change="handleModeChange">
                <el-radio-button value="PUBLIC_KEY">平台公钥模式（推荐）</el-radio-button>
                <el-radio-button value="AUTO_CERT">自动平台证书模式</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-alert
              v-if="showWechatModeSwitchWarning"
              data-testid="pay-merchant-mode-switch-tip"
              type="warning"
              :closable="false"
              show-icon
              class="mb-4"
              title="切换验签模式并保存后，服务端将自动清理废弃模式的旧密文（切至自动平台证书会清除原平台公钥）。"
            />

            <el-form-item
              v-if="form.verifyMode === 'PUBLIC_KEY'"
              label="平台公钥 ID"
              prop="wechatPayPublicKeyId"
            >
              <el-input
                v-model="form.wechatPayPublicKeyId"
                class="font-mono-data"
                clearable
                placeholder="如 PUB_KEY_ID_..."
              />
            </el-form-item>

            <el-form-item label="商户私钥 PEM" prop="privateKeyPem">
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.privateKeyPemConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.privateKeyPemMasked" class="font-mono-data">
                      {{ secretStatus.privateKeyPemMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.privateKeyPem">清除旧私钥</el-checkbox>
                </div>
                <el-input
                  v-model="form.privateKeyPem"
                  type="textarea"
                  :rows="3"
                  class="font-mono-data"
                  autocomplete="new-password"
                  placeholder="须为 PKCS#8 格式（-----BEGIN PRIVATE KEY-----），不支持 PKCS#1"
                />
              </div>
            </el-form-item>

            <el-form-item label="APIv3 密钥" prop="apiV3Key">
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.apiV3KeyConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.apiV3KeyMasked" class="font-mono-data">
                      {{ secretStatus.apiV3KeyMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.apiV3Key">清除旧密钥</el-checkbox>
                </div>
                <el-input
                  v-model="form.apiV3Key"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  placeholder="严格 32 字节 UTF-8 密钥"
                />
                <span v-if="form.apiV3Key" class="tabular-nums text-xs text-ink-muted">
                  当前字节长度：{{ apiV3KeyBytes }} / 32 字节
                </span>
              </div>
            </el-form-item>

            <el-form-item
              v-if="form.verifyMode === 'PUBLIC_KEY'"
              label="微信平台公钥"
              prop="wechatPayPublicKey"
            >
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.wechatPayPublicKeyConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.wechatPayPublicKeyMasked" class="font-mono-data">
                      {{ secretStatus.wechatPayPublicKeyMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.wechatPayPublicKey">清除旧公钥</el-checkbox>
                </div>
                <el-input
                  v-model="form.wechatPayPublicKey"
                  type="textarea"
                  :rows="3"
                  class="font-mono-data"
                  autocomplete="new-password"
                  placeholder="X.509 PEM 公钥（-----BEGIN PUBLIC KEY-----）"
                />
              </div>
            </el-form-item>
          </template>

          <!-- 支付宝直连双模配置 -->
          <template v-else-if="form.channelType === 'ALIPAY'">
            <el-form-item label="应用 AppId" prop="alipayAppId">
              <el-input
                v-model="form.alipayAppId"
                class="font-mono-data"
                clearable
                placeholder="支付宝开放平台应用 AppId"
              />
            </el-form-item>

            <el-form-item label="签名算法" prop="signType">
              <el-input v-model="form.signType" class="font-mono-data" clearable placeholder="RSA2" />
            </el-form-item>

            <el-form-item label="证书模式" prop="certMode">
              <el-radio-group v-model="form.certMode" @change="handleModeChange">
                <el-radio-button :value="false">普通公钥模式</el-radio-button>
                <el-radio-button :value="true">公钥证书模式</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-alert
              v-if="showAlipayModeSwitchWarning"
              data-testid="pay-merchant-mode-switch-tip"
              type="warning"
              :closable="false"
              show-icon
              class="mb-4"
              title="切换普通公钥与公钥证书模式并保存后，服务端将自动清理废弃模式的旧密文（旧普通公钥或旧三份证书）。"
            />

            <el-form-item label="网关地址" prop="serverUrl">
              <div class="flex w-full flex-col gap-1.5">
                <el-input
                  v-model="form.serverUrl"
                  class="font-mono-data"
                  clearable
                  placeholder="支付宝 OpenAPI 网关地址"
                />
                <div class="flex flex-wrap gap-2 text-xs">
                  <el-button
                    native-type="button"
                    size="small"
                    link
                    type="primary"
                    @click="fillAlipayGateway(ALIPAY_PROD_GATEWAY_URL)"
                  >
                    填入正式网关
                  </el-button>
                  <el-button
                    native-type="button"
                    size="small"
                    link
                    type="primary"
                    @click="fillAlipayGateway(ALIPAY_SANDBOX_GATEWAY_URL)"
                  >
                    填入官方沙箱网关
                  </el-button>
                </div>
              </div>
            </el-form-item>

            <el-form-item label="同步回跳地址" prop="returnUrl">
              <el-input
                v-model="form.returnUrl"
                class="font-mono-data"
                clearable
                placeholder="可选，PC 网页/H5 支付完成后回跳 URL"
              />
            </el-form-item>

            <el-form-item label="应用私钥" prop="privateKey">
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.privateKeyConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.privateKeyMasked" class="font-mono-data">
                      {{ secretStatus.privateKeyMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.privateKey">清除旧私钥</el-checkbox>
                </div>
                <el-input
                  v-model="form.privateKey"
                  type="textarea"
                  :rows="3"
                  class="font-mono-data"
                  autocomplete="new-password"
                  placeholder="须为 PKCS#8 RSA 应用私钥"
                />
              </div>
            </el-form-item>

            <el-form-item v-if="!form.certMode" label="支付宝公钥" prop="alipayPublicKey">
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.alipayPublicKeyConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.alipayPublicKeyMasked" class="font-mono-data">
                      {{ secretStatus.alipayPublicKeyMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.alipayPublicKey">清除旧公钥</el-checkbox>
                </div>
                <el-input
                  v-model="form.alipayPublicKey"
                  type="textarea"
                  :rows="3"
                  class="font-mono-data"
                  autocomplete="new-password"
                  placeholder="普通公钥模式下填写 X.509 支付宝公钥"
                />
              </div>
            </el-form-item>

            <template v-else>
              <el-form-item label="应用公钥证书" prop="appCertContent">
                <div class="flex w-full flex-col gap-1.5">
                  <div
                    v-if="isEditMode && secretStatus?.appCertConfigured"
                    class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                  >
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <el-checkbox v-model="clearFlags.appCertContent">清除旧证书</el-checkbox>
                  </div>
                  <el-input
                    v-model="form.appCertContent"
                    type="textarea"
                    :rows="3"
                    class="font-mono-data"
                    autocomplete="new-password"
                    placeholder="包含 BEGIN/END CERTIFICATE 的应用公钥证书 PEM"
                  />
                </div>
              </el-form-item>

              <el-form-item label="支付宝公钥证书" prop="alipayCertContent">
                <div class="flex w-full flex-col gap-1.5">
                  <div
                    v-if="isEditMode && secretStatus?.alipayCertConfigured"
                    class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                  >
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <el-checkbox v-model="clearFlags.alipayCertContent">清除旧证书</el-checkbox>
                  </div>
                  <el-input
                    v-model="form.alipayCertContent"
                    type="textarea"
                    :rows="3"
                    class="font-mono-data"
                    autocomplete="new-password"
                    placeholder="包含 BEGIN/END CERTIFICATE 的支付宝公钥证书 PEM"
                  />
                </div>
              </el-form-item>

              <el-form-item label="支付宝根证书" prop="alipayRootCertContent">
                <div class="flex w-full flex-col gap-1.5">
                  <div
                    v-if="isEditMode && secretStatus?.alipayRootCertConfigured"
                    class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                  >
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <el-checkbox v-model="clearFlags.alipayRootCertContent">清除旧证书</el-checkbox>
                  </div>
                  <el-input
                    v-model="form.alipayRootCertContent"
                    type="textarea"
                    :rows="3"
                    class="font-mono-data"
                    autocomplete="new-password"
                    placeholder="包含 BEGIN/END CERTIFICATE 的支付宝根证书 PEM"
                  />
                </div>
              </el-form-item>
            </template>
          </template>

          <!-- MOCK 模拟通道配置 -->
          <template v-else>
            <el-alert
              type="info"
              :closable="false"
              show-icon
              class="mb-4"
              :title="
                isEditMode
                  ? 'MOCK 通道用于离线联调与自动化验收；编辑态留空将保留原 HMAC 签名密钥。'
                  : 'MOCK 通道签名密钥留空时，服务端将自动生成 32 字节高熵随机 Base64URL 密钥。'
              "
            />

            <el-form-item label="默认有效期(分)" prop="defaultExpireMinutes">
              <el-input-number
                v-model="form.defaultExpireMinutes"
                :min="5"
                :max="1440"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>

            <el-form-item label="HMAC 签名密钥" prop="mockSecret">
              <div class="flex w-full flex-col gap-1.5">
                <div
                  v-if="isEditMode && secretStatus?.mockSecretConfigured"
                  class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <el-tag size="small" type="success" effect="plain">
                      已配置（留空保持原凭据不变）
                    </el-tag>
                    <code v-if="secretStatus.mockSecretMasked" class="font-mono-data">
                      {{ secretStatus.mockSecretMasked }}
                    </code>
                  </span>
                  <el-checkbox v-model="clearFlags.mockSecret">清除旧密钥并重置</el-checkbox>
                </div>
                <el-input
                  v-model="form.mockSecret"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="
                    isEditMode
                      ? '留空保持原密钥不变'
                      : '留空自动生成 32 字节高熵随机密钥'
                  "
                />
              </div>
            </el-form-item>
          </template>

          <el-form-item label="回调基址覆写" prop="notifyBaseUrl">
            <el-input
              v-model="form.notifyBaseUrl"
              class="font-mono-data"
              clearable
              placeholder="可选，留空回退服务端全局 public-notify-base-url"
            />
          </el-form-item>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="渠道默认商户" prop="isDefault">
              <el-switch
                v-model="form.isDefault"
                inline-prompt
                active-text="默认"
                inactive-text="常规"
              />
            </el-form-item>

            <el-form-item v-if="!isEditMode" label="初始状态" prop="enabled">
              <el-switch
                v-model="form.enabled"
                inline-prompt
                active-text="启用"
                inactive-text="停用"
              />
            </el-form-item>
          </div>

          <el-form-item label="备注" prop="remark">
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="2"
              maxlength="500"
              show-word-limit
              placeholder="可选商户用途或对账说明"
            />
          </el-form-item>
        </el-form>
      </div>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="pay-merchant-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存配置' : '创建商户' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
