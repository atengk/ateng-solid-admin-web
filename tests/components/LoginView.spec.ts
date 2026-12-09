import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import ElementPlus from 'element-plus';
import AtengElementPlus from '@atengk/element-plus';
import { BusinessException, type Result } from '@atengk/core';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, CaptchaVO, LoginConfigVO, LoginLockDetailVO } from '@/api/auth';
import { solidSlotRegistry } from '@/extensions/registry';
import type { SolidSlotContext } from '@/extensions/types';
import { useAuthStore, TENANT_ENABLED_STORAGE_KEY } from '@/stores/auth';
import { BRAND_CONFIG } from '@/config/brand';
import { LOGIN_REMEMBER_STORAGE_KEY } from '@/views/login/useLoginAuth';
import LoginView from '@/views/login/index.vue';

/**
 * 管理端登录页（/login）Layer 3 组件契约测试：
 * 覆盖多租户显隐、login-config 最小能力探测、安全配置异常重试、CapsLock 提示、
 * 101004 ACCOUNT/IP 锁定倒计时差异化清除、AtengCaptcha `:refresh`、redirect 安全跳转及 login-extra 异步插槽。
 *
 * @author Ateng
 * @since 2026-11-25
 */

const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function createLoginRouter(): Router {
  const EmptyView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: LoginView },
      { path: '/dashboard', name: 'Dashboard', component: EmptyView },
      { path: '/profile', name: 'Profile', component: EmptyView },
    ],
  });
}

function createLoginConfigPayload(overrides: Partial<LoginConfigVO> = {}): LoginConfigVO {
  return {
    tenantEnabled: false,
    captchaEnabled: true,
    enabledGrantTypes: ['password'],
    loginExtensions: [],
    ...overrides,
  };
}

function createCaptchaPayload(overrides: Partial<CaptchaVO> = {}): CaptchaVO {
  return {
    enabled: true,
    tenantEnabled: false,
    captchaKey: 'cap-key-1',
    imageBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    expireSeconds: 120,
    ...overrides,
  };
}

function createProfile(): AdminProfileVO {
  return {
    userId: '1001',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-11-25 12:00:00',
  };
}

function createLockError(lockType: 'ACCOUNT' | 'IP', remainSeconds: number): BusinessException {
  const payload: Result<LoginLockDetailVO> = {
    code: 101004,
    msg: lockType === 'IP' ? 'IP 请求失败过多已锁定' : '账号连续失败已锁定',
    data: { lockType, remainSeconds },
  };
  return new BusinessException(101004, payload.msg, 'trace-lock', payload);
}

describe('LoginView (/login)', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    vi.useFakeTimers();
    pinia = createPinia();
    setActivePinia(pinia);
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hides tenant field when tenantEnabled=false and submits 000000 while excluding password from localStorage', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        enabledGrantTypes: ['password'],
        captchaEnabled: false,
        tenantEnabled: false,
      }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha');
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-single',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    const singleWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(captchaSpy).not.toHaveBeenCalled();

    // 校验桌面深岩面板与窄屏头均使用统一 BrandLogo 组合标（无占位 'S' 方块）
    const logoMarks = singleWrapper.findAll('[data-testid="brand-logo-mark"]');
    const wordmarks = singleWrapper.findAll('[data-testid="brand-logo-wordmark"]');
    expect(logoMarks).toHaveLength(2);
    expect(wordmarks.map(w => w.text())).toEqual([BRAND_CONFIG.shortName, BRAND_CONFIG.shortName]);
    expect(logoMarks.some(m => m.classes().includes('brand-mark-dark-panel'))).toBe(true);
    expect(logoMarks.some(m => m.classes().includes('brand-mark-primary'))).toBe(true);

    // 校验全屏双栏分屏结构与信息降噪规范：单一 ThemeToggle、无必填星号与技术行话、底部页脚呈单租户态
    expect(singleWrapper.find('[data-testid="login-stage"]').exists()).toBe(true);
    expect(singleWrapper.find('[data-testid="login-brand-panel"]').exists()).toBe(true);
    expect(singleWrapper.find('[data-testid="login-brand-panel"]').text()).toContain(
      BRAND_CONFIG.subSlogan,
    );
    expect(singleWrapper.findAll('[data-testid="theme-toggle-btn"]')).toHaveLength(1);
    expect(singleWrapper.find('[data-testid="login-footer"]').text()).toContain(
      '平台单租户模式',
    );
    expect(singleWrapper.text()).toContain('请输入账号凭据以进入控制台');
    expect(singleWrapper.find('[data-testid="login-remember-checkbox"]').text().trim()).toBe('记住账号');
    expect(singleWrapper.text()).not.toContain('会话令牌严格按租户作用域隔离');
    expect(singleWrapper.findAll('.el-form-item.is-no-asterisk').length).toBeGreaterThanOrEqual(2);

    expect(singleWrapper.find('[data-testid="login-tenant-input"]').exists()).toBe(false);
    expect(singleWrapper.find('[data-testid="login-captcha-input"]').exists()).toBe(false);

    // 仅输入空格的账号应被去首尾空格校验拦截
    await singleWrapper.find('[data-testid="login-username-input"]').setValue('   ');
    await singleWrapper.find('[data-testid="login-password-input"]').setValue('Ateng@2026');
    await singleWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();
    expect(loginSpy).not.toHaveBeenCalled();

    await singleWrapper.find('[data-testid="login-username-input"]').setValue('superadmin');
    await singleWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenCalledWith(
      expect.objectContaining({ tenantCode: '000000', username: 'superadmin' }),
    );
    // 安全约定：localStorage 中绝不写入明文或可逆密码
    const rawSaved = localStorage.getItem(LOGIN_REMEMBER_STORAGE_KEY) ?? '';
    expect(rawSaved).not.toContain('Ateng@2026');
    expect(router.currentRoute.value.path).toBe('/dashboard');
  });

  it('shows prefilled 000000 tenant input, validates whitespace, focuses tenant input on 101005, and refreshes captcha on non-lock error', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let seq = 0;
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({ captchaEnabled: true, tenantEnabled: true }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha').mockImplementation(async () => {
      seq += 1;
      return createCaptchaPayload({ enabled: true, tenantEnabled: true, captchaKey: `t-${seq}` });
    });
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(new BusinessException(101005, '租户已被禁用', 'trace-tenant'));

    const multiWrapper = trackWrapper(
      mount(LoginView, {
        attachTo: document.body,
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    const tenantInput = multiWrapper.find('[data-testid="login-tenant-input"]');
    expect(tenantInput.exists()).toBe(true);
    expect((tenantInput.element as HTMLInputElement).value).toBe('000000');
    expect(multiWrapper.find('[data-testid="login-footer"]').text()).toContain('SaaS 多租户模式');
    expect(multiWrapper.text()).toContain('请输入租户编码与账号凭据以进入控制台');
    expect(multiWrapper.find('[data-testid="login-remember-checkbox"]').text().trim()).toBe(
      '记住账号与租户',
    );

    // 仅空格的验证码不可绕过客户端必填校验
    await multiWrapper.find('[data-testid="login-username-input"]').setValue('superadmin');
    await multiWrapper.find('[data-testid="login-password-input"]').setValue('Ateng@2026');
    await multiWrapper.find('[data-testid="login-captcha-input"]').setValue('   ');
    await multiWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();
    expect(loginSpy).not.toHaveBeenCalled();

    // 含首尾空格的合法租户编码应去空格后正常提交，并在 101005 时自动聚焦租户框与刷新验证码
    await tenantInput.setValue(' 10002 ');
    await multiWrapper.find('[data-testid="login-captcha-input"]').setValue('8888');
    await multiWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenCalledWith(
      expect.objectContaining({ tenantCode: '10002', captchaCode: '8888' }),
    );
    expect(multiWrapper.find('[data-testid="login-error-alert"]').text()).toContain('租户已被禁用');
    expect(document.activeElement).toBe(tenantInput.element);
    expect(captchaSpy).toHaveBeenCalledTimes(2);
  });

  it('clears ACCOUNT lock countdown when editing username/tenantCode but preserves IP lock countdown', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let seq = 0;
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({ captchaEnabled: true, tenantEnabled: false }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha').mockImplementation(async () => {
      seq += 1;
      return createCaptchaPayload({ captchaKey: `cap-${seq}` });
    });

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="login-username-input"]').setValue('alice');
    await wrapper.find('[data-testid="login-password-input"]').setValue('wrong');
    await wrapper.find('[data-testid="login-captcha-input"]').setValue('1234');

    // 1. 触发 ACCOUNT 维度 101004 锁定：启动倒计时并自动刷新验证码
    vi.spyOn(authApi, 'login').mockRejectedValueOnce(createLockError('ACCOUNT', 120));
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(captchaSpy).toHaveBeenCalledTimes(2);
    expect(
      (wrapper.find('[data-testid="login-captcha-input"]').element as HTMLInputElement).value,
    ).toBe('');
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('02分00秒');
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeDefined();

    // 推进 1 秒验证实时倒计时跳动
    await vi.advanceTimersByTimeAsync(1_000);
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('01分59秒');

    // 修改账号即刻解除 ACCOUNT 维度倒计时
    await wrapper.find('[data-testid="login-username-input"]').setValue('bob');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeUndefined();

    // 2. 触发 IP 维度 101004 锁定：修改账号仍保持倒计时禁用
    await wrapper.find('[data-testid="login-captcha-input"]').setValue('5678');
    vi.spyOn(authApi, 'login').mockRejectedValueOnce(createLockError('IP', 65));
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('01分05秒');
    await wrapper.find('[data-testid="login-username-input"]').setValue('charlie');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeDefined();
  });

  it('refreshes captcha when clicking AtengCaptcha image and respects redirect allowlist after login', async () => {
    const router = createLoginRouter();
    await router.push('/login?redirect=/profile');
    await router.isReady();

    let callNum = 0;
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({ captchaEnabled: true, tenantEnabled: false }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha').mockImplementation(async () => {
      callNum += 1;
      return createCaptchaPayload({ captchaKey: `k-${callNum}` });
    });

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(captchaSpy).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-testid="login-captcha-input"]').setValue('abcd');
    await wrapper.find('.at-captcha__image-box').trigger('click');
    await flushPromises();

    expect(captchaSpy).toHaveBeenCalledTimes(2);
    expect(
      (wrapper.find('[data-testid="login-captcha-input"]').element as HTMLInputElement).value,
    ).toBe('');

    const authStore = useAuthStore();
    vi.spyOn(authStore, 'login').mockResolvedValue({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-ok',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    await wrapper.find('[data-testid="login-username-input"]').setValue('superadmin');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Ateng@2026');
    await wrapper.find('[data-testid="login-captcha-input"]').setValue('wxyz');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/profile');
  });

  it('disables submit when loginConfig fails until retried, shows CapsLock warning, and blocks unsafe redirect', async () => {
    const router = createLoginRouter();
    await router.push('/login?redirect=https://evil.example/phish');
    await router.isReady();

    const loginConfigSpy = vi
      .spyOn(authApi, 'getLoginConfig')
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(
        createLoginConfigPayload({ captchaEnabled: false, tenantEnabled: false }),
      );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha');

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeDefined();

    await wrapper.find('[data-testid="login-captcha-retry-btn"]').trigger('click');
    await flushPromises();
    expect(loginConfigSpy).toHaveBeenCalledTimes(2);
    expect(captchaSpy).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeUndefined();

    // CapsLock 状态提示检测（happy-dom 原生 KeyboardEvent 未实现 getModifierState，显式注入标准方法）
    const pwdInput = wrapper.find('[data-testid="login-password-input"]');
    const capsEvent = new KeyboardEvent('keydown', { key: 'A', bubbles: true });
    Object.defineProperty(capsEvent, 'getModifierState', {
      value: (modifier: string) => modifier === 'CapsLock',
    });
    pwdInput.element.dispatchEvent(capsEvent);
    await flushPromises();
    expect(wrapper.find('[data-testid="login-capslock-hint"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-capslock-hint"]').text()).toBe('大写锁定已开启');
    expect(wrapper.find('[data-testid="login-capslock-hint"]').element.closest('.el-form-item__label')).not.toBeNull();

    const authStore = useAuthStore();
    vi.spyOn(authStore, 'login').mockResolvedValue({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-safe',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    await wrapper.find('[data-testid="login-username-input"]').setValue('superadmin');
    await pwdInput.setValue('Ateng@2026');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/dashboard');
  });

  it('keeps config error banner mounted with loading retry button while retry request is pending', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let rejectRetry: ((reason?: unknown) => void) | undefined;
    const retryPending = new Promise<LoginConfigVO>((_resolve, reject) => {
      rejectRetry = reject;
    });

    vi.spyOn(authApi, 'getLoginConfig')
      .mockRejectedValueOnce(new Error('network down'))
      .mockReturnValueOnce(retryPending);

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);

    await wrapper.find('[data-testid="login-captcha-retry-btn"]').trigger('click');

    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-captcha-retry-btn"]').classes()).toContain('is-loading');

    rejectRetry?.(new Error('still down'));
    await flushPromises();

    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-captcha-retry-btn"]').classes()).not.toContain(
      'is-loading',
    );
  });

  it('clears ACCOUNT lock countdown on tenantCode edit and rolls back token if post-login init fails', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({ captchaEnabled: false, tenantEnabled: true }),
    );

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="login-username-input"]').setValue('alice');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Wrong@123');
    vi.spyOn(authApi, 'login').mockRejectedValueOnce(createLockError('ACCOUNT', 90));
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeDefined();

    // 修改租户编码同样立即解除 ACCOUNT 维度锁定倒计时
    await wrapper.find('[data-testid="login-tenant-input"]').setValue('10002');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-submit-btn"]').attributes('disabled')).toBeUndefined();

    // 登录后拉取身份信息失败时应自动回滚已签发的局部 Token，防止滞留半登录态
    vi.spyOn(authApi, 'login').mockResolvedValueOnce({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-half',
      expireIn: 7200,
      tenantId: '10002',
      tenantName: '租赁测试',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockRejectedValueOnce(
      new BusinessException(500, '系统繁忙，请稍后再试', 't-500'),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce([]);

    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(useAuthStore().isAuthenticated).toBe(false);
    const alertText = wrapper.find('[data-testid="login-error-alert"]').text();
    expect(alertText).toContain('登录认证失败');
    expect(alertText).not.toContain('系统繁忙');
    expect(router.currentRoute.value.path).toBe('/login');
  });

  it('renders multi-tenant input immediately on first frame from localStorage cache before getLoginConfig settles (#71)', async () => {
    localStorage.setItem(TENANT_ENABLED_STORAGE_KEY, 'true');
    const cachedPinia = createPinia();
    setActivePinia(cachedPinia);
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let resolveConfig!: (payload: LoginConfigVO) => void;
    vi.spyOn(authApi, 'getLoginConfig').mockImplementationOnce(
      () =>
        new Promise<LoginConfigVO>(resolve => {
          resolveConfig = resolve;
        }),
    );
    vi.spyOn(authApi, 'getCaptcha').mockResolvedValue(
      createCaptchaPayload({ enabled: true, tenantEnabled: true }),
    );

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [cachedPinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await Promise.resolve();

    // getLoginConfig 尚未返回时，应依据已知缓存直接渲染多租户输入框与模式标识，避免首帧闪变
    expect(wrapper.find('[data-testid="login-tenant-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-remember-checkbox"]').text().trim()).toBe(
      '记住账号与租户',
    );
    expect(wrapper.find('[data-testid="login-footer"]').text()).toContain('SaaS 多租户模式');

    resolveConfig(createLoginConfigPayload({ captchaEnabled: true, tenantEnabled: true }));
    await flushPromises();

    expect(wrapper.find('[data-testid="login-tenant-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-footer"]').text()).toContain('SaaS 多租户模式');
  });

  it('renders neutral runtime mode placeholder on cold start before getLoginConfig settles (#71)', async () => {
    localStorage.removeItem(TENANT_ENABLED_STORAGE_KEY);
    const coldPinia = createPinia();
    setActivePinia(coldPinia);
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let resolveConfig!: (payload: LoginConfigVO) => void;
    vi.spyOn(authApi, 'getLoginConfig').mockImplementationOnce(
      () =>
        new Promise<LoginConfigVO>(resolve => {
          resolveConfig = resolve;
        }),
    );
    vi.spyOn(authApi, 'getCaptcha').mockResolvedValue(
      createCaptchaPayload({ enabled: true, tenantEnabled: true }),
    );

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [coldPinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await Promise.resolve();

    // 冷启动且无本地缓存时，页脚显示中性检测文案而非错标为单租户模式
    expect(wrapper.find('[data-testid="login-tenant-input"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-remember-checkbox"]').text().trim()).toBe('记住账号');
    expect(wrapper.find('[data-testid="login-footer"]').text()).toContain('运行模式检测中...');
    expect(wrapper.find('[data-testid="login-footer"]').text()).not.toContain('平台单租户模式');

    resolveConfig(createLoginConfigPayload({ captchaEnabled: true, tenantEnabled: true }));
    await flushPromises();

    expect(wrapper.find('[data-testid="login-tenant-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-remember-checkbox"]').text().trim()).toBe(
      '记住账号与租户',
    );
    expect(wrapper.find('[data-testid="login-footer"]').text()).toContain('SaaS 多租户模式');
  });

  it('mounts login-extra async extension slots only when enabled in loginConfig without loading disabled modules', async () => {
    const otpLoader = vi.fn(async () => ({
      default: defineComponent({
        name: 'OtpLoginExtraStub',
        props: {
          context: { type: Object as () => SolidSlotContext, required: true },
          tenantCode: { type: String, default: '' },
        },
        template:
          '<div data-testid="ext-otp-login-widget">otp:{{ context.loginExtensionMetadata["auth-otp"]?.channels?.join(",") }}:{{ tenantCode }}</div>',
      }),
    }));
    const socialLoader = vi.fn(async () => ({
      default: defineComponent({
        name: 'SocialLoginExtraStub',
        template: '<div data-testid="ext-social-login-widget">social</div>',
      }),
    }));

    solidSlotRegistry.registerModule({
      id: 'auth-otp',
      slots: [{ target: 'login-extra', key: 'otp-trigger', order: 10, loader: otpLoader }],
    });
    solidSlotRegistry.registerModule({
      id: 'auth-social',
      slots: [{ target: 'login-extra', key: 'social-btns', order: 20, loader: socialLoader }],
    });

    // 1. loginExtensions 为空时：零插槽 DOM 且绝不触发任何异步组件 loader
    const disabledRouter = createLoginRouter();
    await disabledRouter.push('/login');
    await disabledRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({ captchaEnabled: false, tenantEnabled: false, loginExtensions: [] }),
    );
    const disabledWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, disabledRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(disabledWrapper.find('[data-testid="extension-slot-login-extra"]').exists()).toBe(false);
    expect(otpLoader).not.toHaveBeenCalled();
    expect(socialLoader).not.toHaveBeenCalled();

    // 2. 仅启用 auth-otp 时：按需加载对应异步组件并透传公开元数据与租户输入，未启用的 auth-social 保持零加载
    const enabledPinia = createPinia();
    setActivePinia(enabledPinia);
    const enabledRouter = createLoginRouter();
    await enabledRouter.push('/login');
    await enabledRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig')
      .mockResolvedValueOnce(
        createLoginConfigPayload({
          captchaEnabled: true,
          tenantEnabled: true,
          enabledGrantTypes: ['password', 'otp'],
          loginExtensions: [{ id: 'auth-otp', metadata: { channels: ['sms', 'email'] } }],
        }),
      )
      .mockResolvedValueOnce(
        createLoginConfigPayload({
          captchaEnabled: true,
          tenantEnabled: true,
          enabledGrantTypes: ['password'],
          loginExtensions: [],
        }),
      );
    vi.spyOn(authApi, 'getCaptcha')
      .mockResolvedValueOnce(createCaptchaPayload({ enabled: true, tenantEnabled: true }))
      .mockRejectedValueOnce(new Error('captcha backend down'))
      .mockResolvedValueOnce(createCaptchaPayload({ enabled: true, tenantEnabled: true }));
    const enabledWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [enabledPinia, enabledRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(otpLoader).toHaveBeenCalledTimes(1);
    expect(socialLoader).not.toHaveBeenCalled();
    const outlet = enabledWrapper.find('[data-testid="extension-slot-login-extra"]');
    expect(outlet.exists()).toBe(true);
    expect(outlet.find('[data-testid="ext-otp-login-widget"]').text()).toContain(
      'otp:sms,email:000000',
    );
    expect(outlet.find('[data-testid="ext-social-login-widget"]').exists()).toBe(false);

    await enabledWrapper.find('[data-testid="login-tenant-input"]').setValue('10002');
    await flushPromises();
    expect(outlet.find('[data-testid="ext-otp-login-widget"]').text()).toContain(
      'otp:sms,email:10002',
    );

    // 3. 若刷新验证码失败，自动清理 loginConfig 防止错误态残留旧扩展按钮；点击重试时重新拉取 login-config
    await enabledWrapper.find('.at-captcha__image-box').trigger('click');
    await flushPromises();
    expect(enabledWrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);
    expect(enabledWrapper.find('[data-testid="extension-slot-login-extra"]').exists()).toBe(false);

    await enabledWrapper.find('[data-testid="login-captcha-retry-btn"]').trigger('click');
    await flushPromises();
    expect(enabledWrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(false);
    expect(enabledWrapper.find('[data-testid="extension-slot-login-extra"]').exists()).toBe(false);
  });

  it('shows anti-CLS skeleton only during initial loginConfig fetch and keeps non-lock error closeable while lock alert stays persistent', async () => {
    localStorage.removeItem(TENANT_ENABLED_STORAGE_KEY);
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let rejectFirst!: (reason?: unknown) => void;
    let rejectRetry!: (reason?: unknown) => void;
    vi.spyOn(authApi, 'getLoginConfig')
      .mockImplementationOnce(
        () =>
          new Promise<LoginConfigVO>((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<LoginConfigVO>((_resolve, reject) => {
            rejectRetry = reject;
          }),
      )
      .mockResolvedValueOnce(
        createLoginConfigPayload({ captchaEnabled: false, tenantEnabled: false }),
      );

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await Promise.resolve();

    // 1. 首次加载挂载期间展示防 CLS 视觉骨架遮罩
    expect(wrapper.find('[data-testid="login-config-skeleton"]').exists()).toBe(true);

    // 首次请求失败后卸载骨架并呈现顶部配置失败浮条；点击重新获取不再重新弹出首屏骨架
    rejectFirst(new Error('network down'));
    await flushPromises();
    expect(wrapper.find('[data-testid="login-config-skeleton"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(true);

    await wrapper.find('[data-testid="login-captcha-retry-btn"]').trigger('click');
    expect(wrapper.find('[data-testid="login-config-skeleton"]').exists()).toBe(false);
    rejectRetry(new Error('still down'));
    await flushPromises();

    await wrapper.find('[data-testid="login-captcha-retry-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-captcha-config-error"]').exists()).toBe(false);

    // 2. 普通登录报错支持点击关闭按钮关闭；101004 锁定态持久不可关闭
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(new BusinessException(101002, '用户名或密码错误'))
      .mockRejectedValueOnce(createLockError('ACCOUNT', 120));

    await wrapper.find('[data-testid="login-username-input"]').setValue('alice');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Wrong@123');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-feedback-layer"] [data-testid="login-error-alert"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="login-error-close-btn"]').exists()).toBe(true);

    await wrapper.find('[data-testid="login-error-close-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-error-alert"]').exists()).toBe(false);

    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();
    expect(loginSpy).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('02分00秒');
    expect(wrapper.find('[data-testid="login-error-close-btn"]').exists()).toBe(false);
  });
});
