import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, effectScope, nextTick } from 'vue';
import { BusinessException, createPageResult } from '@atengk/core';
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
import extScreenDescriptor from '@/modules/ext-screen';
import { publicScreenHttpClient, SHARE_ACCESS_HEADER } from '@/modules/ext-screen/api/screenPublic';
import type {
  PublicScreenMetaVO,
  PublicScreenUnlockVO,
  ScreenDetailVO,
  ScreenExportVO,
  ScreenMetricDefinition,
  ScreenMetricGroupVO,
  ScreenPageItemVO,
  ScreenRuntimeVO,
  ScreenSchema,
  ScreenShareCreatedVO,
  ScreenShareVO,
  ScreenSnapshotVO,
  ScreenWidgetMetricResultVO,
  ScreenWsTicketVO,
} from '@/modules/ext-screen/api/types';
import ScreenShareOnceDialog from '@/modules/ext-screen/components/ScreenShareOnceDialog.vue';
import { useScreenLiveStream } from '@/modules/ext-screen/composables/useScreenLiveStream';
import {
  buildDefaultWidgetFromMetric,
  computeScreenPollIntervalMs,
  extractRankRows,
  parseImportedScreenJson,
  resolveWebSocketUrl,
  sanitizeSchemaForSubmit,
  SCREEN_ERROR_CODES,
  WS_CLOSE_KICKED_OUT,
} from '@/modules/ext-screen/screenHelper';
import ExtScreenDesignerView from '@/modules/ext-screen/views/designer.vue';
import ExtScreenIndexView from '@/modules/ext-screen/views/index.vue';
import ExtScreenPublicShareView from '@/modules/ext-screen/views/share.vue';
import ExtScreenViewerView from '@/modules/ext-screen/views/viewer.vue';
import { TENANT_ID_STORAGE_KEY } from '@/config/brand';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-screen 自研大屏模块架构隔离、1440px 列宽预算、全屏设计器按需预览、
 * 零 gridstack 运行态、一次性分享链接清零与 WS + visibilitychange 降级轮询单测（#217）。
 *
 * @author Ateng
 * @since 2026-12-12
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-screen');
const wrappers: VueWrapper[] = [];
const activeScopes: Array<ReturnType<typeof effectScope>> = [];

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

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;

  readonly url: string;
  readonly protocols?: string | string[];
  readyState = MockWebSocket.CONNECTING;
  binaryType: BinaryType = 'blob';
  bufferedAmount = 0;
  extensions = '';
  protocol = '';
  sent: string[] = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];

  onopen: ((this: WebSocket, ev: Event) => unknown) | null = null;
  onmessage: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null;
  onerror: ((this: WebSocket, ev: Event) => unknown) | null = null;
  onclose: ((this: WebSocket, ev: CloseEvent) => unknown) | null = null;

  constructor(url: string, protocols?: string | string[]) {
    this.url = url;
    this.protocols = protocols;
    MockWebSocket.instances.push(this);
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    this.sent.push(typeof data === 'string' ? data : String(data));
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason });
    if (this.readyState === MockWebSocket.CLOSED) {
      return;
    }
    this.readyState = MockWebSocket.CLOSED;
    const ev = { code: code ?? 1000, reason: reason ?? '', wasClean: true } as CloseEvent;
    this.onclose?.call(this as unknown as WebSocket, ev);
  }

  emitOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.call(this as unknown as WebSocket, new Event('open'));
  }

  emitMessage(payload: unknown): void {
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.onmessage?.call(
      this as unknown as WebSocket,
      new MessageEvent('message', { data: raw }),
    );
  }

  emitClose(code: number, reason = ''): void {
    this.readyState = MockWebSocket.CLOSED;
    const ev = { code, reason, wasClean: code === 1000 } as CloseEvent;
    this.onclose?.call(this as unknown as WebSocket, ev);
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  dispatchEvent(): boolean {
    return true;
  }
}

const AtengScaleBoxStub = defineComponent({
  name: 'AtengScaleBox',
  props: {
    width: { type: Number, default: 1920 },
    height: { type: Number, default: 1080 },
    mode: { type: String, default: 'fit' },
    background: { type: String, default: '#070b14' },
  },
  template: '<div class="stub-scale-box"><slot :scale="1" /></div>',
});

const AtengGridLayoutStub = defineComponent({
  name: 'AtengGridLayout',
  props: {
    layout: { type: Array, default: () => [] },
  },
  emits: ['update:layout', 'drop-item'],
  template: '<div class="stub-grid-layout"><slot /></div>',
});

const AtengGridItemStub = defineComponent({
  name: 'AtengGridItem',
  props: {
    item: { type: Object, required: true },
  },
  template: '<div class="stub-grid-item"><slot /></div>',
});

const AtengGridPaletteItemStub = defineComponent({
  name: 'AtengGridPaletteItem',
  props: {
    item: { type: Object, required: true },
  },
  template: '<div class="stub-palette-item"><slot /></div>',
});

const AtengGridReadonlyRendererStub = defineComponent({
  name: 'AtengGridReadonlyRenderer',
  props: {
    layout: { type: Array, default: () => [] },
    column: { type: Number, default: 24 },
    cellHeight: { type: Number, default: 40 },
    gap: { type: Number, default: 16 },
    alignMode: { type: String, default: 'gridstack' },
  },
  template:
    '<div class="stub-readonly-renderer"><template v-if="layout.length"><slot v-for="item in layout" :key="item.id" :item="item" /></template><slot v-else name="empty" /></div>',
});

const AtengEChartsStub = defineComponent({
  name: 'AtengECharts',
  props: {
    option: { type: Object, default: () => ({}) },
    theme: { type: String, default: '' },
    autoResize: { type: Boolean, default: true },
  },
  template: '<div class="stub-ateng-echarts" />',
});

const SCREEN_UI_STUBS = {
  Teleport: TeleportStub,
  AtengScaleBox: AtengScaleBoxStub,
  AtengGridLayout: AtengGridLayoutStub,
  AtengGridItem: AtengGridItemStub,
  AtengGridPaletteItem: AtengGridPaletteItemStub,
  AtengGridReadonlyRenderer: AtengGridReadonlyRendererStub,
  AtengECharts: AtengEChartsStub,
};

function createExtScreenRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/screen', name: 'ExtScreen', component: ExtScreenIndexView },
      { path: '/ext/screen/designer/:id', name: 'ExtScreenDesigner', component: ExtScreenDesignerView },
      { path: '/ext/screen/view/:id', name: 'ExtScreenViewer', component: ExtScreenViewerView },
      {
        path: '/screen/share/:shareToken',
        name: 'ExtScreenPublicShare',
        component: ExtScreenPublicShareView,
      },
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
    enabledExtensions: ['screen'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-12 09:00:00',
    ...overrides,
  };
}

function createSampleSchema(): ScreenSchema {
  return {
    version: 1,
    canvas: {
      width: 1920,
      height: 1080,
      columns: 24,
      rowHeight: 40,
      gap: 16,
      scaleMode: 'fit',
      theme: 'ateng-screen-dark',
      backgroundColor: '#070b14',
      showHeader: true,
      subtitle: '运营实时监测大屏',
    },
    widgets: [
      {
        id: 'w-kpi-1',
        x: 0,
        y: 0,
        w: 6,
        h: 4,
        minW: 4,
        minH: 4,
        locked: false,
        data: {
          title: '在线用户数',
          cardType: 'kpi',
          metricCode: 'demo.realtime_kpi',
          params: { range: '5m' },
          refreshIntervalSec: 5,
          visualConfig: { unit: '人', showTrend: true, showSubtitle: true },
        },
      },
      {
        id: 'w-line-1',
        x: 6,
        y: 0,
        w: 12,
        h: 8,
        minW: 4,
        minH: 4,
        locked: false,
        data: {
          title: '吞吐量趋势',
          cardType: 'line',
          metricCode: 'demo.throughput_series',
          params: { windowMinutes: 30 },
          refreshIntervalSec: 5,
          visualConfig: { smooth: true, areaStyle: true, maxPoints: 30 },
        },
      },
    ],
  };
}

function createSampleScreenItem(overrides: Partial<ScreenPageItemVO> = {}): ScreenPageItemVO {
  return {
    id: '1001',
    screenName: '生产运维驾驶舱',
    screenCode: 'ops_cockpit_01',
    description: '核心节点运行监控',
    status: 'PUBLISHED',
    canvasWidth: 1920,
    canvasHeight: 1080,
    themeCode: 'ateng-screen-dark',
    draftVersion: 2,
    publishedVersion: 2,
    version: 3,
    hasUnpublishedChanges: false,
    activeShareCount: 1,
    onlineViewerCount: 2,
    publishedTime: '2026-12-12 09:30:00',
    createTime: '2026-12-12 08:00:00',
    updateTime: '2026-12-12 09:30:00',
    ...overrides,
  };
}

function createSampleScreenDetail(overrides: Partial<ScreenDetailVO> = {}): ScreenDetailVO {
  const schema = createSampleSchema();
  return {
    ...createSampleScreenItem(),
    draftSchema: schema,
    publishedSchema: schema,
    ...overrides,
  };
}

function createSampleMetricGroups(): ScreenMetricGroupVO[] {
  const kpiMetric: ScreenMetricDefinition = {
    metricCode: 'demo.realtime_kpi',
    name: '实时在线用户',
    group: '运行概览',
    description: '实时在线会话与活跃指标',
    dataShape: 'KPI',
    supportedCardTypes: ['KPI'],
    minIntervalSeconds: 2,
    params: [
      {
        name: 'range',
        label: '统计窗口',
        type: 'ENUM',
        required: true,
        defaultValue: '5m',
        enumValues: ['1m', '5m', '15m'],
        description: '采样周期',
      },
    ],
  };
  const seriesMetric: ScreenMetricDefinition = {
    metricCode: 'demo.throughput_series',
    name: '网关吞吐趋势',
    group: '流量监控',
    description: '实时吞吐量时序变化',
    dataShape: 'TIME_SERIES',
    supportedCardTypes: ['LINE', 'BAR'],
    minIntervalSeconds: 2,
    params: [
      {
        name: 'windowMinutes',
        label: '窗口分钟数',
        type: 'INTEGER',
        required: false,
        defaultValue: 30,
      },
    ],
  };
  return [
    { group: '运行概览', metrics: [kpiMetric] },
    { group: '流量监控', metrics: [seriesMetric] },
  ];
}

function createSampleSnapshot(screenId = '1001'): ScreenSnapshotVO {
  return {
    screenId,
    mode: 'published',
    version: 2,
    sampledAt: '2026-12-12 10:00:00',
    items: [
      {
        widgetKey: 'w-kpi-1',
        metricCode: 'demo.realtime_kpi',
        dataShape: 'KPI',
        data: { value: 2480, unit: '人', trend: 'up', delta: '+8.2%', subtitle: '近 5 分钟活跃' },
        sampledAt: '2026-12-12 10:00:00',
      },
      {
        widgetKey: 'w-line-1',
        metricCode: 'demo.throughput_series',
        dataShape: 'TIME_SERIES',
        data: {
          categories: ['09:58', '09:59', '10:00'],
          series: [{ name: 'QPS', values: [1120, 1280, 1340] }],
          unit: 'req/s',
        },
        sampledAt: '2026-12-12 10:00:00',
      },
    ],
  };
}

describe('ext-screen module isolation, 1440px budget, designer, runtime & share (#217)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    MockWebSocket.instances = [];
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
    while (activeScopes.length > 0) {
      activeScopes.pop()?.stop();
    }
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.useRealTimers();
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('enforces descriptor routes, zero gridstack in runtime, 1440px column budget, proxy fence & pure helpers', async () => {
    expect(extScreenDescriptor.id).toBe('screen');
    expect(extScreenDescriptor.protectedRoutes).toHaveLength(2);
    expect(
      extScreenDescriptor.protectedRoutes?.map(route => ({
        name: route.name,
        path: route.path,
        noLayout: route.meta?.noLayout,
      })),
    ).toEqual([
      { name: 'ExtScreenDesigner', path: '/ext/screen/designer/:id', noLayout: true },
      { name: 'ExtScreenViewer', path: '/ext/screen/view/:id', noLayout: true },
    ]);
    expect(extScreenDescriptor.publicRoutes).toHaveLength(1);
    expect(extScreenDescriptor.publicRoutes?.[0]?.name).toBe('ExtScreenPublicShare');
    expect(extScreenDescriptor.publicRoutes?.[0]?.path).toBe('/screen/share/:shareToken');
    expect(extScreenDescriptor.publicRoutes?.[0]?.meta?.public).toBe(true);

    const loader = resolveDynamicViewComponent('ext/screen/index');
    const loadedMod = (await loader()) as { default?: { name?: string } };
    expect(loadedMod.default?.name).toBe('ExtScreen');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThanOrEqual(17);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bas\s+any\b|@ts-expect-error|:visible=|!important/);
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-screen/);
    }

    // 运行态与分享查看态严禁引入 gridstack 或 @atengk/grid-layout-vue 根入口
    const runtimeFiles = [
      'views/viewer.vue',
      'views/share.vue',
      'components/ScreenRuntimeStage.vue',
      'components/ScreenWidgetCard.vue',
      'composables/useScreenLiveStream.ts',
      'screenHelper.ts',
    ];
    for (const rel of runtimeFiles) {
      const source = readFileSync(resolve(MODULE_ROOT, rel), 'utf8');
      expect(source).not.toMatch(
        /(?:from|import|require)\s*\(?[^;\n]*['"]gridstack(?:\/[^'"]*)?['"]/i,
      );
      expect(source).not.toMatch(/@atengk\/grid-layout-vue(['"`])/);
    }

    // 验证 1440px 列表主表格可见列宽总和 <= 1146px
    const indexSource = readFileSync(resolve(MODULE_ROOT, 'views/index.vue'), 'utf8');
    const tableMatch = indexSource.match(/<AtengTable\b[\s\S]*?<\/AtengTable>/);
    expect(tableMatch).not.toBeNull();
    const hiddenSet = new Set(['id', 'publishedTime', 'updateTime']);
    const colRegex = /<el-table-column\b([^>]*)>/g;
    let widthSum = 0;
    let colMatch: RegExpExecArray | null;
    while ((colMatch = colRegex.exec(tableMatch?.[0] ?? '')) !== null) {
      const attrs = colMatch[1] ?? '';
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

    // 验证 vite.config.ts 与 nginx 模板中 EXT:SCREEN_PROXY 围栏成对存在且早于 /admin 通用前缀
    const viteSource = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    const viteStart = viteSource.indexOf('// === EXT:SCREEN_PROXY:START ===');
    const viteEnd = viteSource.indexOf('// === EXT:SCREEN_PROXY:END ===');
    const viteAdminProxy = viteSource.indexOf("'/admin': {");
    expect(viteStart).toBeGreaterThan(-1);
    expect(viteEnd).toBeGreaterThan(viteStart);
    expect(viteEnd).toBeLessThan(viteAdminProxy);
    expect(viteSource).toContain("'/admin/ext/screen/ws'");
    expect(viteSource).toContain("'/public/ext/screen/ws'");
    expect(viteSource).toContain("'/public/ext/screen'");

    const nginxSource = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'),
      'utf8',
    );
    const nginxStart = nginxSource.indexOf('# === EXT:SCREEN_PROXY:START ===');
    const nginxEnd = nginxSource.indexOf('# === EXT:SCREEN_PROXY:END ===');
    const nginxAdmin = nginxSource.indexOf('location ^~ /admin/');
    expect(nginxStart).toBeGreaterThan(-1);
    expect(nginxEnd).toBeGreaterThan(nginxStart);
    expect(nginxEnd).toBeLessThan(nginxAdmin);
    expect(nginxSource).toContain('location = /admin/ext/screen/ws');
    expect(nginxSource).toContain('location = /public/ext/screen/ws');
    expect(nginxSource).toContain('location ^~ /public/ext/screen/');

    // 验证 screenHelper 纯函数白名单清洗、寻空安置、WS 地址拼装与导入解析
    const dirtySchema = {
      ...createSampleSchema(),
      extraField: 'should-strip',
    } as unknown as ScreenSchema;
    dirtySchema.widgets[0]!.x = 30;
    dirtySchema.widgets[0]!.data.visualConfig = {
      unit: '个',
      injectedScript: 'alert(1)',
    } as unknown as ScreenSchema['widgets'][number]['data']['visualConfig'];
    const cleanSchema = sanitizeSchemaForSubmit(dirtySchema);
    expect('extraField' in cleanSchema).toBe(false);
    expect(cleanSchema.widgets[0]!.x).toBeLessThanOrEqual(24 - cleanSchema.widgets[0]!.w);
    expect('injectedScript' in cleanSchema.widgets[0]!.data.visualConfig).toBe(false);

    const [group] = createSampleMetricGroups();
    const addedWidget = buildDefaultWidgetFromMetric(
      group!.metrics[0]!,
      createSampleSchema().widgets,
    );
    expect(addedWidget.data.cardType).toBe('kpi');
    expect(addedWidget.x).toBe(18);

    const wsUrl = resolveWebSocketUrl('/admin/ext/screen/ws', 'rtkt_short_001');
    expect(wsUrl).toContain('/admin/ext/screen/ws?ticket=rtkt_short_001');
    expect(wsUrl).not.toContain('satoken-admin');

    expect(computeScreenPollIntervalMs(cleanSchema)).toBe(5000);
    expect(
      extractRankRows(
        {
          widgetKey: 'r1',
          metricCode: 'demo.rank',
          data: { items: [{ label: '华南区', value: 88 }, { label: '华东区', value: 99 }], unit: '单' },
        },
        { topN: 1 },
      ),
    ).toEqual([{ label: '华东区', value: 99, unit: '单', extra: null, ratio: 100 }]);

    const imported = parseImportedScreenJson(
      JSON.stringify({
        format: 'ateng-solid-screen',
        screenName: '导入大屏',
        screenCode: 'imported_01',
        schema: cleanSchema,
      }),
    );
    expect(imported.screenName).toBe('导入大屏');
    expect(imported.schema.widgets).toHaveLength(2);
  });

  it('manages screen list, creates with default template, publishes, imports & clears one-time share URL on confirm', async () => {
    const publishedScreen = createSampleScreenItem({
      id: '1001',
      status: 'PUBLISHED',
      hasUnpublishedChanges: true,
    });
    const sharesList: ScreenShareVO[] = [
      {
        id: '8801',
        screenId: '1001',
        shareName: '既有分享',
        tokenPrefix: 'shr_abc1',
        passcodeRequired: true,
        expireTime: null,
        revoked: false,
        lastAccessTime: null,
        onlineCount: 1,
        createTime: '2026-12-12 09:00:00',
      },
    ];

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/screen/page') {
        return createPageResult([publishedScreen], 1);
      }
      if (url === '/admin/ext/screen/1001/shares') {
        return sharesList;
      }
      if (url === '/admin/ext/screen/1001/export') {
        return {
          format: 'ateng-solid-screen',
          schemaVersion: 1,
          screenName: '生产运维驾驶舱',
          screenCode: 'ops_cockpit_01',
          exportedAt: '2026-12-12 10:00:00',
          schema: createSampleSchema(),
        } satisfies ScreenExportVO;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/screen') {
          return createSampleScreenDetail({ id: '1002', screenCode: 'new_screen_01' });
        }
        if (url === '/admin/ext/screen/1001/publish') {
          return createSampleScreenDetail({ id: '1001', status: 'PUBLISHED', publishedVersion: 3 });
        }
        if (url === '/admin/ext/screen/import') {
          return createSampleScreenDetail({ id: '1003', screenCode: 'imported_01' });
        }
        if (url === '/admin/ext/screen/1001/shares') {
          return {
            id: '8802',
            screenId: '1001',
            shareName: '展厅大屏入口',
            tokenPrefix: 'shr_once',
            passcodeRequired: false,
            expireTime: null,
            revoked: false,
            lastAccessTime: null,
            onlineCount: 0,
            createTime: '2026-12-12 10:05:00',
            shareToken: 'shr_once_plaintext_token_001',
            sharePath: '/screen/share/shr_once_plaintext_token_001',
          } satisfies ScreenShareCreatedVO;
        }
        return undefined;
      }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(ElMessage, 'error').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtScreenRouter();
    await router.push('/ext/screen');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtScreenIndexView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="screen-table"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('生产运维驾驶舱');

    // 1. 新建大屏（默认勾选套用开箱示例模板）
    await wrapper.find('[data-testid="screen-create-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="screen-form-dialog"]').exists()).toBe(true);

    await wrapper.find('[data-testid="screen-form-name-input"]').setValue('新建态势大屏');
    await wrapper.find('[data-testid="screen-form-code-input"]').setValue('new_screen_01');
    await nextTick();
    await wrapper.find('[data-testid="screen-form-submit"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/screen',
      expect.objectContaining({
        screenName: '新建态势大屏',
        screenCode: 'new_screen_01',
        applyDefaultTemplate: true,
      }),
    );

    // 2. 发布操作
    await wrapper.find('[data-testid="screen-publish-btn-1001"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/screen/1001/publish', { version: 3 });

    // 3. 打开导入弹窗并提交脱敏 JSON
    await wrapper.find('[data-testid="screen-import-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="screen-import-dialog"]').exists()).toBe(true);

    await wrapper.find('[data-testid="screen-import-json-input"]').setValue(
      JSON.stringify({
        format: 'ateng-solid-screen',
        screenName: '导入演示屏',
        screenCode: 'imported_01',
        schema: createSampleSchema(),
      }),
    );
    const importConfirmBtn = wrapper
      .findAll('button')
      .find(btn => btn.text().includes('确认导入'));
    expect(importConfirmBtn).toBeDefined();
    await importConfirmBtn!.trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/screen/import',
      expect.objectContaining({
        format: 'ateng-solid-screen',
        mode: 'CREATE',
        screenCode: 'imported_01',
      }),
    );

    // 4. 打开投屏分享抽屉 -> 创建分享 -> 展示一次性完整 URL -> 确认后立即清空内存
    await wrapper.find('[data-testid="screen-share-btn-1001"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="screen-share-drawer"]').exists()).toBe(true);

    await wrapper.find('[data-testid="screen-share-name-input"]').setValue('展厅大屏入口');
    await nextTick();
    await wrapper.find('[data-testid="screen-share-create-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/screen/1001/shares',
      expect.objectContaining({ shareName: '展厅大屏入口' }),
    );
    expect(wrapper.find('[data-testid="screen-share-once-dialog"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="screen-share-once-url"]').text()).toContain(
      '/screen/share/shr_once_plaintext_token_001',
    );

    const onceDialogComp = wrapper.findComponent(ScreenShareOnceDialog);
    await wrapper.find('[data-testid="screen-share-once-confirm-btn"]').trigger('click');
    await flushPromises();

    expect(onceDialogComp.emitted('cleared')).toBeTruthy();
    expect(wrapper.find('[data-testid="screen-share-once-dialog"]').exists()).toBe(false);

    // 5. 撤销已有分享
    await wrapper.find('[data-testid="screen-share-revoke-btn-8801"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/screen/shares/8801/revoke');
  });

  it('adds metrics with on-demand preview, saves draft, publishes & redirects on super-admin tenant switch in designer', async () => {
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
    const detail = createSampleScreenDetail({ id: '1001', version: 4, draftVersion: 2 });
    const metricGroups = createSampleMetricGroups();

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/screen/1001') {
        return detail;
      }
      if (url === '/admin/ext/screen/metrics') {
        return metricGroups;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/screen/metrics/preview') {
          return createSampleSnapshot('1001').items;
        }
        if (url === '/admin/ext/screen/1001/publish') {
          return createSampleScreenDetail({
            id: '1001',
            status: 'PUBLISHED',
            publishedVersion: 3,
            version: 6,
          });
        }
        return undefined;
      }) as unknown as typeof adminHttpClient.post);

    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(
        createSampleScreenDetail({ id: '1001', draftVersion: 3, version: 5 }),
      );

    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(ElMessage, 'error').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtScreenRouter();
    await router.push('/ext/screen/designer/1001');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtScreenDesignerView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: SCREEN_UI_STUBS,
        },
      }),
    );
    await flushPromises();

    // 首屏加载目录与按需批量预览，且设计态严禁建立 WebSocket
    const metricItem = wrapper.find('[data-testid="screen-designer-metric-item-demo.realtime_kpi"]');
    expect(metricItem.exists()).toBe(true);
    expect(MockWebSocket.instances).toHaveLength(0);
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/screen/metrics/preview',
      expect.objectContaining({ items: expect.any(Array) }),
    );

    // 点击“添加”按钮加入新卡片并触发单卡按需预览
    postSpy.mockClear();
    await metricItem.find('button').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/screen/metrics/preview',
      expect.objectContaining({ items: expect.any(Array) }),
    );
    expect(MockWebSocket.instances).toHaveLength(0);

    // 保存草稿
    await wrapper.find('[data-testid="screen-designer-save-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/screen/1001/draft',
      expect.objectContaining({
        version: 4,
        draftSchema: expect.objectContaining({ version: 1 }),
      }),
    );

    // 保存并发布
    await wrapper.find('[data-testid="screen-designer-publish-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/screen/1001/publish', { version: 5 });

    // 超管切换租户视角 -> 自动回跳管理列表 /ext/screen
    adminTenantManager.setTenantId('2001');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/ext/screen');
  });

  it('negotiates snapshot-first WS, visibility-gated polling fallback & 4002 kickout in live stream and runtime views', async () => {
    vi.useFakeTimers();

    // Part A: useScreenLiveStream 核心传输与状态机
    const fetchSnapshotMock = vi
      .fn<() => Promise<ScreenSnapshotVO>>()
      .mockResolvedValue(createSampleSnapshot('1001'));
    const issueWsTicketMock = vi
      .fn<() => Promise<ScreenWsTicketVO>>()
      .mockResolvedValue({
        ticket: 'rtkt_stream_002',
        wsPath: '/admin/ext/screen/ws',
        endpointId: 'admin',
        expiresInSeconds: 15,
      });

    const scope = effectScope();
    activeScopes.push(scope);
    const liveStream = scope.run(() =>
      useScreenLiveStream({
        webSocketFactory: url => new MockWebSocket(url) as unknown as WebSocket,
      }),
    );
    expect(liveStream).toBeDefined();

    await liveStream!.start({
      groupId: 'screen:0:1001:published',
      realtimeEnabled: true,
      wsPath: '/admin/ext/screen/ws',
      pollIntervalMs: 3000,
      initialWsTicket: 'rtkt_stream_001',
      fetchSnapshot: fetchSnapshotMock,
      issueWsTicket: issueWsTicketMock,
    });
    await flushPromises();

    // 首帧快照先行到达，再凭 rtkt_ 建立 WS（绝不含 satoken-admin）
    expect(liveStream!.snapshotLoaded.value).toBe(true);
    expect(liveStream!.metricsByWidgetKey.value['w-kpi-1']?.metricCode).toBe('demo.realtime_kpi');
    expect(MockWebSocket.instances).toHaveLength(1);
    const ws1 = MockWebSocket.instances[0]!;
    expect(ws1.url).toContain('/admin/ext/screen/ws?ticket=rtkt_stream_001');
    expect(ws1.url).not.toContain('satoken-admin');

    // 建连后自动发送 $subscribe 帧并接收 screen:metrics 更新
    ws1.emitOpen();
    await flushPromises();
    expect(liveStream!.connectionState.value).toBe('live');
    expect(ws1.sent.some(msg => msg.includes('$subscribe') && msg.includes('screen:0:1001:published'))).toBe(
      true,
    );

    const updatedItem: ScreenWidgetMetricResultVO = {
      widgetKey: 'w-kpi-1',
      metricCode: 'demo.realtime_kpi',
      dataShape: 'KPI',
      data: { value: 3999, unit: '人', trend: 'up' },
      sampledAt: '2026-12-12 10:00:05',
    };
    ws1.emitMessage({
      event: 'screen:metrics',
      data: { screenId: '1001', mode: 'published', items: [updatedItem] },
    });
    await vi.advanceTimersByTimeAsync(50);
    await flushPromises();
    expect((liveStream!.metricsByWidgetKey.value['w-kpi-1']?.data as { value?: number })?.value).toBe(
      3999,
    );

    // 异常断线 -> 进入 reconnecting 降级轮询，并受 document.visibilitychange 控制启停
    ws1.emitClose(1006, 'network_drop');
    await flushPromises();
    expect(liveStream!.connectionState.value).toBe('reconnecting');

    fetchSnapshotMock.mockClear();
    await vi.advanceTimersByTimeAsync(3100);
    expect(fetchSnapshotMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    fetchSnapshotMock.mockClear();
    await vi.advanceTimersByTimeAsync(6200);
    expect(fetchSnapshotMock).not.toHaveBeenCalled();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(fetchSnapshotMock).toHaveBeenCalledTimes(1);

    // 收到 4002 踢断关闭码 -> 停止一切重连与轮询并进入 unavailable 终态
    const ws2 = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    ws2.emitClose(WS_CLOSE_KICKED_OUT, '分享已撤销');
    await flushPromises();
    expect(liveStream!.connectionState.value).toBe('unavailable');
    const instanceCountAtKickout = MockWebSocket.instances.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(MockWebSocket.instances.length).toBe(instanceCountAtKickout);

    // realtimeEnabled=false -> 直接走轮询模式且不建 WS
    MockWebSocket.instances = [];
    await liveStream!.start({
      groupId: 'screen:0:1001:published',
      realtimeEnabled: false,
      wsPath: '/admin/ext/screen/ws',
      pollIntervalMs: 3000,
      fetchSnapshot: fetchSnapshotMock,
      issueWsTicket: issueWsTicketMock,
    });
    await flushPromises();
    expect(liveStream!.connectionState.value).toBe('polling');
    expect(MockWebSocket.instances).toHaveLength(0);

    // 收到 screen:offline 同样终止并进入 unavailable
    await liveStream!.start({
      groupId: 'screen:0:1001:published',
      realtimeEnabled: true,
      wsPath: '/admin/ext/screen/ws',
      pollIntervalMs: 3000,
      initialWsTicket: 'rtkt_stream_003',
      fetchSnapshot: fetchSnapshotMock,
      issueWsTicket: issueWsTicketMock,
    });
    await flushPromises();
    const ws3 = MockWebSocket.instances[0]!;
    ws3.emitOpen();
    ws3.emitMessage({
      event: 'screen:offline',
      data: { screenId: '1001', status: 'OFFLINE' },
    });
    await vi.advanceTimersByTimeAsync(50);
    await flushPromises();
    expect(liveStream!.connectionState.value).toBe('unavailable');
    scope.stop();

    // Part B: 管理端全屏 Viewer 运行态与超管切租户停止 WS + 回跳
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/screen/1001/runtime') {
        return {
          screenId: '1001',
          screenName: '生产运维驾驶舱',
          status: 'PUBLISHED',
          mode: 'published',
          version: 2,
          groupId: 'screen:0:1001:published',
          schema: createSampleSchema(),
          realtimeEnabled: true,
          wsPath: '/admin/ext/screen/ws',
        } satisfies ScreenRuntimeVO;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const adminPostSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/screen/1001/metrics/snapshot') {
          return createSampleSnapshot('1001');
        }
        if (url === '/admin/ext/screen/ws-ticket') {
          return {
            ticket: 'rtkt_viewer_001',
            wsPath: '/admin/ext/screen/ws',
            endpointId: 'admin',
            expiresInSeconds: 15,
          } satisfies ScreenWsTicketVO;
        }
        return null;
      }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtScreenRouter();
    await router.push('/ext/screen/view/1001');
    await router.isReady();

    const viewerWrapper = trackWrapper(
      mount(ExtScreenViewerView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: SCREEN_UI_STUBS,
        },
      }),
    );
    await flushPromises();

    expect(viewerWrapper.find('[data-testid="screen-runtime-stage"]').exists()).toBe(true);
    expect(viewerWrapper.find('[data-testid="screen-runtime-widget-w-kpi-1"]').exists()).toBe(true);
    expect(MockWebSocket.instances).toHaveLength(1);
    const viewerWs = MockWebSocket.instances[0]!;
    viewerWs.emitOpen();
    await flushPromises();
    expect(viewerWrapper.find('[data-testid="screen-ws-status-badge"]').text()).toContain('WS 实时推流');

    // 超管切换租户 -> 主动关闭 WS 并回跳 /ext/screen
    adminTenantManager.setTenantId('2001');
    await flushPromises();
    expect(viewerWs.closeCalls.length).toBeGreaterThanOrEqual(1);
    expect(router.currentRoute.value.path).toBe('/ext/screen');
    viewerWrapper.unmount();

    // Part C: 公开免登录投屏视图（仅调用 publicScreenHttpClient，两步解锁、错误锁定与 4002 停播清理）
    MockWebSocket.instances = [];
    adminPostSpy.mockClear();
    const adminGetSpy = vi.spyOn(adminHttpClient, 'get');
    adminGetSpy.mockClear();

    const publicGetSpy = vi
      .spyOn(publicScreenHttpClient, 'get')
      .mockResolvedValue({
        shareName: '展厅电视墙',
        screenName: '公开展示驾驶舱',
        passcodeRequired: true,
        canvasWidth: 1920,
        canvasHeight: 1080,
        themeCode: 'ateng-screen-dark',
      } satisfies PublicScreenMetaVO);

    const publicPostSpy = vi
      .spyOn(publicScreenHttpClient, 'post')
      .mockImplementation((async (url: string, data?: unknown) => {
        if (url === '/public/ext/screen/shares/shr_demo_01/unlock') {
          const body = data as { passcode?: string } | undefined;
          if (body?.passcode === 'bad1') {
            throw new BusinessException(SCREEN_ERROR_CODES.PASSCODE_INVALID, '查看口令错误');
          }
          if (body?.passcode === 'bad_lock') {
            throw new BusinessException(
              SCREEN_ERROR_CODES.PASSCODE_LOCKED,
              '连续输错口令已锁定，请 120 秒后再试',
            );
          }
          return {
            screenId: '1001',
            screenName: '公开展示驾驶舱',
            publishedVersion: 2,
            groupId: 'screen:0:1001:published',
            schema: createSampleSchema(),
            shareAccessToken: 'sat_readonly_token_001',
            accessExpiresInSeconds: 7200,
            realtimeEnabled: true,
            wsTicket: 'rtkt_public_001',
            wsPath: '/public/ext/screen/ws',
          } satisfies PublicScreenUnlockVO;
        }
        if (url === '/public/ext/screen/shares/shr_demo_01/metrics/snapshot') {
          return createSampleSnapshot('1001');
        }
        return null;
      }) as unknown as typeof publicScreenHttpClient.post);

    await router.push('/screen/share/shr_demo_01');
    await router.isReady();

    const shareWrapper = trackWrapper(
      mount(ExtScreenPublicShareView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: SCREEN_UI_STUBS,
        },
      }),
    );
    await flushPromises();

    // 口令保护模式下绝不提前拉取画布或指标
    expect(publicGetSpy).toHaveBeenCalledWith('/public/ext/screen/shares/shr_demo_01/meta');
    expect(shareWrapper.find('[data-testid="screen-share-passcode-form"]').exists()).toBe(true);
    expect(shareWrapper.find('[data-testid="screen-runtime-stage"]').exists()).toBe(false);

    // 1. 输错口令 (117013) -> 显示错误提示
    await shareWrapper.find('[data-testid="screen-share-passcode-input"]').setValue('bad1');
    await shareWrapper.find('[data-testid="screen-share-unlock-btn"]').trigger('click');
    await flushPromises();
    expect(shareWrapper.find('[data-testid="screen-share-passcode-error"]').exists()).toBe(true);

    // 2. 触发防爆破锁定 (117014) -> 显示锁定倒计时并禁用按钮
    await shareWrapper
      .find('[data-testid="screen-share-passcode-input"]')
      .setValue('bad_lock');
    await shareWrapper.find('[data-testid="screen-share-unlock-btn"]').trigger('click');
    await flushPromises();
    expect(shareWrapper.find('[data-testid="screen-share-lockout-alert"]').exists()).toBe(true);
    expect(shareWrapper.find('[data-testid="screen-share-lockout-alert"]').text()).toContain('2 分 0 秒');

    // 倒计时流逝解除锁定 -> 输入正确口令解锁并携带 X-Screen-Share-Token 拉取首帧快照
    await vi.advanceTimersByTimeAsync(121_000);
    await flushPromises();

    await shareWrapper.find('[data-testid="screen-share-passcode-input"]').setValue('pass1234');
    await shareWrapper.find('[data-testid="screen-share-unlock-btn"]').trigger('click');
    await flushPromises();

    expect(publicPostSpy).toHaveBeenCalledWith(
      '/public/ext/screen/shares/shr_demo_01/metrics/snapshot',
      undefined,
      {
        headers: {
          [SHARE_ACCESS_HEADER]: 'sat_readonly_token_001',
        },
      },
    );
    expect(shareWrapper.find('[data-testid="screen-runtime-stage"]').exists()).toBe(true);
    expect(MockWebSocket.instances).toHaveLength(1);
    const shareWs = MockWebSocket.instances[0]!;
    expect(shareWs.url).toContain('/public/ext/screen/ws?ticket=rtkt_public_001');
    expect(shareWs.url).not.toContain('satoken-admin');

    // 绝不耦合管理端 HTTP 客户端
    expect(adminGetSpy).not.toHaveBeenCalled();
    expect(adminPostSpy).not.toHaveBeenCalled();

    // 管理员撤销分享推送 4002 踢断 -> 立即清除访问态并切换不可用提示屏
    shareWs.emitOpen();
    await flushPromises();
    shareWs.emitClose(WS_CLOSE_KICKED_OUT, '投屏链接已被管理员撤销');
    await flushPromises();
    expect(shareWrapper.find('[data-testid="screen-share-unavailable-state"]').exists()).toBe(true);
  });

  it('syncs cross-tab StorageEvent tenant switch even when localStorage already reflects new tenant', async () => {
    const tenantStore = useTenantStore();
    tenantStore.syncExternalTenantId('0');
    localStorage.setItem(TENANT_ID_STORAGE_KEY, '0');

    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/screen/1001/runtime') {
        return {
          screenId: '1001',
          screenName: '跨标签页租户联动驾驶舱',
          status: 'PUBLISHED',
          mode: 'published',
          version: 2,
          groupId: 'screen:0:1001:published',
          schema: createSampleSchema(),
          realtimeEnabled: true,
          wsPath: '/admin/ext/screen/ws',
        } satisfies ScreenRuntimeVO;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(adminHttpClient, 'post').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/screen/1001/metrics/snapshot') {
        return createSampleSnapshot('1001');
      }
      if (url === '/admin/ext/screen/ws-ticket') {
        return {
          ticket: 'rtkt_viewer_cross_tab_001',
          wsPath: '/admin/ext/screen/ws',
          endpointId: 'admin',
          expiresInSeconds: 15,
        } satisfies ScreenWsTicketVO;
      }
      return null;
    }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtScreenRouter();
    await router.push('/ext/screen/view/1001');
    await router.isReady();

    const viewerWrapper = trackWrapper(
      mount(ExtScreenViewerView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: SCREEN_UI_STUBS,
        },
      }),
    );
    await flushPromises();

    expect(MockWebSocket.instances).toHaveLength(1);
    const viewerWs = MockWebSocket.instances[0]!;
    viewerWs.emitOpen();
    await flushPromises();
    expect(tenantStore.activeTenantId).toBe('0');

    // 模拟 Tab B 已先行写入 localStorage 后，当前标签页 Tab A 收到 window storage 事件
    localStorage.setItem(TENANT_ID_STORAGE_KEY, '2002');
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: TENANT_ID_STORAGE_KEY,
        oldValue: '0',
        newValue: '2002',
      }),
    );
    await flushPromises();

    expect(tenantStore.activeTenantId).toBe('2002');
    expect(viewerWs.closeCalls.length).toBeGreaterThanOrEqual(1);
    expect(router.currentRoute.value.path).toBe('/ext/screen');

    viewerWrapper.unmount();
    tenantStore.syncExternalTenantId('0');
  });
});
