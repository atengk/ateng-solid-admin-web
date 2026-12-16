import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElNotification } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import type { TenantOptionVO } from '@/api/system/tenant';
import { solidSlotRegistry } from '@/extensions/registry';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import type {
  CronPreviewVO,
  JobClusterStatusVO,
  JobDetailVO,
  JobHandlerOptionVO,
  JobInfoVO,
  JobLogCleanResultVO,
  JobLogDetailVO,
  JobLogVO,
  JobTriggerAcceptedVO,
} from '@/modules/ext-job-local/api/jobLocal';
import JobFormDrawer from '@/modules/ext-job-local/components/JobFormDrawer.vue';
import JobLogDetailDialog from '@/modules/ext-job-local/components/JobLogDetailDialog.vue';
import JobLogDrawer from '@/modules/ext-job-local/components/JobLogDrawer.vue';
import JobTriggerDialog from '@/modules/ext-job-local/components/JobTriggerDialog.vue';
import extJobLocalDescriptor from '@/modules/ext-job-local';
import {
  canDeleteJob,
  canToggleJobStatus,
  combineDurationFromUnit,
  formatDurationMs,
  formatTriggerRule,
  resolveClusterLockTypeLabel,
  resolveJobLogStatusMeta,
  splitDurationToUnit,
  validateJsonObjectString,
} from '@/modules/ext-job-local/jobLocalHelper';
import ExtJobLocalView from '@/modules/ext-job-local/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-job-local 自研管理端模块自注册、1440px 列宽预算、主台账页、新增/编辑抽屉、
 * 手动触发弹窗与日志/详情/清理弹窗交互单测（#179）。
 *
 * @author Ateng
 * @since 2026-12-08
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function createExtJobLocalRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/job-local', name: 'ExtJobLocal', component: ExtJobLocalView },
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
    enabledExtensions: ['job-local'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-08 09:00:00',
    ...overrides,
  };
}

function createDictMap(): Record<string, DictItem[]> {
  return {
    jobSource: [
      { label: '静态注解', value: 'STATIC', tagType: 'info' },
      { label: '白名单动态', value: 'DYNAMIC', tagType: 'primary' },
    ],
    jobRuntimeState: [
      { label: '正常调度', value: 'REGISTERED', tagType: 'success' },
      { label: '未注册', value: 'UNREGISTERED', tagType: 'danger' },
      { label: '处理器缺失', value: 'MISSING_HANDLER', tagType: 'warning' },
    ],
    localJobStatus: [
      { label: '运行中', value: 'RUNNING', tagType: 'success' },
      { label: '已暂停', value: 'PAUSED', tagType: 'info' },
    ],
    localJobTriggerType: [
      { label: 'Cron 表达式', value: 'CRON', tagType: 'primary' },
      { label: '固定频率', value: 'FIXED_RATE', tagType: 'info' },
      { label: '固定延迟', value: 'FIXED_DELAY', tagType: 'info' },
      { label: '手动触发', value: 'MANUAL', tagType: 'warning' },
    ],
    localJobStrategy: [{ label: '丢弃策略', value: 'DISCARD', tagType: 'info' }],
    localJobTenantMode: [
      { label: '全局忽略', value: 'IGNORE', tagType: 'info' },
      { label: '入参指定', value: 'PARAM', tagType: 'warning' },
      { label: '全租户轮询', value: 'ITERATE', tagType: 'primary' },
    ],
    jobLogStatus: [
      { label: '成功', value: 'SUCCESS', tagType: 'success' },
      { label: '部分成功', value: 'PARTIAL_SUCCESS', tagType: 'warning' },
      { label: '失败', value: 'FAILED', tagType: 'danger' },
      { label: '超时', value: 'TIMEOUT', tagType: 'danger' },
      { label: '并发丢弃', value: 'DISCARDED', tagType: 'warning' },
      { label: '抢锁跳过', value: 'SKIPPED_CLUSTER_LOCKED', tagType: 'info' },
      { label: '锁异常', value: 'CLUSTER_LOCK_ERROR', tagType: 'warning' },
    ],
  };
}

function createSampleClusterStatus(
  overrides: Partial<JobClusterStatusVO> = {},
): JobClusterStatusVO {
  return {
    nodeId: 'node-solid-01',
    namespace: 'ateng-solid-bootstrap',
    zone: 'Asia/Shanghai',
    clusterLockEnabled: true,
    clusterLockType: 'REDIS',
    clusterLockAutoRenew: true,
    clusterSyncEnabled: true,
    clusterSyncProvider: 'REDIS',
    clusterSyncTopic: 'ateng:job:sync',
    workerMode: 'VIRTUAL',
    activeExecutionCount: 2,
    registeredJobCount: 5,
    asyncLogQueueSize: 12,
    asyncLogQueueCapacity: 2048,
    asyncLogDroppedCount: 0,
    ...overrides,
  };
}

function createSampleJob(overrides: Partial<JobInfoVO> = {}): JobInfoVO {
  return {
    id: '3001',
    jobName: 'demoEchoDynamic',
    jobSource: 'DYNAMIC',
    handlerCode: 'solidDemoEchoHandler',
    handlerDisplayName: '回显示例处理器',
    triggerType: 'CRON',
    cronExpression: '0 0/5 * * * ?',
    fixedRateMs: null,
    fixedDelayMs: null,
    status: 'RUNNING',
    runtimeState: 'REGISTERED',
    clusterLock: true,
    zone: null,
    effectiveZone: 'Asia/Shanghai',
    clusterLockAutoRenew: null,
    effectiveClusterLockAutoRenew: true,
    tenantMode: 'PARAM',
    description: '演示动态任务',
    nextExecutionTime: '2026-12-08 09:05:00',
    executing: false,
    clusterLocked: false,
    lastFireTime: '2026-12-08 09:00:00',
    lastFinishTime: '2026-12-08 09:00:01',
    lastDurationMs: 128,
    lastStatus: 'SUCCESS',
    lastTraceId: 'trace-3001',
    lastResultMsg: 'echo=ok',
    createTime: '2026-12-08 08:00:00',
    updateTime: '2026-12-08 08:30:00',
    ...overrides,
  };
}

function createSampleJobDetail(overrides: Partial<JobDetailVO> = {}): JobDetailVO {
  return {
    ...createSampleJob(),
    initialDelayMs: 0,
    strategy: 'DISCARD',
    timeoutMs: 10000,
    maxRetries: 1,
    retryIntervalMs: 1000,
    clusterLockLeaseMs: 300000,
    clusterLockMinHoldMs: 0,
    fallbackMethod: null,
    tenantConcurrency: 1,
    defaultParams: '{"message":"hello"}',
    remark: '集成运维备注',
    createBy: 'SYSTEM',
    updateBy: 'superadmin',
    ...overrides,
  };
}

function createSampleLog(overrides: Partial<JobLogVO> = {}): JobLogVO {
  return {
    id: '9001',
    jobName: 'demoEchoDynamic',
    traceId: 'trace-log-9001',
    nodeId: 'node-solid-01',
    executionTenantId: '100',
    triggerType: 'MANUAL',
    fireTime: '2026-12-08 09:01:00',
    finishTime: '2026-12-08 09:01:01',
    durationMs: 215,
    status: 'FAILED',
    retryCount: 0,
    resultMsg: null,
    errorMessage: '模拟执行失败',
    createTime: '2026-12-08 09:01:01',
    ...overrides,
  };
}

describe('ext-job-local self-contained module, views, drawers and dialogs (#179)', () => {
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
    const dictMap = createDictMap();
    DictManager.setProvider(async code => dictMap[code] ?? []);
    DictManager.setBatchProvider(async codes =>
      Object.fromEntries(codes.map(code => [code, dictMap[code] ?? []])),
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

  it('registers module descriptor, resolves dynamic view without core static imports, and meets 1440px column width budget', async () => {
    expect(extJobLocalDescriptor.id).toBe('job-local');

    const loader = resolveDynamicViewComponent('ext/job-local/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtJobLocal');

    const registry = solidSlotRegistry;
    expect(registry.resolveSlots('header-right', {
      enabledExtensions: ['job-local'],
      loginExtensionMetadata: {},
      enabledGrantTypes: ['password'],
      tenantEnabled: false,
      roles: [],
      permissions: [],
      hasExtension: id => id === 'job-local',
      hasRole: () => false,
      hasPermission: () => false,
    })).toEqual([]);

    const source = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'src/modules/ext-job-local/views/index.vue'),
      'utf8',
    );
    expect(source).not.toMatch(/\bas\s+any\b|@ts-expect-error|:visible=/);
    expect(source).toContain('ext:table:ext-job-local');

    const tableMatch = source.match(/<AtengTable\b[\s\S]*?<\/AtengTable>/);
    expect(tableMatch).not.toBeNull();
    const hiddenSet = new Set(['id', 'tenantMode', 'createTime']);
    const colRegex = /<el-table-column\b([^>]*)>/g;
    let visibleWidthSum = 0;
    let actionColWidth = 0;
    let match: RegExpExecArray | null;
    while ((match = colRegex.exec(tableMatch?.[0] ?? '')) !== null) {
      const attrs = match[1] ?? '';
      const prop = attrs.match(/\bprop="([^"]+)"/)?.[1];
      const key = prop ?? attrs.match(/\blabel="([^"]+)"/)?.[1] ?? attrs.match(/\btype="([^"]+)"/)?.[1] ?? '';
      const width = Number(
        attrs.match(/(?:^|\s)width="(\d+)"/)?.[1] ?? attrs.match(/\bmin-width="(\d+)"/)?.[1] ?? 0,
      );
      if (key === '操作') {
        actionColWidth = width;
      }
      if (!hiddenSet.has(key)) {
        visibleWidthSum += width;
      }
    }
    expect(visibleWidthSum).toBeLessThanOrEqual(1146);
    expect(actionColWidth).toBeGreaterThanOrEqual(184);
    expect(source).toMatch(/:deep\(\.el-button\s*\+\s*\.el-button\)\s*\{\s*margin-left:\s*0;?\s*\}/);
    expect(source).not.toContain('!important');

    // Pure helpers sanity checks
    expect(validateJsonObjectString('')).toEqual({ valid: true });
    expect(validateJsonObjectString('{"k":1}')).toEqual({ valid: true });
    expect(validateJsonObjectString('[]').valid).toBe(false);
    expect(formatDurationMs(1250)).toBe('1.25 s');
    expect(formatTriggerRule(createSampleJob({ triggerType: 'FIXED_RATE', fixedRateMs: 60000 }))).toBe(
      '固定频率 · 每 1 分钟',
    );
    expect(formatTriggerRule(createSampleJob({ triggerType: 'MANUAL' }))).toBe('仅手动触发');
    expect(resolveJobLogStatusMeta('PARTIAL_SUCCESS').label).toBe('部分成功');
    expect(resolveClusterLockTypeLabel('JDBC')).toBe('JDBC 数据库锁');
    expect(splitDurationToUnit(300_000)).toEqual({ value: 5, unit: 'm' });
    expect(combineDurationFromUnit(2, 'h')).toBe(7_200_000);
    expect(
      canDeleteJob({ jobSource: 'STATIC', runtimeState: 'REGISTERED' }),
    ).toBe(false);
    expect(
      canDeleteJob({ jobSource: 'STATIC', runtimeState: 'UNREGISTERED' }),
    ).toBe(true);
    expect(canToggleJobStatus({ runtimeState: 'MISSING_HANDLER' })).toBe(false);
    expect(canToggleJobStatus({ runtimeState: 'REGISTERED', triggerType: 'MANUAL' })).toBe(false);
  });

  it('renders cluster bar warning, enforces static delete lock & permissions, and rolls back status switch on failure', async () => {
    const jobs: JobInfoVO[] = [
      createSampleJob({
        id: '1001',
        jobName: 'extJobLocalLogCleanupJob',
        jobSource: 'STATIC',
        handlerCode: null,
        handlerDisplayName: null,
        runtimeState: 'REGISTERED',
        status: 'RUNNING',
      }),
      createSampleJob({
        id: '1002',
        jobName: 'brokenDynamicJob',
        jobSource: 'DYNAMIC',
        runtimeState: 'MISSING_HANDLER',
        status: 'PAUSED',
      }),
      createSampleJob({
        id: '1003',
        jobName: 'manualOnlyJob',
        jobSource: 'DYNAMIC',
        triggerType: 'MANUAL',
        cronExpression: null,
        runtimeState: 'REGISTERED',
        status: 'RUNNING',
        zone: 'UTC',
        effectiveZone: 'UTC',
      }),
    ];

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/job-local/cluster-status') {
        return createSampleClusterStatus({ asyncLogDroppedCount: 7 });
      }
      if (url === '/admin/ext/job-local/page') {
        return createPageResult(jobs, jobs.length);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockRejectedValue(new Error('切换运行状态失败'));
    const errorToastSpy = vi.spyOn(ElMessage, 'error').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtJobLocalRouter();
    await router.push('/ext/job-local');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtJobLocalView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    // 状态条渲染与队列溢出警告
    const clusterBar = wrapper.find('[data-testid="job-local-cluster-bar"]');
    expect(clusterBar.exists()).toBe(true);
    expect(clusterBar.text()).toContain('node-solid-01');
    expect(clusterBar.text()).toContain('虚拟线程');
    expect(clusterBar.text()).toContain('Asia/Shanghai');
    expect(clusterBar.text()).toContain('12 / 2048');
    expect(wrapper.find('[data-testid="job-local-cluster-dropped-warning"]').text()).toContain('7');
    expect(wrapper.find('[data-testid="job-local-manual-status-manualOnlyJob"]').text()).toBe('仅手动');
    expect(wrapper.find('[data-testid="job-local-status-switch-manualOnlyJob"]').exists()).toBe(false);

    // 行标记、活跃静态禁用删除、缺失处理器禁用触发/状态开关
    expect(wrapper.find('[data-testid="job-local-row-extJobLocalLogCleanupJob"]').exists()).toBe(true);
    expect(
      wrapper.find('[data-testid="job-local-delete-btn-extJobLocalLogCleanupJob"]').attributes('disabled'),
    ).toBeDefined();
    expect(
      wrapper.find('[data-testid="job-local-trigger-btn-brokenDynamicJob"]').attributes('disabled'),
    ).toBeDefined();
    expect(
      wrapper.find('[data-testid="job-local-delete-btn-brokenDynamicJob"]').attributes('disabled'),
    ).toBeUndefined();

    // 切换第一行运行态失败时精确回滚
    const vm = wrapper.vm as unknown as {
      handleToggleStatus: (row: JobInfoVO, checked: boolean) => Promise<void>;
    };
    await vm.handleToggleStatus(jobs[0]!, false);
    await flushPromises();

    expect(putSpy).toHaveBeenCalledWith('/admin/ext/job-local/1001/status', { status: 'PAUSED' });
    expect(jobs[0]?.status).toBe('RUNNING');
    expect(errorToastSpy).toHaveBeenCalled();

    // 验证细粒度权限裁剪（仅查询权限时隐藏新增、触发、编辑、删除按钮，保留日志与查询）
    wrapper.unmount();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['ext_operator'],
        permissions: ['ext:job-local:list', 'ext:job-local:log'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const readOnlyWrapper = trackWrapper(
      mount(ExtJobLocalView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(readOnlyWrapper.find('[data-testid="job-local-create-btn"]').exists()).toBe(false);
    expect(readOnlyWrapper.find('[data-testid="job-local-logs-btn"]').exists()).toBe(true);
    expect(
      readOnlyWrapper.find('[data-testid="job-local-trigger-btn-extJobLocalLogCleanupJob"]').exists(),
    ).toBe(false);
    expect(
      readOnlyWrapper.find('[data-testid="job-local-edit-btn-extJobLocalLogCleanupJob"]').exists(),
    ).toBe(false);
    expect(
      readOnlyWrapper.find('[data-testid="job-local-delete-btn-extJobLocalLogCleanupJob"]').exists(),
    ).toBe(false);
  });

  it('handles handler auto-fill, Cron presets & 300ms debounced preview, static locked fields, and dynamic update payload in JobFormDrawer', async () => {
    vi.useFakeTimers();

    const handlers: JobHandlerOptionVO[] = [
      {
        handlerCode: 'solidDemoEchoHandler',
        displayName: '回显示例处理器',
        description: '无副作用回显测试',
        defaultParamsExample: '{"message":"demo","sleepMs":0}',
      },
    ];
    const staticDetail = createSampleJobDetail({
      id: '2001',
      jobName: 'extJobLocalLogCleanupJob',
      jobSource: 'STATIC',
      handlerCode: null,
      triggerType: 'CRON',
      cronExpression: '0 30 3 * * ?',
      defaultParams: null,
    });
    const dynamicDetail = createSampleJobDetail({
      id: '2002',
      jobName: 'dynamicEchoTask',
      jobSource: 'DYNAMIC',
      handlerCode: 'solidDemoEchoHandler',
      zone: 'Asia/Tokyo',
      effectiveZone: 'Asia/Tokyo',
      clusterLockAutoRenew: false,
      effectiveClusterLockAutoRenew: false,
    });

    const previewCalls: Array<{ cron: string; zone?: unknown }> = [];
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (
      url: string,
      config?: { params?: Record<string, unknown> },
    ) => {
      if (url === '/admin/ext/job-local/handlers') {
        return handlers;
      }
      if (url === '/admin/ext/job-local/cron-preview') {
        const cron = String(config?.params?.cron ?? '');
        const zone = config?.params?.zone;
        previewCalls.push({ cron, zone });
        return {
          valid: true,
          zone: typeof zone === 'string' && zone ? zone : 'Asia/Shanghai',
          nextExecutionTimes: [
            '2026-12-08 09:05:00',
            '2026-12-08 09:10:00',
            '2026-12-08 09:15:00',
            '2026-12-08 09:20:00',
            '2026-12-08 09:25:00',
          ],
        } satisfies CronPreviewVO;
      }
      if (url === '/admin/ext/job-local/2001') {
        return staticDetail;
      }
      if (url === '/admin/ext/job-local/2002') {
        return dynamicDetail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue('9901');
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue(undefined);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    // 1. Create mode
    const createWrapper = trackWrapper(
      mount(JobFormDrawer, {
        attachTo: document.body,
        props: { modelValue: false, mode: 'create' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await createWrapper.setProps({ modelValue: true });
    await flushPromises();

    // Advance 300ms debounce for initial cron
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(previewCalls.some(c => c.cron === '0 0/5 * * * ?')).toBe(true);
    expect(createWrapper.find('[data-testid="job-local-cron-preview-list"]').text()).toContain(
      '2026-12-08 09:05:00',
    );

    // Selecting handler auto-fills defaultParams
    const createVm = createWrapper.vm as unknown as {
      form: {
        jobName: string;
        handlerCode: string;
        defaultParams: string;
        cronExpression: string;
        zone: string;
      };
      handleHandlerChange: (code: string) => void;
    };
    createVm.form.jobName = 'newDynamicJob';
    createVm.form.handlerCode = 'solidDemoEchoHandler';
    createVm.handleHandlerChange('solidDemoEchoHandler');
    await nextTick();
    expect(createVm.form.defaultParams).toBe('{"message":"demo","sleepMs":0}');

    // Clicking preset & changing zone passes zone to preview
    createVm.form.zone = 'UTC';
    await createWrapper.find('[data-testid="job-local-cron-preset-每分钟"]').trigger('click');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(previewCalls.at(-1)).toEqual({ cron: '0 * * * * ?', zone: 'UTC' });
    expect(createWrapper.find('[data-testid="job-local-cron-preview-list"]').text()).toContain('UTC');

    // Toggle advanced panel visibility
    const advancedPanel = createWrapper.find('[data-testid="job-local-advanced-panel"]');
    expect(advancedPanel.isVisible()).toBe(false);
    await createWrapper.find('[data-testid="job-local-advanced-toggle"]').trigger('click');
    expect(advancedPanel.isVisible()).toBe(true);

    await createWrapper.find('[data-testid="job-local-form-submit"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/job-local',
      expect.objectContaining({
        jobName: 'newDynamicJob',
        handlerCode: 'solidDemoEchoHandler',
        triggerType: 'CRON',
        cronExpression: '0 * * * * ?',
      }),
    );
    createWrapper.unmount();

    // 2. Edit STATIC mode: shows banner, locks fields, submits minimal allowed payload
    const staticEditWrapper = trackWrapper(
      mount(JobFormDrawer, {
        props: { modelValue: false, mode: 'edit', jobId: '2001' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await staticEditWrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(staticEditWrapper.find('[data-testid="job-local-static-readonly-banner"]').exists()).toBe(
      true,
    );
    expect(staticEditWrapper.find('[data-testid="job-local-handler-select"]').exists()).toBe(false);
    expect(staticEditWrapper.find('[data-testid="job-local-default-params-input"]').exists()).toBe(
      false,
    );

    await staticEditWrapper.find('[data-testid="job-local-form-submit"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith('/admin/ext/job-local/2001', {
      triggerType: 'CRON',
      cronExpression: '0 30 3 * * ?',
      status: 'RUNNING',
      description: '演示动态任务',
      remark: '集成运维备注',
    });
    staticEditWrapper.unmount();

    // 3. Edit DYNAMIC mode: locks jobName input and supports clearing zone & autoRenew back to inherit
    const dynamicEditWrapper = trackWrapper(
      mount(JobFormDrawer, {
        props: { modelValue: false, mode: 'edit', jobId: '2002' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await dynamicEditWrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(getSpy).toHaveBeenCalledWith('/admin/ext/job-local/2002');
    expect(dynamicEditWrapper.find('[data-testid="job-local-name-input"]').attributes('disabled')).toBeDefined();
    expect(dynamicEditWrapper.find('[data-testid="job-local-handler-select"]').exists()).toBe(true);

    const dynamicVm = dynamicEditWrapper.vm as unknown as {
      form: { zone: string; clusterLockAutoRenewChoice: 'INHERIT' | 'ENABLE' | 'DISABLE' };
    };
    expect(dynamicVm.form.zone).toBe('Asia/Tokyo');
    expect(dynamicVm.form.clusterLockAutoRenewChoice).toBe('DISABLE');

    dynamicVm.form.zone = '';
    dynamicVm.form.clusterLockAutoRenewChoice = 'INHERIT';
    await nextTick();
    await dynamicEditWrapper.find('[data-testid="job-local-form-submit"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenLastCalledWith(
      '/admin/ext/job-local/2002',
      expect.objectContaining({
        zone: '',
        clearClusterLockAutoRenew: true,
      }),
    );
  });

  it('displays reserved key warning, toggles PARAM tenant selector, and submits trigger payload in JobTriggerDialog', async () => {
    const tenants: TenantOptionVO[] = [
      { id: '0', tenantCode: '000000', tenantName: '平台默认租户' },
      { id: '100', tenantCode: 'T100', tenantName: '华东租户' },
    ];

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/job-local/3001') {
        return createSampleJobDetail({ id: '3001', tenantMode: 'PARAM' });
      }
      if (url === '/admin/system/tenant/options') {
        return tenants;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      jobId: '3001',
      jobName: 'demoEchoDynamic',
      triggerTime: '2026-12-08 09:05:00',
      accepted: true,
    } satisfies JobTriggerAcceptedVO);
    const notifSpy = vi.spyOn(ElNotification, 'success').mockImplementation(() => ({ close: () => undefined }));

    // 1. IGNORE mode hides tenant selector even when tenantEnabled=true
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile({ tenantEnabled: true }));
    await useAuthStore().fetchUserInfo();

    const ignoreJob = createSampleJob({ id: '3001', jobSource: 'STATIC', tenantMode: 'IGNORE' });
    const ignoreWrapper = trackWrapper(
      mount(JobTriggerDialog, {
        props: { modelValue: false, job: ignoreJob },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await ignoreWrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(ignoreWrapper.find('[data-testid="job-local-trigger-reserved-hint"]').text()).toContain(
      'traceId、userId、tenantId',
    );
    expect(ignoreWrapper.find('[data-testid="job-local-trigger-tenant-select"]').exists()).toBe(
      false,
    );
    ignoreWrapper.unmount();

    // 2. PARAM mode + tenantEnabled=true displays tenant selector and submits targetTenantId
    const paramJob = createSampleJob({ id: '3001', jobSource: 'DYNAMIC', tenantMode: 'PARAM' });
    const paramWrapper = trackWrapper(
      mount(JobTriggerDialog, {
        props: { modelValue: false, job: paramJob },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await paramWrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(paramWrapper.find('[data-testid="job-local-trigger-tenant-select"]').exists()).toBe(true);
    const triggerVm = paramWrapper.vm as unknown as {
      form: { params: string; targetTenantId: string };
    };
    triggerVm.form.targetTenantId = '100';
    triggerVm.form.params = '{"message":"manual-param"}';
    await nextTick();

    await paramWrapper.find('[data-testid="job-local-trigger-submit"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith('/admin/ext/job-local/3001/trigger', {
      params: '{"message":"manual-param"}',
      targetTenantId: '100',
    });
    expect(paramWrapper.emitted('triggered')).toBeTruthy();
    expect(notifSpy).not.toHaveBeenCalled();
  });

  it('loads execution logs, renders XSS-safe plain text detail & copies output, and executes bounded cleanup', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    const logs: JobLogVO[] = [createSampleLog({ id: '9001', jobName: 'demoEchoDynamic' })];
    const detailData: JobLogDetailVO = {
      ...createSampleLog({ id: '9001', jobName: 'demoEchoDynamic' }),
      errorStack: 'java.lang.IllegalStateException: <script>alert(1)</script>',
      logs: ['line-1 <img src=x onerror=alert(1)>', 'line-2 done'],
    };

    const pageParamsCapture: Array<Record<string, unknown> | undefined> = [];
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (
      url: string,
      config?: { params?: Record<string, unknown> },
    ) => {
      if (url === '/admin/ext/job-local/logs/page') {
        pageParamsCapture.push(config?.params);
        return createPageResult(logs, logs.length);
      }
      if (url === '/admin/ext/job-local/logs/9001') {
        return detailData;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      deletedCount: 15,
      batchLimitReached: false,
    } satisfies JobLogCleanResultVO);
    const successToastSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const drawerWrapper = trackWrapper(
      mount(JobLogDrawer, {
        props: { modelValue: false, initialJobName: 'demoEchoDynamic' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await drawerWrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(pageParamsCapture[0]?.jobName).toBe('demoEchoDynamic');
    expect(drawerWrapper.find('[data-testid="job-local-log-scope-banner"]').exists()).toBe(true);
    expect(drawerWrapper.find('[data-testid="job-local-log-query-node-id"]').exists()).toBe(true);
    expect(drawerWrapper.find('[data-testid="job-local-log-query-tenant-id"]').exists()).toBe(true);
    expect(drawerWrapper.find('[data-testid="job-local-log-clean-btn"]').exists()).toBe(true);
    expect(drawerWrapper.find('[data-testid="job-local-log-detail-btn-9001"]').exists()).toBe(true);

    // Clearing job filter switches back to global view
    await drawerWrapper.find('[data-testid="job-local-log-scope-banner"] button').trigger('click');
    await flushPromises();
    expect(pageParamsCapture.at(-1)?.jobName).toBeUndefined();

    // Clean dialog submission
    await drawerWrapper.find('[data-testid="job-local-log-clean-btn"]').trigger('click');
    await flushPromises();
    expect(drawerWrapper.find('[data-testid="job-local-log-clean-days-input"]').exists()).toBe(true);

    const drawerVm = drawerWrapper.vm as unknown as {
      handleBeforeCleanConfirm: () => Promise<boolean>;
    };
    const cleaned = await drawerVm.handleBeforeCleanConfirm();
    expect(cleaned).toBe(true);
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/job-local/logs/clean', {
      retentionDays: 30,
    });
    expect(successToastSpy).toHaveBeenCalledWith(expect.stringContaining('15'));
    drawerWrapper.unmount();

    // Detail dialog plain text XSS escaping & copy action
    const detailWrapper = trackWrapper(
      mount(JobLogDetailDialog, {
        props: { modelValue: false, logId: '9001' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await detailWrapper.setProps({ modelValue: true });
    await flushPromises();

    const logsPre = detailWrapper.find('[data-testid="job-local-log-detail-logs"]');
    const stackPre = detailWrapper.find('[data-testid="job-local-log-detail-stack"]');
    expect(logsPre.text()).toContain('<img src=x onerror=alert(1)>');
    expect(logsPre.element.querySelector('img')).toBeNull();
    expect(stackPre.text()).toContain('<script>alert(1)</script>');
    expect(stackPre.element.querySelector('script')).toBeNull();
    expect(detailWrapper.find('[data-testid="job-local-log-detail-dialog"]').text()).toContain('node-solid-01');
    expect(detailWrapper.find('[data-testid="job-local-log-detail-dialog"]').text()).toContain('100');

    await detailWrapper.find('[data-testid="job-local-log-detail-copy-btn"]').trigger('click');
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('node-solid-01'));
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('line-1'));
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('IllegalStateException'));
  });
});
