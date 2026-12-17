import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FormInstance, FormRules } from 'element-plus';
import { BusinessException, type Result } from '@atengk/core';
import { getCaptcha, type AdminLoginVO, type CaptchaVO, type LoginLockDetailVO } from '@/api/auth';
import type {
  SolidGrantLoginPayload,
  SolidLoginChallengeContext,
  SolidLoginNoticePayload,
  SolidLoginOverlay,
} from '@/extensions/types';
import { resolveAuthenticatedRedirectTarget } from '@/router/guards';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import {
  awaitAllSettledRequests,
  resolveContextualErrorMessage,
  resolveErrorMessage,
} from '@/utils/http';
import { useSolidI18n } from '@/utils/locale';

/**
 * 管理端登录认证编排 Hook：
 * 管理前哨安全配置/图形验证码拉取、记住账号持久化、101004 账户/IP 双维度锁定倒计时与安全跳转。
 *
 * @author Ateng
 * @since 2026-11-25
 */

import { LOGIN_REMEMBER_STORAGE_KEY } from '@/config/brand';

export { LOGIN_REMEMBER_STORAGE_KEY };

const DEFAULT_TENANT_CODE = '000000';
const TENANT_CODE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const CODE_LOGIN_LOCKED = 101004;
const CODE_TENANT_UNAVAILABLE = 101005;
const DEFAULT_MFA_VERIFY_EXPIRE_SECONDS = 300;
const DEFAULT_MFA_SETUP_EXPIRE_SECONDS = 600;

interface RememberedAccount {
  remember: boolean;
  tenantCode: string;
  username: string;
}

export interface UseLoginAuthOptions {
  /** 登录表单实例引用，提交前触发客户端校验 */
  formRef: Ref<FormInstance | undefined>;
  /** 宿主顶部公共租户表单实例引用（切页签共享校验） */
  tenantFormRef?: Ref<FormInstance | undefined>;
  /** 101005 租户不可用错误时聚焦租户输入框的回调 */
  onTenantUnavailable?: () => void;
}

function readRememberedAccount(): RememberedAccount | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(LOGIN_REMEMBER_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<RememberedAccount>;
    if (!parsed || typeof parsed.username !== 'string') {
      return null;
    }
    return {
      remember: Boolean(parsed.remember),
      tenantCode:
        typeof parsed.tenantCode === 'string' && parsed.tenantCode.trim()
          ? parsed.tenantCode.trim()
          : DEFAULT_TENANT_CODE,
      username: parsed.username.trim(),
    };
  } catch {
    return null;
  }
}

function writeRememberedAccount(payload: RememberedAccount | null): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    if (!payload) {
      localStorage.removeItem(LOGIN_REMEMBER_STORAGE_KEY);
      return;
    }
    // 安全底线：仅持久化勾选状态、租户编码与账号名，严禁存储密码
    localStorage.setItem(
      LOGIN_REMEMBER_STORAGE_KEY,
      JSON.stringify({
        remember: payload.remember,
        tenantCode: payload.tenantCode,
        username: payload.username,
      }),
    );
  } catch {
    // 本地存储受限时静默忽略
  }
}

function padTwo(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

function formatChineseCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${padTwo(mins)}分${padTwo(secs)}秒`;
}

function formatClockCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${padTwo(mins)}:${padTwo(secs)}`;
}

function extractLockDetail(error: unknown): LoginLockDetailVO | undefined {
  if (!(error instanceof BusinessException) || error.code !== CODE_LOGIN_LOCKED) {
    return undefined;
  }
  const causeResult = error.cause as Result<LoginLockDetailVO> | undefined;
  const detail = causeResult?.data;
  if (
    detail &&
    (detail.lockType === 'ACCOUNT' || detail.lockType === 'IP') &&
    typeof detail.remainSeconds === 'number'
  ) {
    return detail;
  }
  return undefined;
}

function resolveFriendlyLoginError(
  error: unknown,
  loginSucceeded: boolean,
  fallbackMessage = '登录认证失败，请检查服务连接或核对后重试',
): string {
  if (typeof error === 'string') {
    const trimmed = error.trim();
    return trimmed || fallbackMessage;
  }
  // 登录提交阶段遇 101005 由 http 拦截器豁免全局登出与弹窗，须在表单内联展示具体租户不可用原因
  if (!loginSucceeded && error instanceof BusinessException && error.code === CODE_TENANT_UNAVAILABLE) {
    return resolveErrorMessage(error, '当前所属租户不可用，请联系管理员');
  }
  return resolveContextualErrorMessage(error, fallbackMessage);
}

/**
 * 构建登录认证流程所需的响应式状态、校验规则与提交流程动作。
 *
 * @param options 表单引用与异常聚焦回调配置
 * @returns 登录表单模型、验证码状态、错误倒计时文案与提交/刷新动作
 */
export function useLoginAuth(options: UseLoginAuthOptions) {
  const route = useRoute();
  const router = useRouter();
  const authStore = useAuthStore();
  const permissionStore = usePermissionStore();
  const { t } = useSolidI18n();

  const loginConfigLoaded = ref<boolean>(false);
  const hasAttemptedLoginConfig = ref<boolean>(false);
  const captchaReady = ref<boolean>(false);
  const captchaLoading = ref<boolean>(false);
  const initialConfigPending = computed<boolean>(
    () => !hasAttemptedLoginConfig.value && captchaLoading.value,
  );
  const captchaConfigError = ref<string>('');
  const captcha = reactive<CaptchaVO>({
    enabled: false,
    tenantEnabled: authStore.tenantEnabled,
    captchaKey: '',
    imageBase64: '',
    expireSeconds: 120,
  });
  const tenantModeResolved = computed<boolean>(
    () => captchaReady.value || authStore.tenantEnabledKnown,
  );

  const remembered = readRememberedAccount();
  const form = reactive({
    tenantCode: remembered?.tenantCode ?? DEFAULT_TENANT_CODE,
    username: remembered?.username ?? '',
    password: '',
    captchaCode: '',
  });
  const rememberAccount = ref<boolean>(remembered ? remembered.remember : true);
  const tenantCodeTouched = ref<boolean>(false);

  const submitting = ref<boolean>(false);
  const loginErrorMessage = ref<string>('');
  const activeNotice = ref<{ message: string; testId: string } | null>(null);
  const loginOverlay = ref<SolidLoginOverlay | null>(null);
  const activeChallenge = ref<SolidLoginChallengeContext | null>(null);
  let pendingRememberAccount: RememberedAccount | null | undefined;
  const isTenantCodeLocked = computed<boolean>(() =>
    Boolean(captcha.tenantEnabled && loginOverlay.value?.lockedTenantCode?.trim()),
  );
  const lockDetail = reactive<{ type: 'ACCOUNT' | 'IP' | null; remainSeconds: number }>({
    type: null,
    remainSeconds: 0,
  });
  let lockIntervalTimer: ReturnType<typeof setInterval> | undefined;

  const tenantFormRules = computed<FormRules>(() => ({
    tenantCode: captcha.tenantEnabled
      ? [
          {
            required: true,
            validator: (_rule, value: string, callback) => {
              const trimmed = (value ?? '').trim();
              if (!trimmed) {
                callback(new Error('请输入租户编码'));
                return;
              }
              if (!TENANT_CODE_PATTERN.test(trimmed)) {
                callback(new Error('租户编码须为 1~32 位字母、数字、_ 或 -'));
                return;
              }
              callback();
            },
            trigger: 'blur',
          },
        ]
      : [],
  }));

  const formRules = computed<FormRules>(() => ({
    username: [
      {
        required: true,
        validator: (_rule, value: string, callback) => {
          const trimmed = (value ?? '').trim();
          if (!trimmed) {
            callback(new Error('请输入登录账号'));
            return;
          }
          if (trimmed.length < 2 || trimmed.length > 64) {
            callback(new Error('账号长度为 2~64 个字符'));
            return;
          }
          callback();
        },
        trigger: 'blur',
      },
    ],
    password: [
      { required: true, message: '请输入登录密码', trigger: 'blur' },
      { max: 64, message: '密码长度不能超过 64 个字符', trigger: 'blur' },
    ],
    captchaCode: captcha.enabled
      ? [
          {
            required: true,
            validator: (_rule, value: string, callback) => {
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
  }));

  const isLocked = computed<boolean>(() => lockDetail.remainSeconds > 0);
  const isIpLocked = computed<boolean>(
    () => lockDetail.type === 'IP' && lockDetail.remainSeconds > 0,
  );
  const submitDisabled = computed<boolean>(
    () => !captchaReady.value || submitting.value || isLocked.value,
  );

  const activeErrorText = computed<string>(() => {
    if (isLocked.value) {
      const scopeLabel =
        lockDetail.type === 'IP'
          ? '当前客户端 IP 请求失败过多'
          : '连续登录失败次数过多，当前账号已锁定';
      return `${scopeLabel}，请在 ${formatChineseCountdown(lockDetail.remainSeconds)} 后重试`;
    }
    return loginErrorMessage.value;
  });

  const submitButtonText = computed<string>(() => {
    if (submitting.value) {
      return '登录中...';
    }
    if (isLocked.value) {
      return `已锁定 (${formatClockCountdown(lockDetail.remainSeconds)})`;
    }
    return t('ui.login.submit', '登录');
  });

  function clearLockTimer(): void {
    if (lockIntervalTimer !== undefined) {
      clearInterval(lockIntervalTimer);
      lockIntervalTimer = undefined;
    }
  }

  function resetLockState(): void {
    clearLockTimer();
    lockDetail.type = null;
    lockDetail.remainSeconds = 0;
  }

  function startLockCountdown(detail: LoginLockDetailVO): void {
    clearLockTimer();
    lockDetail.type = detail.lockType;
    lockDetail.remainSeconds = Math.max(1, Math.ceil(detail.remainSeconds));
    lockIntervalTimer = setInterval(() => {
      if (lockDetail.remainSeconds <= 1) {
        resetLockState();
        loginErrorMessage.value = '';
        return;
      }
      lockDetail.remainSeconds -= 1;
    }, 1_000);
  }

  watch([() => form.username, () => form.tenantCode], () => {
    // 账号维度锁定：一旦用户修改账号或租户编码，立即解除客户端倒计时恢复可提交态；IP 维度锁保持至归零
    if (lockDetail.type === 'ACCOUNT' && lockDetail.remainSeconds > 0) {
      resetLockState();
      loginErrorMessage.value = '';
    }
  });

  async function fetchCaptchaPayload(): Promise<void> {
    const res = await getCaptcha();
    captcha.enabled = Boolean(res.enabled);
    captcha.tenantEnabled = Boolean(res.tenantEnabled);
    captcha.captchaKey = res.captchaKey ?? '';
    captcha.imageBase64 = res.imageBase64 ?? '';
    captcha.expireSeconds = res.expireSeconds ?? 120;
    form.captchaCode = '';
    authStore.setTenantEnabled(captcha.tenantEnabled);
  }

  function syncLockedTenantCode(): void {
    const lockedTenant = loginOverlay.value?.lockedTenantCode?.trim();
    if (captcha.tenantEnabled && lockedTenant) {
      form.tenantCode = lockedTenant;
      tenantCodeTouched.value = true;
    }
  }

  function setLoginOverlay(overlay: SolidLoginOverlay | null): void {
    loginOverlay.value = overlay;
    syncLockedTenantCode();
  }

  function clearLoginOverlay(): void {
    // 二次认证阶段登录表单及其扩展槽位会短暂卸载，保留 overlay 供挑战通过后清理绑定态或异常回退
    if (activeChallenge.value) {
      return;
    }
    loginOverlay.value = null;
  }

  function cancelLoginOverlay(): void {
    const current = loginOverlay.value;
    loginOverlay.value = null;
    if (current?.lockedTenantCode?.trim()) {
      form.tenantCode = remembered?.tenantCode ?? DEFAULT_TENANT_CODE;
      tenantCodeTouched.value = false;
    }
    loginErrorMessage.value = '';
    activeNotice.value = null;
    current?.onCancel?.();
  }

  function resolveMergedOverlayExtras(
    baseExtras?: Record<string, string>,
  ): Record<string, string> | undefined {
    const overlayExtras = loginOverlay.value?.extras ?? {};
    const merged: Record<string, string> = {
      ...overlayExtras,
      ...(baseExtras ?? {}),
    };
    return Object.keys(merged).length > 0 ? merged : undefined;
  }

  watch(
    () => captcha.tenantEnabled,
    () => {
      syncLockedTenantCode();
    },
  );

  function applyDefaultTenantCodeIfUntouched(): void {
    syncLockedTenantCode();
    if (captcha.tenantEnabled && !tenantCodeTouched.value && !form.tenantCode) {
      form.tenantCode = remembered?.tenantCode ?? DEFAULT_TENANT_CODE;
    }
  }

  async function runConfigRequest(task: () => Promise<void>): Promise<void> {
    if (captchaLoading.value) {
      return;
    }
    captchaLoading.value = true;
    try {
      await task();
      // 仅在请求成功后再清理错误提示，避免后端未启动重试时提示框瞬间卸载再回弹导致页面上下跳动
      captchaConfigError.value = '';
      captchaReady.value = true;
      applyDefaultTenantCodeIfUntouched();
    } catch {
      loginConfigLoaded.value = false;
      captchaReady.value = false;
      authStore.clearLoginConfig();
      captchaConfigError.value = '获取登录安全配置失败，请检查服务连接后点击重试';
    } finally {
      captchaLoading.value = false;
      hasAttemptedLoginConfig.value = true;
    }
  }

  /**
   * 拉取登录前置最小能力配置，并在启用图形验证码时继续拉取验证码图像。
   */
  async function loadLoginConfig(): Promise<void> {
    await runConfigRequest(async () => {
      const config = await authStore.fetchLoginConfig();
      captcha.tenantEnabled = Boolean(config.tenantEnabled);
      captcha.enabled = Boolean(config.captchaEnabled);
      if (captcha.enabled) {
        await fetchCaptchaPayload();
      } else {
        captcha.captchaKey = '';
        captcha.imageBase64 = '';
        form.captchaCode = '';
      }
      loginConfigLoaded.value = true;
    });
  }

  /**
   * 手动或失败后刷新图形验证码（若前置能力尚未就绪则先完整重拉 login-config）。
   */
  async function loadCaptcha(): Promise<void> {
    if (!loginConfigLoaded.value) {
      await loadLoginConfig();
      return;
    }
    await runConfigRequest(fetchCaptchaPayload);
  }

  function applyLoginError(error: unknown, loginSucceeded: boolean, fallbackMessage?: string): void {
    activeNotice.value = null;
    if (!loginSucceeded && error instanceof BusinessException && loginOverlay.value) {
      const currentOverlay = loginOverlay.value;
      if (currentOverlay.clearOnErrorCodes?.includes(error.code)) {
        loginOverlay.value = null;
        currentOverlay.onCancel?.();
      }
    }

    const lockInfo = extractLockDetail(error);
    if (lockInfo) {
      startLockCountdown(lockInfo);
    } else {
      loginErrorMessage.value = resolveFriendlyLoginError(error, loginSucceeded, fallbackMessage);
    }

    if (error instanceof BusinessException && error.code === CODE_TENANT_UNAVAILABLE) {
      options.onTenantUnavailable?.();
    }
  }

  /**
   * 供扩展登录页签统一上报前置交互异常（如 101001/101004/101005/112005）。
   *
   * @param error 捕获到的异常对象或可读提示文案
   * @param fallbackMessage 未解析到明确业务提示时的兜底文案
   */
  function reportError(error: unknown, fallbackMessage?: string): void {
    applyLoginError(error, false, fallbackMessage);
  }

  /**
   * 清理当前错误横幅与账号维度锁定倒计时（保留 IP 维度防爆破锁定）。
   */
  function clearError(): void {
    loginErrorMessage.value = '';
    if (lockDetail.type === 'ACCOUNT') {
      resetLockState();
    }
  }

  /**
   * 供扩展页签在宿主顶部呼吸带浮条上报成功或引导提示（锁定倒计时期间不覆盖锁定告警）。
   *
   * @param notice 通知正文或带 testId 的结构化载荷
   */
  function reportNotice(notice: string | SolidLoginNoticePayload): void {
    const rawMessage = typeof notice === 'string' ? notice : notice.message;
    const message = rawMessage.trim();
    if (!message) {
      activeNotice.value = null;
      return;
    }
    if (isLocked.value) {
      return;
    }
    const testId =
      typeof notice === 'string'
        ? 'login-notice-alert'
        : notice.testId?.trim() || 'login-notice-alert';
    loginErrorMessage.value = '';
    activeNotice.value = { message, testId };
  }

  /**
   * 清理当前扩展提示浮条。
   */
  function clearNotice(): void {
    activeNotice.value = null;
  }

  /**
   * 在用户修改输入时清理非锁定态瞬时报错与提示，不解除任何锁定倒计时。
   */
  function clearTransientFeedback(): void {
    loginErrorMessage.value = '';
    activeNotice.value = null;
  }

  async function validateTenantCode(): Promise<boolean> {
    if (!captcha.tenantEnabled) {
      return true;
    }
    if (options.tenantFormRef?.value) {
      return options.tenantFormRef.value
        .validate()
        .then(() => true)
        .catch(() => false);
    }
    const trimmed = form.tenantCode.trim();
    return Boolean(trimmed) && TENANT_CODE_PATTERN.test(trimmed);
  }

  async function finalizeAuthenticatedLogin(redirectQuery: unknown): Promise<void> {
    // 并行拉取认证身份与动态路由表，同步扩展受保护路由后按权限校验安全跳转
    await awaitAllSettledRequests([authStore.fetchUserInfo(), permissionStore.buildRoutes(router)]);
    permissionStore.syncExtensionProtectedRoutes(router, authStore.enabledExtensions);
    const targetPath = resolveAuthenticatedRedirectTarget(redirectQuery, permissionStore);
    await router.replace(targetPath);
  }

  function commitAuthenticatedPostLoginHooks(rememberPayload?: RememberedAccount | null): void {
    if (loginOverlay.value) {
      const completedOverlay = loginOverlay.value;
      loginOverlay.value = null;
      completedOverlay.onSuccess?.();
    }
    if (rememberPayload !== undefined) {
      writeRememberedAccount(rememberPayload);
    }
  }

  function enterMfaChallenge(result: AdminLoginVO, effectiveTenantCode: string): void {
    const challengeToken = result.mfaChallengeToken?.trim() ?? '';
    if (!challengeToken) {
      throw new Error('服务端未返回有效的二阶段认证挑战令牌，请重新登录');
    }
    const setupRequired = Boolean(result.mfaSetupRequired);
    const methods =
      Array.isArray(result.mfaMethods) && result.mfaMethods.length > 0
        ? result.mfaMethods.map(item => item.trim()).filter(Boolean)
        : setupRequired
          ? ['totp']
          : ['totp', 'recovery_code'];
    const rawExpire = result.mfaChallengeExpireSeconds;
    const expireSeconds =
      typeof rawExpire === 'number' && Number.isFinite(rawExpire) && rawExpire > 0
        ? Math.trunc(rawExpire)
        : setupRequired
          ? DEFAULT_MFA_SETUP_EXPIRE_SECONDS
          : DEFAULT_MFA_VERIFY_EXPIRE_SECONDS;

    clearError();
    activeNotice.value = null;
    form.captchaCode = '';
    activeChallenge.value = {
      challengeType: 'mfa',
      setupRequired,
      challengeToken,
      methods,
      expireSeconds,
      tenantCode: effectiveTenantCode,
    };
  }

  async function handleSubmit(): Promise<void> {
    if (submitDisabled.value) {
      return;
    }

    const [tenantValid, formValid] = await Promise.all([
      validateTenantCode(),
      options.formRef.value?.validate().catch(() => false),
    ]);
    if (!tenantValid || formValid === false) {
      return;
    }

    submitting.value = true;
    loginErrorMessage.value = '';
    activeNotice.value = null;
    const lockedTenant = loginOverlay.value?.lockedTenantCode?.trim();
    const effectiveTenantCode = captcha.tenantEnabled
      ? lockedTenant || form.tenantCode.trim()
      : DEFAULT_TENANT_CODE;
    const trimmedUsername = form.username.trim();
    const mergedExtras = resolveMergedOverlayExtras();
    const rememberPayload: RememberedAccount | null = rememberAccount.value
      ? {
          remember: true,
          tenantCode: effectiveTenantCode,
          username: trimmedUsername,
        }
      : null;

    let loginSucceeded = false;
    try {
      // 1. 发起账密认证请求；命中二阶段挑战时严禁写入会话态或持久化记住账号
      const result = await authStore.login({
        tenantCode: effectiveTenantCode,
        username: trimmedUsername,
        password: form.password,
        captchaKey: captcha.enabled ? captcha.captchaKey : undefined,
        captchaCode: captcha.enabled ? form.captchaCode.trim() : undefined,
        grantType: 'password',
        ...(mergedExtras ? { extras: mergedExtras } : {}),
      });
      if (result.mfaRequired) {
        pendingRememberAccount = rememberPayload;
        enterMfaChallenge(result, effectiveTenantCode);
        return;
      }

      loginSucceeded = true;
      pendingRememberAccount = undefined;
      commitAuthenticatedPostLoginHooks(rememberPayload);

      // 2. 初始化用户身份、动态菜单与扩展路由并跳转
      await finalizeAuthenticatedLogin(route.query.redirect);
    } catch (error) {
      // 凭据签发成功但身份或动态菜单拉取失败时回滚局部会话，避免登录页残留半登录态 Token
      if (loginSucceeded && authStore.isAuthenticated) {
        authStore.clearLocalSession(router);
      }

      applyLoginError(error, loginSucceeded);

      if (captcha.enabled) {
        form.captchaCode = '';
        await loadCaptcha();
      }
    } finally {
      submitting.value = false;
    }
  }

  /**
   * 供 `login-tab` 扩展页签统一提交非账密授权登录（由宿主拼接租户并收口挑战/锁定/跳转/回滚）。
   *
   * @param payload 扩展授权类型与通道专属参数
   */
  async function submitGrantLogin(payload: SolidGrantLoginPayload): Promise<void> {
    if (!captchaReady.value || submitting.value || isLocked.value) {
      return;
    }

    const tenantValid = await validateTenantCode();
    if (!tenantValid) {
      return;
    }

    submitting.value = true;
    loginErrorMessage.value = '';
    activeNotice.value = null;
    const lockedTenant = loginOverlay.value?.lockedTenantCode?.trim();
    const effectiveTenantCode = captcha.tenantEnabled
      ? lockedTenant || form.tenantCode.trim()
      : DEFAULT_TENANT_CODE;
    const mergedExtras = resolveMergedOverlayExtras(payload.extras) ?? {};

    let loginSucceeded = false;
    try {
      // 隐私底线：扩展授权登录严禁写入 rememberAccount，也不传账密与图形验证码字段
      const result = await authStore.login({
        tenantCode: effectiveTenantCode,
        grantType: payload.grantType,
        extras: mergedExtras,
      });
      if (result.mfaRequired) {
        pendingRememberAccount = undefined;
        enterMfaChallenge(result, effectiveTenantCode);
        return;
      }

      loginSucceeded = true;
      pendingRememberAccount = undefined;
      commitAuthenticatedPostLoginHooks();

      await finalizeAuthenticatedLogin(route.query.redirect);
    } catch (error) {
      if (loginSucceeded && authStore.isAuthenticated) {
        authStore.clearLocalSession(router);
      }
      applyLoginError(error, loginSucceeded);
    } finally {
      submitting.value = false;
    }
  }

  /**
   * 供 `login-challenge` 壳位提交二阶段挑战授权载荷（收口会话签发、强制首绑恢复码确认拦截与 101004 锁）。
   *
   * @param payload 二阶段挑战授权模式与凭据参数
   */
  async function submitChallengeGrant(payload: SolidGrantLoginPayload): Promise<void> {
    if (!activeChallenge.value || submitting.value || isLocked.value) {
      return;
    }

    submitting.value = true;
    loginErrorMessage.value = '';
    activeNotice.value = null;
    const challengeSnapshot = activeChallenge.value;

    let loginSucceeded = false;
    try {
      const result = await authStore.login({
        tenantCode: challengeSnapshot.tenantCode,
        grantType: payload.grantType,
        extras: { ...payload.extras },
      });
      loginSucceeded = true;
      const rememberPayload = pendingRememberAccount;
      pendingRememberAccount = undefined;
      commitAuthenticatedPostLoginHooks(rememberPayload);

      const recoveryCodes = Array.isArray(result.mfaRecoveryCodes)
        ? result.mfaRecoveryCodes.map(item => item.trim()).filter(Boolean)
        : [];
      if (recoveryCodes.length > 0) {
        // 强制首绑完成但需先展示 8 组恢复码给用户保存，暂不水合与跳转
        activeChallenge.value = {
          ...challengeSnapshot,
          recoveryCodes,
        };
        return;
      }

      await finalizeAuthenticatedLogin(route.query.redirect);
      activeChallenge.value = null;
    } catch (error) {
      if (loginSucceeded && authStore.isAuthenticated) {
        authStore.clearLocalSession(router);
      }
      applyLoginError(error, loginSucceeded);
    } finally {
      submitting.value = false;
    }
  }

  /**
   * 供 `login-challenge` 在用户确认恢复码已妥善保存后完成最终身份拉取与工作台跳转。
   */
  async function completeAuthenticatedLogin(): Promise<void> {
    if (!activeChallenge.value || submitting.value) {
      return;
    }
    if (!authStore.isAuthenticated) {
      activeChallenge.value = null;
      return;
    }
    submitting.value = true;
    loginErrorMessage.value = '';
    activeNotice.value = null;
    try {
      await finalizeAuthenticatedLogin(route.query.redirect);
      activeChallenge.value = null;
    } catch (error) {
      if (authStore.isAuthenticated) {
        authStore.clearLocalSession(router);
      }
      activeChallenge.value = null;
      applyLoginError(error, true);
    } finally {
      submitting.value = false;
    }
  }

  /**
   * 取消当前二阶段挑战并返回一阶段登录表单（保持 IP 维度防爆破锁定，刷新失效图形码）。
   */
  function cancelChallenge(): void {
    if (authStore.isAuthenticated) {
      authStore.clearLocalSession(router);
    }
    activeChallenge.value = null;
    pendingRememberAccount = undefined;
    loginErrorMessage.value = '';
    activeNotice.value = null;
    if (lockDetail.type === 'ACCOUNT') {
      resetLockState();
    }
    if (captcha.enabled) {
      form.captchaCode = '';
      void loadCaptcha();
    }
  }

  onMounted(() => {
    void loadLoginConfig();
  });

  onBeforeUnmount(() => {
    clearLockTimer();
  });

  return {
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
  };
}
