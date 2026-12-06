import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { AtengLoadingBar } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import ElementPlus from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import { solidSlotRegistry } from '@/extensions/registry';
import { useResolvedExtensionSlots } from '@/extensions/useExtensionSlots';
import { installSameOriginFetchInterceptor, resolveSameOriginAdminUrl } from '@/modules/ext-openapi/iframeAuthBridge';
import ExtOpenApiDocsView from '@/modules/ext-openapi/views/index.vue';
import { createAppRouter } from '@/router';
import { setupRouterGuards } from '@/router/guards';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-openapi 顶栏入口门控、super_admin 二级路由守卫、同源 fetch 拦截退让及 Nginx 零代理回归测试（#154）。
 *
 * @author Ateng
 * @since 2026-12-06
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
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
    enabledExtensions: ['openapi'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-06 10:00:00',
    ...overrides,
  };
}

function createSampleRoutes(): RouteMenuVO[] {
  return [
    {
      id: '2000',
      parentId: '0',
      menuType: 'M',
      title: '基础配置',
      path: '/system',
      sort: 1,
      visible: 0,
      children: [
        {
          id: '2100',
          parentId: '2000',
          menuType: 'C',
          title: '工作台页',
          name: 'DashboardSample',
          path: '/system/sample',
          component: 'dashboard/index',
          sort: 1,
          visible: 0,
          keepAlive: true,
          children: [],
        },
      ],
    },
  ];
}

describe('ext-openapi slot gating, super_admin route guard, B1 fetch bridge and Nginx zero-proxy (#154)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);
    vi.spyOn(AtengLoadingBar, 'start').mockImplementation(() => {});
    vi.spyOn(AtengLoadingBar, 'finish').mockImplementation(() => {});
    vi.spyOn(AtengLoadingBar, 'error').mockImplementation(() => {});
    adminAuthManager.setToken('token-initial');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('0');
    atengVue = createAtengVue({
      httpClient: adminHttpClient,
      authManager: adminAuthManager,
      tenantManager: adminTenantManager,
      superAdminRoles: ['super_admin'],
      defaultSize: 10,
    });
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows header-right slot only for super_admin when openapi enabled and keeps visible during observation', async () => {
    const SlotProbe = {
      template: '<div :data-slots="resolvedSlots.map(s => s.key).join(\',\')" />',
      setup() {
        const { resolvedSlots } = useResolvedExtensionSlots('header-right');
        return { resolvedSlots };
      },
    };

    const authStore = useAuthStore();
    const permissionStore = usePermissionStore();
    const tenantStore = useTenantStore();

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile({ enabledExtensions: ['openapi'] }));
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());

    await authStore.fetchUserInfo();
    await permissionStore.buildRoutes();
    await flushPromises();

    const wrapper = trackWrapper(
      mount(SlotProbe, {
        global: { plugins: [pinia, atengVue] },
      }),
    );
    expect(wrapper.attributes('data-slots')).toContain('openapi-docs-entry');

    // 超管进入跨租户观察态仍保留入口
    adminTenantManager.setTenantId('1001');
    await flushPromises();
    expect(tenantStore.activeTenantId).toBe('1001');
    expect(wrapper.attributes('data-slots')).toContain('openapi-docs-entry');

    // 普通管理员无 super_admin 角色时必须隐藏
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({ roles: ['tenant_admin'], enabledExtensions: ['openapi'] }),
    );
    await authStore.fetchUserInfo();
    await flushPromises();
    expect(wrapper.attributes('data-slots')).not.toContain('openapi-docs-entry');

    // 后端未开启 openapi 时即使 super_admin 也必须隐藏
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({ roles: ['super_admin'], enabledExtensions: ['file'] }),
    );
    await authStore.fetchUserInfo();
    await flushPromises();
    expect(wrapper.attributes('data-slots')).not.toContain('openapi-docs-entry');
  });

  it('redirects non-super_admin to /403 when enabled and leaves unmounted to 404 when disabled', async () => {
    const authStore = useAuthStore();
    const permissionStore = usePermissionStore();
    const router = createAppRouter(createMemoryHistory());
    const removeGuards = setupRouterGuards(router, pinia);

    // 1. 未启用 openapi 时访问 /ext/openapi 落入 NotFound (/404)
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ roles: ['super_admin'], enabledExtensions: ['file'] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());
    await router.push('/ext/openapi');
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('NotFound');

    // 2. 已启用 openapi 但非 super_admin 直输 URL 重定向 /403（先复位至 /login 避免同路径导航去重跳过守卫）
    authStore.clearLocalSession(router);
    permissionStore.resetRoutes(router);
    await router.replace('/login');
    adminAuthManager.setToken('token-normal');
    authStore.syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ roles: ['tenant_admin'], enabledExtensions: ['openapi'] }),
    );
    await router.push('/ext/openapi');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/403');

    // 3. 零菜单受限账号继续锁定 /403
    authStore.clearLocalSession();
    permissionStore.resetRoutes(router);
    adminAuthManager.setToken('token-zero');
    authStore.syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ roles: ['super_admin'], enabledExtensions: ['openapi'] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);
    await router.push('/ext/openapi');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/403');

    // 4. 已启用 openapi + super_admin + 正常菜单可顺利进入 /ext/openapi
    authStore.clearLocalSession();
    permissionStore.resetRoutes(router);
    adminAuthManager.setToken('token-super');
    authStore.syncTokenFromManager();
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());
    await router.push('/ext/openapi');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/ext/openapi');

    removeGuards();
  });

  it('intercepts only same-origin /admin/** fetch calls dynamically and backs off when followSession is off', async () => {
    const baseOrigin = 'http://localhost:28000';
    expect(resolveSameOriginAdminUrl('/admin/auth/info', baseOrigin)?.pathname).toBe('/admin/auth/info');
    expect(resolveSameOriginAdminUrl('/v3/api-docs/01-auth', baseOrigin)).toBeNull();
    expect(resolveSameOriginAdminUrl('/swagger-ui/index.html', baseOrigin)).toBeNull();
    expect(resolveSameOriginAdminUrl('https://evil.example/admin/auth/info', baseOrigin)).toBeNull();

    let follow = true;
    let currentToken = 'token-a';
    let currentTenant = '0';

    const captured: Array<{ url: string; headers: Headers; credentials?: RequestCredentials }> = [];
    const fakeWindow = {
      location: { origin: baseOrigin },
      Headers,
      Request,
      fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const headers = new Headers(
          input && typeof input === 'object' && 'headers' in input ? input.headers : init?.headers,
        );
        const credentials =
          input && typeof input === 'object' && 'credentials' in input
            ? input.credentials
            : init?.credentials;
        captured.push({ url, headers, credentials });
        return new Response('{}', { status: 200 });
      }),
    } as unknown as Window;

    const uninstall = installSameOriginFetchInterceptor(fakeWindow, {
      shouldFollowSession: () => follow,
      getToken: () => currentToken,
      getTenantId: () => currentTenant,
      baseOrigin,
    });

    await fakeWindow.fetch('/admin/auth/info');
    expect(captured[0]?.headers.get('satoken-admin')).toBe('token-a');
    expect(captured[0]?.headers.get('X-Tenant-Id')).toBe('0');
    expect(captured[0]?.credentials).toBe('omit');

    // 切租户与刷新令牌即时生效，无需重装拦截器
    currentToken = 'token-b';
    currentTenant = '1002';
    await fakeWindow.fetch('/admin/system/user/page');
    expect(captured[1]?.headers.get('satoken-admin')).toBe('token-b');
    expect(captured[1]?.headers.get('X-Tenant-Id')).toBe('1002');
    expect(captured[1]?.credentials).toBe('omit');

    // 文档 JSON 请求不注入管理端凭证
    await fakeWindow.fetch('/v3/api-docs/01-auth');
    expect(captured[2]?.headers.get('satoken-admin')).toBeNull();

    // 关闭跟随态后完全退让给手工 Authorize 头并禁止隐式 Cookie 透传
    follow = false;
    await fakeWindow.fetch('/admin/auth/info', {
      headers: { 'satoken-admin': 'manual-token', 'X-Tenant-Id': '9999' },
    });
    expect(captured[3]?.headers.get('satoken-admin')).toBe('manual-token');
    expect(captured[3]?.headers.get('X-Tenant-Id')).toBe('9999');
    expect(captured[3]?.credentials).toBe('omit');

    uninstall();
  });

  it('renders B1 view toolbar badges and keeps Nginx template free of doc proxies', async () => {
    adminAuthManager.setToken('live-token');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('2026');

    const wrapper = trackWrapper(
      mount(ExtOpenApiDocsView, {
        global: { plugins: [pinia, atengVue, ElementPlus] },
      }),
    );
    await flushPromises();

    expect(wrapper.get('[data-testid="openapi-tenant-badge"]').text()).toContain('2026');
    expect(wrapper.get('[data-testid="openapi-token-badge"]').text()).toContain('satoken-admin 已就绪');
    expect(wrapper.get('[data-testid="openapi-iframe"]').attributes('src')).toBe('/swagger-ui/index.html');
    expect(solidSlotRegistry.getProtectedRoutes(['openapi']).map(r => r.path)).toContain('/ext/openapi');

    const nginxTpl = readFileSync(resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'), 'utf8');
    expect(nginxTpl).not.toContain('/swagger-ui');
    expect(nginxTpl).not.toContain('/v3/api-docs');
    expect(nginxTpl).not.toContain('/docs');

    const viteCfg = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('EXT:OPENAPI_PROXY:START');
    expect(viteCfg).toContain('EXT:OPENAPI_PROXY:END');
  });
});
