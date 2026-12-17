<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  type FormInstance,
} from 'element-plus';
import {
  CircleCheck,
  Close,
  Key,
  Lock,
  OfficeBuilding,
  RefreshRight,
  User,
  Warning,
} from '@element-plus/icons-vue';
import { AtengCaptcha } from '@atengk/element-plus';
import BrandLogo from '@/components/BrandLogo.vue';
import ThemeToggle from '@/components/ThemeToggle.vue';
import { BRAND_CONFIG } from '@/config/brand';
import SolidSlotOutlet from '@/extensions/SolidSlotOutlet.vue';
import type { ResolvedExtensionSlot } from '@/extensions/types';
import { useResolvedExtensionSlots } from '@/extensions/useExtensionSlots';
import { useSolidI18n } from '@/utils/locale';
import LoginBrandPanel from './components/LoginBrandPanel.vue';
import { useLoginAuth } from './useLoginAuth';

/**
 * 管理端登录视图（/login · 全屏双栏分屏 + 零跳动分层反馈架构）：
 * 桌面端采用左栏深岩静止铺满 + 右栏顶部稳定锚定三段工作区，窄屏退为去卡片整屏平铺；
 * 承载右栏顶部呼吸带绝对定位单槽浮条、标题区原地扩展覆盖层、Label 同行微提示、
 * 扩展页签等高辅助行对齐、首屏视觉骨架遮罩及 101004 维度差异化锁定倒计时。
 *
 * @author Ateng
 * @since 2026-11-26
 */
defineOptions({ name: 'Login' });

const MAX_EXTENSION_LOGIN_TABS = 2;

const formRef = ref<FormInstance>();
const tenantFormRef = ref<FormInstance>();
const tenantInputRef = ref<InstanceType<typeof ElInput>>();
const tabButtonRefs = ref<Record<string, HTMLButtonElement | null>>({});
const capsLockActive = ref<boolean>(false);
const { t } = useSolidI18n();

function onTenantUnavailable(): void {
  tenantInputRef.value?.focus();
}

const {
  captchaLoading,
  initialConfigPending,
  captchaConfigError,
  captchaReady,
  captcha,
  tenantModeResolved,
  form,
  tenantFormRules,
  formRules,
  rememberAccount,
  tenantCodeTouched,
  submitting,
  submitDisabled,
  isLocked,
  isIpLocked,
  activeErrorText,
  activeNotice,
  submitButtonText,
  loginOverlay,
  isTenantCodeLocked,
  activeChallenge,
  loadLoginConfig,
  loadCaptcha,
  handleSubmit,
  validateTenantCode,
  submitGrantLogin,
  submitChallengeGrant,
  completeAuthenticatedLogin,
  cancelChallenge,
  reportError,
  clearError,
  reportNotice,
  clearNotice,
  clearTransientFeedback,
  setLoginOverlay,
  clearLoginOverlay,
  cancelLoginOverlay,
} = useLoginAuth({
  formRef,
  tenantFormRef,
  onTenantUnavailable,
});

const {
  slotContext: loginTabContext,
  resolvedSlots: rawLoginTabSlots,
  getSlotComponent: getLoginTabSlotComponent,
} = useResolvedExtensionSlots('login-tab');

const {
  slotContext: loginChallengeContext,
  resolvedSlots: loginChallengeSlots,
  getSlotComponent: getLoginChallengeSlotComponent,
} = useResolvedExtensionSlots('login-challenge');

const activeChallengeSlot = computed<ResolvedExtensionSlot | undefined>(() => {
  const current = activeChallenge.value;
  if (!current) {
    return undefined;
  }
  return (
    loginChallengeSlots.value.find(slot => slot.key === current.challengeType) ??
    loginChallengeSlots.value[0]
  );
});

const loginTabSlots = computed<ResolvedExtensionSlot[]>(() =>
  rawLoginTabSlots.value
    .filter(slot => slot.key !== 'password')
    .slice(0, MAX_EXTENSION_LOGIN_TABS),
);

const orderedTabKeys = computed<string[]>(() => [
  'password',
  ...loginTabSlots.value.map(slot => slot.key),
]);

const activeTabKey = ref<string>('password');
const captchaConsumed = ref<boolean>(false);

const activeExtensionTab = computed<ResolvedExtensionSlot | undefined>(() =>
  loginTabSlots.value.find(slot => slot.key === activeTabKey.value),
);

function setTabButtonRef(key: string, element: unknown): void {
  tabButtonRefs.value[key] = element instanceof HTMLButtonElement ? element : null;
}

function markCaptchaConsumed(): void {
  if (captcha.enabled && captcha.captchaKey) {
    captchaConsumed.value = true;
  }
}

function refreshConsumedCaptchaIfNeeded(): void {
  if (!captcha.enabled || !captchaConsumed.value) {
    return;
  }
  captchaConsumed.value = false;
  void loadCaptcha();
}

watch(
  () => captcha.captchaKey,
  () => {
    captchaConsumed.value = false;
  },
);

watch(
  () => captcha.enabled,
  enabled => {
    if (!enabled) {
      captchaConsumed.value = false;
    }
  },
);

watch(
  () => loginTabSlots.value.map(slot => slot.key).join('|'),
  () => {
    if (activeTabKey.value !== 'password' && !activeExtensionTab.value) {
      activeTabKey.value = 'password';
      clearError();
      clearNotice();
      refreshConsumedCaptchaIfNeeded();
    }
  },
);

function selectLoginTab(nextKey: string): void {
  if (activeTabKey.value === nextKey) {
    return;
  }
  activeTabKey.value = nextKey;
  clearError();
  clearNotice();
  refreshConsumedCaptchaIfNeeded();
}

function handleTabKeydown(event: KeyboardEvent, currentKey: string): void {
  const keys = orderedTabKeys.value;
  if (keys.length <= 1) {
    return;
  }
  const currentIndex = keys.indexOf(currentKey);
  if (currentIndex === -1) {
    return;
  }

  let targetKey: string | undefined;
  if (event.key === 'ArrowRight') {
    targetKey = keys[(currentIndex + 1) % keys.length];
  } else if (event.key === 'ArrowLeft') {
    targetKey = keys[(currentIndex - 1 + keys.length) % keys.length];
  } else if (event.key === 'Home') {
    targetKey = keys[0];
  } else if (event.key === 'End') {
    targetKey = keys[keys.length - 1];
  }

  if (!targetKey) {
    return;
  }
  event.preventDefault();
  selectLoginTab(targetKey);
  tabButtonRefs.value[targetKey]?.focus();
}

const subtitleText = computed<string>(() =>
  t(
    'ui.login.subtitle',
    captcha.tenantEnabled
      ? '请输入租户编码与账号凭据以进入控制台'
      : '请输入账号凭据以进入控制台',
  ),
);

const rememberAccountText = computed<string>(() =>
  tenantModeResolved.value && captcha.tenantEnabled ? '记住账号与租户' : '记住账号',
);

const runtimeModeText = computed<string>(() => {
  if (!tenantModeResolved.value) {
    return '运行模式检测中...';
  }
  return captcha.tenantEnabled ? 'SaaS 多租户模式' : '平台单租户模式';
});

const skeletonFieldCount = computed<number>(
  () => (captcha.tenantEnabled ? 1 : 0) + (captcha.enabled ? 3 : 2),
);

function detectCapsLock(event: Event): void {
  if (event instanceof KeyboardEvent && typeof event.getModifierState === 'function') {
    capsLockActive.value = event.getModifierState('CapsLock');
  }
}

function handleTenantInput(): void {
  tenantCodeTouched.value = true;
  clearTransientFeedback();
}

function handleEnterKey(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  void handleSubmit();
}

function handleTenantEnterKey(event: Event): void {
  if (event instanceof KeyboardEvent && event.isComposing) {
    return;
  }
  if (activeTabKey.value === 'password') {
    void handleSubmit();
  }
}
</script>

<template>
  <main
    data-testid="login-stage"
    class="solid-login-shell box-border grid h-screen w-full grid-cols-1 overflow-hidden bg-surface min-[960px]:grid-cols-[minmax(380px,44%)_1fr]"
  >
    <LoginBrandPanel />

    <!-- 右侧独立纵向滚动认证工作区（顶栏 / 顶部锚定表单舞台 / 贴底运行态页脚） -->
    <section data-testid="login-auth-pane" class="relative box-border flex h-screen flex-col overflow-y-auto bg-surface">
      <div
        class="box-border flex h-14 shrink-0 items-center justify-between border-b border-border-subtle px-5 min-[960px]:justify-end min-[960px]:border-b-0 min-[960px]:px-6"
      >
        <div data-testid="login-mobile-brand" class="flex items-center min-[960px]:hidden">
          <BrandLogo :size="24" tone="primary" wordmark-size="md" />
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <SolidSlotOutlet target="login-header-right" />
          <ThemeToggle />
        </div>
      </div>

      <div class="solid-login-auth-stage relative box-border flex flex-1 flex-col items-center px-5 pb-7 min-[960px]:px-6">
        <!-- 右栏顶部呼吸带：绝对定位单槽浮条（0px 推挤，互斥优先级：配置异常 > 锁定/登录错误 > 扩展成功提示） -->
        <div
          data-testid="login-feedback-layer"
          aria-live="polite"
          class="pointer-events-none absolute top-2.5 left-1/2 z-20 w-[min(calc(100%-40px),440px)] -translate-x-1/2"
        >
          <div
            v-if="captchaConfigError"
            data-testid="login-captcha-config-error"
            role="alert"
            class="solid-feedback-banner solid-feedback-banner--danger pointer-events-auto flex items-center justify-between gap-2.5 rounded-[var(--solid-radius-md)] border px-3 py-2 text-[13px] leading-snug"
          >
            <span class="flex min-w-0 items-center gap-2">
              <el-icon :size="15" class="shrink-0"><Warning /></el-icon>
              <span class="min-w-0 break-words">{{ captchaConfigError }}</span>
            </span>
            <el-button
              data-testid="login-captcha-retry-btn"
              size="small"
              type="danger"
              plain
              class="shrink-0"
              :icon="RefreshRight"
              :loading="captchaLoading"
              @click="loadLoginConfig"
            >
              重新获取
            </el-button>
          </div>

          <div
            v-else-if="activeErrorText"
            data-testid="login-error-alert"
            role="alert"
            class="solid-feedback-banner solid-feedback-banner--danger pointer-events-auto flex items-start justify-between gap-2 rounded-[var(--solid-radius-md)] border px-3 py-2 text-[13px] leading-snug"
          >
            <span class="flex min-w-0 items-start gap-2">
              <el-icon :size="15" class="mt-0.5 shrink-0"><Warning /></el-icon>
              <span class="tabular-nums min-w-0 break-words">{{ activeErrorText }}</span>
            </span>
            <button
              v-if="!isLocked"
              type="button"
              data-testid="login-error-close-btn"
              aria-label="关闭提示"
              title="关闭提示"
              class="solid-feedback-close inline-flex h-5.5 w-5.5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--solid-radius-sm)] border-none bg-transparent text-current opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]"
              @click="clearError"
            >
              <el-icon :size="13"><Close /></el-icon>
            </button>
          </div>

          <div
            v-else-if="activeNotice"
            :data-testid="activeNotice.testId"
            role="status"
            class="solid-feedback-banner solid-feedback-banner--success pointer-events-auto flex items-start justify-between gap-2 rounded-[var(--solid-radius-md)] border px-3 py-2 text-[13px] leading-snug"
          >
            <span class="flex min-w-0 items-start gap-2">
              <el-icon :size="15" class="mt-0.5 shrink-0"><CircleCheck /></el-icon>
              <span class="min-w-0 break-words">{{ activeNotice.message }}</span>
            </span>
            <button
              type="button"
              data-testid="login-notice-close-btn"
              aria-label="关闭提示"
              title="关闭提示"
              class="solid-feedback-close inline-flex h-5.5 w-5.5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--solid-radius-sm)] border-none bg-transparent text-current opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]"
              @click="clearNotice"
            >
              <el-icon :size="13"><Close /></el-icon>
            </button>
          </div>
        </div>

        <!-- 认证表单主列（桌面 380px / 窄屏 400px） -->
        <div class="relative w-full max-w-[400px] min-[960px]:max-w-[380px]">
          <!-- 首屏防 CLS 视觉骨架遮罩（仅覆盖渲染前首次请求期间，不卸载底层真实表单 DOM） -->
          <div
            v-if="initialConfigPending"
            data-testid="login-config-skeleton"
            aria-busy="true"
            class="solid-login-skeleton absolute inset-0 z-10 bg-surface"
          >
            <div class="mb-6 flex h-14 flex-col justify-center">
              <div class="solid-skel-block h-6 w-36" />
              <div class="solid-skel-block mt-2.5 h-3.5 w-60" />
            </div>
            <div
              v-for="idx in skeletonFieldCount"
              :key="idx"
              class="mb-[22px] flex flex-col pt-1"
            >
              <div class="solid-skel-block mb-2.5 h-3.5 w-18" />
              <div class="solid-skel-block h-10 w-full" />
            </div>
            <div class="mb-5 flex h-6 items-center">
              <div class="solid-skel-block h-4 w-28" />
            </div>
            <div class="solid-skel-block h-10 w-full" />
          </div>

          <!-- 二阶段挑战工作区：命中扩展挑战时原地切换，保留顶部统一错误与锁定反馈层 -->
          <div v-if="activeChallenge" data-testid="login-challenge-panel">
            <component
              :is="getLoginChallengeSlotComponent(activeChallengeSlot)"
              v-if="activeChallengeSlot"
              :key="`${activeChallengeSlot.moduleId}:${activeChallengeSlot.key}:${activeChallenge.challengeToken}`"
              :context="loginChallengeContext"
              :challenge="activeChallenge"
              :submitting="submitting"
              :is-locked="isLocked"
              :is-ip-locked="isIpLocked"
              :submit-challenge-grant="submitChallengeGrant"
              :complete-authenticated-login="completeAuthenticatedLogin"
              :cancel-challenge="cancelChallenge"
              :report-error="reportError"
              :clear-error="clearError"
              :report-notice="reportNotice"
              :clear-notice="clearNotice"
            />
            <div
              v-else
              class="rounded-[var(--solid-radius-lg)] border border-border bg-surface p-5 text-center"
            >
              <p class="m-0 text-sm font-medium text-ink">当前环境未加载二阶段认证组件</p>
              <p class="mt-1.5 mb-4 text-xs text-ink-secondary">
                请刷新页面重试，或返回一阶段重新发起登录。
              </p>
              <el-button
                data-testid="login-challenge-fallback-cancel-btn"
                type="primary"
                plain
                @click="cancelChallenge"
              >
                返回重新登录
              </el-button>
            </div>
          </div>

          <div v-else>
          <!-- 锁定 56px 高度标题区：默认标题 vs 社交待绑定扩展覆盖层（0px 高度变化） -->
          <header class="mb-6 flex h-14 flex-col justify-center">
            <div
              v-if="loginOverlay"
              data-testid="login-overlay-banner"
              role="status"
              class="border-l-[3px] border-primary pl-3"
            >
              <div class="flex h-7 items-center justify-between gap-2">
                <div class="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    class="inline-flex h-5 shrink-0 items-center rounded-[var(--solid-radius-sm)] border border-[var(--solid-primary-border)] bg-primary-soft px-1.5 text-[11px] font-semibold text-primary"
                  >
                    账号绑定
                  </span>
                  <h1
                    :title="loginOverlay.title"
                    class="m-0 min-w-0 flex-1 truncate text-base font-semibold leading-7 text-ink"
                  >
                    {{ loginOverlay.title }}
                  </h1>
                </div>
                <el-button
                  data-testid="login-overlay-cancel-btn"
                  size="small"
                  link
                  type="primary"
                  class="shrink-0"
                  @click="cancelLoginOverlay"
                >
                  取消绑定
                </el-button>
              </div>
              <p
                v-if="loginOverlay.description"
                :title="loginOverlay.description"
                class="mt-1.5 mb-0 truncate text-[13px] leading-5 text-ink-secondary"
              >
                {{ loginOverlay.description }}
              </p>
            </div>

            <template v-else>
              <div class="flex h-7 items-center">
                <h1 class="m-0 text-[22px] font-semibold leading-7 tracking-tight text-ink">
                  {{ t('ui.login.title', '登录管理后台') }}
                </h1>
              </div>
              <p class="mt-1.5 mb-0 truncate text-[13px] leading-5 text-ink-secondary">
                {{ subtitleText }}
              </p>
            </template>
          </header>

          <!-- 扩展登录方式平级页签栏（仅存在可用 login-tab 扩展时按需渲染） -->
          <div
            v-if="loginTabSlots.length > 0"
            data-testid="login-tabs"
            role="tablist"
            aria-label="登录方式"
            class="mb-5 box-border flex h-[38px] items-center gap-1 rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] p-[3px]"
          >
            <button
              :ref="el => setTabButtonRef('password', el)"
              type="button"
              role="tab"
              data-testid="login-tab-password"
              :aria-selected="activeTabKey === 'password'"
              :class="[
                'h-[30px] min-w-0 flex-1 cursor-pointer truncate rounded-[var(--solid-radius-sm)] border-none px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]',
                activeTabKey === 'password'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'bg-transparent text-ink-secondary hover:text-ink',
              ]"
              @click="selectLoginTab('password')"
              @keydown="handleTabKeydown($event, 'password')"
            >
              密码登录
            </button>
            <button
              v-for="tab in loginTabSlots"
              :ref="el => setTabButtonRef(tab.key, el)"
              :key="`${tab.moduleId}:${tab.key}`"
              type="button"
              role="tab"
              :data-testid="`login-tab-${tab.key}`"
              :aria-selected="activeTabKey === tab.key"
              :class="[
                'h-[30px] min-w-0 flex-1 cursor-pointer truncate rounded-[var(--solid-radius-sm)] border-none px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]',
                activeTabKey === tab.key
                  ? 'bg-surface text-ink shadow-xs'
                  : 'bg-transparent text-ink-secondary hover:text-ink',
              ]"
              @click="selectLoginTab(tab.key)"
              @keydown="handleTabKeydown($event, tab.key)"
            >
              {{ tab.label }}
            </button>
          </div>

          <!-- 宿主顶部公共租户编码输入框（多租户启用时可见，切换页签保留已填值） -->
          <el-form
            v-if="captcha.tenantEnabled"
            ref="tenantFormRef"
            class="solid-login-form"
            :model="form"
            :rules="tenantFormRules"
            :validate-on-rule-change="false"
            :hide-required-asterisk="true"
            label-position="top"
            @submit.prevent
          >
            <el-form-item label="租户编码" prop="tenantCode">
              <template #label>
                <span>租户编码</span>
                <span
                  v-if="isTenantCodeLocked"
                  data-testid="login-tenant-locked-badge"
                  title="社交首登待绑定流程已锁定目标租户"
                  class="inline-flex h-5 items-center rounded-[var(--solid-radius-sm)] bg-primary-soft px-1.5 text-xs font-medium leading-none text-primary"
                >
                  已锁定
                </span>
              </template>
              <el-input
                ref="tenantInputRef"
                v-model="form.tenantCode"
                data-testid="login-tenant-input"
                size="large"
                :clearable="!isTenantCodeLocked"
                :readonly="isTenantCodeLocked"
                :disabled="isTenantCodeLocked"
                maxlength="32"
                :placeholder="t('ui.login.tenantPlaceholder', '请输入租户编码（默认 000000）')"
                :prefix-icon="OfficeBuilding"
                @input="handleTenantInput"
                @keydown.enter="handleTenantEnterKey"
              />
            </el-form-item>
          </el-form>

          <el-form
            v-if="activeTabKey === 'password'"
            ref="formRef"
            class="solid-login-form"
            :model="form"
            :rules="formRules"
            :validate-on-rule-change="false"
            :hide-required-asterisk="true"
            label-position="top"
            @submit.prevent="handleSubmit"
          >
            <el-form-item label="登录账号" prop="username">
              <el-input
                v-model="form.username"
                data-testid="login-username-input"
                size="large"
                clearable
                maxlength="64"
                autocomplete="username"
                :placeholder="t('ui.login.usernamePlaceholder', '请输入登录账号')"
                :prefix-icon="User"
                @input="clearTransientFeedback"
                @keydown.enter="handleEnterKey"
              />
            </el-form-item>

            <el-form-item label="登录密码" prop="password">
              <template #label>
                <span>登录密码</span>
                <span
                  v-if="capsLockActive"
                  data-testid="login-capslock-hint"
                  title="键盘大写锁定已开启，请注意密码大小写"
                  class="inline-flex h-5 items-center gap-1 rounded-[var(--solid-radius-sm)] bg-[var(--solid-warning-soft)] px-1.5 text-xs font-medium leading-none text-warning"
                >
                  <el-icon :size="12"><Warning /></el-icon>
                  <span>大写锁定已开启</span>
                </span>
              </template>
              <el-input
                v-model="form.password"
                data-testid="login-password-input"
                size="large"
                type="password"
                show-password
                maxlength="64"
                autocomplete="current-password"
                :placeholder="t('ui.login.passwordPlaceholder', '请输入登录密码')"
                :prefix-icon="Lock"
                @input="clearTransientFeedback"
                @keydown="detectCapsLock"
                @keyup="detectCapsLock"
                @blur="capsLockActive = false"
                @keydown.enter="handleEnterKey"
              />
            </el-form-item>

            <el-form-item v-if="captcha.enabled" label="图形验证码" prop="captchaCode">
              <div class="grid w-full grid-cols-[1fr_130px] items-start gap-2.5">
                <el-input
                  v-model="form.captchaCode"
                  data-testid="login-captcha-input"
                  size="large"
                  clearable
                  maxlength="8"
                  :placeholder="t('ui.login.captchaPlaceholder', '请输入验证码')"
                  :prefix-icon="Key"
                  @input="clearTransientFeedback"
                  @keydown.enter="handleEnterKey"
                />
                <AtengCaptcha
                  type="image"
                  :image-src="captcha.imageBase64"
                  :refresh="loadCaptcha"
                  image-width="130px"
                  image-height="40px"
                />
              </div>
            </el-form-item>

            <div class="mb-5 flex h-6 items-center justify-start text-[13px] text-ink-regular">
              <el-checkbox
                v-model="rememberAccount"
                name="rememberAccount"
                data-testid="login-remember-checkbox"
              >
                {{ rememberAccountText }}
              </el-checkbox>
            </div>

            <el-button
              v-idempotent="{ handler: handleSubmit, feedback: false }"
              data-testid="login-submit-btn"
              type="primary"
              size="large"
              native-type="button"
              class="tabular-nums w-full"
              :loading="submitting"
              :disabled="submitDisabled"
            >
              {{ submitButtonText }}
            </el-button>
          </el-form>

          <component
            :is="getLoginTabSlotComponent(activeExtensionTab)"
            v-else-if="activeExtensionTab"
            :key="`${activeExtensionTab.moduleId}:${activeExtensionTab.key}`"
            :context="loginTabContext"
            :slot-key="activeExtensionTab.key"
            :tenant-enabled="captcha.tenantEnabled"
            :tenant-code="form.tenantCode"
            :captcha-enabled="captcha.enabled"
            :captcha-key="captcha.captchaKey"
            :captcha-image-base64="captcha.imageBase64"
            :is-ip-locked="isIpLocked"
            :is-locked="isLocked"
            :mark-captcha-consumed="markCaptchaConsumed"
            :config-ready="captchaReady"
            :submitting="submitting"
            :refresh-captcha="loadCaptcha"
            :submit-grant-login="submitGrantLogin"
            :report-error="reportError"
            :clear-error="clearError"
            :report-notice="reportNotice"
            :clear-notice="clearNotice"
            :on-tenant-unavailable="onTenantUnavailable"
            :validate-tenant-code="validateTenantCode"
          />

          <SolidSlotOutlet
            target="login-extra"
            :slot-props="{
              tenantEnabled: captcha.tenantEnabled,
              tenantCode: form.tenantCode,
              configReady: captchaReady,
              submitting,
              isLocked,
              isIpLocked,
              validateTenantCode,
              reportError,
              clearError,
              onTenantUnavailable,
              setLoginOverlay,
              clearLoginOverlay,
              }"
            />
          </div>
        </div>
      </div>

      <footer
        data-testid="login-footer"
        class="box-border flex h-11 shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-6 text-xs text-ink-muted"
      >
        <span class="font-mono-data">{{ BRAND_CONFIG.version }}</span>
        <span aria-hidden="true">·</span>
        <span>{{ runtimeModeText }}</span>
        <span aria-hidden="true">·</span>
        <span>{{ BRAND_CONFIG.footerBrandText }}</span>
      </footer>
    </section>
  </main>
</template>

<style scoped>
.solid-login-auth-stage {
  padding-top: clamp(64px, 7vh, 88px);
}

@media (min-width: 960px) {
  .solid-login-auth-stage {
    padding-top: clamp(72px, 10vh, 116px);
  }
}

.solid-feedback-banner {
  box-shadow: var(--solid-shadow-floating);
  background-color: var(--solid-bg-surface);
}

.solid-feedback-banner--danger {
  border-color: var(--solid-danger-border);
  background-image: linear-gradient(var(--solid-danger-soft), var(--solid-danger-soft));
  color: var(--solid-danger);
}

.solid-feedback-banner--success {
  border-color: var(--solid-success-border);
  background-image: linear-gradient(var(--solid-success-soft), var(--solid-success-soft));
  color: var(--solid-success);
}

.solid-feedback-close:hover {
  background-color: var(--solid-border-light);
}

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

.solid-skel-block {
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-subtle);
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    var(--solid-border-light) 50%,
    transparent 100%
  );
  background-size: 200% 100%;
  animation: solid-login-shimmer 1.3s ease-in-out infinite;
}

@keyframes solid-login-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .solid-skel-block {
    animation: none;
  }
}
</style>
