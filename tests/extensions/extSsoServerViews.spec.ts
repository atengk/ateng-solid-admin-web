import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extSsoServerDescriptor from '@/modules/ext-sso-server';
import type {
  SsoAuthorizeConfirmVO,
  SsoAuthorizeInspectVO,
  SsoClientSecretOnceVO,
  SsoClientVO,
  SsoGrantVO,
  SsoJwkOverviewVO,
  SsoPersonalGrantVO,
} from '@/modules/ext-sso-server/api/sso-server';
import ProfileSsoGrantsTab from '@/modules/ext-sso-server/components/ProfileSsoGrantsTab.vue';
import SsoClientFormDrawer from '@/modules/ext-sso-server/components/SsoClientFormDrawer.vue';
import SsoClientTab from '@/modules/ext-sso-server/components/SsoClientTab.vue';
import SsoGrantTab from '@/modules/ext-sso-server/components/SsoGrantTab.vue';
import SsoKeyTab from '@/modules/ext-sso-server/components/SsoKeyTab.vue';
import {
  browserNavigation,
  buildClientIntegrationSnippet,
  resolveSafeExternalRedirectUrl,
  validateExactUriList,
  validateLogoUrl,
  validateOriginList,
} from '@/modules/ext-sso-server/ssoServerHelper';
import ExtSsoConsentView from '@/modules/ext-sso-server/views/consent.vue';
import ExtSsoServerView from '@/modules/ext-sso-server/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-sso-server 自研管理端模块自注册描述符、代理围栏、全屏 /sso/consent 两阶段授权确认、
 * 三 Tab 管理台（复用 U33 AtengSecretOnceDialog 与 AtengCodeView）及个人中心撤权测试（#258）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-sso-server');
const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function collectModuleFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectModuleFiles(full));
    } else if (/\.(ts|vue)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function createSsoRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/profile', name: 'Profile', component: StubView },
      { path: '/sso/consent', name: 'ExtSsoServerConsent', component: ExtSsoConsentView },
      { path: '/ext/sso-server', name: 'ExtSsoServer', component: ExtSsoServerView },
    ],
  });
}

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '1001',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['sso-server'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-15 09:00:00',
    ...overrides,
  };
}

function createSampleClient(overrides: Partial<SsoClientVO> = {}): SsoClientVO {
  return {
    id: '610001',
    tenantId: '0',
    clientId: 'ssocli_portal_web',
    clientName: '企业内部协同门户',
    clientType: 'CONFIDENTIAL',
    secretMask: 'ssosec_ab****yz',
    secondarySecretMask: 'ssosec_12****89',
    secondarySecretExpireTime: '2099-12-31 23:59:59',
    tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
    authorizedGrantTypes: ['authorization_code', 'refresh_token'],
    redirectUris: ['https://portal.example.com/oidc/callback'],
    postLogoutRedirectUris: ['https://portal.example.com/logout-cb'],
    allowedOrigins: ['https://portal.example.com'],
    allowedScopes: ['openid', 'profile', 'email'],
    requirePkce: true,
    autoApprove: false,
    allowCrossTenant: true,
    accessTokenTtlSeconds: 3600,
    idTokenTtlSeconds: 3600,
    refreshTokenTtlSeconds: 604800,
    status: 0,
    logoUrl: 'https://portal.example.com/logo.png',
    description: '内部办公统一单点登录应用',
    version: 1,
    createTime: '2026-12-15 09:00:00',
    updateTime: '2026-12-15 09:05:00',
    ...overrides,
  };
}

function createSampleGrant(overrides: Partial<SsoGrantVO> = {}): SsoGrantVO {
  return {
    id: '620001',
    tenantId: '0',
    userId: '10086',
    clientId: 'ssocli_portal_web',
    clientName: '企业内部协同门户',
    logoUrl: null,
    grantedScopes: ['openid', 'profile'],
    grantedTime: '2026-12-15 09:10:00',
    ...overrides,
  };
}

function createSampleOverview(overrides: Partial<SsoJwkOverviewVO> = {}): SsoJwkOverviewVO {
  return {
    issuer: 'https://sso.example.com',
    endpoints: {
      discovery: 'https://sso.example.com/.well-known/openid-configuration',
      jwks: 'https://sso.example.com/.well-known/jwks.json',
      authorize: 'https://sso.example.com/oauth2/authorize',
      token: 'https://sso.example.com/oauth2/token',
      userinfo: 'https://sso.example.com/oauth2/userinfo',
      revoke: 'https://sso.example.com/oauth2/revoke',
      logout: 'https://sso.example.com/oauth2/logout',
    },
    keys: [
      {
        id: '630001',
        kid: 'kid-active-2026',
        alg: 'RS256',
        keySize: 2048,
        status: 'ACTIVE',
        activatedTime: '2026-12-15 08:00:00',
        retiredTime: null,
        expireTime: null,
      },
      {
        id: '630002',
        kid: 'kid-retired-2025',
        alg: 'RS256',
        keySize: 2048,
        status: 'RETIRED_VERIFY_ONLY',
        activatedTime: '2026-12-01 08:00:00',
        retiredTime: '2026-12-15 08:00:00',
        expireTime: '2026-12-22 08:00:00',
      },
    ],
    publicJwks: [
      {
        kty: 'RSA',
        use: 'sig',
        alg: 'RS256',
        kid: 'kid-active-2026',
        n: 'modulus-sample',
        e: 'AQAB',
      },
    ],
    ...overrides,
  };
}

describe('ext-sso-server module, consent flow, 3-tab console & personal grants (#258)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);
    adminAuthManager.setToken('valid-token');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('0');
    atengVue = createAtengVue({
      httpClient: adminHttpClient,
      authManager: adminAuthManager,
      tenantManager: adminTenantManager,
      superAdminRoles: ['super_admin'],
      defaultSize: 10,
    });
    DictManager.setProvider(async () => []);
    DictManager.setBatchProvider(async codes =>
      Object.fromEntries(codes.map(code => [code, []])),
    );
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.useRealTimers();
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('registers descriptor, obeys architecture/proxy fences, 1440px column budgets & pure validation helpers', async () => {
    expect(extSsoServerDescriptor.id).toBe('sso-server');
    expect(extSsoServerDescriptor.protectedRoutes?.[0]?.path).toBe('/sso/consent');
    expect(extSsoServerDescriptor.protectedRoutes?.[0]?.meta?.noLayout).toBe(true);
    expect(extSsoServerDescriptor.protectedRoutes?.[0]?.meta?.allowZeroMenuAuth).toBe(true);
    expect(extSsoServerDescriptor.slots?.[0]?.target).toBe('profile-tab');
    expect(extSsoServerDescriptor.slots?.[0]?.allowZeroMenuAuth).toBe(true);

    const loader = resolveDynamicViewComponent('ext/sso-server/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtSsoServer');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bas\s+any\b|@ts-expect-error|:visible=|!important/);
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    // 校验 Vite 与 Nginx 代理围栏仅代理 /.well-known 与 /oauth2，绝不拦截 /sso/consent
    const viteConfig = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    const viteFence = viteConfig.match(
      /\/\/ === EXT:SSO_SERVER_PROXY:START ===([\s\S]*?)\/\/ === EXT:SSO_SERVER_PROXY:END ===/,
    )?.[1];
    expect(viteFence).toBeDefined();
    expect(viteFence).toContain("'/.well-known'");
    expect(viteFence).toContain("'/oauth2'");
    expect(viteFence).not.toContain('/sso/consent');

    const nginxConf = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'),
      'utf8',
    );
    const nginxFence = nginxConf.match(
      /# === EXT:SSO_SERVER_PROXY:START ===([\s\S]*?)# === EXT:SSO_SERVER_PROXY:END ===/,
    )?.[1];
    expect(nginxFence).toBeDefined();
    expect(nginxFence).toContain('location ^~ /.well-known/');
    expect(nginxFence).toContain('location ^~ /oauth2/');
    const nginxDirectives = (nginxFence ?? '')
      .split(/\r?\n/)
      .filter(line => !line.trim().startsWith('#'))
      .join('\n');
    expect(nginxDirectives).not.toContain('/sso/consent');

    // 1440px 列宽预算守卫
    const tableSpecs = [
      { file: 'components/SsoClientTab.vue', hidden: ['id', 'allowedScopes', 'createTime'] },
      { file: 'components/SsoGrantTab.vue', hidden: ['id', 'tenantId'] },
    ];
    for (const spec of tableSpecs) {
      const source = readFileSync(resolve(MODULE_ROOT, spec.file), 'utf8');
      const tableMatch = source.match(/<AtengTable\b[\s\S]*?<\/AtengTable>/);
      expect(tableMatch).not.toBeNull();
      const hiddenSet = new Set(spec.hidden);
      const colRegex = /<el-table-column\b([^>]*)>/g;
      let widthSum = 0;
      let match: RegExpExecArray | null;
      while ((match = colRegex.exec(tableMatch?.[0] ?? '')) !== null) {
        const attrs = match[1] ?? '';
        const prop = attrs.match(/\bprop="([^"]+)"/)?.[1];
        const key = prop ?? attrs.match(/\blabel="([^"]+)"/)?.[1] ?? '';
        const width = Number(
          attrs.match(/(?:^|\s)width="(\d+)"/)?.[1] ?? attrs.match(/\bmin-width="(\d+)"/)?.[1] ?? 0,
        );
        if (!hiddenSet.has(key)) {
          widthSum += width;
        }
      }
      expect(widthSum).toBeLessThanOrEqual(1146);
    }

    // 纯函数校验：URI / Origin / Logo / 安全外部回调 / 接入片段脱敏
    expect(
      validateExactUriList(['https://app.example.com/*'], { required: true, label: '回调地址' }),
    ).toContain('通配符');
    expect(
      validateExactUriList(['http://app.example.com/cb'], { required: true, label: '回调地址' }),
    ).toContain('https://');
    expect(
      validateExactUriList(['http://localhost:3000/cb'], { required: true, label: '回调地址' }),
    ).toBeUndefined();
    expect(validateOriginList(['https://app.example.com/path'])).toContain('路径');
    expect(validateOriginList(['https://app.example.com'])).toBeUndefined();
    expect(validateLogoUrl('//evil.com/x.png')).toContain('仅允许');
    expect(validateLogoUrl('/assets/logo.png')).toBeUndefined();
    expect(resolveSafeExternalRedirectUrl('javascript:alert(1)')).toBeNull();
    expect(resolveSafeExternalRedirectUrl('https://rp.example.com/cb?code=1')).toBe(
      'https://rp.example.com/cb?code=1',
    );

    const snippet = buildClientIntegrationSnippet(createSampleClient(), createSampleOverview());
    expect(JSON.stringify(snippet)).not.toContain('ssosec_');
    expect(snippet.clientId).toBe('ssocli_portal_web');
  });

  it('handles /sso/consent REDIRECT, REAUTH_REQUIRED, req1->req2 idempotent replacement, and approve/deny decisions', async () => {
    const assignSpy = vi.spyOn(browserNavigation, 'assign').mockImplementation(() => {});
    const logoutApiSpy = vi.spyOn(authApi, 'logout').mockResolvedValue();

    // 1. 免确认直跳 REDIRECT
    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValueOnce({
        status: 'REDIRECT',
        redirectTo: 'https://portal.example.com/cb?code=code-1&state=s1',
        requestedScopes: [],
        rememberableScopes: [],
      } satisfies SsoAuthorizeInspectVO);

    const redirectRouter = createSsoRouter();
    await redirectRouter.push('/sso/consent?auth_req_id=req_auto');
    await redirectRouter.isReady();
    const redirectWrapper = trackWrapper(
      mount(ExtSsoConsentView, {
        global: { plugins: [pinia, redirectRouter, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/authorize/inspect', {
      authReqId: 'req_auto',
    });
    expect(assignSpy).toHaveBeenCalledWith('https://portal.example.com/cb?code=code-1&state=s1');
    redirectWrapper.unmount();

    // 2. REAUTH_REQUIRED：仅清本地会话并跳 /login?redirect=/sso/consent?auth_req_id=req1，不调远程 logout
    postSpy.mockResolvedValueOnce({
      status: 'REAUTH_REQUIRED',
      authReqId: 'req_reauth_1',
      requestedScopes: [],
      rememberableScopes: [],
    } satisfies SsoAuthorizeInspectVO);
    const reauthRouter = createSsoRouter();
    await reauthRouter.push('/sso/consent?auth_req_id=req_reauth_1');
    await reauthRouter.isReady();
    const reauthWrapper = trackWrapper(
      mount(ExtSsoConsentView, {
        global: { plugins: [pinia, reauthRouter, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(logoutApiSpy).not.toHaveBeenCalled();
    expect(adminAuthManager.getToken()).toBeNull();
    expect(reauthRouter.currentRoute.value.path).toBe('/login');
    expect(reauthRouter.currentRoute.value.query.redirect).toBe(
      '/sso/consent?auth_req_id=req_reauth_1',
    );
    reauthWrapper.unmount();

    // 3. CONSENT_REQUIRED：req1 替换为 req2、openid 必选禁用、批准与拒绝提交
    adminAuthManager.setToken('valid-token');
    useAuthStore().syncTokenFromManager();
    postSpy
      .mockResolvedValueOnce({
        status: 'CONSENT_REQUIRED',
        authReqId: 'req_bound_2',
        clientId: 'ssocli_portal_web',
        clientName: '企业内部协同门户',
        description: '测试应用',
        requestedScopes: ['openid', 'profile', 'email'],
        rememberableScopes: ['openid', 'profile', 'email'],
        tenantCode: '100001',
        username: 'zhangsan',
      } satisfies SsoAuthorizeInspectVO)
      .mockResolvedValueOnce({
        status: 'REDIRECT',
        redirectTo: 'https://portal.example.com/cb?code=code-approved&state=s2',
      } satisfies SsoAuthorizeConfirmVO)
      .mockResolvedValueOnce({
        status: 'REDIRECT',
        redirectTo: 'https://portal.example.com/cb?error=access_denied&state=s2',
      } satisfies SsoAuthorizeConfirmVO);

    const consentRouter = createSsoRouter();
    await consentRouter.push('/sso/consent?auth_req_id=req_init_1');
    await consentRouter.isReady();
    const consentWrapper = trackWrapper(
      mount(ExtSsoConsentView, {
        global: { plugins: [pinia, consentRouter, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(consentRouter.currentRoute.value.query.auth_req_id).toBe('req_bound_2');
    expect(consentWrapper.text()).toContain('企业内部协同门户');
    expect(consentWrapper.text()).toContain('zhangsan');
    expect(consentWrapper.text()).toContain('100001');

    const openidInput = consentWrapper.find(
      '[data-testid="sso-consent-scope-openid"] input[type="checkbox"]',
    );
    expect((openidInput.element as HTMLInputElement).checked).toBe(true);
    expect((openidInput.element as HTMLInputElement).disabled).toBe(true);

    // 取消勾选 email 后批准
    await consentWrapper
      .find('[data-testid="sso-consent-scope-email"] input[type="checkbox"]')
      .setValue(false);
    await flushPromises();
    await consentWrapper.find('[data-testid="sso-consent-approve-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/authorize/confirm', {
      authReqId: 'req_bound_2',
      approved: true,
      approvedScopes: ['openid', 'profile'],
    });
    expect(assignSpy).toHaveBeenCalledWith(
      'https://portal.example.com/cb?code=code-approved&state=s2',
    );

    // 拒绝授权
    await consentWrapper.find('[data-testid="sso-consent-deny-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/authorize/confirm', {
      authReqId: 'req_bound_2',
      approved: false,
    });
    expect(assignSpy).toHaveBeenCalledWith(
      'https://portal.example.com/cb?error=access_denied&state=s2',
    );
  });

  it('enforces 61007 permission & platform view for Keys tab and supports key rotation/retirement with AtengCodeView', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/sso-server/clients/page') {
        return createPageResult([createSampleClient()], 1);
      }
      if (url === '/admin/ext/sso-server/grants/page') {
        return createPageResult([createSampleGrant()], 1);
      }
      if (url === '/admin/ext/sso-server/keys/overview') {
        return createSampleOverview();
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/sso-server/keys/rotate') {
        return {
          id: '630003',
          kid: 'kid-rotated-2026',
          alg: 'RS256',
          keySize: 2048,
          status: 'ACTIVE',
          activatedTime: '2026-12-15 10:00:00',
        };
      }
      if (url === '/admin/ext/sso-server/keys/630002/expire') {
        return {
          id: '630002',
          kid: 'kid-retired-2025',
          alg: 'RS256',
          keySize: 2048,
          status: 'EXPIRED',
          activatedTime: '2026-12-01 08:00:00',
          expireTime: '2026-12-15 10:05:00',
        };
      }
      return null;
    }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    // 1. 仅持有 list（无 61007）时隐藏密钥管理页签
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({
        roles: ['tenant_admin'],
        permissions: ['ext:sso-server:list'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const router = createSsoRouter();
    await router.push('/ext/sso-server');
    await router.isReady();

    const nonKeyWrapper = trackWrapper(
      mount(ExtSsoServerView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();
    expect(nonKeyWrapper.find('[data-testid="sso-server-tab-clients"]').exists()).toBe(true);
    expect(nonKeyWrapper.find('[data-testid="sso-server-tab-grants"]').exists()).toBe(true);
    expect(nonKeyWrapper.find('[data-testid="sso-server-tab-keys"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/sso-server/keys/overview');
    nonKeyWrapper.unmount();

    // 2. 平台超管持有 61007 时展示密钥管理页签、使用 AtengCodeView 渲染 JWKS 并支持轮换与提前退役
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(createProfile());
    await useAuthStore().fetchUserInfo();

    const fullWrapper = trackWrapper(
      mount(ExtSsoServerView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(fullWrapper.find('[data-testid="sso-server-tab-keys"]').exists()).toBe(true);
    await fullWrapper.find('[data-testid="sso-server-tab-keys"]').trigger('click');
    await flushPromises();

    expect(fullWrapper.find('[data-testid="sso-key-tab"]').exists()).toBe(true);
    expect(fullWrapper.find('[data-testid="sso-key-tab"]').classes()).toContain(
      'sso-key-tab--scrollable',
    );
    expect(fullWrapper.findComponent({ name: 'AtengCodeView' }).exists()).toBe(true);
    expect(fullWrapper.text()).toContain('kid-active-2026');

    await fullWrapper.find('[data-testid="sso-key-rotate-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/keys/rotate');

    await fullWrapper.find('[data-testid="sso-key-expire-btn-630002"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/keys/630002/expire');

    const stackedKeyWrapper = trackWrapper(
      mount(SsoKeyTab, {
        props: { stacked: true },
        global: { plugins: [pinia, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();
    expect(stackedKeyWrapper.find('[data-testid="sso-key-tab"]').classes()).not.toContain(
      'sso-key-tab--scrollable',
    );
  });

  it('enforces CONFIDENTIAL/PUBLIC constraints, shows AtengSecretOnceDialog & clears memory, integrates AtengCodeView without PKCE debugger, and manages grants', async () => {
    const confidentialClient = createSampleClient();
    const publicClient = createSampleClient({
      id: '610002',
      clientId: 'ssocli_spa_public',
      clientName: '前端门户 SPA',
      clientType: 'PUBLIC',
      secretMask: null,
      secondarySecretMask: null,
      secondarySecretExpireTime: null,
      tokenEndpointAuthMethods: ['none'],
      authorizedGrantTypes: ['authorization_code'],
      requirePkce: true,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/sso-server/clients/page') {
        return createPageResult([confidentialClient, publicClient], 2);
      }
      if (url === '/admin/ext/sso-server/keys/overview') {
        return createSampleOverview();
      }
      if (url === '/admin/ext/sso-server/grants/page') {
        return createPageResult([createSampleGrant()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/sso-server/clients') {
          return {
            client: confidentialClient,
            plainSecret: 'ssosec_once_created_secret_001',
          } satisfies SsoClientSecretOnceVO;
        }
        if (url === '/admin/ext/sso-server/clients/610001/rotate-secret') {
          return {
            client: confidentialClient,
            plainSecret: 'ssosec_once_rotated_secret_002',
          } satisfies SsoClientSecretOnceVO;
        }
        if (url === '/admin/ext/sso-server/clients/610001/revoke-secondary-secret') {
          return { ...confidentialClient, secondarySecretMask: null };
        }
        return undefined;
      }) as unknown as typeof adminHttpClient.post);

    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const clientWrapper = trackWrapper(
      mount(SsoClientTab, {
        props: {
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 公开客户端无轮换密钥按钮
    expect(clientWrapper.find('[data-testid="sso-client-rotate-btn-610001"]').exists()).toBe(true);
    expect(clientWrapper.find('[data-testid="sso-client-rotate-btn-610002"]').exists()).toBe(false);

    // 1. 接入弹窗复用 AtengCodeView 且无在线 PKCE 调试器
    await clientWrapper.find('[data-testid="sso-client-integrate-btn-610001"]').trigger('click');
    await flushPromises();
    expect(clientWrapper.find('[data-testid="sso-integration-dialog"]').exists()).toBe(true);
    expect(clientWrapper.findAllComponents({ name: 'AtengCodeView' }).length).toBeGreaterThanOrEqual(
      2,
    );
    expect(clientWrapper.find('[data-testid="sso-integration-dialog"]').text()).not.toContain(
      '在线调试',
    );

    // 2. 新建抽屉校验 PUBLIC 联动与 CONFIDENTIAL 创建后弹出 U33 AtengSecretOnceDialog
    await clientWrapper.find('[data-testid="sso-client-create-btn"]').trigger('click');
    await flushPromises();

    const formDrawer = clientWrapper.findComponent(SsoClientFormDrawer);
    const drawerVm = formDrawer.vm as unknown as {
      form: {
        clientName: string;
        clientType: 'CONFIDENTIAL' | 'PUBLIC';
        tokenEndpointAuthMethods: string[];
        authorizedGrantTypes: string[];
        redirectUrisText: string;
        requirePkce: boolean;
      };
    };

    // 切为 PUBLIC：自动锁定 authMethods=['none']、requirePkce=true、禁用 client_credentials
    drawerVm.form.authorizedGrantTypes = ['authorization_code', 'client_credentials'];
    drawerVm.form.clientType = 'PUBLIC';
    await nextTick();
    expect(drawerVm.form.tokenEndpointAuthMethods).toEqual(['none']);
    expect(drawerVm.form.requirePkce).toBe(true);
    expect(drawerVm.form.authorizedGrantTypes).toEqual(['authorization_code']);
    expect(clientWrapper.find('[data-testid="sso-client-form-auth-locked"]').exists()).toBe(true);

    // 切回 CONFIDENTIAL 提交
    drawerVm.form.clientType = 'CONFIDENTIAL';
    drawerVm.form.clientName = '新机密服务';
    drawerVm.form.redirectUrisText = 'https://service.example.com/cb';
    await nextTick();

    await clientWrapper.find('.at-drawer__confirm-btn').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/sso-server/clients',
      expect.objectContaining({
        clientName: '新机密服务',
        clientType: 'CONFIDENTIAL',
      }),
    );

    const onceDialog = clientWrapper.findComponent({ name: 'AtengSecretOnceDialog' });
    expect(onceDialog.props('modelValue')).toBe(true);
    expect(clientWrapper.find('.at-secret-once').text()).toContain(
      'ssosec_once_created_secret_001',
    );

    // 关闭 U33 弹窗后清零父级内存明文
    const tabVm = clientWrapper.vm as unknown as {
      secretOncePayload: { plainSecret: string } | null;
    };
    expect(tabVm.secretOncePayload?.plainSecret).toBe('ssosec_once_created_secret_001');
    const footerBtns = clientWrapper.findAll('.at-secret-once__footer button');
    await footerBtns.at(-1)?.trigger('click');
    await flushPromises();
    expect(tabVm.secretOncePayload).toBeNull();

    // 3. 轮换密钥（选择 6 小时宽限期）与吊销副密钥
    await clientWrapper.find('[data-testid="sso-client-rotate-btn-610001"]').trigger('click');
    await flushPromises();
    await clientWrapper
      .find('[data-testid="sso-secret-rotate-grace-6"] input[type="radio"]')
      .setValue(true);
    await clientWrapper.find('[data-testid="sso-secret-rotate-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/sso-server/clients/610001/rotate-secret', {
      graceHours: 6,
    });
    expect(clientWrapper.find('.at-secret-once').text()).toContain(
      'ssosec_once_rotated_secret_002',
    );

    await clientWrapper
      .find('[data-testid="sso-client-revoke-secondary-btn-610001"]')
      .trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/sso-server/clients/610001/revoke-secondary-secret',
    );
    clientWrapper.unmount();

    // 4. 授权记录 Tab 强制撤销
    const grantWrapper = trackWrapper(
      mount(SsoGrantTab, {
        props: {
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await grantWrapper.find('[data-testid="sso-grant-revoke-btn-620001"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('/admin/ext/sso-server/grants/620001');
  });

  it('renders personal authorized apps tab with cross-tenant observation hint and self-service revoke', async () => {
    const sampleGrant: SsoPersonalGrantVO = {
      id: '710001',
      clientId: 'ssocli_portal_web',
      clientName: '企业内部协同门户',
      logoUrl: null,
      description: '单点登录协同平台',
      grantedScopes: ['openid', 'profile', 'email'],
      grantedTime: '2026-12-15 09:30:00',
    };

    vi.spyOn(adminHttpClient, 'get').mockResolvedValueOnce([sampleGrant]).mockResolvedValueOnce([]);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();
    useTenantStore().recordLoginTenant('0', '平台默认租户');
    adminTenantManager.setTenantId('10002');

    const wrapper = trackWrapper(
      mount(ProfileSsoGrantsTab, {
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="profile-sso-grants-observation-hint"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="profile-sso-grant-card-710001"]').text()).toContain(
      '企业内部协同门户',
    );

    await wrapper.find('[data-testid="profile-sso-grant-revoke-btn-710001"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('/admin/ext/sso-server/personal/grants/710001');
    expect(wrapper.find('[data-testid="profile-sso-grants-empty"]').exists()).toBe(true);
  });
});
