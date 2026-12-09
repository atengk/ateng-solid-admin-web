import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import ElementPlus, { ElMessageBox } from 'element-plus';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { BusinessException } from '@atengk/core';
import { createAtengVue } from '@atengk/vue';
import * as authApi from '@/api/auth';
import type {
  AdminProfileVO,
  LoginConfigVO,
  PersonalProfileVO,
  RouteMenuVO,
} from '@/api/auth';
import * as otpApi from '@/modules/ext-auth-otp/api';
import extAuthSocialModuleDescriptor from '@/modules/ext-auth-social';
import * as socialApi from '@/modules/ext-auth-social/api';
import * as socialNavigation from '@/modules/ext-auth-social/navigation';
import {
  SOCIAL_PENDING_BIND_STORAGE_KEY,
  readPendingSocialBind,
  savePendingSocialBind,
} from '@/modules/ext-auth-social/storage';
import SocialCallbackView from '@/modules/ext-auth-social/views/SocialCallbackView.vue';
import { createAppRouter } from '@/router';
import { setupRouterGuards } from '@/router/guards';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';
import LoginView from '@/views/login/index.vue';
import ProfileView from '@/views/profile/index.vue';

/**
 * `ext-auth-social` 自研管理端模块契约与交互测试：
 * 覆盖扩展启停隐身渲染、动态 Origin 授权发起、`SolidLoginOverlay` 覆盖层绑定/撤销与错误码自清理、
 * `/auth/social/callback` 公开守卫与四态分流水合、以及个人中心社交页签绑定/解绑与跨租户观察态提示。
 *
 * @author Ateng
 * @since 2026-12-08
 */

const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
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

function createAuthProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '1859201948101000099',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'social_admin',
    nickname: '社交测试管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['auth-social'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-08 10:00:00',
    ...overrides,
  };
}

function createPersonalProfile(overrides: Partial<PersonalProfileVO> = {}): PersonalProfileVO {
  return {
    userId: '1859201948101000099',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'social_admin',
    nickname: '社交测试管理员',
    email: 'social@example.com',
    phone: '13800001234',
    gender: '0',
    avatar: null,
    deptName: '平台研发部',
    postNames: ['工程师'],
    roles: ['super_admin'],
    loginIp: '127.0.0.1',
    loginDate: '2026-12-08 10:00:00',
    createTime: '2026-12-01 09:00:00',
    passwordNeedsChange: false,
    ...overrides,
  };
}

function createSampleMenus(): RouteMenuVO[] {
  return [
    {
      id: '100',
      parentId: '0',
      menuType: 'M',
      title: '系统管理',
      path: '/system',
      sort: 1,
      visible: 0,
      children: [
        {
          id: '101',
          parentId: '100',
          menuType: 'C',
          title: '工作台概览',
          name: 'SampleDashboard',
          path: '/system/overview',
          component: 'dashboard/index',
          sort: 1,
          visible: 0,
          children: [],
        },
      ],
    },
  ];
}

function createTestRouter(initialPath = '/login'): Router {
  const EmptyView = defineComponent({ name: 'StubTargetView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(initialPath),
    routes: [
      { path: '/login', name: 'Login', component: LoginView, meta: { public: true } },
      {
        path: '/auth/social/callback',
        name: 'ExtAuthSocialCallback',
        component: SocialCallbackView,
        meta: { public: true, extensionPublic: true },
      },
      { path: '/dashboard', name: 'Dashboard', component: EmptyView },
      { path: '/profile', name: 'Profile', component: ProfileView },
      { path: '/system/overview', name: 'SampleDashboard', component: EmptyView },
    ],
  });
}

describe('ext-auth-social module & login overlay seam (admin-web)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    atengVue = createAtengVue({
      httpClient: adminHttpClient,
      authManager: adminAuthManager,
      tenantManager: adminTenantManager,
      superAdminRoles: ['super_admin'],
      defaultSize: 10,
    });
    DictManager.setProvider(async () => [{ label: '男', value: '0' }]);
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.restoreAllMocks();
  });

  it('keeps login and profile zero-DOM when disabled or empty, and renders sorted providers for dynamic authorize', async () => {
    expect(extAuthSocialModuleDescriptor.id).toBe('auth-social');

    // 1. 扩展未启用或公开渠道列表为空：登录页与个人中心均零渲染社交 UI
    const disabledRouter = createTestRouter();
    await disabledRouter.push('/login');
    await disabledRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        enabledGrantTypes: ['password'],
        loginExtensions: [{ id: 'auth-social', metadata: { providers: [] } }],
      }),
    );
    const disabledLoginWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, disabledRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(disabledLoginWrapper.find('[data-testid="login-social-section"]').exists()).toBe(false);

    const disabledProfilePinia = createPinia();
    setActivePinia(disabledProfilePinia);
    const disabledProfileRouter = createTestRouter();
    await disabledProfileRouter.push('/profile');
    await disabledProfileRouter.isReady();
    adminAuthManager.setToken('tok-no-social');
    useAuthStore(disabledProfilePinia).syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createAuthProfile({ enabledExtensions: [] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce(createSampleMenus());
    vi.spyOn(authApi, 'getPersonalProfile').mockResolvedValueOnce(createPersonalProfile());
    await useAuthStore(disabledProfilePinia).fetchUserInfo();
    await usePermissionStore(disabledProfilePinia).buildRoutes(disabledProfileRouter);

    const disabledProfileWrapper = trackWrapper(
      mount(ProfileView, {
        global: {
          plugins: [disabledProfilePinia, disabledProfileRouter, ElementPlus, atengVue, AtengElementPlus],
        },
      }),
    );
    await flushPromises();
    expect(disabledProfileWrapper.find('#tab-social').exists()).toBe(false);

    // 2. 启用且存在多渠道：按 sort ASC, providerKey ASC 排序并附带当前 Origin 回调地址跳转授权页
    const enabledPinia = createPinia();
    setActivePinia(enabledPinia);
    const enabledRouter = createTestRouter();
    await enabledRouter.push('/login?redirect=/profile');
    await enabledRouter.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        tenantEnabled: true,
        enabledGrantTypes: ['password', 'social'],
        loginExtensions: [
          {
            id: 'auth-social',
            metadata: {
              providers: [
                { providerKey: 'gitee', providerType: 'GITEE', displayName: 'Gitee', sort: 30 },
                { providerKey: 'github', providerType: 'GITHUB', displayName: 'GitHub', sort: 10 },
                {
                  providerKey: 'wecom-main',
                  providerType: 'WECOM',
                  displayName: '企业微信',
                  sort: 10,
                },
              ],
            },
          },
        ],
      }),
    );
    const authorizeSpy = vi
      .spyOn(socialApi, 'requestSocialAuthorize')
      .mockResolvedValueOnce({ authorizeUrl: 'https://github.com/login/oauth/authorize?state=s1' });
    const redirectSpy = vi
      .spyOn(socialNavigation, 'redirectBrowserToAuthorizeUrl')
      .mockImplementation(() => {});

    const enabledLoginWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [enabledPinia, enabledRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(enabledLoginWrapper.find('[data-testid="login-social-section"]').exists()).toBe(true);
    });
    await flushPromises();

    const buttons = enabledLoginWrapper.findAll('[data-testid^="login-social-btn-"]');
    expect(buttons.map(btn => btn.attributes('data-testid'))).toEqual([
      'login-social-btn-github',
      'login-social-btn-wecom-main',
      'login-social-btn-gitee',
    ]);

    await enabledLoginWrapper.find('[data-testid="login-tenant-input"]').setValue('tenant_a');
    await enabledLoginWrapper.find('[data-testid="login-social-btn-github"]').trigger('click');
    await flushPromises();

    expect(authorizeSpy).toHaveBeenCalledWith({
      providerKey: 'github',
      mode: 'login',
      tenantCode: 'tenant_a',
      redirectUri: `${window.location.origin}/auth/social/callback`,
      postLoginRedirect: '/profile',
    });
    expect(redirectSpy).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?state=s1');
  });

  it('activates SolidLoginOverlay from sessionStorage, locks tenantCode, merges extras for password & OTP logins, and auto-clears on targeted error codes', async () => {
    const loginConfigMock = createLoginConfigPayload({
      tenantEnabled: true,
      captchaEnabled: false,
      enabledGrantTypes: ['password', 'sms', 'social'],
      loginExtensions: [
        {
          id: 'auth-otp',
          metadata: { smsEnabled: true, emailEnabled: false },
        },
        {
          id: 'auth-social',
          metadata: {
            providers: [{ providerKey: 'github', providerType: 'GITHUB', displayName: 'GitHub', sort: 1 }],
          },
        },
      ],
    });
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(loginConfigMock);

    // 1. 写入有效待绑定状态：加载 /login 后自动显示覆盖层、只读锁定 tenantCode，且账密登录合并 socialBindTicket 并清空缓存
    savePendingSocialBind({
      bindTicket: 'bind-tkt-pw-1',
      expiresAt: Date.now() + 300_000,
      tenantCode: '10086',
      providerKey: 'github',
      providerType: 'GITHUB',
      socialPreview: { providerKey: 'github', providerType: 'GITHUB', nickname: 'Octocat' },
    });

    const pwRouter = createTestRouter();
    await pwRouter.push('/login');
    await pwRouter.isReady();
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(new BusinessException(101001, '账号或密码错误'))
      .mockResolvedValueOnce({
        tokenName: 'satoken-admin',
        tokenValue: 'tok-bound-pw',
        expireIn: 7200,
        tenantId: '10086',
        tenantName: '测试租户',
      });
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createAuthProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());

    const pwWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, pwRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(pwWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(true);
    });
    await flushPromises();

    expect(pwWrapper.find('[data-testid="login-overlay-banner"]').text()).toContain('Octocat');
    const tenantInputEl = pwWrapper.find('[data-testid="login-tenant-input"]').element as HTMLInputElement;
    expect(tenantInputEl.value).toBe('10086');
    expect(tenantInputEl.readOnly).toBe(true);
    expect(tenantInputEl.disabled).toBe(true);

    // 非 clearOnErrorCodes 错误 (101001) 不清除覆盖层
    await pwWrapper.find('[data-testid="login-username-input"]').setValue('alice');
    await pwWrapper.find('[data-testid="login-password-input"]').setValue('Wrong@123');
    await pwWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(pwWrapper.find('[data-testid="login-error-alert"]').text()).toContain('账号或密码错误');
    expect(pwWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(true);
    expect(readPendingSocialBind()).not.toBeNull();

    // 账密提交成功：合并 extras.socialBindTicket 且自动清理覆盖层与 sessionStorage
    await pwWrapper.find('[data-testid="login-password-input"]').setValue('Right@123');
    await pwWrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tenantCode: '10086',
        username: 'alice',
        grantType: 'password',
        extras: { socialBindTicket: 'bind-tkt-pw-1' },
      }),
    );
    expect(readPendingSocialBind()).toBeNull();
    expect(pwRouter.currentRoute.value.path).toBe('/dashboard');

    // 2. OTP 页签登录：同样合并 socialBindTicket，且命中 113006 时自动清理覆盖层与暂存，同时保留错误提示
    savePendingSocialBind({
      bindTicket: 'bind-tkt-otp-2',
      expiresAt: Date.now() + 300_000,
      tenantCode: '10088',
      providerKey: 'github',
      providerType: 'GITHUB',
      socialPreview: { providerKey: 'github', providerType: 'GITHUB', username: 'dev_hub' },
    });
    const otpPinia = createPinia();
    setActivePinia(otpPinia);
    const otpRouter = createTestRouter();
    await otpRouter.push('/login');
    await otpRouter.isReady();
    vi.spyOn(otpApi, 'sendOtpCode').mockResolvedValue({
      maskedTarget: '138****0000',
      expireSeconds: 300,
      resendCooldownSeconds: 60,
    });
    loginSpy.mockRejectedValueOnce(new BusinessException(113006, '该第三方账号已被其他后台账号绑定'));

    const otpWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [otpPinia, otpRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(otpWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(true);
    });
    await otpWrapper.find('[data-testid="login-tab-sms"]').trigger('click');
    await vi.waitFor(() => {
      expect(otpWrapper.find('[data-testid="login-otp-target-input"]').exists()).toBe(true);
    });
    await otpWrapper.find('[data-testid="login-otp-target-input"]').setValue('13800138000');
    await otpWrapper.find('[data-testid="login-otp-code-input"]').setValue('654321');
    await otpWrapper.find('[data-testid="login-otp-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenLastCalledWith({
      tenantCode: '10088',
      grantType: 'sms',
      extras: {
        socialBindTicket: 'bind-tkt-otp-2',
        target: '13800138000',
        code: '654321',
      },
    });
    expect(otpWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(false);
    expect(readPendingSocialBind()).toBeNull();
    expect(otpWrapper.find('[data-testid="login-error-alert"]').text()).toContain(
      '该第三方账号已被其他后台账号绑定',
    );

    // 3. 点击“取消绑定”按钮：撤销覆盖层、解锁租户输入并清除 sessionStorage
    savePendingSocialBind({
      bindTicket: 'bind-tkt-cancel-3',
      expiresAt: Date.now() + 300_000,
      tenantCode: '20001',
      providerKey: 'github',
      providerType: 'GITHUB',
    });
    const cancelPinia = createPinia();
    setActivePinia(cancelPinia);
    const cancelRouter = createTestRouter();
    await cancelRouter.push('/login');
    await cancelRouter.isReady();
    const cancelWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [cancelPinia, cancelRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(cancelWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(true);
    });
    await cancelWrapper.find('[data-testid="login-overlay-cancel-btn"]').trigger('click');
    await flushPromises();

    expect(cancelWrapper.find('[data-testid="login-overlay-banner"]').exists()).toBe(false);
    expect(readPendingSocialBind()).toBeNull();
    const unlockedTenantEl = cancelWrapper.find('[data-testid="login-tenant-input"]').element as HTMLInputElement;
    expect(unlockedTenantEl.disabled).toBe(false);
    expect(unlockedTenantEl.readOnly).toBe(false);
  });

  it('permits /auth/social/callback with stale expired token and completes CANCELLED, BOUND, BIND_REQUIRED, and LOGIN_READY hydration/rollback', async () => {
    // 1. 携带过期残余 Token 访问 /auth/social/callback：守卫无条件放行且绝不触发 /info 401 重定向，命中 BIND_REQUIRED 后清空旧会话写 sessionStorage 回 /login
    const bindGuardRouter = createAppRouter(createMemoryHistory());
    setupRouterGuards(bindGuardRouter, pinia);
    adminAuthManager.setToken('expired-residual-token');
    const infoSpy = vi.spyOn(authApi, 'getAuthInfo').mockRejectedValue(new Error('401 stale'));
    const routesSpy = vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    await bindGuardRouter.push('/auth/social/callback?state=st-bind&code=c1');
    await bindGuardRouter.isReady();
    expect(bindGuardRouter.currentRoute.value.path).toBe('/auth/social/callback');
    expect(infoSpy).not.toHaveBeenCalled();

    const callbackSpy = vi.spyOn(socialApi, 'submitSocialCallback').mockResolvedValueOnce({
      mode: 'login',
      status: 'BIND_REQUIRED',
      bindTicket: 'secret-bind-ticket-xyz',
      expireSeconds: 600,
      tenantCode: 'tenant_x',
      postLoginRedirect: '/system/overview',
      socialPreview: {
        providerKey: 'github',
        providerType: 'GITHUB',
        nickname: 'Alice',
        username: 'alice_gh',
      },
    });
    const bindWrapper = trackWrapper(
      mount(SocialCallbackView, {
        global: { plugins: [pinia, bindGuardRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(bindWrapper.exists()).toBe(true);
    expect(callbackSpy).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'st-bind', code: 'c1' }),
    );
    expect(bindGuardRouter.currentRoute.value.path).toBe('/login');
    expect(bindGuardRouter.currentRoute.value.fullPath).not.toContain('bindTicket');
    expect(bindGuardRouter.currentRoute.value.query.redirect).toBe('/system/overview');
    expect(adminAuthManager.getToken()).toBeNull();
    const storedBind = JSON.parse(sessionStorage.getItem(SOCIAL_PENDING_BIND_STORAGE_KEY) ?? '{}');
    expect(storedBind.bindTicket).toBe('secret-bind-ticket-xyz');
    expect(localStorage.getItem(SOCIAL_PENDING_BIND_STORAGE_KEY)).toBeNull();

    // 2. CANCELLED (mode=bind) 返回 /profile?tab=social；BOUND 直接跳转 /profile?tab=social
    const cancelPinia = createPinia();
    setActivePinia(cancelPinia);
    const cancelRouter = createTestRouter();
    await cancelRouter.push('/auth/social/callback?state=st-cancel&error=access_denied');
    await cancelRouter.isReady();
    callbackSpy.mockResolvedValueOnce({
      mode: 'bind',
      status: 'CANCELLED',
      message: '已取消本次绑定授权',
    });
    const cancelWrapper = trackWrapper(
      mount(SocialCallbackView, {
        global: { plugins: [cancelPinia, cancelRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(cancelWrapper.find('[data-testid="social-callback-status"]').text()).toContain(
      '已取消本次绑定授权',
    );
    await cancelWrapper.find('[data-testid="social-callback-back-btn"]').trigger('click');
    await flushPromises();
    expect(cancelRouter.currentRoute.value.fullPath).toBe('/profile?tab=social');

    const boundPinia = createPinia();
    setActivePinia(boundPinia);
    const boundRouter = createTestRouter();
    await boundRouter.push('/auth/social/callback?state=st-bound&code=ok');
    await boundRouter.isReady();
    callbackSpy.mockResolvedValueOnce({ mode: 'bind', status: 'BOUND' });
    trackWrapper(
      mount(SocialCallbackView, {
        global: { plugins: [boundPinia, boundRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(boundRouter.currentRoute.value.fullPath).toBe('/profile?tab=social');

    // 3. LOGIN_READY：钉钉 authCode 透传 + authStore.login + fetchUserInfo/buildRoutes/syncExtensionProtectedRoutes 水合与安全跳转
    const loginReadyPinia = createPinia();
    setActivePinia(loginReadyPinia);
    const loginReadyRouter = createTestRouter();
    await loginReadyRouter.push('/auth/social/callback?state=st-ding&authCode=ding-auth-99');
    await loginReadyRouter.isReady();

    callbackSpy.mockResolvedValueOnce({
      mode: 'login',
      status: 'LOGIN_READY',
      loginTicket: 'login-tkt-ding',
      expireSeconds: 60,
      tenantCode: '000000',
      postLoginRedirect: '/system/overview',
      socialPreview: {
        providerKey: 'dingtalk',
        providerType: 'DINGTALK',
        nickname: '钉钉用户',
      },
    });
    const loginApiSpy = vi.spyOn(authApi, 'login').mockResolvedValueOnce({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-social-ok',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    infoSpy.mockResolvedValueOnce(createAuthProfile({ enabledExtensions: ['auth-social', 'notice'] }));
    routesSpy.mockResolvedValueOnce(createSampleMenus());

    trackWrapper(
      mount(SocialCallbackView, {
        global: {
          plugins: [loginReadyPinia, loginReadyRouter, ElementPlus, atengVue, AtengElementPlus],
        },
      }),
    );
    await flushPromises();

    expect(callbackSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: 'st-ding', authCode: 'ding-auth-99' }),
    );
    expect(loginApiSpy).toHaveBeenCalledWith({
      tenantCode: '000000',
      grantType: 'social',
      extras: { ticket: 'login-tkt-ding' },
    });
    expect(useAuthStore(loginReadyPinia).isInitialized).toBe(true);
    expect(usePermissionStore(loginReadyPinia).routesLoaded).toBe(true);
    await vi.waitFor(() => {
      expect(loginReadyRouter.currentRoute.value.path).toBe('/system/overview');
    });

    // 4. LOGIN_READY 水合阶段（如 fetchUserInfo）失败：立即回滚本地会话并渲染错误与返回按钮
    const rollbackPinia = createPinia();
    setActivePinia(rollbackPinia);
    const rollbackRouter = createTestRouter();
    await rollbackRouter.push('/auth/social/callback?state=st-fail-hydrate&code=c2');
    await rollbackRouter.isReady();

    callbackSpy.mockResolvedValueOnce({
      mode: 'login',
      status: 'LOGIN_READY',
      loginTicket: 'login-tkt-fail',
      expireSeconds: 60,
      tenantCode: '000000',
    });
    loginApiSpy.mockResolvedValueOnce({
      tokenName: 'satoken-admin',
      tokenValue: 'tok-half-social',
      expireIn: 7200,
      tenantId: '0',
      tenantName: '平台默认租户',
    });
    infoSpy.mockRejectedValueOnce(new BusinessException(500, '拉取用户信息失败'));

    const rollbackWrapper = trackWrapper(
      mount(SocialCallbackView, {
        global: {
          plugins: [rollbackPinia, rollbackRouter, ElementPlus, atengVue, AtengElementPlus],
        },
      }),
    );
    await flushPromises();

    expect(useAuthStore(rollbackPinia).isAuthenticated).toBe(false);
    expect(rollbackWrapper.find('[data-testid="social-callback-error"]').exists()).toBe(true);
    expect(rollbackWrapper.find('[data-testid="social-callback-back-btn"]').exists()).toBe(true);
  });

  it('renders enabled/disabled bindings in ProfileView social tab, shows cross-tenant observation hint, and supports bind/unbind flows', async () => {
    const router = createTestRouter();
    await router.push('/profile?tab=social');
    await router.isReady();

    adminAuthManager.setToken('tok-profile-social');
    useAuthStore(pinia).syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createAuthProfile({
        tenantId: '0',
        roles: ['super_admin'],
        enabledExtensions: ['auth-social'],
        tenantEnabled: true,
      }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());
    vi.spyOn(authApi, 'getPersonalProfile').mockResolvedValue(
      createPersonalProfile({ tenantId: '0' }),
    );

    await useAuthStore(pinia).fetchUserInfo();
    await usePermissionStore(pinia).buildRoutes(router);

    // 模拟平台超管切到工作租户 2001 处于跨租户观察态
    adminTenantManager.setTenantId('2001');
    expect(useTenantStore(pinia).isObservingTenant).toBe(true);

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: true,
        enabledGrantTypes: ['password', 'social'],
        loginExtensions: [
          {
            id: 'auth-social',
            metadata: {
              providers: [
                { providerKey: 'github', providerType: 'GITHUB', displayName: 'GitHub', sort: 10 },
                { providerKey: 'gitee', providerType: 'GITEE', displayName: 'Gitee', sort: 20 },
              ],
            },
          },
        ],
      }),
    );
    const bindingsSpy = vi
      .spyOn(socialApi, 'getSocialBindings')
      .mockResolvedValueOnce([
        {
          providerKey: 'github',
          providerType: 'GITHUB',
          externalNickname: 'AtengGH',
          externalUsername: 'atengk',
          boundTime: '2026-12-08 09:00:00',
        },
        {
          providerKey: 'feishu-legacy',
          providerType: 'FEISHU',
          externalNickname: '历史飞书号',
          boundTime: '2026-11-01 12:00:00',
        },
      ])
      .mockResolvedValueOnce([
        {
          providerKey: 'github',
          providerType: 'GITHUB',
          externalNickname: 'AtengGH',
          externalUsername: 'atengk',
          boundTime: '2026-12-08 09:00:00',
        },
      ]);

    const wrapper = trackWrapper(
      mount(ProfileView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="profile-social-list"]').exists()).toBe(true);
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="profile-social-observation-hint"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="profile-social-item-github"]').text()).toContain('AtengGH');
    expect(wrapper.find('[data-testid="profile-social-unbind-github"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="profile-social-bind-gitee"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="profile-social-item-feishu-legacy"]').text()).toContain(
      '渠道已停用 · 仅支持解绑',
    );

    // 1. 去绑定发起 mode=bind 授权
    const authorizeSpy = vi
      .spyOn(socialApi, 'requestSocialAuthorize')
      .mockResolvedValueOnce({ authorizeUrl: 'https://gitee.com/oauth/authorize?state=bind1' });
    const redirectSpy = vi
      .spyOn(socialNavigation, 'redirectBrowserToAuthorizeUrl')
      .mockImplementation(() => {});

    await wrapper.find('[data-testid="profile-social-bind-gitee"]').trigger('click');
    await flushPromises();
    expect(authorizeSpy).toHaveBeenCalledWith({
      providerKey: 'gitee',
      mode: 'bind',
      redirectUri: `${window.location.origin}/auth/social/callback`,
      postLoginRedirect: '/profile?tab=social',
    });
    expect(redirectSpy).toHaveBeenCalledWith('https://gitee.com/oauth/authorize?state=bind1');

    // 2. 二次确认解绑已停用历史渠道，刷新绑定清单
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    const unbindSpy = vi.spyOn(socialApi, 'unbindSocialAccount').mockResolvedValueOnce();

    await wrapper.find('[data-testid="profile-social-unbind-feishu-legacy"]').trigger('click');
    await flushPromises();

    expect(unbindSpy).toHaveBeenCalledWith('feishu-legacy');
    expect(bindingsSpy).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-testid="profile-social-item-feishu-legacy"]').exists()).toBe(false);

    // 3. 验证待绑定 sessionStorage 过期后读取即自动清除
    savePendingSocialBind({
      bindTicket: 'expired-tkt',
      expiresAt: 1_000,
      providerKey: 'github',
      providerType: 'GITHUB',
    });
    expect(readPendingSocialBind(2_000)).toBeNull();
    expect(sessionStorage.getItem(SOCIAL_PENDING_BIND_STORAGE_KEY)).toBeNull();
  });

  it('switches social buttons to compact icon-only single-line mode with aria-label when more than 3 providers are enabled', async () => {
    const compactPinia = createPinia();
    setActivePinia(compactPinia);
    const compactRouter = createTestRouter();
    await compactRouter.push('/login');
    await compactRouter.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(
      createLoginConfigPayload({
        tenantEnabled: false,
        enabledGrantTypes: ['password', 'social'],
        loginExtensions: [
          {
            id: 'auth-social',
            metadata: {
              providers: [
                { providerKey: 'github', providerType: 'GITHUB', displayName: 'GitHub', sort: 10 },
                { providerKey: 'wecom', providerType: 'WECOM', displayName: '企业微信', sort: 20 },
                { providerKey: 'feishu', providerType: 'FEISHU', displayName: '飞书', sort: 30 },
                { providerKey: 'dingtalk', providerType: 'DINGTALK', displayName: '钉钉', sort: 40 },
                { providerKey: 'gitee', providerType: 'GITEE', displayName: 'Gitee', sort: 50 },
              ],
            },
          },
        ],
      }),
    );

    const authorizeSpy = vi
      .spyOn(socialApi, 'requestSocialAuthorize')
      .mockResolvedValueOnce({ authorizeUrl: 'https://gitee.com/oauth/authorize?state=s5' });
    const redirectSpy = vi
      .spyOn(socialNavigation, 'redirectBrowserToAuthorizeUrl')
      .mockImplementation(() => {});

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [compactPinia, compactRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-social-section"]').exists()).toBe(true);
    });
    await flushPromises();

    const buttons = wrapper.findAll('[data-testid^="login-social-btn-"]');
    expect(buttons).toHaveLength(5);
    for (const button of buttons) {
      expect(button.attributes('data-compact-mode')).toBe('icon');
      expect(button.attributes('aria-label')).toMatch(/^使用 .+ 登录$/);
      expect(button.text().trim()).toBe('');
    }

    await wrapper.find('[data-testid="login-social-btn-gitee"]').trigger('click');
    await flushPromises();
    expect(authorizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'gitee',
        mode: 'login',
      }),
    );
    expect(redirectSpy).toHaveBeenCalledWith('https://gitee.com/oauth/authorize?state=s5');
  });
});
