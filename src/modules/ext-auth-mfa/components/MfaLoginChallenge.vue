<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElButton, ElIcon, ElInput } from 'element-plus';
import { Check, CopyDocument, Key, Lock, RefreshRight, Warning } from '@element-plus/icons-vue';
import { AtengOtpInput } from '@atengk/element-plus';
import { AtengQRCode } from '@atengk/barcode-vue/qrcode';
import '@atengk/barcode-vue/style.css';
import type { SolidLoginChallengeSlotProps } from '@/extensions/types';
import {
  copyTextToClipboard,
  initForcedMfaSetup,
  parseMfaLoginMetadata,
  type MfaSetupInitVO,
  type MfaVerifyMethod,
} from '../api';
import MfaRecoveryCodesPanel from './MfaRecoveryCodesPanel.vue';

/**
 * 登录页 `login-challenge` 壳位多因素认证组件：
 * 承载常规 TOTP / 一次性恢复码无缝切换核验、强制首绑态幂等二维码开户激活与 8 组恢复码原地备份确认闭环。
 *
 * @author Ateng
 * @since 2026-12-11
 */
defineOptions({ name: 'MfaLoginChallenge' });

const SECRET_COPY_FEEDBACK_MS = 2_000;

const props = defineProps<SolidLoginChallengeSlotProps>();

const otpInputRef = ref<InstanceType<typeof AtengOtpInput>>();
const activeMethod = ref<MfaVerifyMethod>('totp');
const totpCode = ref<string>('');
const recoveryCode = ref<string>('');
const localSubmitting = ref<boolean>(false);

const setupLoading = ref<boolean>(false);
const setupError = ref<string>('');
const setupData = ref<MfaSetupInitVO | null>(null);
const secretCopyStatus = ref<string>('');

let setupInitRequestSeq = 0;
let secretCopyTimer: ReturnType<typeof setTimeout> | undefined;

const metadataInfo = computed(() =>
  parseMfaLoginMetadata(props.context.loginExtensionMetadata['auth-mfa']),
);

const otpLength = computed<number>(() => {
  const periodDigits = setupData.value?.digits;
  if (typeof periodDigits === 'number' && Number.isFinite(periodDigits) && periodDigits >= 4) {
    return Math.trunc(periodDigits);
  }
  return metadataInfo.value.totpDigits;
});

const hasRecoveryCodesStage = computed<boolean>(
  () => Array.isArray(props.challenge.recoveryCodes) && props.challenge.recoveryCodes.length > 0,
);

const supportsRecoveryCode = computed<boolean>(
  () => !props.challenge.setupRequired && props.challenge.methods.includes('recovery_code'),
);

const isBusy = computed<boolean>(() => props.submitting || localSubmitting.value);
const isActionLocked = computed<boolean>(() => Boolean(props.isLocked || props.isIpLocked));

const canSubmit = computed<boolean>(() => {
  if (isBusy.value || isActionLocked.value) {
    return false;
  }
  if (props.challenge.setupRequired) {
    return Boolean(setupData.value) && totpCode.value.trim().length === otpLength.value;
  }
  if (activeMethod.value === 'recovery_code') {
    return recoveryCode.value.trim().length > 0;
  }
  return totpCode.value.trim().length === otpLength.value;
});

const headerTitle = computed<string>(() => {
  if (hasRecoveryCodesStage.value) {
    return '多因素认证已启用';
  }
  return props.challenge.setupRequired ? '首次安全绑定多因素认证' : '多因素认证二次校验';
});

const headerDescription = computed<string>(() => {
  if (hasRecoveryCodesStage.value) {
    return '请妥善保存以下一次性应急恢复码后点击按钮进入控制台。';
  }
  if (props.challenge.setupRequired) {
    return '当前安全策略要求绑定动态口令，请使用手机认证器扫码后输入动态验证码完成激活。';
  }
  return activeMethod.value === 'recovery_code'
    ? '请输入预先保存的 10 位应急恢复码（支持粘贴）完成身份校验。'
    : `请输入手机认证器中显示的 ${otpLength.value} 位动态验证码以继续登录。`;
});

function clearSecretCopyTimer(): void {
  if (secretCopyTimer !== undefined) {
    clearTimeout(secretCopyTimer);
    secretCopyTimer = undefined;
  }
}

async function loadSetupPayload(): Promise<void> {
  if (!props.challenge.setupRequired || !props.challenge.challengeToken) {
    setupData.value = null;
    setupError.value = '';
    return;
  }
  const currentSeq = ++setupInitRequestSeq;
  setupLoading.value = true;
  setupError.value = '';
  try {
    const res = await initForcedMfaSetup({ challengeToken: props.challenge.challengeToken });
    if (currentSeq !== setupInitRequestSeq) {
      return;
    }
    setupData.value = res;
  } catch (error) {
    if (currentSeq !== setupInitRequestSeq) {
      return;
    }
    setupData.value = null;
    const message = error instanceof Error && error.message.trim()
      ? error.message.trim()
      : '获取绑定二维码失败，请点击重试或返回重新登录';
    setupError.value = message;
    props.reportError(error, '初始化强制绑定二维码失败，请重试');
  } finally {
    if (currentSeq === setupInitRequestSeq) {
      setupLoading.value = false;
    }
  }
}

watch(
  () => [props.challenge.challengeToken, props.challenge.setupRequired] as const,
  ([_token, setupRequired]) => {
    activeMethod.value = 'totp';
    totpCode.value = '';
    recoveryCode.value = '';
    setupError.value = '';
    setupData.value = null;
    if (setupRequired) {
      void loadSetupPayload();
    }
  },
  { immediate: true },
);

async function handleCopySecret(): Promise<void> {
  const secret = setupData.value?.secret?.trim();
  if (!secret) {
    return;
  }
  clearSecretCopyTimer();
  const ok = await copyTextToClipboard(secret);
  secretCopyStatus.value = ok ? '密钥已复制' : '复制失败，请手动抄录';
  secretCopyTimer = setTimeout(() => {
    secretCopyStatus.value = '';
  }, SECRET_COPY_FEEDBACK_MS);
}

function switchMethod(nextMethod: MfaVerifyMethod): void {
  if (activeMethod.value === nextMethod || isBusy.value) {
    return;
  }
  activeMethod.value = nextMethod;
  totpCode.value = '';
  recoveryCode.value = '';
  props.clearError();
  props.clearNotice();
}

function toggleVerifyMethod(): void {
  if (!supportsRecoveryCode.value) {
    return;
  }
  switchMethod(activeMethod.value === 'totp' ? 'recovery_code' : 'totp');
}

async function handleSubmit(): Promise<void> {
  if (!canSubmit.value) {
    return;
  }
  const submittedChallengeToken = props.challenge.challengeToken;
  const method: MfaVerifyMethod = props.challenge.setupRequired ? 'totp' : activeMethod.value;
  const code = method === 'recovery_code' ? recoveryCode.value.trim() : totpCode.value.trim();

  localSubmitting.value = true;
  props.clearError();
  props.clearNotice();
  try {
    await props.submitChallengeGrant({
      grantType: 'mfa',
      extras: {
        challengeToken: submittedChallengeToken,
        method,
        code,
      },
    });
  } finally {
    localSubmitting.value = false;
  }

  // 若仍在当前挑战令牌且未进入恢复码确认阶段，说明二阶段验码失败；清空动态码并在未锁定时聚焦首格
  if (
    props.challenge.challengeToken === submittedChallengeToken &&
    !hasRecoveryCodesStage.value &&
    method === 'totp'
  ) {
    totpCode.value = '';
    if (!isActionLocked.value) {
      otpInputRef.value?.focus(0);
    }
  }
}

function handleOtpInput(val: string): void {
  if (val.trim().length > 0 && !isActionLocked.value) {
    props.clearError();
  }
}

function handleRecoveryEnter(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  void handleSubmit();
}

function handleCancel(): void {
  props.cancelChallenge();
}

onBeforeUnmount(() => {
  setupInitRequestSeq += 1;
  clearSecretCopyTimer();
});
</script>

<template>
  <div class="flex flex-col gap-5">
    <header class="flex flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span
          class="inline-flex h-5 shrink-0 items-center rounded-[var(--solid-radius-sm)] border border-[var(--solid-primary-border)] bg-primary-soft px-1.5 text-[11px] font-semibold text-primary"
        >
          {{ challenge.setupRequired ? '强制首绑' : '二阶段验证' }}
        </span>
        <h1 class="m-0 text-[20px] font-semibold leading-7 tracking-tight text-ink">
          {{ headerTitle }}
        </h1>
      </div>
      <p class="m-0 text-[13px] leading-5 text-ink-secondary">
        {{ headerDescription }}
      </p>
    </header>

    <!-- 形态 3：强制首绑确认完成后原地停留在恢复码确认面板 -->
    <MfaRecoveryCodesPanel
      v-if="hasRecoveryCodesStage"
      :codes="challenge.recoveryCodes ?? []"
      :account-label="setupData?.account || challenge.tenantCode"
      :confirm-loading="submitting"
      @confirm="completeAuthenticatedLogin"
    />

    <!-- 形态 2：强制首绑态扫码开户 + 6 位码激活 -->
    <div v-else-if="challenge.setupRequired" class="flex flex-col gap-4">
      <div
        v-if="setupLoading"
        data-testid="mfa-setup-loading"
        class="flex h-56 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-[var(--solid-bg-subtle)] text-xs text-ink-secondary"
      >
        正在生成专属认证器绑定二维码...
      </div>

      <div
        v-else-if="setupError || !setupData"
        role="alert"
        class="flex flex-col items-center gap-3 rounded-[var(--solid-radius-lg)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] p-5 text-center"
      >
        <div class="flex items-center gap-1.5 text-sm font-medium text-[var(--solid-danger)]">
          <el-icon :size="16"><Warning /></el-icon>
          <span>{{ setupError || '未能获取扫码绑定配置' }}</span>
        </div>
        <div class="flex items-center gap-2">
          <el-button
            size="small"
            type="danger"
            plain
            :icon="RefreshRight"
            @click="loadSetupPayload"
          >
            重新加载二维码
          </el-button>
          <el-button size="small" link @click="handleCancel">返回重新登录</el-button>
        </div>
      </div>

      <template v-else>
        <div
          class="flex flex-col items-center gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-[var(--solid-bg-subtle)] p-4"
        >
          <div
            data-testid="mfa-setup-qrcode"
            class="flex items-center justify-center rounded-[var(--solid-radius-md)] border border-border-subtle bg-surface p-2"
          >
            <AtengQRCode
              :value="setupData.otpauthUri"
              type="svg"
              preset="standard"
              :width="176"
              :height="176"
              :margin="8"
            />
          </div>

          <div class="text-center text-xs text-ink-secondary">
            <span>认证账号：</span>
            <span class="font-mono-data text-ink">{{ setupData.account }}</span>
          </div>

          <div
            class="flex w-full items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface px-3 py-2"
          >
            <div class="min-w-0 flex-1">
              <div class="text-[11px] text-ink-muted">无法扫码？请手动添加以下密钥：</div>
              <code
                data-testid="mfa-setup-secret-text"
                class="font-mono-data block truncate text-xs font-semibold tracking-wider text-ink select-all"
              >
                {{ setupData.secret }}
              </code>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <el-button
                data-testid="mfa-setup-copy-secret-btn"
                native-type="button"
                size="small"
                plain
                :icon="secretCopyStatus === '密钥已复制' ? Check : CopyDocument"
                @click="handleCopySecret"
              >
                复制密钥
              </el-button>
              <span role="status" aria-live="polite" class="sr-only">
                {{ secretCopyStatus }}
              </span>
            </div>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between text-[13px] font-medium text-ink">
            <span>输入认证器 {{ otpLength }} 位动态验证码</span>
            <span class="tabular-nums text-xs text-ink-muted">
              每 {{ setupData.period }}s 刷新
            </span>
          </div>
          <div class="flex justify-center py-1">
            <AtengOtpInput
              ref="otpInputRef"
              v-model="totpCode"
              data-testid="mfa-challenge-otp-input"
              :length="otpLength"
              type="numeric"
              size="large"
              :autofocus="true"
              :disabled="isBusy || isActionLocked"
              aria-label="强制首绑动态验证码"
              @update:model-value="handleOtpInput"
              @complete="handleSubmit"
              @enter="handleSubmit"
            />
          </div>
        </div>

        <div class="flex flex-col gap-2.5 pt-1">
          <el-button
            data-testid="mfa-challenge-submit-btn"
            type="primary"
            size="large"
            native-type="button"
            class="w-full"
            :loading="isBusy"
            :disabled="!canSubmit"
            @click="handleSubmit"
          >
            {{ isBusy ? '正在验证并激活...' : '验证并启用 MFA' }}
          </el-button>
          <el-button
            data-testid="mfa-challenge-cancel-btn"
            native-type="button"
            link
            class="self-center"
            :disabled="isBusy"
            @click="handleCancel"
          >
            返回重新登录
          </el-button>
        </div>
      </template>
    </div>

    <!-- 形态 1：常规 VERIFY 态（TOTP / 一次性恢复码切换） -->
    <div v-else class="flex flex-col gap-4">
      <div v-if="activeMethod === 'totp'" class="flex flex-col gap-2">
        <div class="flex items-center justify-between text-[13px] font-medium text-ink">
          <span class="inline-flex items-center gap-1.5">
            <el-icon :size="14"><Lock /></el-icon>
            <span>{{ otpLength }} 位动态验证码</span>
          </span>
          <span class="tabular-nums text-xs text-ink-muted">
            有效期 {{ Math.ceil(challenge.expireSeconds / 60) }} 分钟
          </span>
        </div>
        <div class="flex justify-center py-2">
          <AtengOtpInput
            ref="otpInputRef"
            v-model="totpCode"
            data-testid="mfa-challenge-otp-input"
            :length="otpLength"
            type="numeric"
            size="large"
            :autofocus="true"
            :disabled="isBusy || isActionLocked"
            aria-label="多因素动态验证码"
            @update:model-value="handleOtpInput"
            @complete="handleSubmit"
            @enter="handleSubmit"
          />
        </div>
      </div>

      <div v-else class="flex flex-col gap-2">
        <div class="flex items-center justify-between text-[13px] font-medium text-ink">
          <span class="inline-flex items-center gap-1.5">
            <el-icon :size="14"><Key /></el-icon>
            <span>一次性应急恢复码</span>
          </span>
          <span class="text-xs text-ink-muted">单次使用后即刻作废</span>
        </div>
        <el-input
          v-model="recoveryCode"
          data-testid="mfa-challenge-recovery-input"
          size="large"
          clearable
          maxlength="32"
          autocomplete="off"
          placeholder="请输入恢复码（如 A1B2C-3D4E5）"
          :prefix-icon="Key"
          :disabled="isBusy || isActionLocked"
          @input="handleOtpInput(recoveryCode)"
          @keydown.enter="handleRecoveryEnter"
        />
      </div>

      <div class="flex flex-col gap-2.5 pt-1">
        <el-button
          data-testid="mfa-challenge-submit-btn"
          type="primary"
          size="large"
          native-type="button"
          class="w-full"
          :loading="isBusy"
          :disabled="!canSubmit"
          @click="handleSubmit"
        >
          {{ isBusy ? '正在验证...' : '验证并登录' }}
        </el-button>

        <div class="flex items-center justify-between pt-0.5 text-xs">
          <el-button
            v-if="supportsRecoveryCode"
            data-testid="mfa-challenge-method-switch"
            type="primary"
            link
            size="small"
            native-type="button"
            :disabled="isBusy"
            @click="toggleVerifyMethod"
          >
            {{ activeMethod === 'totp' ? '无法获取动态码？使用一次性恢复码' : '返回使用手机动态验证码' }}
          </el-button>
          <span v-else />

          <el-button
            data-testid="mfa-challenge-cancel-btn"
            link
            size="small"
            native-type="button"
            :disabled="isBusy"
            @click="handleCancel"
          >
            返回重新登录
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>
