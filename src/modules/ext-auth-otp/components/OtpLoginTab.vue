<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElIcon, ElInput, type FormInstance, type FormRules } from 'element-plus';
import { CircleCheck, Iphone, Key, Message } from '@element-plus/icons-vue';
import { AtengCaptcha } from '@atengk/element-plus';
import type {
  SolidGrantLoginPayload,
  SolidLoginNoticePayload,
  SolidSlotContext,
} from '@/extensions/types';
import { extractRetryAfterSeconds, sendOtpCode, type OtpChannel } from '../api';

/**
 * 短信/邮箱验证码登录平级页签组件：
 * 消费登录页宿主透传的只读租户与图形码上下文，闭环发码 60s 冷却、112005 同步续接、
 * 内联图形验证码流与无账密非枚举授权登录提交。
 *
 * @author Ateng
 * @since 2026-12-07
 */
defineOptions({ name: 'OtpLoginTab' });

const DEFAULT_COOLDOWN_SECONDS = 60;
const DEFAULT_CODE_LENGTH = 6;
const TENANT_CODE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const CHINA_MOBILE_PATTERN = /^1[3-9]\d{9}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_CODE_PATTERN = /^\d{4,8}$/;

const props = defineProps<{
  /**
   * 登录前扩展只读上下文（含 loginExtensionMetadata.auth-otp）
   */
  context?: SolidSlotContext;
  /**
   * 由 `login-tab` 插槽透传的当前页签键（sms 或 email）
   */
  slotKey?: string;
  /**
   * 显式指定验证码通道（缺省回退读取 slotKey）
   */
  channel?: OtpChannel;
  /**
   * 是否开启 SaaS 多租户模式
   */
  tenantEnabled?: boolean;
  /**
   * 宿主公共租户编码输入当前值
   */
  tenantCode?: string;
  /**
   * 是否开启登录图形验证码
   */
  captchaEnabled?: boolean;
  /**
   * 当前图形验证码流水键
   */
  captchaKey?: string;
  /**
   * 当前图形验证码 Base64 DataURI
   */
  captchaImageBase64?: string;
  /**
   * 宿主是否处于 IP 维度防爆破锁定态
   */
  isIpLocked?: boolean;
  /**
   * 宿主是否处于锁定倒计时状态
   */
  isLocked?: boolean;
  /**
   * 标记当前共享图形验证码已被消费，切换页签时由宿主补刷新
   */
  markCaptchaConsumed?: () => void;
  /**
   * 登录前置能力配置是否已就绪
   */
  configReady?: boolean;
  /**
   * 宿主是否正在提交认证请求
   */
  submitting?: boolean;
  /**
   * 刷新宿主图形验证码
   */
  refreshCaptcha?: () => Promise<void>;
  /**
   * 提交扩展授权登录至宿主统一处理认证、锁定与路由加载
   */
  submitGrantLogin: (payload: SolidGrantLoginPayload) => Promise<void>;
  /**
   * 上报前置异常至宿主统一错误/倒计时横幅
   */
  reportError?: (error: unknown, fallbackMessage?: string) => void;
  /**
   * 清理宿主错误横幅及账号维度锁定态
   */
  clearError?: () => void;
  /**
   * 上报提示至宿主顶部呼吸带单槽浮条
   */
  reportNotice?: (notice: string | SolidLoginNoticePayload) => void;
  /**
   * 清理宿主顶部呼吸带扩展提示浮条
   */
  clearNotice?: () => void;
  /**
   * 租户不可用或未就绪时触发宿主聚焦租户框
   */
  onTenantUnavailable?: () => void;
  /**
   * 触发宿主公共租户表单校验
   */
  validateTenantCode?: () => Promise<boolean>;
}>();

const formRef = ref<FormInstance>();
const sending = ref<boolean>(false);
const cooldownSeconds = ref<number>(0);
const captchaVerified = ref<boolean>(false);
let cooldownTimer: ReturnType<typeof setInterval> | undefined;

const form = reactive({
  target: '',
  captchaCode: '',
  code: '',
});

const effectiveChannel = computed<OtpChannel>(() => {
  const candidate = props.channel ?? props.slotKey;
  return candidate === 'email' ? 'email' : 'sms';
});

const isSmsChannel = computed<boolean>(() => effectiveChannel.value === 'sms');

const otpMetadata = computed<Readonly<Record<string, unknown>>>(
  () => props.context?.loginExtensionMetadata['auth-otp'] ?? {},
);

const defaultCooldownSeconds = computed<number>(() => {
  const raw = otpMetadata.value.resendCooldownSeconds;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
    ? Math.trunc(raw)
    : DEFAULT_COOLDOWN_SECONDS;
});

const codeMaxLength = computed<number>(() => {
  const raw = otpMetadata.value.codeLength;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 4 && raw <= 8) {
    return Math.trunc(raw);
  }
  return DEFAULT_CODE_LENGTH;
});

const targetLabel = computed<string>(() => (isSmsChannel.value ? '手机号码' : '邮箱地址'));
const targetPlaceholder = computed<string>(() =>
  isSmsChannel.value ? '请输入 11 位手机号' : '请输入邮箱地址',
);
const targetAutocomplete = computed<string>(() => (isSmsChannel.value ? 'tel' : 'email'));

const isConfigReady = computed<boolean>(() => props.configReady ?? true);
const isActionLocked = computed<boolean>(() => Boolean(props.isLocked || props.isIpLocked));
const sendDisabled = computed<boolean>(
  () => !isConfigReady.value || sending.value || cooldownSeconds.value > 0 || isActionLocked.value,
);
const submitDisabled = computed<boolean>(
  () => !isConfigReady.value || Boolean(props.submitting) || isActionLocked.value,
);

const sendButtonText = computed<string>(() => {
  if (sending.value) {
    return '发送中...';
  }
  if (cooldownSeconds.value > 0) {
    return `${cooldownSeconds.value}s 后重发`;
  }
  return '获取验证码';
});

const submitButtonText = computed<string>(() => (props.submitting ? '登录中...' : '登录'));
const otpAuxHintText = computed<string>(() =>
  isSmsChannel.value ? '仅支持已绑定手机的后台账号登录' : '仅支持已绑定邮箱的后台账号登录',
);

const formRules = computed<FormRules>(() => ({
  target: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error(isSmsChannel.value ? '请输入手机号码' : '请输入邮箱地址'));
          return;
        }
        const pattern = isSmsChannel.value ? CHINA_MOBILE_PATTERN : EMAIL_PATTERN;
        if (!pattern.test(trimmed)) {
          callback(
            new Error(isSmsChannel.value ? '请输入正确的 11 位手机号码' : '请输入正确的邮箱地址'),
          );
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  captchaCode: props.captchaEnabled
    ? [
        {
          required: true,
          validator: (_rule, value: string, callback) => {
            if (captchaVerified.value) {
              callback();
              return;
            }
            if (!(value ?? '').trim()) {
              callback(new Error('请输入图形验证码'));
              return;
            }
            callback();
          },
          trigger: 'blur',
        },
      ]
    : [],
  code: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error('请输入验证码'));
          return;
        }
        if (!OTP_CODE_PATTERN.test(trimmed)) {
          callback(new Error('请输入 4~8 位数字验证码'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
}));

function clearCooldownTimer(): void {
  if (cooldownTimer !== undefined) {
    clearInterval(cooldownTimer);
    cooldownTimer = undefined;
  }
}

function startCooldown(seconds: number): void {
  clearCooldownTimer();
  const normalized = Math.max(1, Math.ceil(seconds));
  cooldownSeconds.value = normalized;
  cooldownTimer = setInterval(() => {
    if (cooldownSeconds.value <= 1) {
      clearCooldownTimer();
      cooldownSeconds.value = 0;
      if (captchaVerified.value) {
        void refreshCaptchaAfterSendAttempt().catch(() => {});
      }
      return;
    }
    cooldownSeconds.value -= 1;
  }, 1_000);
}

watch(
  () => props.captchaKey,
  () => {
    captchaVerified.value = false;
    form.captchaCode = '';
  },
);

watch(
  () => form.target,
  () => {
    props.clearNotice?.();
    props.clearError?.();
  },
);

async function ensureTenantReadyForSend(): Promise<boolean> {
  if (!props.tenantEnabled) {
    return true;
  }
  if (props.validateTenantCode) {
    const valid = await props.validateTenantCode();
    if (!valid) {
      props.onTenantUnavailable?.();
    }
    return valid;
  }
  const trimmedTenant = (props.tenantCode ?? '').trim();
  if (!trimmedTenant || !TENANT_CODE_PATTERN.test(trimmedTenant)) {
    props.onTenantUnavailable?.();
    return false;
  }
  return true;
}

async function refreshCaptchaAfterSendAttempt(): Promise<void> {
  if (!props.captchaEnabled) {
    return;
  }
  captchaVerified.value = false;
  form.captchaCode = '';
  await props.refreshCaptcha?.();
}

async function handleManualCaptchaRefresh(): Promise<void> {
  if (captchaVerified.value) {
    return;
  }
  await props.refreshCaptcha?.();
}

async function handleSendCode(): Promise<void> {
  if (sendDisabled.value) {
    return;
  }

  const tenantValid = await ensureTenantReadyForSend();
  if (!tenantValid) {
    return;
  }

  const fieldsToValidate = props.captchaEnabled ? ['target', 'captchaCode'] : ['target'];
  const fieldsValid = await formRef.value
    ?.validateField(fieldsToValidate)
    .then(() => true)
    .catch(() => false);
  if (!fieldsValid) {
    return;
  }

  sending.value = true;
  props.clearNotice?.();
  props.clearError?.();

  try {
    const res = await sendOtpCode({
      channel: effectiveChannel.value,
      target: form.target.trim(),
      tenantCode: props.tenantEnabled ? (props.tenantCode ?? '').trim() : undefined,
      captchaKey: props.captchaEnabled ? props.captchaKey : undefined,
      captchaCode: props.captchaEnabled ? form.captchaCode.trim() : undefined,
    });
    if (props.captchaEnabled) {
      captchaVerified.value = true;
      props.markCaptchaConsumed?.();
      formRef.value?.clearValidate('captchaCode');
    }
    startCooldown(res.resendCooldownSeconds ?? defaultCooldownSeconds.value);
    const masked = res.maskedTarget?.trim();
    const channelLabel = isSmsChannel.value ? '手机号' : '邮箱';
    const noticeText = masked
      ? `若该${channelLabel}已绑定可用账号，验证码已发送至 ${masked}，请注意查收`
      : `若该${channelLabel}已绑定可用账号，验证码已发送，请注意查收`;
    props.reportNotice?.({
      message: noticeText,
      testId: 'login-otp-sent-notice',
    });
  } catch (error) {
    const retryAfter = extractRetryAfterSeconds(error);
    if (retryAfter !== undefined) {
      startCooldown(retryAfter);
      props.reportError?.(error, `发送过于频繁，请在 ${retryAfter} 秒后重试`);
    } else {
      props.reportError?.(error, '获取验证码失败，请稍后重试');
    }
    await refreshCaptchaAfterSendAttempt();
  } finally {
    sending.value = false;
  }
}

async function handleSubmit(): Promise<void> {
  if (submitDisabled.value) {
    return;
  }

  const fieldsValid = await formRef.value
    ?.validateField(['target', 'code'])
    .then(() => true)
    .catch(() => false);
  if (!fieldsValid) {
    return;
  }

  await props.submitGrantLogin({
    grantType: effectiveChannel.value,
    extras: {
      target: form.target.trim(),
      code: form.code.trim(),
    },
  });
}

function handleEnterKey(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  void handleSubmit();
}

function handleCaptchaEnterKey(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  void handleSendCode();
}

onBeforeUnmount(() => {
  clearCooldownTimer();
  props.clearNotice?.();
});
</script>

<template>
  <el-form
    ref="formRef"
    class="solid-login-form"
    :model="form"
    :rules="formRules"
    :validate-on-rule-change="false"
    :hide-required-asterisk="true"
    label-position="top"
    @submit.prevent="handleSubmit"
  >
    <el-form-item :label="targetLabel" prop="target">
      <el-input
        v-model="form.target"
        data-testid="login-otp-target-input"
        size="large"
        clearable
        :maxlength="isSmsChannel ? 11 : 128"
        :autocomplete="targetAutocomplete"
        :placeholder="targetPlaceholder"
        :prefix-icon="isSmsChannel ? Iphone : Message"
        @keydown.enter="handleEnterKey"
      />
    </el-form-item>

    <el-form-item v-if="captchaEnabled" label="图形验证码" prop="captchaCode">
      <template #label>
        <span>图形验证码</span>
        <span
          v-if="captchaVerified"
          data-testid="login-otp-captcha-verified-hint"
          title="已验证，登录无需重填；倒计时结束后自动刷新"
          class="inline-flex h-5 items-center gap-1 rounded-[var(--solid-radius-sm)] bg-[var(--solid-success-soft)] px-1.5 text-xs font-medium leading-none text-[var(--solid-success)]"
        >
          <el-icon :size="12" class="shrink-0"><CircleCheck /></el-icon>
          <span>已验证</span>
        </span>
      </template>
      <div class="grid w-full grid-cols-[1fr_130px] items-start gap-2.5">
        <el-input
          v-model="form.captchaCode"
          data-testid="login-otp-captcha-input"
          size="large"
          :clearable="!captchaVerified"
          :disabled="captchaVerified"
          maxlength="8"
          placeholder="请输入图形验证码"
          :prefix-icon="Key"
          @keydown.enter="handleCaptchaEnterKey"
        />
        <AtengCaptcha
          type="image"
          :image-src="captchaImageBase64 ?? ''"
          :refresh="handleManualCaptchaRefresh"
          :disabled="captchaVerified"
          :custom-class="captchaVerified ? 'pointer-events-none opacity-65' : ''"
          :aria-disabled="captchaVerified"
          image-width="130px"
          image-height="40px"
        />
      </div>
    </el-form-item>

    <el-form-item label="动态验证码" prop="code">
      <div class="grid w-full grid-cols-[1fr_130px] items-start gap-2.5">
        <el-input
          v-model="form.code"
          data-testid="login-otp-code-input"
          size="large"
          clearable
          inputmode="numeric"
          autocomplete="one-time-code"
          :maxlength="codeMaxLength"
          placeholder="请输入动态验证码"
          :prefix-icon="Key"
          @keydown.enter="handleEnterKey"
        />
        <el-button
          data-testid="login-otp-send-btn"
          size="large"
          plain
          class="tabular-nums h-[40px] w-full"
          :loading="sending"
          :disabled="sendDisabled"
          @click="handleSendCode"
        >
          {{ sendButtonText }}
        </el-button>
      </div>
    </el-form-item>

    <div
      data-testid="login-otp-aux-hint"
      class="mb-5 flex h-6 items-center justify-start text-xs text-ink-muted"
    >
      <span class="truncate">{{ otpAuxHintText }}</span>
    </div>

    <el-button
      v-idempotent="{ handler: handleSubmit, feedback: false }"
      data-testid="login-otp-submit-btn"
      type="primary"
      size="large"
      native-type="button"
      class="tabular-nums w-full"
      :loading="Boolean(submitting)"
      :disabled="submitDisabled"
    >
      {{ submitButtonText }}
    </el-button>
  </el-form>
</template>

<style scoped>
.solid-login-form {
  --el-form-item-label-font-size: 13px;
}

.solid-login-form :deep(.el-form-item__label) {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 22px;
  line-height: 22px;
  margin-bottom: 6px;
  padding-right: 0;
}
</style>
