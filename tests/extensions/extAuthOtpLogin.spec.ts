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
import * as otpApi from '@/modules/ext-auth-otp/api';
import { LOGIN_REMEMBER_STORAGE_KEY } from '@/views/login/useLoginAuth';
import LoginView from '@/views/login/index.vue';

/**
 * `login-tab` 第 4 核心壳位与 `ext-auth-otp` 短信/邮箱验证码登录扩展模块契约测试：
 * 覆盖纯密码零页签回归、单/双通道动态显隐与排序、最多 3 个平级页签截断、
 * 跨页签租户保留、内联图形验证码与 60s/112005 倒计时续接、101004/101005 宿主联动与隐私底线。
 *
 * @author Ateng
 * @since 2026-12-07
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
    ],
  });
}

function createLoginConfigPayload(overrides: Partial<LoginConfigVO> = {}): LoginConfigVO {
  return {
    tenantEnabled: false,
    captchaEnabled: false,
    enabledGrantTypes: ['password'],
    loginExtensions: [],
    ...overrides,
  };
}

function createCaptchaPayload(overrides: Partial<CaptchaVO> = {}): CaptchaVO {
  return {
    enabled: true,
    tenantEnabled: false,
    captchaKey: 'otp-cap-1',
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
    username: 'otpuser',
    nickname: '验证码用户',
    avatar: null,
    roles: ['operator'],
    permissions: ['system:user:list'],
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-07 10:00:00',
  };
}

function createCooldownError(retryAfterSeconds: number): BusinessException {
  const payload: Result<otpApi.OtpCooldownDetailVO> = {
    code: otpApi.OTP_ERROR_SEND_COOLDOWN,
    msg: `发送过于频繁，请在 ${retryAfterSeconds} 秒后重试`,
    data: { retryAfterSeconds },
  };
  return new BusinessException(otpApi.OTP_ERROR_SEND_COOLDOWN, payload.msg, 'trace-cooldown', payload);
}

function createLockError(lockType: 'ACCOUNT' | 'IP', remainSeconds: number): BusinessException {
  const payload: Result<LoginLockDetailVO> = {
    code: 101004,
    msg: lockType === 'IP' ? 'IP 请求失败过多已锁定' : '连续验证失败已锁定',
    data: { lockType, remainSeconds },
  };
  return new BusinessException(101004, payload.msg, 'trace-lock', payload);
}

describe('login-tab slot & ext-auth-otp module', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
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

  it('renders zero tab DOM in password-only mode for 100% backward compatibility', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        enabledGrantTypes: ['password'],
        loginExtensions: [],
      }),
    );

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="login-tabs"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-tab-password"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-tab-sms"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-tab-email"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-username-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-submit-btn"]').exists()).toBe(true);
  });

  it('renders sms-only, email-only, and ordered dual login tabs capped at 2 extension tabs', async () => {
    // 1. 仅开启短信通道
    const smsRouter = createLoginRouter();
    await smsRouter.push('/login');
    await smsRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        enabledGrantTypes: ['password', 'sms'],
        loginExtensions: [{ id: 'auth-otp', metadata: { smsEnabled: true, emailEnabled: false } }],
      }),
    );
    const smsWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, smsRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(smsWrapper.find('[data-testid="login-tabs"]').exists()).toBe(true);
    expect(smsWrapper.find('[data-testid="login-tab-password"]').text()).toBe('密码登录');
    expect(smsWrapper.find('[data-testid="login-tab-sms"]').text()).toBe('短信登录');
    expect(smsWrapper.find('[data-testid="login-tab-email"]').exists()).toBe(false);

    // 2. 仅开启邮箱通道
    const emailPinia = createPinia();
    setActivePinia(emailPinia);
    const emailRouter = createLoginRouter();
    await emailRouter.push('/login');
    await emailRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        enabledGrantTypes: ['password', 'email'],
        loginExtensions: [{ id: 'auth-otp', metadata: { smsEnabled: false, emailEnabled: true } }],
      }),
    );
    const emailWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [emailPinia, emailRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(emailWrapper.find('[data-testid="login-tab-sms"]').exists()).toBe(false);
    expect(emailWrapper.find('[data-testid="login-tab-email"]').text()).toBe('邮箱登录');

    // 3. 双通道 + 额外第 3 扩展注册时：保持密码首项，按 order 排序且最多展示 2 个扩展页签（总计不超过 3 个平级页签）
    solidSlotRegistry.registerModule({
      id: 'extra-third-tab',
      slots: [
        {
          target: 'login-tab',
          key: 'passkey',
          label: '密钥登录',
          order: 30,
          loader: async () => ({
            default: defineComponent({ template: '<div data-testid="third-tab" />' }),
          }),
        },
      ],
    });
    const dualPinia = createPinia();
    setActivePinia(dualPinia);
    const dualRouter = createLoginRouter();
    await dualRouter.push('/login');
    await dualRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        enabledGrantTypes: ['password', 'email', 'sms'],
        loginExtensions: [
          { id: 'auth-otp', metadata: { smsEnabled: true, emailEnabled: true } },
          { id: 'extra-third-tab', metadata: {} },
        ],
      }),
    );
    const dualWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [dualPinia, dualRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    const tabs = dualWrapper.findAll('[data-testid="login-tabs"] [role="tab"]');
    expect(tabs.map(t => t.text())).toEqual(['密码登录', '短信登录', '邮箱登录']);
    expect(dualWrapper.find('[data-testid="login-tab-passkey"]').exists()).toBe(false);
  });

  it('preserves tenantCode across tab switches, validates inline captcha, runs 60s cooldown, and syncs 112005 retryAfterSeconds', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let capSeq = 0;
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: true,
        captchaEnabled: true,
        enabledGrantTypes: ['password', 'sms', 'email'],
        loginExtensions: [
          {
            id: 'auth-otp',
            metadata: { smsEnabled: true, emailEnabled: true, resendCooldownSeconds: 60, codeLength: 6 },
          },
        ],
      }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha').mockImplementation(async () => {
      capSeq += 1;
      return createCaptchaPayload({ tenantEnabled: true, captchaKey: `cap-${capSeq}` });
    });

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    // 在密码页修改租户编码，切到短信页签后保持不清空
    await wrapper.find('[data-testid="login-tenant-input"]').setValue('10008');
    await wrapper.find('[data-testid="login-tab-sms"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-captcha-input"]').exists()).toBe(true);
    });
    vi.useFakeTimers();
    await flushPromises();

    expect((wrapper.find('[data-testid="login-tenant-input"]').element as HTMLInputElement).value).toBe(
      '10008',
    );

    // 未填图形码直接点击获取验证码被校验拦截，零发码请求
    const sendSpy = vi.spyOn(otpApi, 'sendOtpCode');
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('13800138000');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();
    expect(sendSpy).not.toHaveBeenCalled();

    // 发码成功：冷却期间保持图形码输入与已验证禁用态不立即刷新，倒计时归零后自动清空刷新
    sendSpy.mockResolvedValueOnce({
      maskedTarget: '138****8000',
      expireSeconds: 300,
      resendCooldownSeconds: 60,
    });
    await wrapper.find('[data-testid="login-otp-captcha-input"]').setValue('abcd');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();

    expect(sendSpy).toHaveBeenCalledWith({
      channel: 'sms',
      target: '13800138000',
      tenantCode: '10008',
      captchaKey: 'cap-1',
      captchaCode: 'abcd',
    });
    expect(captchaSpy).toHaveBeenCalledTimes(1);
    const otpCaptchaEl = wrapper.find('[data-testid="login-otp-captcha-input"]').element as HTMLInputElement;
    expect(otpCaptchaEl.value).toBe('abcd');
    expect(otpCaptchaEl.disabled).toBe(true);
    expect(wrapper.find('[data-testid="login-otp-captcha-verified-hint"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-otp-captcha-verified-hint"]').text()).toBe('已验证');
    expect(
      wrapper.find('[data-testid="login-otp-captcha-verified-hint"]').element.closest('.el-form-item__label'),
    ).not.toBeNull();
    expect(wrapper.find('[data-testid="login-otp-aux-hint"]').exists()).toBe(true);
    expect(
      wrapper.find('[data-testid="login-feedback-layer"] [data-testid="login-otp-sent-notice"]').text(),
    ).toContain('若该手机号已绑定可用账号，验证码已发送至 138****8000，请注意查收');
    expect(wrapper.find('[data-testid="login-notice-close-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-otp-send-btn"]').text()).toBe('60s 后重发');
    expect(wrapper.find('[data-testid="login-otp-send-btn"]').attributes('disabled')).toBeDefined();

    // 推进 60s 倒计时归零：恢复可点击并自动清空且刷新图形验证码
    await vi.advanceTimersByTimeAsync(60_000);
    await flushPromises();
    expect(captchaSpy).toHaveBeenCalledTimes(2);
    expect(otpCaptchaEl.value).toBe('');
    expect(otpCaptchaEl.disabled).toBe(false);
    expect(wrapper.find('[data-testid="login-otp-captcha-verified-hint"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-otp-send-btn"]').text()).toBe('获取验证码');
    expect(wrapper.find('[data-testid="login-otp-send-btn"]').attributes('disabled')).toBeUndefined();

    // 触发 112005 冷却错误：同步续接服务端返回的 retryAfterSeconds 并立即清空刷新图形码
    sendSpy.mockRejectedValueOnce(createCooldownError(42));
    await wrapper.find('[data-testid="login-otp-captcha-input"]').setValue('efgh');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-otp-send-btn"]').text()).toBe('42s 后重发');
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('42 秒后重试');
    expect(captchaSpy).toHaveBeenCalledTimes(3);
    expect(otpCaptchaEl.value).toBe('');
    expect(otpCaptchaEl.disabled).toBe(false);
  });

  it('forwards 101005 focus and differentiates ACCOUNT vs IP 101004 locks across target edits and tab switches', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: true,
        captchaEnabled: true,
        enabledGrantTypes: ['password', 'sms', 'email'],
        loginExtensions: [{ id: 'auth-otp', metadata: { smsEnabled: true, emailEnabled: true } }],
      }),
    );
    const captchaSpy = vi
      .spyOn(authApi, 'getCaptcha')
      .mockResolvedValue(createCaptchaPayload({ tenantEnabled: true, captchaKey: 'cap-lock-1' }));

    const wrapper = trackWrapper(
      mount(LoginView, {
        attachTo: document.body,
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="login-tab-sms"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-target-input"]').exists()).toBe(true);
    });
    vi.useFakeTimers();
    await flushPromises();

    // 1. 发码阶段遇 101005：宿主横幅展示并聚焦租户输入框 + 刷新图形码
    vi.spyOn(otpApi, 'sendOtpCode').mockRejectedValueOnce(
      new BusinessException(101005, '目标租户已停用', 'trace-tenant'),
    );
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('13800138000');
    await wrapper.find('[data-testid="login-otp-captcha-input"]').setValue('1111');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('目标租户已停用');
    expect(document.activeElement).toBe(wrapper.find('[data-testid="login-tenant-input"]').element);
    expect(captchaSpy).toHaveBeenCalledTimes(2);

    // 2. 登录提交遇 ACCOUNT 维度 101004：锁定横幅激活，修改手机号后自动解除
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(createLockError('ACCOUNT', 90));
    await wrapper.find('[data-testid="login-otp-code-input"]').setValue('123456');
    await wrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('01分30秒');
    expect(wrapper.find('[data-testid="login-otp-submit-btn"]').attributes('disabled')).toBeDefined();

    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('13900139000');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-submit-btn"]').attributes('disabled')).toBeUndefined();

    // 3. IP 维度 101004：修改目标及切页签至邮箱登录仍保持锁定倒计时
    loginSpy.mockRejectedValueOnce(createLockError('IP', 60));
    await wrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('01分00秒');
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('13700137000');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-submit-btn"]').attributes('disabled')).toBeDefined();

    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('IP 请求失败过多');
    expect(wrapper.find('[data-testid="login-otp-submit-btn"]').attributes('disabled')).toBeDefined();
  });

  it('submits email and sms grantType payloads without username/password/captcha and never persists phone/email to localStorage', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: false,
        captchaEnabled: true,
        enabledGrantTypes: ['password', 'sms', 'email'],
        loginExtensions: [{ id: 'auth-otp', metadata: { smsEnabled: true, emailEnabled: true } }],
      }),
    );
    vi.spyOn(authApi, 'getCaptcha').mockResolvedValue(createCaptchaPayload());
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-otp-ok',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    // 1. 邮箱通道登录提交流程（即使开启图形验证码，登录提交也不传 captchaKey/captchaCode）
    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-target-input"]').exists()).toBe(true);
    });
    await flushPromises();
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('dev@example.com');
    await wrapper.find('[data-testid="login-otp-code-input"]').setValue('123456');
    await wrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(loginSpy).toHaveBeenLastCalledWith({
      tenantCode: '000000',
      grantType: 'email',
      extras: {
        target: 'dev@example.com',
        code: '123456',
      },
    });
    expect(router.currentRoute.value.path).toBe('/dashboard');
    expect(localStorage.getItem(LOGIN_REMEMBER_STORAGE_KEY) ?? '').not.toContain('dev@example.com');

    // 2. 切换至新会话验证短信通道登录与手机号零持久化底线
    const smsPinia = createPinia();
    setActivePinia(smsPinia);
    const smsRouter = createLoginRouter();
    await smsRouter.push('/login');
    await smsRouter.isReady();
    const smsWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [smsPinia, smsRouter, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await smsWrapper.find('[data-testid="login-tab-sms"]').trigger('click');
    await vi.waitFor(() => {
      expect(smsWrapper.find('[data-testid="login-otp-target-input"]').exists()).toBe(true);
    });
    await flushPromises();
    await smsWrapper.find('[data-testid="login-otp-target-input"]').setValue('13900139000');
    await smsWrapper.find('[data-testid="login-otp-code-input"]').setValue('654321');
    await smsWrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenLastCalledWith({
      tenantCode: '000000',
      grantType: 'sms',
      extras: {
        target: '13900139000',
        code: '654321',
      },
    });
    expect(smsRouter.currentRoute.value.path).toBe('/dashboard');
    expect(localStorage.getItem(LOGIN_REMEMBER_STORAGE_KEY) ?? '').not.toContain('13900139000');
  });

  it('refreshes consumed captcha when switching back to password tab during cooldown, but skips extra captcha on OTP login', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    let capSeq = 0;
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: false,
        captchaEnabled: true,
        enabledGrantTypes: ['password', 'email'],
        loginExtensions: [
          {
            id: 'auth-otp',
            metadata: { smsEnabled: false, emailEnabled: true, resendCooldownSeconds: 60, codeLength: 6 },
          },
        ],
      }),
    );
    const captchaSpy = vi.spyOn(authApi, 'getCaptcha').mockImplementation(async () => {
      capSeq += 1;
      return createCaptchaPayload({ captchaKey: `cap-switch-${capSeq}` });
    });
    const sendSpy = vi.spyOn(otpApi, 'sendOtpCode').mockResolvedValue({
      maskedTarget: 'o***@example.com',
      expireSeconds: 300,
      resendCooldownSeconds: 60,
    });
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-otp-cooldown',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    // 1. 邮箱页签发码成功进入冷却期，然后切回密码登录页签：宿主补刷新一次图形验证码
    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-captcha-input"]').exists()).toBe(true);
    });
    await flushPromises();

    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('ops@example.com');
    await wrapper.find('[data-testid="login-otp-captcha-input"]').setValue('abcd');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(captchaSpy).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-testid="login-tab-password"]').trigger('click');
    await flushPromises();
    expect(captchaSpy).toHaveBeenCalledTimes(2);

    // 2. 再次切到邮箱页签发码并直接在冷却期内提交登录，不应触发额外的 getCaptcha 请求
    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-captcha-input"]').exists()).toBe(true);
    });
    await flushPromises();

    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('ops@example.com');
    await wrapper.find('[data-testid="login-otp-captcha-input"]').setValue('efgh');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();
    expect(captchaSpy).toHaveBeenCalledTimes(2);

    await wrapper.find('[data-testid="login-otp-code-input"]').setValue('123456');
    await wrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe('/dashboard');
    expect(captchaSpy).toHaveBeenCalledTimes(2);
  });

  it('supports closing sent notice in floating layer and clears notice on tab switch or error', async () => {
    const router = createLoginRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: false,
        captchaEnabled: false,
        enabledGrantTypes: ['password', 'sms', 'email'],
        loginExtensions: [{ id: 'auth-otp', metadata: { smsEnabled: true, emailEnabled: true } }],
      }),
    );
    const sendSpy = vi
      .spyOn(otpApi, 'sendOtpCode')
      .mockResolvedValue({
        maskedTarget: '138****8000',
        expireSeconds: 300,
        resendCooldownSeconds: 60,
      });

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus] },
      }),
    );
    await flushPromises();

    // 1. 短信发码成功 -> 提示出现在宿主顶部呼吸带浮条，支持手动关闭
    await wrapper.find('[data-testid="login-tab-sms"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-otp-target-input"]').exists()).toBe(true);
    });
    await flushPromises();
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('13800138000');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();

    expect(
      wrapper.find('[data-testid="login-feedback-layer"] [data-testid="login-otp-sent-notice"]').exists(),
    ).toBe(true);
    await wrapper.find('[data-testid="login-notice-close-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-sent-notice"]').exists()).toBe(false);

    // 2. 切到邮箱页签发码成功 -> 切回密码页签后通知自动清理
    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await flushPromises();
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('ops@example.com');
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-sent-notice"]').exists()).toBe(true);

    await wrapper.find('[data-testid="login-tab-password"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-sent-notice"]').exists()).toBe(false);

    // 3. 回到邮箱页签再次触发登录报错时，错误互斥替换成功提示
    await wrapper.find('[data-testid="login-tab-email"]').trigger('click');
    await flushPromises();
    await wrapper.find('[data-testid="login-otp-target-input"]').setValue('dev@example.com');
    sendSpy.mockResolvedValueOnce({
      maskedTarget: 'de***@example.com',
      expireSeconds: 300,
      resendCooldownSeconds: 60,
    });
    await wrapper.find('[data-testid="login-otp-send-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-otp-sent-notice"]').exists()).toBe(true);

    vi.spyOn(authApi, 'login').mockRejectedValueOnce(new BusinessException(101002, '动态验证码错误'));
    await wrapper.find('[data-testid="login-otp-code-input"]').setValue('999999');
    await wrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-otp-sent-notice"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('动态验证码错误');
  });
});
