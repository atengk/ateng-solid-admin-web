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
import extOpenPlatformDescriptor from '@/modules/ext-open-platform';
import type {
  OpenAppSecretCreatedVO,
  OpenAppVO,
  OpenCallLogVO,
  OpenPlatformScopeDefinition,
  OpenWebhookEventDefinition,
  OpenWebhookLogVO,
  OpenWebhookSecretCreatedVO,
  OpenWebhookTestResultVO,
  OpenWebhookVO,
} from '@/modules/ext-open-platform/api/openPlatform';
import OpenAppFormDrawer from '@/modules/ext-open-platform/components/OpenAppFormDrawer.vue';
import OpenAppTab from '@/modules/ext-open-platform/components/OpenAppTab.vue';
import OpenCallLogTab from '@/modules/ext-open-platform/components/OpenCallLogTab.vue';
import OpenSecretOnceDialog, {
  type OneTimeSecretPayload,
} from '@/modules/ext-open-platform/components/OpenSecretOnceDialog.vue';
import OpenWebhookFormDrawer from '@/modules/ext-open-platform/components/OpenWebhookFormDrawer.vue';
import OpenWebhookLogTab from '@/modules/ext-open-platform/components/OpenWebhookLogTab.vue';
import OpenWebhookTab from '@/modules/ext-open-platform/components/OpenWebhookTab.vue';
import {
  canReplayWebhookLog,
  formatDurationMs,
  formatJsonPretty,
  formatSecondaryGraceRemaining,
  groupEventsByCategory,
  groupScopesByCategory,
  resolveAppStatusMeta,
  resolveDeliveryStatusMeta,
  resolveWebhookStatusMeta,
  validateCustomHeaderEntries,
} from '@/modules/ext-open-platform/openPlatformHelper';
import ExtOpenPlatformView from '@/modules/ext-open-platform/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-open-platform 自研管理端模块四 Tab 控制台、一次性密钥清零、
 * Webhook 熔断与重放交互、细粒度权限裁剪及架构隔离单测（#209）。
 *
 * @author Ateng
 * @since 2026-12-12
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-open-platform');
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

function createExtOpenPlatformRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/open-platform', name: 'ExtOpenPlatform', component: ExtOpenPlatformView },
    ],
  });
}

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '1',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['open-platform'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-12 09:00:00',
    ...overrides,
  };
}

function createSampleScopes(): OpenPlatformScopeDefinition[] {
  return [
    {
      scope: 'open:ping:read',
      group: '基础连通性',
      label: '连通性探针',
      description: '校验签名与租户状态',
    },
    {
      scope: 'open:order:read',
      group: '业务开放域',
      label: '订单只读',
      description: '读取开放订单信息',
    },
  ];
}

function createSampleEventTypes(): OpenWebhookEventDefinition[] {
  return [
    {
      eventType: 'open.ping.test',
      group: '连通性测试',
      label: '测试探测事件',
      description: '后台点击测试推送时触发',
      samplePayload: '{"eventType":"open.ping.test","data":{"message":"pong"}}',
    },
    {
      eventType: 'system.user.deleted',
      group: '组织与用户',
      label: '用户删除事件',
      description: '用户被逻辑删除后异步发送回调',
      samplePayload: '{"eventType":"system.user.deleted","data":{"userId":"1001"}}',
    },
  ];
}

function createSampleApp(overrides: Partial<OpenAppVO> = {}): OpenAppVO {
  return {
    id: '7001',
    tenantId: '0',
    appName: 'ERP 对接应用',
    appKey: 'ak_erp_demo_001',
    secretMasked: 'sk_****abcd',
    hasSecondarySecret: true,
    secondarySecretExpireTime: '2099-12-12 12:00:00',
    signAlgorithm: 'HMAC_SHA256',
    scopes: ['open:ping:read', 'open:order:read'],
    ipWhitelist: '192.168.1.0/24',
    rateLimitPerMinute: 1200,
    status: 0,
    expireTime: null,
    lastCallTime: '2026-12-12 09:30:00',
    remark: '测试对接应用',
    createBy: 'superadmin',
    createTime: '2026-12-12 08:00:00',
    updateTime: '2026-12-12 09:00:00',
    ...overrides,
  };
}

function createSampleWebhook(overrides: Partial<OpenWebhookVO> = {}): OpenWebhookVO {
  return {
    id: '8001',
    tenantId: '0',
    appId: '7001',
    appName: 'ERP 对接应用',
    webhookName: 'ERP 订单与用户事件回调',
    targetUrl: 'https://partner.example.com/webhooks/solid',
    targetUrlMasked: 'https://partner.example.com/webhooks/***',
    secretMasked: 'whsec_****9999',
    hasSecondarySecret: true,
    secondarySecretExpireTime: '2099-12-12 18:00:00',
    subscribedEvents: ['system.user.deleted'],
    customHeaders: { 'X-Partner-Env': 'prod' },
    timeoutMs: 5000,
    maxRetries: 5,
    status: 'CIRCUIT_OPEN',
    consecutiveFailures: 10,
    skippedCount: 4,
    lastSkippedTime: '2026-12-12 09:40:00',
    circuitOpenedTime: '2026-12-12 09:35:00',
    lastDeliveryTime: '2026-12-12 09:35:00',
    remark: '核心订阅',
    createBy: 'superadmin',
    createTime: '2026-12-12 08:10:00',
    updateTime: '2026-12-12 09:35:00',
    ...overrides,
  };
}

function createSampleCallLog(overrides: Partial<OpenCallLogVO> = {}): OpenCallLogVO {
  return {
    id: '9101',
    tenantId: '0',
    appId: '7001',
    appKey: 'ak_erp_demo_001',
    httpMethod: 'GET',
    requestPath: '/open/v1/ping',
    clientIp: '127.0.0.1',
    httpStatus: 200,
    bizCode: 200,
    errorMsg: null,
    durationMs: 12,
    traceId: 'trace-call-9101',
    createTime: '2026-12-12 09:45:00',
    ...overrides,
  };
}

function createSampleWebhookLog(overrides: Partial<OpenWebhookLogVO> = {}): OpenWebhookLogVO {
  return {
    id: '9201',
    tenantId: '0',
    webhookId: '8001',
    eventId: 'evt_dead_9201',
    eventType: 'system.user.deleted',
    targetUrlMasked: 'https://partner.example.com/webhooks/***',
    payloadJson: '{"eventId":"evt_dead_9201","data":{"userId":"1001"}}',
    deliveryStatus: 'DEAD_LETTER',
    failureCategory: 'HTTP_5XX',
    httpStatus: 503,
    resolvedIp: '93.184.216.34',
    responseSnippet: '{"error":"upstream busy"}',
    errorMessage: '远端返回 503',
    durationMs: 245,
    retryCount: 5,
    maxRetries: 5,
    nextRetryTime: null,
    lockUntil: null,
    isTest: 0,
    replayFromLogId: null,
    traceId: 'trace-wh-9201',
    createTime: '2026-12-12 09:50:00',
    updateTime: '2026-12-12 09:55:00',
    ...overrides,
  };
}

describe('ext-open-platform self-contained module, 4-tab console, secrets, circuit & replay (#209)', () => {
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

  it('registers descriptor, resolves ext/open-platform/index, meets 1440px column budgets & zero OpenApi* pollution', async () => {
    expect(extOpenPlatformDescriptor.id).toBe('open-platform');

    const loader = resolveDynamicViewComponent('ext/open-platform/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtOpenPlatform');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bas\s+any\b|@ts-expect-error|:visible=|!important/);
      expect(content).not.toMatch(/\bOpenApi[A-Za-z0-9_]*\b/);
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-open-platform/);
    }

    const tableBudgetSpecs = [
      { file: 'components/OpenAppTab.vue', hidden: ['id', 'expireTime', 'createTime'] },
      { file: 'components/OpenWebhookTab.vue', hidden: ['id', 'timeoutMs', 'createTime'] },
      { file: 'components/OpenCallLogTab.vue', hidden: ['id'] },
      { file: 'components/OpenWebhookLogTab.vue', hidden: ['id'] },
    ];
    for (const spec of tableBudgetSpecs) {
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

    // Helper unit assertions
    expect(resolveAppStatusMeta(0).label).toBe('正常');
    expect(resolveAppStatusMeta(1).label).toBe('停用');
    expect(resolveWebhookStatusMeta('CIRCUIT_OPEN', 7).label).toBe('已熔断 (跳过 7 次)');
    expect(resolveDeliveryStatusMeta('DEAD_LETTER').label).toBe('死信');
    expect(canReplayWebhookLog({ isTest: 0, deliveryStatus: 'DEAD_LETTER' })).toBe(true);
    expect(canReplayWebhookLog({ isTest: 0, deliveryStatus: 'PENDING_RETRY' })).toBe(true);
    expect(canReplayWebhookLog({ isTest: 0, deliveryStatus: 'SUCCESS' })).toBe(false);
    expect(canReplayWebhookLog({ isTest: 0, deliveryStatus: 'RETRYING' })).toBe(false);
    expect(canReplayWebhookLog({ isTest: 1, deliveryStatus: 'DEAD_LETTER' })).toBe(false);
    expect(formatDurationMs(420)).toBe('420 ms');
    expect(formatDurationMs(1500)).toBe('1.50 s');
    expect(formatJsonPretty('{"a":1}')).toContain('\n');
    expect(
      formatSecondaryGraceRemaining('2026-12-12 13:30:00', Date.parse('2026-12-12T11:00:00')),
    ).toBe('剩余 2 小时 30 分钟');
    expect(groupScopesByCategory(createSampleScopes())).toHaveLength(2);
    expect(groupEventsByCategory(createSampleEventTypes())).toHaveLength(2);
    expect(validateCustomHeaderEntries([{ key: 'Authorization', value: 'Bearer x' }]).valid).toBe(
      false,
    );
    expect(validateCustomHeaderEntries([{ key: 'X-Webhook-Custom', value: '1' }]).valid).toBe(
      false,
    );
    expect(validateCustomHeaderEntries([{ key: 'X-Partner-Id', value: 'erp' }]).headers).toEqual({
      'X-Partner-Id': 'erp',
    });
  });

  it('renders 4-tab console with lazy loading and 7-permission matrix visibility', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/open-platform/scopes') {
        return createSampleScopes();
      }
      if (url === '/admin/ext/open-platform/event-types') {
        return createSampleEventTypes();
      }
      if (url === '/admin/ext/open-platform/apps/page') {
        return createPageResult([createSampleApp()], 1);
      }
      if (url === '/admin/ext/open-platform/webhooks/page') {
        return createPageResult([createSampleWebhook()], 1);
      }
      if (url === '/admin/ext/open-platform/call-logs/page') {
        return createPageResult([createSampleCallLog()], 1);
      }
      if (url === '/admin/ext/open-platform/webhook-logs/page') {
        return createPageResult([createSampleWebhookLog()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtOpenPlatformRouter();
    await router.push('/ext/open-platform');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtOpenPlatformView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="open-platform-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-platform-tab-apps"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-platform-tab-webhooks"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-platform-tab-call-logs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-platform-tab-webhook-logs"]').exists()).toBe(true);

    // 默认首屏挂载 apps，不提前请求 webhooks 与 logs 分页
    expect(wrapper.find('[data-testid="open-app-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-webhook-table"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalledWith(
      '/admin/ext/open-platform/webhooks/page',
      expect.anything(),
    );

    // 切换至 Webhook 订阅、API 日志与投递日志 Tab
    await wrapper.find('[data-testid="open-platform-tab-webhooks"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="open-webhook-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="open-platform-tab-call-logs"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="open-call-log-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="open-platform-tab-webhook-logs"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="open-webhook-log-table"]').exists()).toBe(true);
    wrapper.unmount();

    // 仅保留 list 权限时：隐藏日志 Tab 与新建/轮换/删除/Webhook治理按钮
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['open_viewer'],
        permissions: ['ext:open-platform:list'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const listOnlyWrapper = trackWrapper(
      mount(ExtOpenPlatformView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(listOnlyWrapper.find('[data-testid="open-platform-tab-apps"]').exists()).toBe(true);
    expect(listOnlyWrapper.find('[data-testid="open-platform-tab-webhooks"]').exists()).toBe(true);
    expect(listOnlyWrapper.find('[data-testid="open-platform-tab-call-logs"]').exists()).toBe(false);
    expect(listOnlyWrapper.find('[data-testid="open-platform-tab-webhook-logs"]').exists()).toBe(
      false,
    );
    expect(listOnlyWrapper.find('[data-testid="open-app-create-btn"]').exists()).toBe(false);
    expect(listOnlyWrapper.find('[data-testid="open-app-rotate-btn-7001"]').exists()).toBe(false);
    expect(listOnlyWrapper.find('[data-testid="open-app-delete-btn-7001"]').exists()).toBe(false);
    expect(
      listOnlyWrapper.find('[data-testid="open-app-revoke-secondary-btn-7001"]').exists(),
    ).toBe(false);
    listOnlyWrapper.unmount();

    // 仅保留 log 权限时：仅挂载日志双 Tab，且不触发 apps/webhooks 权限受限接口
    getSpy.mockClear();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['open_auditor'],
        permissions: ['ext:open-platform:log'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const logOnlyWrapper = trackWrapper(
      mount(ExtOpenPlatformView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(logOnlyWrapper.find('[data-testid="open-platform-tab-apps"]').exists()).toBe(false);
    expect(logOnlyWrapper.find('[data-testid="open-platform-tab-call-logs"]').exists()).toBe(true);
    expect(logOnlyWrapper.find('[data-testid="open-call-log-table"]').exists()).toBe(true);
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/open-platform/apps/page', expect.anything());
  });

  it('creates app, clears one-time plaintext secret from memory on confirm, rotates, revokes, rolls back status & deletes with unbind prompt', async () => {
    const appRow = createSampleApp({ id: '7001', status: 0 });
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/open-platform/apps/page') {
        return createPageResult([appRow], 1);
      }
      if (url === '/admin/ext/open-platform/apps/7001') {
        return appRow;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/open-platform/apps') {
          return {
            id: '7002',
            appName: 'WMS 仓储应用',
            appKey: 'ak_wms_002',
            appSecret: 'sk_once_create_secret_abc',
            secondarySecretExpireTime: null,
            createTime: '2026-12-12 10:00:00',
          } satisfies OpenAppSecretCreatedVO;
        }
        if (url === '/admin/ext/open-platform/apps/7001/rotate-secret') {
          return {
            id: '7001',
            appName: 'ERP 对接应用',
            appKey: 'ak_erp_demo_001',
            appSecret: 'sk_once_rotate_secret_xyz',
            secondarySecretExpireTime: '2026-12-12 16:00:00',
            createTime: '2026-12-12 10:00:00',
          } satisfies OpenAppSecretCreatedVO;
        }
        return undefined;
      }) as unknown as typeof adminHttpClient.post);

    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockRejectedValueOnce(new Error('状态更新异常'));
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    const errorToastSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({}) as never);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const wrapper = trackWrapper(
      mount(OpenAppTab, {
        props: {
          scopes: createSampleScopes(),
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

    // 1. 打开新建抽屉并提交，弹出一次性明文弹窗并点击确认清零内存
    await wrapper.find('[data-testid="open-app-create-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="open-app-form-dialog"]').exists()).toBe(true);

    const formWrapper = wrapper.findComponent(OpenAppFormDrawer);
    const formVm = formWrapper.vm as unknown as {
      form: { appName: string; scopes: string[]; ipWhitelist: string };
    };
    formVm.form.appName = 'WMS 仓储应用';
    formVm.form.scopes = ['open:ping:read'];
    formVm.form.ipWhitelist = '10.0.0.1';
    await nextTick();

    await wrapper.find('[data-testid="open-app-form-submit"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/open-platform/apps',
      expect.objectContaining({
        appName: 'WMS 仓储应用',
        scopes: ['open:ping:read'],
      }),
    );

    const tabVm = wrapper.vm as unknown as {
      secretOncePayload: OneTimeSecretPayload | null;
      handleToggleStatus: (row: OpenAppVO, checked: boolean) => Promise<void>;
    };

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="open-secret-once-dialog"]').exists()).toBe(true);
    });
    expect(wrapper.find('[data-testid="open-secret-once-plaintext"]').text()).toBe(
      'sk_once_create_secret_abc',
    );
    expect(tabVm.secretOncePayload?.secret).toBe('sk_once_create_secret_abc');

    await wrapper.find('[data-testid="open-secret-once-copy-btn"]').trigger('click');
    expect(writeTextMock).toHaveBeenCalledWith('sk_once_create_secret_abc');

    await wrapper.find('[data-testid="open-secret-once-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(tabVm.secretOncePayload).toBeNull();
    expect(wrapper.find('[data-testid="open-secret-once-dialog"]').exists()).toBe(false);

    // 2. 编辑抽屉只读元信息绝不含明文 sk_once_...
    await wrapper.find('[data-testid="open-app-edit-btn-7001"]').trigger('click');
    await flushPromises();
    const readonlyMeta = wrapper.find('[data-testid="open-app-form-readonly-meta"]').text();
    expect(readonlyMeta).toContain('sk_****abcd');
    expect(readonlyMeta).not.toContain('sk_once_create_secret_abc');

    // 3. 轮换密钥（选择 6 小时宽限期）➔ 展示新明文并再清空
    await wrapper.find('[data-testid="open-app-rotate-btn-7001"]').trigger('click');
    await flushPromises();
    await wrapper
      .find('[data-testid="open-secret-rotate-grace-6"] input[type="radio"]')
      .setValue(true);
    await flushPromises();
    await wrapper.find('[data-testid="open-secret-rotate-confirm-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith('/admin/ext/open-platform/apps/7001/rotate-secret', {
      gracePeriodHours: 6,
    });
    expect(wrapper.find('[data-testid="open-secret-once-plaintext"]').text()).toBe(
      'sk_once_rotate_secret_xyz',
    );
    await wrapper.find('[data-testid="open-secret-once-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(tabVm.secretOncePayload).toBeNull();

    // 4. 吊销副密钥
    await wrapper.find('[data-testid="open-app-revoke-secondary-btn-7001"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/open-platform/apps/7001/revoke-secondary-secret');

    // 5. 状态开关失败回滚
    await tabVm.handleToggleStatus(appRow, false);
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith('/admin/ext/open-platform/apps/7001/status', {
      status: 1,
    });
    expect(appRow.status).toBe(0);
    expect(errorToastSpy).toHaveBeenCalled();

    // 6. 删除应用时提示自动解绑关联 Webhook
    await wrapper.find('[data-testid="open-app-delete-btn-7001"]').trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenLastCalledWith(
      expect.stringContaining('自动解除应用绑定'),
      '删除开放应用确认',
      expect.any(Object),
    );
    expect(deleteSpy).toHaveBeenCalledWith('/admin/ext/open-platform/apps/7001');
  });

  it('handles Webhook creation with nullable appId & event payload preview, circuit-open badge/reset, test delivery & secret clear', async () => {
    const circuitHook = createSampleWebhook({
      id: '8001',
      status: 'CIRCUIT_OPEN',
      skippedCount: 6,
    });
    const activeHook = createSampleWebhook({
      id: '8002',
      appId: null,
      appName: null,
      webhookName: '独立审计订阅',
      status: 'ACTIVE',
      skippedCount: 0,
      hasSecondarySecret: false,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/open-platform/webhooks/page') {
        return createPageResult([circuitHook, activeHook], 2);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/open-platform/webhooks') {
          return {
            id: '8003',
            webhookName: '独立新建订阅',
            webhookSecret: 'whsec_once_created_secret_8003',
            secondarySecretExpireTime: null,
            createTime: '2026-12-12 10:15:00',
          } satisfies OpenWebhookSecretCreatedVO;
        }
        if (url === '/admin/ext/open-platform/webhooks/8001/test') {
          return {
            logId: '9901',
            eventId: 'evt_test_9901',
            success: true,
            deliveryStatus: 'SUCCESS',
            httpStatus: 200,
            failureCategory: null,
            resolvedIp: '93.184.216.34',
            durationMs: 85,
            responseSnippet: '{"received":true}',
            errorMessage: null,
            occurredTime: '2026-12-12 10:16:00',
          } satisfies OpenWebhookTestResultVO;
        }
        return undefined;
      }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const wrapper = trackWrapper(
      mount(OpenWebhookTab, {
        props: {
          eventTypes: createSampleEventTypes(),
          appOptions: [createSampleApp()],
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

    // 列表熔断红标与仅熔断态显示重置熔断按钮
    expect(wrapper.find('[data-testid="open-webhook-status-tag-8001"]').text()).toContain(
      '已熔断 (跳过 6 次)',
    );
    expect(wrapper.find('[data-testid="open-webhook-reset-circuit-btn-8001"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-webhook-reset-circuit-btn-8002"]').exists()).toBe(false);

    // 新建独立订阅（appId 留空）+ 预览事件载荷 + 保留头阻断检验
    await wrapper.find('[data-testid="open-webhook-create-btn"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="open-webhook-form-dialog"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="open-webhook-event-sample-preview"]').text()).toContain(
      'open.ping.test',
    );

    const formWrapper = wrapper.findComponent(OpenWebhookFormDrawer);
    const formVm = formWrapper.vm as unknown as {
      form: {
        webhookName: string;
        appId: string;
        targetUrl: string;
        subscribedEvents: string[];
        customHeaderRows: Array<{ key: string; value: string }>;
      };
    };
    formVm.form.webhookName = '独立新建订阅';
    formVm.form.appId = '';
    formVm.form.targetUrl = 'https://receiver.example.com/hook';
    formVm.form.subscribedEvents = ['system.user.deleted'];
    formVm.form.customHeaderRows = [{ key: 'Authorization', value: 'Bearer illegal' }];
    await nextTick();

    // 提交非法保留头被表单预拦截
    await wrapper.find('[data-testid="open-webhook-form-submit"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="open-webhook-form-error"]').text()).toContain('禁止覆盖');
    expect(postSpy).not.toHaveBeenCalledWith('/admin/ext/open-platform/webhooks', expect.anything());

    // 替换为合法自定义头后提交成功并弹出一次性 whsec_ 明文
    formVm.form.customHeaderRows = [{ key: 'X-Partner-Source', value: 'solid' }];
    await nextTick();
    await wrapper.find('[data-testid="open-webhook-form-submit"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/open-platform/webhooks',
      expect.objectContaining({
        appId: null,
        webhookName: '独立新建订阅',
        subscribedEvents: ['system.user.deleted'],
        customHeaders: { 'X-Partner-Source': 'solid' },
      }),
    );
    expect(wrapper.find('[data-testid="open-secret-once-plaintext"]').text()).toBe(
      'whsec_once_created_secret_8003',
    );
    await wrapper.find('[data-testid="open-secret-once-confirm-btn"]').trigger('click');
    await flushPromises();

    const onceDialog = wrapper.findComponent(OpenSecretOnceDialog);
    expect(onceDialog.props('payload')).toBeNull();

    // 测试推送回执抽屉
    await wrapper.find('[data-testid="open-webhook-test-btn-8001"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/open-platform/webhooks/8001/test');
    expect(wrapper.find('[data-testid="open-webhook-test-result-tag"]').text()).toContain('送达成功');
    expect(wrapper.find('[data-testid="open-webhook-test-response-snippet"]').text()).toContain(
      '"received":true',
    );

    // 重置熔断与吊销副密钥
    await wrapper.find('[data-testid="open-webhook-reset-circuit-btn-8001"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/open-platform/webhooks/8001/reset-circuit');

    await wrapper.find('[data-testid="open-webhook-revoke-secondary-btn-8001"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/open-platform/webhooks/8001/revoke-secondary-secret',
    );
  });

  it('renders read-only call log detail without body/signature, enforces webhook replay eligibility & XSS-safe pre blocks', async () => {
    const deadLetterLog = createSampleWebhookLog({
      id: '9201',
      deliveryStatus: 'DEAD_LETTER',
      isTest: 0,
      payloadJson: '{"html":"<script>alert(1)</script>"}',
      responseSnippet: '<img src=x onerror=alert(1)>',
    });
    const pendingRetryLog = createSampleWebhookLog({
      id: '9202',
      deliveryStatus: 'PENDING_RETRY',
      isTest: 0,
    });
    const successLog = createSampleWebhookLog({
      id: '9203',
      deliveryStatus: 'SUCCESS',
      isTest: 0,
    });
    const retryingLog = createSampleWebhookLog({
      id: '9204',
      deliveryStatus: 'RETRYING',
      isTest: 0,
    });
    const testDeadLog = createSampleWebhookLog({
      id: '9205',
      deliveryStatus: 'DEAD_LETTER',
      isTest: 1,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/open-platform/call-logs/page') {
        return createPageResult([createSampleCallLog()], 1);
      }
      if (url === '/admin/ext/open-platform/call-logs/9101') {
        return createSampleCallLog({ errorMsg: '签名无效' });
      }
      if (url === '/admin/ext/open-platform/webhook-logs/page') {
        return createPageResult(
          [deadLetterLog, pendingRetryLog, successLog, retryingLog, testDeadLog],
          5,
        );
      }
      if (url === '/admin/ext/open-platform/webhook-logs/9201') {
        return deadLetterLog;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(createSampleWebhookLog({ id: '9299', deliveryStatus: 'SUCCESS', replayFromLogId: '9201' }));
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    // 1. API 调用日志详情绝不包含请求正文与签名
    const callWrapper = trackWrapper(
      mount(OpenCallLogTab, {
        props: {
          appOptions: [createSampleApp()],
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

    await callWrapper.find('[data-testid="open-call-log-detail-btn-9101"]').trigger('click');
    await flushPromises();
    const callDetailText = callWrapper.find('[data-testid="open-call-log-detail-drawer"]').text();
    expect(callDetailText).toContain('/open/v1/ping');
    expect(callDetailText).toContain('签名无效');
    expect(callDetailText).not.toContain('X-Signature');
    expect(callDetailText).not.toContain('请求正文');
    callWrapper.unmount();

    // 2. Webhook 投递日志重放按钮门禁 + 纯文本防 XSS + 重放接口调用
    const webhookLogWrapper = trackWrapper(
      mount(OpenWebhookLogTab, {
        props: {
          eventTypes: createSampleEventTypes(),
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

    expect(
      webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9201"]').exists(),
    ).toBe(true);
    expect(
      webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9202"]').exists(),
    ).toBe(true);
    expect(
      webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9203"]').exists(),
    ).toBe(false);
    expect(
      webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9204"]').exists(),
    ).toBe(false);
    expect(
      webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9205"]').exists(),
    ).toBe(false);

    // 详情防 XSS 检查
    await webhookLogWrapper.find('[data-testid="open-webhook-log-detail-btn-9201"]').trigger('click');
    await flushPromises();

    const payloadPre = webhookLogWrapper.find('[data-testid="open-webhook-log-detail-payload"]');
    const responsePre = webhookLogWrapper.find('[data-testid="open-webhook-log-detail-response"]');
    expect(payloadPre.text()).toContain('<script>alert(1)</script>');
    expect(payloadPre.element.querySelector('script')).toBeNull();
    expect(responsePre.text()).toContain('<img src=x onerror=alert(1)>');
    expect(responsePre.element.querySelector('img')).toBeNull();

    // 触发死信不可变重放
    await webhookLogWrapper.find('[data-testid="open-webhook-log-replay-btn-9201"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/open-platform/webhook-logs/9201/replay');
  });
});
