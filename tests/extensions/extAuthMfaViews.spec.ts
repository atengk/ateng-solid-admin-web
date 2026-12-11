import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import ElementPlus, { ElMessageBox } from 'element-plus';
import AtengElementPlus, { AtengOtpInput, DictManager } from '@atengk/element-plus';
import { BusinessException, type Result } from '@atengk/core';
import { createAtengVue } from '@atengk/vue';
import * as authApi from '@/api/auth';
import type {
  AdminProfileVO,
  LoginConfigVO,
  LoginLockDetailVO,
  PersonalProfileVO,
  RouteMenuVO,
} from '@/api/auth';
import extAuthMfaModuleDescriptor from '@/modules/ext-auth-mfa';
import * as mfaApi from '@/modules/ext-auth-mfa/api';
import MfaAdminView from '@/modules/ext-auth-mfa/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';
import LoginView from '@/views/login/index.vue';
import ProfileView from '@/views/profile/index.vue';

/**
 * `ext-auth-mfa` 自研管理端模块与 `login-challenge` 壳位交互测试：
 * 覆盖扩展关闭隐身、二阶段挑战防写 Token/防调 `/info` 拦截与 `101004` 锁定、
 * TOTP/恢复码切换及强制首绑 8 组恢复码原地确认防跳走、个人中心两步绑定/二选一核验/跨租户观察态/强策禁解绑，
 * 以及 `54000` 管理台策略徽标与禁自重置守卫。
 *
 * @author Ateng
 * @since 2026-12-11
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
    userId: '1859201948101000010',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'mfa_admin',
    nickname: 'MFA 测试管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['auth-mfa'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-11 10:00:00',
    ...overrides,
  };
}

function createPersonalProfile(overrides: Partial<PersonalProfileVO> = {}): PersonalProfileVO {
  return {
    userId: '1859201948101000010',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'mfa_admin',
    nickname: 'MFA 测试管理员',
    email: 'mfa@example.com',
    phone: '13800008888',
    gender: '0',
    avatar: null,
    deptName: '平台安全部',
    postNames: ['安全架构师'],
    roles: ['super_admin'],
    loginIp: '127.0.0.1',
    loginDate: '2026-12-11 10:00:00',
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
      { path: '/dashboard', name: 'Dashboard', component: EmptyView },
      { path: '/profile', name: 'Profile', component: ProfileView },
      { path: '/system/overview', name: 'SampleDashboard', component: EmptyView },
      { path: '/ext/auth-mfa', name: 'ExtAuthMfa', component: MfaAdminView },
    ],
  });
}

function createLockError(lockType: 'ACCOUNT' | 'IP', remainSeconds: number): BusinessException {
  const payload: Result<LoginLockDetailVO> = {
    code: 101004,
    msg: 'MFA 验证失败次数过多，账号已锁定',
    data: { lockType, remainSeconds },
  };
  return new BusinessException(101004, payload.msg, 'trace-mfa-lock', payload);
}

describe('ext-auth-mfa module & login-challenge slot (admin-web)', () => {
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

  it('keeps login and profile zero-DOM when auth-mfa is disabled', async () => {
    expect(extAuthMfaModuleDescriptor.id).toBe('auth-mfa');

    const loginRouter = createTestRouter();
    await loginRouter.push('/login');
    await loginRouter.isReady();
    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValueOnce(createLoginConfigPayload());

    const loginWrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, loginRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(loginWrapper.find('[data-testid="login-challenge-panel"]').exists()).toBe(false);

    const profilePinia = createPinia();
    setActivePinia(profilePinia);
    const profileRouter = createTestRouter();
    await profileRouter.push('/profile');
    await profileRouter.isReady();
    adminAuthManager.setToken('tok-no-mfa');
    useAuthStore(profilePinia).syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createAuthProfile({ enabledExtensions: [] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce(createSampleMenus());
    vi.spyOn(authApi, 'getPersonalProfile').mockResolvedValueOnce(createPersonalProfile());
    await useAuthStore(profilePinia).fetchUserInfo();
    await usePermissionStore(profilePinia).buildRoutes(profileRouter);

    const profileWrapper = trackWrapper(
      mount(ProfileView, {
        global: { plugins: [profilePinia, profileRouter, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(profileWrapper.find('#tab-mfa').exists()).toBe(false);
  });

  it('intercepts mfaRequired VERIFY challenge without writing token, handles failure/101004 lock, and completes TOTP/recovery login', async () => {
    const router = createTestRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        tenantEnabled: false,
        enabledGrantTypes: ['password'],
        loginExtensions: [
          {
            id: 'auth-mfa',
            metadata: { enforcePolicy: 'OPTIONAL', totpDigits: 6, totpPeriodSeconds: 30 },
          },
        ],
      }),
    );
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockResolvedValueOnce({
        expireIn: 0,
        tenantId: '0',
        tenantName: '平台默认租户',
        mfaRequired: true,
        mfaSetupRequired: false,
        mfaChallengeToken: 'mfa-verify-tkt-1',
        mfaMethods: ['totp', 'recovery_code'],
        mfaChallengeExpireSeconds: 300,
      })
      .mockRejectedValueOnce(new BusinessException(115003, '动态验证码错误或已过期'))
      .mockRejectedValueOnce(createLockError('ACCOUNT', 120));
    const infoSpy = vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createAuthProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="login-username-input"]').setValue('mfa_admin');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Right@123');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    // 收到 mfaRequired=true 时严禁写入 Token 或拉取 /admin/auth/info
    expect(adminAuthManager.getToken()).toBeNull();
    expect(useAuthStore(pinia).isAuthenticated).toBe(false);
    expect(infoSpy).not.toHaveBeenCalled();

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="login-challenge-panel"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="mfa-challenge-otp-input"]').exists()).toBe(true);
    });

    // 动态口令失败：保留在挑战界面且顶部显示错误
    const otpComp = wrapper.findComponent(AtengOtpInput);
    otpComp.vm.$emit('update:modelValue', '123456');
    await flushPromises();
    await wrapper.find('[data-testid="mfa-challenge-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenLastCalledWith({
      tenantCode: '000000',
      grantType: 'mfa',
      extras: {
        challengeToken: 'mfa-verify-tkt-1',
        method: 'totp',
        code: '123456',
      },
    });
    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('动态验证码错误或已过期');
    expect(adminAuthManager.getToken()).toBeNull();

    // 切换恢复码模式提交触发 101004 锁；点击取消可解锁回到一阶段表单
    await wrapper.find('[data-testid="mfa-challenge-method-switch"]').trigger('click');
    await flushPromises();
    await wrapper.find('[data-testid="mfa-challenge-recovery-input"]').setValue('BADCODE-111');
    await wrapper.find('[data-testid="mfa-challenge-submit-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-error-alert"]').text()).toContain('02分00秒');
    await wrapper.find('[data-testid="mfa-challenge-cancel-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="login-challenge-panel"]').exists()).toBe(false);

    // 重新进入并使用恢复码通过二阶段登录水合跳转
    loginSpy
      .mockResolvedValueOnce({
        expireIn: 0,
        tenantId: '0',
        tenantName: '平台默认租户',
        mfaRequired: true,
        mfaSetupRequired: false,
        mfaChallengeToken: 'mfa-verify-tkt-2',
        mfaMethods: ['totp', 'recovery_code'],
        mfaChallengeExpireSeconds: 300,
      })
      .mockResolvedValueOnce({
        tokenName: 'satoken-admin',
        tokenValue: 'tok-recovery-ok',
        expireIn: 7200,
        tenantId: '0',
        tenantName: '平台默认租户',
      });

    await wrapper.find('[data-testid="login-username-input"]').setValue('mfa_admin');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Right@123');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="mfa-challenge-method-switch"]').exists()).toBe(true);
    });

    await wrapper.find('[data-testid="mfa-challenge-method-switch"]').trigger('click');
    await flushPromises();
    await wrapper.find('[data-testid="mfa-challenge-recovery-input"]').setValue('ABCD2-EFGH3');
    await wrapper.find('[data-testid="mfa-challenge-submit-btn"]').trigger('click');
    await flushPromises();

    expect(adminAuthManager.getToken()).toBeTruthy();
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe('/dashboard');
  });

  it('supports forced SETUP QR code init, keeps user on 8 recovery codes confirmation before navigating to dashboard', async () => {
    const router = createTestRouter();
    await router.push('/login');
    await router.isReady();

    vi.spyOn(authApi, 'getLoginConfig').mockResolvedValue(
      createLoginConfigPayload({
        enabledGrantTypes: ['password'],
        loginExtensions: [
          {
            id: 'auth-mfa',
            metadata: { enforcePolicy: 'ALL_USERS', totpDigits: 6, totpPeriodSeconds: 30 },
          },
        ],
      }),
    );
    const setupInitSpy = vi.spyOn(mfaApi, 'initForcedMfaSetup').mockResolvedValueOnce({
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri: 'otpauth://totp/Ateng%20Solid:mfa_admin?secret=JBSWY3DPEHPK3PXP&issuer=Ateng%20Solid',
      issuer: 'Ateng Solid',
      account: 'mfa_admin',
      digits: 6,
      period: 30,
      expireSeconds: 600,
    });
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockResolvedValueOnce({
        expireIn: 0,
        tenantId: '0',
        tenantName: '平台默认租户',
        mfaRequired: true,
        mfaSetupRequired: true,
        mfaChallengeToken: 'mfa-setup-tkt-1',
        mfaMethods: ['totp'],
        mfaChallengeExpireSeconds: 600,
      })
      .mockResolvedValueOnce({
        tokenName: 'satoken-admin',
        tokenValue: 'tok-setup-complete',
        expireIn: 7200,
        tenantId: '0',
        tenantName: '平台默认租户',
        mfaRecoveryCodes: [
          'REC01-AAAAA',
          'REC02-BBBBB',
          'REC03-CCCCC',
          'REC04-DDDDD',
          'REC05-EEEEE',
          'REC06-FFFFF',
          'REC07-GGGGG',
          'REC08-HHHHH',
        ],
      });
    const infoSpy = vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(createAuthProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce(createSampleMenus());

    const wrapper = trackWrapper(
      mount(LoginView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="login-username-input"]').setValue('mfa_admin');
    await wrapper.find('[data-testid="login-password-input"]').setValue('Right@123');
    await wrapper.find('[data-testid="login-submit-btn"]').trigger('click');
    await flushPromises();

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="mfa-setup-qrcode"]').exists()).toBe(true);
    });
    expect(setupInitSpy).toHaveBeenCalledWith({ challengeToken: 'mfa-setup-tkt-1' });
    expect(wrapper.find('[data-testid="mfa-setup-secret-text"]').text()).toBe('JBSWY3DPEHPK3PXP');

    const otpComp = wrapper.findComponent(AtengOtpInput);
    otpComp.vm.$emit('update:modelValue', '654321');
    await flushPromises();
    await wrapper.find('[data-testid="mfa-challenge-submit-btn"]').trigger('click');
    await flushPromises();

    expect(loginSpy).toHaveBeenLastCalledWith({
      tenantCode: '000000',
      grantType: 'mfa',
      extras: {
        challengeToken: 'mfa-setup-tkt-1',
        method: 'totp',
        code: '654321',
      },
    });
    // 强绑发牌返回恢复码时：原地停留确认面板，绝不提前调 /info 与跳走
    expect(wrapper.find('[data-testid="mfa-recovery-codes-panel"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="mfa-recovery-codes-panel"]').text()).toContain('REC08-HHHHH');
    expect(infoSpy).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/login');

    const downloadSpy = vi.spyOn(mfaApi, 'downloadRecoveryCodesTxt').mockReturnValue(true);
    await wrapper.find('[data-testid="mfa-recovery-download-btn"]').trigger('click');
    expect(downloadSpy).toHaveBeenCalledTimes(1);

    await wrapper.find('[data-testid="mfa-recovery-confirm-enter-btn"]').trigger('click');
    await flushPromises();

    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe('/dashboard');
  });

  it('renders MfaProfileTab with observation hint, two-step bind, secondary verification regenerate/unbind, and enforceRequired lock', async () => {
    const router = createTestRouter();
    await router.push('/profile?tab=mfa');
    await router.isReady();

    adminAuthManager.setToken('tok-profile-mfa');
    useAuthStore(pinia).syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createAuthProfile({
        tenantId: '0',
        roles: ['super_admin'],
        enabledExtensions: ['auth-mfa'],
        tenantEnabled: true,
      }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());
    vi.spyOn(authApi, 'getPersonalProfile').mockResolvedValue(createPersonalProfile({ tenantId: '0' }));
    await useAuthStore(pinia).fetchUserInfo();
    await usePermissionStore(pinia).buildRoutes(router);

    adminTenantManager.setTenantId('2001');
    expect(useTenantStore(pinia).isObservingTenant).toBe(true);

    const statusSpy = vi
      .spyOn(mfaApi, 'getPersonalMfaStatus')
      .mockResolvedValueOnce({
        enabled: false,
        enforceRequired: false,
        canSelfUnbind: true,
        remainingRecoveryCodes: 0,
      })
      .mockResolvedValueOnce({
        enabled: true,
        enforceRequired: false,
        canSelfUnbind: true,
        boundTime: '2026-12-11 10:15:00',
        remainingRecoveryCodes: 2,
      })
      .mockResolvedValueOnce({
        enabled: true,
        enforceRequired: true,
        canSelfUnbind: false,
        boundTime: '2026-12-11 10:15:00',
        recoveryRegeneratedTime: '2026-12-11 10:20:00',
        remainingRecoveryCodes: 8,
      });

    const bindInitSpy = vi.spyOn(mfaApi, 'initPersonalMfaBind').mockResolvedValueOnce({
      bindToken: 'bind-tkt-1',
      secret: 'MFRGGZDFMZTWQ2LK',
      otpauthUri: 'otpauth://totp/Ateng%20Solid:mfa_admin?secret=MFRGGZDFMZTWQ2LK',
      issuer: 'Ateng Solid',
      account: 'mfa_admin',
      digits: 6,
      period: 30,
      expireSeconds: 600,
    });
    const bindConfirmSpy = vi.spyOn(mfaApi, 'confirmPersonalMfaBind').mockResolvedValueOnce({
      recoveryCodes: ['NEW01-11111', 'NEW02-22222'],
    });
    const regenerateSpy = vi.spyOn(mfaApi, 'regeneratePersonalRecoveryCodes').mockResolvedValueOnce({
      recoveryCodes: ['REG01-AAAAA', 'REG02-BBBBB'],
    });

    const wrapper = trackWrapper(
      mount(ProfileView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="profile-mfa-status-card"]').exists()).toBe(true);
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="profile-mfa-observation-hint"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="profile-mfa-bind-btn"]').exists()).toBe(true);

    // 1. 两步开启绑定
    await wrapper.find('[data-testid="profile-mfa-bind-btn"]').trigger('click');
    await flushPromises();
    expect(bindInitSpy).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="profile-mfa-bind-qrcode"]').exists()).toBe(true);

    const bindOtp = wrapper.find('[data-testid="profile-mfa-bind-dialog"]').findComponent(AtengOtpInput);
    bindOtp.vm.$emit('update:modelValue', '112233');
    await flushPromises();
    await wrapper.find('[data-testid="profile-mfa-bind-confirm-btn"]').trigger('click');
    await flushPromises();

    expect(bindConfirmSpy).toHaveBeenCalledWith({ bindToken: 'bind-tkt-1', totpCode: '112233' });
    expect(wrapper.find('[data-testid="mfa-recovery-codes-panel"]').text()).toContain('NEW01-11111');
    await wrapper.find('[data-testid="mfa-recovery-confirm-enter-btn"]').trigger('click');
    await flushPromises();

    // 2. 低恢复码预警 + 切密码二次核验重生成后转为 enforceRequired 禁用解绑
    expect(wrapper.find('[data-testid="profile-mfa-remaining-warning"]').exists()).toBe(true);
    await wrapper.find('[data-testid="profile-mfa-regenerate-btn"]').trigger('click');
    await flushPromises();

    const radioInputs = wrapper.findAll('[data-testid="profile-mfa-verify-mode-select"] input[type="radio"]');
    const pwdRadio = radioInputs.find(el => (el.element as HTMLInputElement).value === 'password');
    await pwdRadio?.setValue(true);
    await flushPromises();

    await wrapper.find('[data-testid="profile-mfa-verify-password-input"]').setValue('MyPass@123');
    await wrapper.find('[data-testid="profile-mfa-verify-submit-btn"]').trigger('click');
    await flushPromises();

    expect(regenerateSpy).toHaveBeenCalledWith({
      verifyMode: 'password',
      verifyCode: 'MyPass@123',
    });
    expect(statusSpy).toHaveBeenCalledTimes(3);
    await wrapper.find('[data-testid="mfa-recovery-confirm-enter-btn"]').trigger('click');
    await flushPromises();

    const unbindBtn = wrapper.find('[data-testid="profile-mfa-unbind-btn"]').element as HTMLButtonElement;
    expect(unbindBtn.disabled).toBe(true);
  });

  it('renders MfaAdminView policy badge, low recovery warning, disables self-reset, and confirms resetting others', async () => {
    const router = createTestRouter('/ext/auth-mfa');
    await router.push('/ext/auth-mfa');
    await router.isReady();

    adminAuthManager.setToken('tok-mfa-admin');
    useAuthStore(pinia).syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createAuthProfile({
        userId: '1',
        roles: ['super_admin'],
        permissions: ['ext:auth-mfa:list', 'ext:auth-mfa:reset'],
      }),
    );
    await useAuthStore(pinia).fetchUserInfo();

    vi.spyOn(mfaApi, 'getMfaAdminPolicy').mockResolvedValueOnce({
      enforcePolicy: 'SUPER_ADMIN_ONLY',
      exemptGrantTypes: ['social'],
    });
    const pageSpy = vi.spyOn(mfaApi, 'getMfaAdminPage').mockResolvedValue({
      records: [
        {
          userId: '1',
          username: 'superadmin',
          nickname: '超级管理员',
          deptName: '平台总部',
          boundTime: '2026-12-10 09:00:00',
          lastVerifiedTime: '2026-12-11 08:30:00',
          recoveryRegeneratedTime: null,
          remainingRecoveryCodes: 6,
        },
        {
          userId: '200',
          username: 'ops_user',
          nickname: '运维专员',
          deptName: '运维中心',
          boundTime: '2026-12-10 10:00:00',
          lastVerifiedTime: null,
          recoveryRegeneratedTime: null,
          remainingRecoveryCodes: 1,
        },
      ],
      total: 2,
      size: 10,
      current: 1,
      pages: 1,
    });
    const resetSpy = vi.spyOn(mfaApi, 'resetUserMfa').mockResolvedValueOnce();
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );

    const wrapper = trackWrapper(
      mount(MfaAdminView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="mfa-admin-policy-tag"]').text()).toContain('仅超级管理员强制');
    expect(wrapper.find('[data-testid="mfa-admin-table"]').text()).toContain('1 组 · 低');
    expect(wrapper.find('[data-testid="mfa-admin-keyword-input"]').exists()).toBe(true);

    const selfResetBtn = wrapper.find('[data-testid="mfa-admin-reset-btn-1"]').element as HTMLButtonElement;
    expect(selfResetBtn.disabled).toBe(true);

    const otherResetBtn = wrapper.find('[data-testid="mfa-admin-reset-btn-200"]');
    expect((otherResetBtn.element as HTMLButtonElement).disabled).toBe(false);
    await otherResetBtn.trigger('click');
    await flushPromises();

    expect(resetSpy).toHaveBeenCalledWith('200');
    expect(pageSpy).toHaveBeenCalledTimes(2);
  });
});
