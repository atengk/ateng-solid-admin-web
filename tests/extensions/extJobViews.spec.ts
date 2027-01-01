import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { AtengLoadingBar } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import type { EmbedBridgeHandle, EmbedMountOptions } from '@atengk/job-embed';
import ElementPlus from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import extJobDescriptor from '@/modules/ext-job';
import * as jobApi from '@/modules/ext-job/api/job';
import type { ExtJobMetaVO } from '@/modules/ext-job/api/job';
import ExtJobConsoleView from '@/modules/ext-job/views/index.vue';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * 自研管理端 ext-job 分布式任务调度中心同源嵌入视图、桥接联动、卸载回收与代理围栏单元测试。
 *
 * @author Ateng
 * @since 2027-01-01
 */

const embedMocks = vi.hoisted(() => {
  const handles: Array<{
    destroy: ReturnType<typeof vi.fn>;
    getCapabilities: ReturnType<typeof vi.fn>;
    iframe: HTMLIFrameElement;
    navigate: ReturnType<typeof vi.fn>;
    setSidebar: ReturnType<typeof vi.fn>;
    setTenant: ReturnType<typeof vi.fn>;
    setTheme: ReturnType<typeof vi.fn>;
    setToken: ReturnType<typeof vi.fn>;
  }> = [];
  const mountSpy = vi.fn((options: EmbedMountOptions): EmbedBridgeHandle => {
    const iframe = document.createElement('iframe');
    options.container?.appendChild(iframe);
    const handle = {
      iframe,
      getCapabilities: vi.fn(() => null),
      setToken: vi.fn(),
      setTheme: vi.fn(),
      setSidebar: vi.fn(),
      setTenant: vi.fn(),
      navigate: vi.fn(),
      destroy: vi.fn(() => {
        iframe.remove();
      }),
    };
    handles.push(handle);
    return handle;
  });
  return { handles, mountSpy };
});

vi.mock('@atengk/job-embed', () => ({
  mount: embedMocks.mountSpy,
}));

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function createMeta(overrides: Partial<ExtJobMetaVO> = {}): ExtJobMetaVO {
  return {
    mode: 'remote',
    consoleUrl: '/admin/ext/job/console/ateng-job/',
    authHeaderName: 'satoken-admin',
    authHeaderPrefix: '',
    tenantHeaderName: 'X-Ateng-Job-Tenant',
    multiTenantEnabled: true,
    initialTenantScope: '0',
    canSwitchTenant: true,
    workerEnabled: true,
    workerGroup: 'solid-server',
    workerRunning: true,
    workerAuthMode: 'HMAC_SHA256',
    upstreamConfigured: true,
    grantedPermissions: ['ext:job:view', 'ext:job:definition:write'],
    allowedWorkerGroups: [],
    ...overrides,
  };
}

describe('ext-job console embed view, bridge lifecycle & proxy fences', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    localStorage.clear();
    embedMocks.handles.length = 0;
    embedMocks.mountSpy.mockClear();

    pinia = createPinia();
    setActivePinia(pinia);
    vi.spyOn(AtengLoadingBar, 'start').mockImplementation(() => {});
    vi.spyOn(AtengLoadingBar, 'finish').mockImplementation(() => {});
    vi.spyOn(AtengLoadingBar, 'error').mockImplementation(() => {});

    adminAuthManager.setToken('satoken-live-001');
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

  it('registers descriptor, mounts @atengk/job-embed with custom headers and syncs theme/tenant/token/destroy', async () => {
    expect(extJobDescriptor.id).toBe('job');

    vi.spyOn(jobApi, 'getExtJobMeta').mockResolvedValue(createMeta());
    const wrapper = trackWrapper(
      mount(ExtJobConsoleView, {
        global: { plugins: [pinia, atengVue, ElementPlus] },
      }),
    );
    await flushPromises();

    expect(embedMocks.mountSpy).toHaveBeenCalledTimes(1);
    const mountOpts = embedMocks.mountSpy.mock.calls[0]?.[0];
    expect(mountOpts).toBeDefined();
    expect(mountOpts?.consoleUrl).toBe('/admin/ext/job/console/ateng-job/');
    expect(mountOpts?.authMode).toBe('token');
    expect(mountOpts?.authHeaderName).toBe('satoken-admin');
    expect(mountOpts?.authHeaderPrefix).toBe('');
    expect(mountOpts?.tenantHeaderName).toBe('X-Ateng-Job-Tenant');
    expect(mountOpts?.tenantId).toBe('0');
    expect(mountOpts?.density).toBe('compact');
    expect(mountOpts?.sidebar).toBe('collapsed');
    expect(mountOpts?.syncHostQuery).toBe('jobPath');
    expect(await mountOpts?.getAccessToken?.('init')).toBe('satoken-live-001');

    expect(wrapper.get('[data-testid="ext-job-mode-badge"]').text()).toContain('外接服务');
    expect(wrapper.get('[data-testid="ext-job-worker-group-badge"]').text()).toContain('solid-server');
    expect(wrapper.get('[data-testid="ext-job-worker-status-badge"]').text()).toContain('执行器在线');

    // 模拟控制台回调 READY 与 CAPABILITIES
    mountOpts?.onReady?.();
    mountOpts?.onCapabilities?.({ logSearch: true, celExpression: false });
    await flushPromises();
    expect(wrapper.get('[data-testid="ext-job-console-status-badge"]').text()).toContain('控制台已就绪');
    expect(wrapper.find('[data-testid="ext-job-cap-log-search"]').exists()).toBe(true);

    const activeHandle = embedMocks.handles[0];
    expect(activeHandle).toBeDefined();

    // 宿主切暗黑主题应同步至控制台桥接
    const appStore = useAppStore();
    appStore.setThemeMode('dark');
    await flushPromises();
    expect(activeHandle?.setTheme).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'dark' }),
    );

    // 平台超管切工作租户应同步至控制台桥接
    const tenantStore = useTenantStore();
    tenantStore.syncExternalTenantId('2026');
    await flushPromises();
    expect(activeHandle?.setTenant).toHaveBeenCalledWith('2026');

    // 卸载组件必须回收桥接监听与 iframe
    wrapper.unmount();
    expect(activeHandle?.destroy).toHaveBeenCalledTimes(1);
  });

  it('locks tenant scope when canSwitchTenant is false and shows warning when upstream is not configured', async () => {
    vi.spyOn(jobApi, 'getExtJobMeta').mockResolvedValueOnce(
      createMeta({
        initialTenantScope: '1008',
        canSwitchTenant: false,
        workerEnabled: false,
        workerRunning: false,
      }),
    );

    const lockedWrapper = trackWrapper(
      mount(ExtJobConsoleView, {
        global: { plugins: [pinia, atengVue, ElementPlus] },
      }),
    );
    await flushPromises();

    expect(embedMocks.mountSpy.mock.calls[0]?.[0]?.tenantId).toBe('1008');
    expect(lockedWrapper.get('[data-testid="ext-job-worker-status-badge"]').text()).toContain('仅控制面代理');
    useTenantStore().syncExternalTenantId('9999');
    await flushPromises();
    expect(embedMocks.handles[0]?.setTenant).not.toHaveBeenCalled();

    // 外置调度中心未配置时不挂载 iframe 并给出明确提示
    embedMocks.mountSpy.mockClear();
    vi.spyOn(jobApi, 'getExtJobMeta').mockResolvedValueOnce(
      createMeta({ upstreamConfigured: false }),
    );
    const unconfiguredWrapper = trackWrapper(
      mount(ExtJobConsoleView, {
        global: { plugins: [pinia, atengVue, ElementPlus] },
      }),
    );
    await flushPromises();
    expect(embedMocks.mountSpy).not.toHaveBeenCalled();
    expect(unconfiguredWrapper.find('[data-testid="ext-job-unconfigured"]').exists()).toBe(true);
  });

  it('declares EXT:JOB_PROXY and EXT:JOB_CHUNK fences in vite.config.ts and nested SSE proxy in Nginx template', () => {
    const viteCfg = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('// === EXT:JOB_PROXY:START ===');
    expect(viteCfg).toContain('// === EXT:JOB_PROXY:END ===');
    expect(viteCfg).toContain('/admin/ext/job/console/ateng-job/api/v1/executions');
    expect(viteCfg).toContain('// === EXT:JOB_CHUNK:START ===');
    expect(viteCfg).toContain('@atengk/job-embed');
    expect(viteCfg.indexOf('EXT:JOB_CHUNK:START')).toBeLessThan(
      viteCfg.indexOf("if (id.includes('/node_modules/@atengk/'))"),
    );

    const nginxTpl = readFileSync(resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'), 'utf8');
    expect(nginxTpl).toContain('# === EXT:JOB_PROXY:START ===');
    expect(nginxTpl).toContain('# === EXT:JOB_PROXY:END ===');
    expect(nginxTpl).toContain('location ^~ /admin/ext/job/console/ateng-job/api/v1/executions/');
    expect(nginxTpl).toContain('logs/stream$');
    expect(nginxTpl).toContain('proxy_buffering off;');
    expect(nginxTpl).toContain('proxy_read_timeout 1800s;');
  });
});
