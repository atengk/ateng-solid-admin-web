<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ElButton,
  ElDialog,
  ElIcon,
  ElInput,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
  ElTag,
  ElTooltip,
} from 'element-plus';
import {
  Check,
  CopyDocument,
  Key,
  Lock,
  RefreshRight,
  Warning,
  WarningFilled,
} from '@element-plus/icons-vue';
import { AtengOtpInput } from '@atengk/element-plus';
import { AtengQRCode } from '@atengk/barcode-vue/qrcode';
import '@atengk/barcode-vue/style.css';
import type { PersonalProfileVO } from '@/api/auth';
import type { SolidSlotContext } from '@/extensions/types';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  MFA_RECOVERY_LOW_THRESHOLD,
  confirmPersonalMfaBind,
  copyTextToClipboard,
  getPersonalMfaStatus,
  initPersonalMfaBind,
  regeneratePersonalRecoveryCodes,
  unbindPersonalMfa,
  type MfaBindInitVO,
  type MfaSelfVerifyMode,
  type PersonalMfaStatusVO,
} from '../api';
import MfaRecoveryCodesPanel from './MfaRecoveryCodesPanel.vue';

/**
 * 个人中心 `profile-tab` 多因素认证自助管理页签组件：
 * 始终锁定本人归属租户（支持跨租户观察态提示），提供两步 TOTP 扫码绑定、剩余恢复码预警、
 * 策略合规下的自助解绑禁能提示，以及基于动态口令/登录密码二选一核验的解绑与恢复码重生成。
 *
 * @author Ateng
 * @since 2026-12-11
 */
defineOptions({ name: 'MfaProfileTab' });

const SECRET_COPY_FEEDBACK_MS = 2_000;

const props = defineProps<{
  /**
   * 登录后扩展只读能力上下文
   */
  context?: SolidSlotContext;
  /**
   * 个人中心拉取的当前用户完整资料
   */
  profile?: PersonalProfileVO | null;
}>();

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const loading = ref<boolean>(false);
const loadError = ref<string>('');
const status = ref<PersonalMfaStatusVO | null>(null);

// 两步绑定弹窗状态
const bindDialogVisible = ref<boolean>(false);
const bindLoading = ref<boolean>(false);
const bindConfirming = ref<boolean>(false);
const bindInit = ref<MfaBindInitVO | null>(null);
const bindOtpCode = ref<string>('');
const bindError = ref<string>('');
const bindConfirmedCodes = ref<string[]>([]);
const bindSecretCopyText = ref<string>('');

// 二选一高敏核验弹窗状态（解绑 / 重生成恢复码复用）
const verifyDialogVisible = ref<boolean>(false);
const verifyIntent = ref<'unbind' | 'regenerate'>('regenerate');
const verifyMode = ref<MfaSelfVerifyMode>('totp');
const verifyCode = ref<string>('');
const verifySubmitting = ref<boolean>(false);
const verifyError = ref<string>('');
const verifyResultCodes = ref<string[]>([]);

let copyStatusTimer: ReturnType<typeof setTimeout> | undefined;

const isCrossTenantObserving = computed<boolean>(() => {
  if (tenantStore.isObservingTenant) {
    return true;
  }
  const ownerTenantId = props.profile?.tenantId?.trim();
  if (authStore.tenantEnabled && ownerTenantId) {
    return tenantStore.activeTenantId !== ownerTenantId;
  }
  return false;
});

const accountLabel = computed<string>(
  () => props.profile?.username?.trim() || authStore.user?.username?.trim() || '',
);

const isRecoveryLow = computed<boolean>(
  () => Boolean(status.value?.enabled) && (status.value?.remainingRecoveryCodes ?? 0) <= MFA_RECOVERY_LOW_THRESHOLD,
);

const actionBusy = computed<boolean>(
  () => loading.value || bindLoading.value || bindConfirming.value || verifySubmitting.value,
);

const canConfirmBind = computed<boolean>(() => {
  const targetDigits = bindInit.value?.digits ?? 6;
  return Boolean(bindInit.value) && !bindConfirming.value && bindOtpCode.value.trim().length === targetDigits;
});

const canSubmitSecondaryVerify = computed<boolean>(() => {
  if (verifySubmitting.value) {
    return false;
  }
  const trimmed = verifyCode.value.trim();
  if (verifyMode.value === 'totp') {
    return trimmed.length === 6;
  }
  return trimmed.length > 0;
});

const verifyDialogTitle = computed<string>(() => {
  if (verifyResultCodes.value.length > 0) {
    return '保存新签发的应急恢复码';
  }
  return verifyIntent.value === 'unbind' ? '安全验证并解绑 MFA' : '安全验证并重新生成恢复码';
});

function clearCopyStatusTimer(): void {
  if (copyStatusTimer !== undefined) {
    clearTimeout(copyStatusTimer);
    copyStatusTimer = undefined;
  }
}

async function loadStatus(): Promise<void> {
  if (loading.value) {
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    status.value = await getPersonalMfaStatus();
  } catch (error) {
    loadError.value = resolveContextualErrorMessage(
      error,
      '加载多因素认证状态失败，请稍后重试',
    );
  } finally {
    loading.value = false;
  }
}

function resetBindDialogState(): void {
  clearCopyStatusTimer();
  bindInit.value = null;
  bindOtpCode.value = '';
  bindError.value = '';
  bindConfirmedCodes.value = [];
  bindSecretCopyText.value = '';
}

async function openBindDialog(): Promise<void> {
  if (actionBusy.value) {
    return;
  }
  resetBindDialogState();
  bindDialogVisible.value = true;
  bindLoading.value = true;
  try {
    bindInit.value = await initPersonalMfaBind();
  } catch (error) {
    bindError.value = resolveContextualErrorMessage(
      error,
      '初始化多因素认证绑定失败，请稍后重试',
    );
  } finally {
    bindLoading.value = false;
  }
}

async function handleCopyBindSecret(): Promise<void> {
  const secret = bindInit.value?.secret?.trim();
  if (!secret) {
    return;
  }
  clearCopyStatusTimer();
  const ok = await copyTextToClipboard(secret);
  bindSecretCopyText.value = ok ? '密钥已复制' : '复制失败，请手动抄录';
  copyStatusTimer = setTimeout(() => {
    bindSecretCopyText.value = '';
  }, SECRET_COPY_FEEDBACK_MS);
}

async function handleConfirmBind(): Promise<void> {
  if (!bindInit.value || !canConfirmBind.value) {
    return;
  }
  bindConfirming.value = true;
  bindError.value = '';
  try {
    const res = await confirmPersonalMfaBind({
      bindToken: bindInit.value.bindToken,
      totpCode: bindOtpCode.value.trim(),
    });
    bindConfirmedCodes.value = res.recoveryCodes;
    ElMessage.success('多因素认证已成功启用');
    await loadStatus();
  } catch (error) {
    bindOtpCode.value = '';
    if (!isGlobalHandledHttpError(error)) {
      bindError.value = resolveContextualErrorMessage(
        error,
        '动态验证码校验失败，请核对认证器时间后重试',
      );
    }
  } finally {
    bindConfirming.value = false;
  }
}

function closeBindDialog(): void {
  bindDialogVisible.value = false;
}

function resetVerifyDialogState(): void {
  verifyMode.value = 'totp';
  verifyCode.value = '';
  verifyError.value = '';
  verifyResultCodes.value = [];
}

function openVerifyDialog(intent: 'unbind' | 'regenerate'): void {
  if (actionBusy.value) {
    return;
  }
  if (intent === 'unbind' && !status.value?.canSelfUnbind) {
    return;
  }
  resetVerifyDialogState();
  verifyIntent.value = intent;
  verifyDialogVisible.value = true;
}

function handleVerifyModeChange(): void {
  verifyCode.value = '';
  verifyError.value = '';
}

async function handleSubmitSecondaryVerify(): Promise<void> {
  if (!canSubmitSecondaryVerify.value) {
    return;
  }
  verifySubmitting.value = true;
  verifyError.value = '';
  const payload = {
    verifyMode: verifyMode.value,
    verifyCode: verifyCode.value.trim(),
  };

  try {
    if (verifyIntent.value === 'unbind') {
      await unbindPersonalMfa(payload);
      ElMessage.success('已解除当前账号的多因素认证');
      verifyDialogVisible.value = false;
      await loadStatus();
      return;
    }

    const regenerated = await regeneratePersonalRecoveryCodes(payload);
    verifyResultCodes.value = regenerated.recoveryCodes;
    ElMessage.success('已生成新的应急恢复码，旧恢复码均已作废');
    await loadStatus();
  } catch (error) {
    verifyCode.value = '';
    if (!isGlobalHandledHttpError(error)) {
      verifyError.value = resolveContextualErrorMessage(
        error,
        '二次安全验证未通过，请核对后重试',
      );
    }
  } finally {
    verifySubmitting.value = false;
  }
}

function handlePasswordEnter(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  void handleSubmitSecondaryVerify();
}

function closeVerifyDialog(): void {
  verifyDialogVisible.value = false;
}

onMounted(() => {
  void loadStatus();
});

onBeforeUnmount(() => {
  clearCopyStatusTimer();
});
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 超管跨租户观察态提示：个人 MFA 凭据始终归属登录账号真实归属租户 -->
    <div
      v-if="isCrossTenantObserving"
      data-testid="profile-mfa-observation-hint"
      role="status"
      class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--solid-warning)]"
    >
      <el-icon :size="14" class="mt-0.5 shrink-0"><WarningFilled /></el-icon>
      <span>多因素认证凭据始终绑定至当前账号所属租户，不受工作租户观察态切换影响</span>
    </div>

    <div
      v-if="loadError"
      data-testid="profile-mfa-load-error"
      role="alert"
      class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-[13px] text-[var(--solid-danger)]"
    >
      <span class="flex items-center gap-2">
        <el-icon :size="15" class="shrink-0"><Warning /></el-icon>
        <span>{{ loadError }}</span>
      </span>
      <el-button
        data-testid="profile-mfa-retry-btn"
        size="small"
        type="danger"
        plain
        :icon="RefreshRight"
        :loading="loading"
        @click="loadStatus"
      >
        重新加载
      </el-button>
    </div>

    <div
      v-loading="loading && !status"
      data-testid="profile-mfa-status-card"
      class="flex flex-col gap-4 rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
    >
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex items-start gap-3">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] text-primary"
          >
            <el-icon :size="18"><Lock /></el-icon>
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold text-ink">TOTP 动态口令与应急恢复码</span>
              <el-tag
                v-if="status"
                size="small"
                :type="status.enabled ? 'success' : 'info'"
                effect="light"
              >
                {{ status.enabled ? '已启用' : '未启用' }}
              </el-tag>
              <el-tag
                v-if="status?.enforceRequired"
                size="small"
                type="warning"
                effect="plain"
              >
                策略强制开启
              </el-tag>
            </div>
            <p class="mt-1 mb-0 text-xs leading-relaxed text-ink-secondary">
              {{
                status?.enabled
                  ? '登录管理台除校验主凭据外，还需通过手机认证器动态口令或单次恢复码进行二阶段认证。'
                  : '启用基于 RFC 6238 TOTP 的动态口令保护后，即使登录密码泄露也可有效阻断未授权访问。'
              }}
            </p>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <el-button
            v-if="status && !status.enabled"
            data-testid="profile-mfa-bind-btn"
            type="primary"
            :disabled="actionBusy"
            @click="openBindDialog"
          >
            立即启用 MFA
          </el-button>
        </div>
      </div>

      <template v-if="status && status.enabled">
        <div
          v-if="isRecoveryLow"
          data-testid="profile-mfa-remaining-warning"
          role="status"
          class="flex items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2 text-xs text-[var(--solid-warning)]"
        >
          <span class="flex items-center gap-2">
            <el-icon :size="14" class="shrink-0"><WarningFilled /></el-icon>
            <span>
              当前仅剩余
              <strong class="tabular-nums">{{ status.remainingRecoveryCodes }}</strong>
              组未使用应急恢复码，建议及时重新生成并备份。
            </span>
          </span>
        </div>

        <div
          class="grid grid-cols-1 gap-3 rounded-[var(--solid-radius-md)] border border-border-subtle bg-[var(--solid-bg-subtle)] p-3.5 text-xs sm:grid-cols-2"
        >
          <div class="flex flex-col gap-0.5">
            <span class="text-ink-muted">绑定激活时间</span>
            <span class="tabular-nums font-medium text-ink">{{ status.boundTime || '--' }}</span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span class="text-ink-muted">最近二阶段验证</span>
            <span class="tabular-nums font-medium text-ink">
              {{ status.lastVerifiedTime || '暂无验证记录' }}
            </span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span class="text-ink-muted">恢复码最近重生成</span>
            <span class="tabular-nums font-medium text-ink">
              {{ status.recoveryRegeneratedTime || '首次绑定签发' }}
            </span>
          </div>
          <div class="flex flex-col gap-0.5">
            <span class="text-ink-muted">剩余可用恢复码</span>
            <span
              class="tabular-nums font-semibold"
              :class="isRecoveryLow ? 'text-warning' : 'text-ink'"
            >
              {{ status.remainingRecoveryCodes }} 组
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
          <div class="text-xs text-ink-muted">
            {{
              status.enforceRequired && !status.canSelfUnbind
                ? '当前安全策略要求本账号强制开启 MFA，禁止自助解绑；高敏操作均需先通过二次验证。'
                : '解绑与重新生成恢复码均保留当前会话在线，旧恢复码将在重生成后立即作废。'
            }}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <el-button
              data-testid="profile-mfa-regenerate-btn"
              type="primary"
              plain
              :icon="Key"
              :disabled="actionBusy"
              @click="openVerifyDialog('regenerate')"
            >
              重新生成恢复码
            </el-button>

            <el-tooltip
              :disabled="status.canSelfUnbind"
              content="当前安全策略要求强制开启多因素认证，禁止自助解绑"
              placement="top"
            >
              <span class="inline-flex">
                <el-button
                  data-testid="profile-mfa-unbind-btn"
                  type="danger"
                  plain
                  :disabled="actionBusy || !status.canSelfUnbind"
                  @click="openVerifyDialog('unbind')"
                >
                  解绑 MFA
                </el-button>
              </span>
            </el-tooltip>
          </div>
        </div>
      </template>
    </div>

    <!-- 个人中心两步启用 MFA 弹窗 -->
    <el-dialog
      v-model="bindDialogVisible"
      data-testid="profile-mfa-bind-dialog"
      :title="bindConfirmedCodes.length > 0 ? '保存一次性应急恢复码' : '绑定手机认证器 (TOTP)'"
      width="460px"
      :close-on-click-modal="false"
      @closed="resetBindDialogState"
    >
      <MfaRecoveryCodesPanel
        v-if="bindConfirmedCodes.length > 0"
        :codes="bindConfirmedCodes"
        :account-label="bindInit?.account || accountLabel"
        confirm-button-text="已完成保存，关闭弹窗"
        @confirm="closeBindDialog"
      />

      <div v-else-if="bindLoading" class="py-10 text-center text-xs text-ink-secondary">
        正在生成专属认证器绑定二维码...
      </div>

      <div v-else-if="bindInit" class="flex flex-col gap-4">
        <div
          class="flex flex-col items-center gap-2.5 rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] p-4"
        >
          <div
            data-testid="profile-mfa-bind-qrcode"
            class="flex items-center justify-center rounded-[var(--solid-radius-md)] border border-border-subtle bg-surface p-2"
          >
            <AtengQRCode
              :value="bindInit.otpauthUri"
              type="svg"
              preset="standard"
              :width="168"
              :height="168"
              :margin="8"
            />
          </div>
          <div class="text-xs text-ink-secondary">
            <span>认证账号：</span>
            <span class="font-mono-data text-ink">{{ bindInit.account }}</span>
          </div>
          <div
            class="flex w-full items-center justify-between gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface px-3 py-2"
          >
            <code
              data-testid="profile-mfa-bind-secret-text"
              class="font-mono-data min-w-0 flex-1 truncate text-xs font-semibold tracking-wider text-ink select-all"
            >
              {{ bindInit.secret }}
            </code>
            <el-button
              data-testid="profile-mfa-bind-copy-btn"
              native-type="button"
              size="small"
              plain
              :icon="bindSecretCopyText === '密钥已复制' ? Check : CopyDocument"
              @click="handleCopyBindSecret"
            >
              {{ bindSecretCopyText === '密钥已复制' ? '已复制' : '复制密钥' }}
            </el-button>
            <span role="status" aria-live="polite" class="sr-only">
              {{ bindSecretCopyText }}
            </span>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between text-xs font-medium text-ink">
            <span>输入认证器显示的 {{ bindInit.digits }} 位动态验证码以激活</span>
            <span class="tabular-nums text-ink-muted">步长 {{ bindInit.period }}s</span>
          </div>
          <div class="flex justify-center py-1">
            <AtengOtpInput
              v-model="bindOtpCode"
              data-testid="profile-mfa-bind-otp-input"
              :length="bindInit.digits"
              type="numeric"
              :autofocus="true"
              :disabled="bindConfirming"
              aria-label="绑定确认动态验证码"
              @complete="handleConfirmBind"
              @enter="handleConfirmBind"
            />
          </div>
        </div>

        <div
          v-if="bindError"
          data-testid="profile-mfa-bind-error"
          role="alert"
          class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
        >
          <el-icon :size="14" class="mt-0.5 shrink-0"><Warning /></el-icon>
          <span>{{ bindError }}</span>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <el-button native-type="button" :disabled="bindConfirming" @click="closeBindDialog">
            取消
          </el-button>
          <el-button
            data-testid="profile-mfa-bind-confirm-btn"
            type="primary"
            native-type="button"
            :loading="bindConfirming"
            :disabled="!canConfirmBind"
            @click="handleConfirmBind"
          >
            确认激活 MFA
          </el-button>
        </div>
      </div>

      <div v-else class="flex flex-col items-center gap-3 py-6 text-center">
        <p class="m-0 text-xs text-[var(--solid-danger)]">{{ bindError || '加载绑定二维码失败' }}</p>
        <el-button size="small" type="primary" plain @click="openBindDialog">重新获取</el-button>
      </div>
    </el-dialog>

    <!-- 高敏操作二选一核验弹窗（解绑 / 重新生成恢复码） -->
    <el-dialog
      v-model="verifyDialogVisible"
      data-testid="profile-mfa-verify-dialog"
      :title="verifyDialogTitle"
      width="440px"
      :close-on-click-modal="false"
      @closed="resetVerifyDialogState"
    >
      <MfaRecoveryCodesPanel
        v-if="verifyResultCodes.length > 0"
        :codes="verifyResultCodes"
        :account-label="accountLabel"
        confirm-button-text="我已保存，关闭弹窗"
        @confirm="closeVerifyDialog"
      />

      <div v-else class="flex flex-col gap-4">
        <div
          role="status"
          class="rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2.5 text-xs leading-relaxed text-[var(--solid-warning)]"
        >
          {{
            verifyIntent === 'unbind'
              ? '解绑后当前账号登录将不再进行二阶段动态码校验，并永久作废全部剩余恢复码。'
              : '重新生成将立即作废历史未使用的全部恢复码，并为您签发全新 8 组一次性恢复码。'
          }}
        </div>

        <div class="flex flex-col gap-2">
          <span class="text-xs font-medium text-ink">选择安全核验方式</span>
          <el-radio-group
            v-model="verifyMode"
            data-testid="profile-mfa-verify-mode-select"
            size="small"
            :disabled="verifySubmitting"
            @change="handleVerifyModeChange"
          >
            <el-radio-button value="totp">当前动态口令 (TOTP)</el-radio-button>
            <el-radio-button value="password">当前登录密码</el-radio-button>
          </el-radio-group>
        </div>

        <div v-if="verifyMode === 'totp'" class="flex flex-col gap-2">
          <span class="text-xs font-medium text-ink">请输入 6 位动态口令</span>
          <div class="flex justify-center py-1">
            <AtengOtpInput
              v-model="verifyCode"
              data-testid="profile-mfa-verify-otp-input"
              :length="6"
              type="numeric"
              :autofocus="true"
              :disabled="verifySubmitting"
              aria-label="二次核验动态口令"
              @complete="handleSubmitSecondaryVerify"
              @enter="handleSubmitSecondaryVerify"
            />
          </div>
        </div>

        <div v-else class="flex flex-col gap-2">
          <span class="text-xs font-medium text-ink">请输入当前账号登录密码</span>
          <el-input
            v-model="verifyCode"
            data-testid="profile-mfa-verify-password-input"
            type="password"
            show-password
            size="large"
            maxlength="128"
            autocomplete="current-password"
            placeholder="请输入当前登录密码"
            :disabled="verifySubmitting"
            @keydown.enter="handlePasswordEnter"
          />
        </div>

        <div
          v-if="verifyError"
          data-testid="profile-mfa-verify-error"
          role="alert"
          class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
        >
          <el-icon :size="14" class="mt-0.5 shrink-0"><Warning /></el-icon>
          <span>{{ verifyError }}</span>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <el-button native-type="button" :disabled="verifySubmitting" @click="closeVerifyDialog">
            取消
          </el-button>
          <el-button
            data-testid="profile-mfa-verify-submit-btn"
            :type="verifyIntent === 'unbind' ? 'danger' : 'primary'"
            native-type="button"
            :loading="verifySubmitting"
            :disabled="!canSubmitSecondaryVerify"
            @click="handleSubmitSecondaryVerify"
          >
            {{ verifyIntent === 'unbind' ? '确认验证并解绑' : '确认验证并重新生成' }}
          </el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>
