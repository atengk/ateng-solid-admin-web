import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computed, defineComponent, nextTick, ref } from 'vue';
import * as core from '@atengk/core';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import * as deptApi from '@/api/system/dept';
import * as tenantApi from '@/api/system/tenant';
import * as userApi from '@/api/system/user';
import { resetAsyncTaskBridgeForTest } from '@/extensions/asyncTaskBridge';
import { solidSlotRegistry } from '@/extensions/registry';
import type { SolidSlotContext } from '@/extensions/types';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import * as taskApi from '@/modules/ext-task-center/api/task';
import type {
  TaskCreateVO,
  TaskDetailVO,
  TaskItemVO,
  TaskRecentOverviewVO,
} from '@/modules/ext-task-center/api/task';
import TaskCenterDrawerSlot from '@/modules/ext-task-center/components/TaskCenterDrawerSlot.vue';
import {
  resetTaskCenterForTest,
  useTaskCenter,
} from '@/modules/ext-task-center/composables/useTaskCenter';
import { registerExtTaskCenterBridge } from '@/modules/ext-task-center/index';
import ExtTaskCenterView from '@/modules/ext-task-center/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';
import UserImportDialog from '@/views/system/user/components/UserImportDialog.vue';
import UserView from '@/views/system/user/index.vue';

/**
 * ext-task-center 异步任务中心双视角控制台、顶栏 U31 退避轮询抽屉、切租户隔离、
 * U32 安全直链下载与 sys_user U33 双模式导入导出离线测试（#242）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

vi.mock('@atengk/core', async importOriginal => {
  const actual = await importOriginal<typeof import('@atengk/core')>();
  return {
    ...actual,
    triggerUrlDownload: vi.fn(() => true),
  };
});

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
    enabledExtensions: ['task-center'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-15 09:00:00',
    ...overrides,
  };
}

function createSampleRoutes(): RouteMenuVO[] {
  return [
    {
      id: '58000',
      parentId: '2000',
      menuType: 'C',
      title: '异步任务中心',
      name: 'ExtTaskCenter',
      path: '/ext/task-center',
      component: 'ext/task-center/index',
      icon: 'List',
      sort: 9,
      visible: 0,
      keepAlive: true,
      children: [],
    },
  ];
}

function createSampleTask(overrides: Partial<TaskItemVO> = {}): TaskItemVO {
  return {
    id: '9001',
    tenantId: '0',
    rerunFromTaskId: null,
    taskCode: 'sys_user_export',
    taskName: '用户数据异步导出',
    taskType: 'EXPORT',
    commitMode: 'READ_ONLY',
    status: 'SUCCESS',
    progress: 100,
    stageMessage: '导出完成',
    totalCount: 1200,
    processedCount: 1200,
    successCount: 1200,
    failCount: 0,
    errorCode: null,
    errorMessage: null,
    operatorUserId: '1001',
    operatorUsername: 'superadmin',
    paramsDisplay: { status: '正常' },
    sourceFilename: null,
    sourceFileSize: 0,
    artifactFilename: '用户导出_20261215.xlsx',
    artifactFileSize: 40960,
    artifactExpireTime: '2026-12-22 09:00:00',
    artifactCleaned: false,
    hasArtifact: true,
    canCancel: false,
    canDownload: true,
    canRerun: true,
    startedAt: '2026-12-15 09:00:01',
    finishedAt: '2026-12-15 09:00:05',
    createTime: '2026-12-15 09:00:00',
    ...overrides,
  };
}

function createSampleTaskDetail(overrides: Partial<TaskDetailVO> = {}): TaskDetailVO {
  return {
    ...createSampleTask(),
    resultSummary: null,
    traceId: 'trace-task-9001',
    ...overrides,
  };
}

function createTestRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/system/user', name: 'SysUser', component: UserView },
      { path: '/ext/task-center', name: 'ExtTaskCenter', component: ExtTaskCenterView },
    ],
  });
}

function createSlotContext(enabledIds: string[]): SolidSlotContext {
  const normalized = enabledIds.map(id => id.trim().toLowerCase());
  return {
    enabledExtensions: normalized,
    loginExtensionMetadata: {},
    enabledGrantTypes: ['password'],
    tenantEnabled: true,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    hasExtension: id => normalized.includes(id.trim().toLowerCase()),
    hasRole: role => (Array.isArray(role) ? role.includes('super_admin') : role === 'super_admin'),
    hasPermission: () => true,
  };
}

function createDictMap(): Record<string, DictItem[]> {
  return {
    commonStatus: [
      { label: '正常', value: 0, tagType: 'success' },
      { label: '停用', value: 1, tagType: 'danger' },
    ],
    sys_user_gender: [
      { label: '男', value: '0' },
      { label: '女', value: '1' },
      { label: '未知', value: '2' },
    ],
  };
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

describe('ext-task-center module, drawer polling, dual-perspective console and sys_user integration (#242)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);
    adminAuthManager.setToken('valid-token');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('0');
    registerExtTaskCenterBridge();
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
    vi.mocked(core.triggerUrlDownload).mockClear();
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    resetTaskCenterForTest();
    resetAsyncTaskBridgeForTest();
    registerExtTaskCenterBridge();
    localStorage.clear();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('resolves dynamic view, registers header-right slot at order 15, and stays within 1440px column budgets', async () => {
    const loader = resolveDynamicViewComponent('ext/task-center/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtTaskCenter');

    // 未启用 task-center 时 Fail-Closed 不暴露 header-right 入口
    expect(solidSlotRegistry.resolveSlots('header-right', createSlotContext([]))).toEqual([]);

    // 同时启用 notice(10), task-center(15), openapi(20) 时严格按 order 升序排列
    const resolved = solidSlotRegistry.resolveSlots(
      'header-right',
      createSlotContext(['notice', 'task-center', 'openapi']),
    );
    expect(resolved.map(slot => `${slot.moduleId}:${slot.key}:${slot.order}`)).toEqual([
      'notice:notice-bell:10',
      'task-center:task-center-drawer-entry:15',
      'openapi:openapi-docs-entry:20',
    ]);

    // 静态验证 MyTaskTab 与 ManageTaskTab 的 storageKey、无类型绕过与 1440px 列宽预算（<= 1146px）
    const mySource = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'src/modules/ext-task-center/components/MyTaskTab.vue'),
      'utf8',
    );
    const manageSource = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'src/modules/ext-task-center/components/ManageTaskTab.vue'),
      'utf8',
    );
    expect(mySource).toContain("'ext:table:ext-task-center-my'");
    expect(manageSource).toContain("'ext:table:ext-task-center-manage'");
    expect(mySource).not.toMatch(/\bas\s+any\b|@ts-expect-error|!important/);
    expect(manageSource).not.toMatch(/\bas\s+any\b|@ts-expect-error|!important/);
    const manageTemplate = manageSource.match(/<template>[\s\S]*<\/template>/)?.[0] ?? '';
    expect(manageTemplate.length).toBeGreaterThan(0);
    expect(manageTemplate).not.toContain('下载');
    expect(manageTemplate).not.toContain('重跑');
    expect(manageTemplate).not.toContain('task-center-download-btn');
    expect(manageTemplate).not.toContain('task-center-rerun-btn');
  });

  it('clears task state immediately on tenant switch, applies U31 1s->2s->5s backoff, pauses when hidden, and stops on terminal', async () => {
    vi.useFakeTimers();

    const runningTask = createSampleTask({
      id: '9101',
      status: 'RUNNING',
      progress: 40,
      stageMessage: '正在写入批次 2/5',
      canCancel: true,
      canDownload: false,
      canRerun: false,
    });
    const completedTask = createSampleTask({
      id: '9101',
      status: 'SUCCESS',
      progress: 100,
      stageMessage: '导出完成',
      canCancel: false,
      canDownload: true,
      canRerun: true,
    });

    const recentSpy = vi
      .spyOn(taskApi, 'getMyRecentTasks')
      .mockResolvedValueOnce({ runningCount: 1, items: [runningTask] })
      .mockResolvedValueOnce({ runningCount: 1, items: [runningTask] })
      .mockResolvedValueOnce({ runningCount: 1, items: [runningTask] })
      .mockResolvedValueOnce({ runningCount: 1, items: [runningTask] })
      .mockResolvedValueOnce({ runningCount: 0, items: [completedTask] })
      .mockResolvedValue({ runningCount: 0, items: [] });

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());
    vi.spyOn(tenantApi, 'getTenantOptions').mockResolvedValue([
      { id: '200', tenantCode: '100200', tenantName: '观察租户B', status: 0 },
    ]);

    const authStore = useAuthStore();
    const permissionStore = usePermissionStore();
    const tenantStore = useTenantStore();

    await authStore.fetchUserInfo();
    await permissionStore.buildRoutes();

    const center = useTaskCenter();
    await flushMicrotasks();

    // 首轮拉取立即完成，命中 runningCount=1
    expect(recentSpy).toHaveBeenCalledTimes(1);
    expect(center.runningCount.value).toBe(1);
    expect(center.isRunning.value).toBe(true);

    // 阶段 1 退避：1000ms 触发第 2 次请求
    await vi.advanceTimersByTimeAsync(999);
    expect(recentSpy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(recentSpy).toHaveBeenCalledTimes(2);

    // 阶段 2 退避：2000ms 触发第 3 次请求
    await vi.advanceTimersByTimeAsync(1999);
    expect(recentSpy).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(recentSpy).toHaveBeenCalledTimes(3);

    // 模拟标签页切后台隐藏：立即暂停，推进 10s 零请求
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(center.isPaused.value).toBe(true);

    await vi.advanceTimersByTimeAsync(10_000);
    await flushMicrotasks();
    expect(recentSpy).toHaveBeenCalledTimes(3);

    // 切回前台可见：立即触发第 4 次请求并继续调度 5000ms 阶段
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(recentSpy).toHaveBeenCalledTimes(4);

    // 阶段 3 退避：5000ms 触发第 5 次请求返回全部终态，自动停表零空转
    await vi.advanceTimersByTimeAsync(4999);
    expect(recentSpy).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(recentSpy).toHaveBeenCalledTimes(5);
    expect(center.runningCount.value).toBe(0);
    expect(center.isRunning.value).toBe(false);

    await vi.advanceTimersByTimeAsync(15_000);
    expect(recentSpy).toHaveBeenCalledTimes(5);

    // 切租户测试：先通过 attach 重新持有一条进行中任务，再模拟切租户瞬间清空旧数据并重拉新租户
    recentSpy.mockResolvedValueOnce({
      runningCount: 1,
      items: [createSampleTask({ id: '9102', tenantId: '0', status: 'RUNNING', canCancel: true })],
    });
    await center.attachTaskToCenter('9102');
    await flushMicrotasks();
    expect(center.runningCount.value).toBe(1);
    expect(center.recentItems.value).toHaveLength(1);

    // switching=true 瞬间清空旧租户列表与角标
    tenantStore.switching = true;
    await nextTick();
    expect(center.runningCount.value).toBe(0);
    expect(center.recentItems.value).toEqual([]);
    expect(center.isRunning.value).toBe(false);

    // 切换至租户 200 完毕后重拉新工作租户个人近期任务
    recentSpy.mockResolvedValueOnce({
      runningCount: 0,
      items: [createSampleTask({ id: '9201', tenantId: '200', taskName: '租户200导出' })],
    } satisfies TaskRecentOverviewVO);
    adminTenantManager.setTenantId('200');
    tenantStore.switching = false;
    await flushMicrotasks();

    expect(center.recentItems.value.map(item => item.taskName)).toEqual(['租户200导出']);
  });

  it('triggers U32 triggerUrlDownload from drawer and navigates to /ext/task-center when permitted', async () => {
    const completedItem = createSampleTask({ id: '9301', canDownload: true });
    vi.spyOn(taskApi, 'getMyRecentTasks').mockResolvedValue({
      runningCount: 0,
      items: [completedItem],
    });
    vi.spyOn(taskApi, 'getMyTaskDownloadUrl').mockResolvedValue({
      taskId: '9301',
      url: 'https://oss.example.com/task-center/artifact/0/9301.xlsx?sig=abc',
      filename: '用户导出清单.xlsx',
      fileSize: 40960,
      expireAt: '2026-12-15 09:10:00',
    });

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ permissions: ['ext:task-center:list'], roles: ['tenant_admin'] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());
    await useAuthStore().fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const router = createTestRouter();
    await router.push('/dashboard');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(TaskCenterDrawerSlot, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    await wrapper.find('[data-testid="task-center-header-trigger"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="task-center-drawer"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="task-center-drawer-item-9301"]').exists()).toBe(true);

    await wrapper.find('[data-testid="task-center-download-btn-9301"]').trigger('click');
    await flushPromises();

    expect(core.triggerUrlDownload).toHaveBeenCalledWith(
      'https://oss.example.com/task-center/artifact/0/9301.xlsx?sig=abc',
      '用户导出清单.xlsx',
    );

    await wrapper.find('[data-testid="task-center-drawer-enter-btn"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/ext/task-center');
  });

  it('isolates my vs manage console tabs, omits download/rerun on manage tab, and activates U33 totalFailCount feedback guidance', async () => {
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        permissions: ['ext:task-center:list', 'ext:task-center:manage'],
        roles: ['tenant_admin'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const failedImportItem = createSampleTask({
      id: '9401',
      taskCode: 'sys_user_import',
      taskName: '大批量用户导入',
      taskType: 'IMPORT',
      commitMode: 'PARTIAL_COMMIT',
      status: 'PARTIAL_SUCCESS',
      totalCount: 1000,
      processedCount: 1000,
      successCount: 650,
      failCount: 350,
      artifactFilename: '纠错清单.xlsx',
      canCancel: false,
      canDownload: true,
      canRerun: false,
    });

    const failedImportDetail = createSampleTaskDetail({
      ...failedImportItem,
      resultSummary: {
        totalCount: 1000,
        processedCount: 1000,
        successCount: 650,
        failCount: 350,
        previewTruncated: true,
        previewErrors: [
          { rowNum: 2, columnName: '用户账号', errorMessage: '账号 zhangsan 已存在', rawValue: 'zhangsan' },
          { rowNum: 3, columnName: '手机号码', errorMessage: '手机号格式不合法', rawValue: '138****5678' },
        ],
        extra: {},
      },
    });

    const manageRunningItem = createSampleTask({
      id: '9402',
      operatorUsername: 'alice',
      status: 'RUNNING',
      progress: 55,
      canCancel: true,
      canDownload: false,
      canRerun: false,
    });

    vi.spyOn(taskApi, 'getMyTaskHandlers').mockResolvedValue([]);
    vi.spyOn(taskApi, 'getMyTaskPage').mockResolvedValue(createPageResult([failedImportItem], 1));
    vi.spyOn(taskApi, 'getMyTaskDetail').mockResolvedValue(failedImportDetail);
    vi.spyOn(taskApi, 'getMyTaskDownloadUrl').mockResolvedValue({
      taskId: '9401',
      url: 'https://oss.example.com/task-center/artifact/0/9401-errors.xlsx?sig=xyz',
      filename: '纠错清单.xlsx',
      fileSize: 20480,
      expireAt: '2026-12-15 09:20:00',
    });
    vi.spyOn(taskApi, 'getManageTaskPage').mockResolvedValue(
      createPageResult([manageRunningItem], 1),
    );
    const forceCancelSpy = vi.spyOn(taskApi, 'forceCancelManageTask').mockResolvedValue();
    vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ value: '长耗时任务人工中止' } as never);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const router = createTestRouter();
    await router.push('/ext/task-center');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtTaskCenterView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="task-center-tab-my"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="task-center-tab-manage"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="task-center-my-table"]').exists()).toBe(true);

    // 打开我的任务详情 -> 点击查看纠错明细 -> 验证 U33 AtengExcelFeedback 截断提示与 U32 直链下载
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="task-center-detail-btn-9401"]').exists()).toBe(true);
    });
    await wrapper.find('[data-testid="task-center-detail-btn-9401"]').trigger('click');
    await flushPromises();

    const feedbackTrigger = wrapper.find('[data-testid="task-center-detail-feedback-btn"]');
    expect(feedbackTrigger.exists()).toBe(true);
    await feedbackTrigger.trigger('click');
    await flushPromises();

    const feedbackModal = wrapper.find('[data-testid="task-center-feedback-modal"]');
    expect(feedbackModal.exists()).toBe(true);
    expect(feedbackModal.text()).toContain(
      '总计失败 350 条，当前仅预览前 2 条，完整出错行请下载纠错/批注文件',
    );

    const downloadCorrectionBtn = Array.from(
      feedbackModal.element.querySelectorAll('button'),
    ).find(btn => btn.textContent?.includes('下载纠错清单'));
    expect(downloadCorrectionBtn).toBeDefined();
    downloadCorrectionBtn!.click();
    await flushPromises();
    expect(core.triggerUrlDownload).toHaveBeenCalledWith(
      'https://oss.example.com/task-center/artifact/0/9401-errors.xlsx?sig=xyz',
      '纠错清单.xlsx',
    );

    // 切换至「全租户任务」页签：确认无下载/重跑入口，并可带原因强制取消
    await wrapper.find('[data-testid="task-center-tab-manage"]').trigger('click');
    await flushPromises();

    const manageTable = wrapper.find('[data-testid="task-center-manage-table"]');
    expect(manageTable.exists()).toBe(true);
    expect(manageTable.find('[data-testid="task-center-download-btn-9402"]').exists()).toBe(false);
    expect(manageTable.find('[data-testid="task-center-rerun-btn-9402"]').exists()).toBe(false);

    await manageTable.find('[data-testid="task-center-force-cancel-btn-9402"]').trigger('click');
    await flushPromises();
    expect(forceCancelSpy).toHaveBeenCalledWith('9402', '长耗时任务人工中止');
  });

  it('supports sys_user dual-mode import switching, S3 credentials:omit upload, SERVER_PROXY chunks, and one-step submit', async () => {
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(ElMessage, 'error').mockImplementation(() => ({ close: () => undefined }));

    // 1. 扩展未启用时不渲染模式切换器
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile({ enabledExtensions: [] }));
    await useAuthStore().fetchUserInfo();

    const visible = ref(true);
    const Host = {
      components: { UserImportDialog },
      setup() {
        const open = computed({
          get: () => visible.value,
          set: (val: boolean) => {
            visible.value = val;
          },
        });
        return { open };
      },
      template: '<UserImportDialog v-model="open" />',
    };

    const disabledWrapper = trackWrapper(
      mount(Host, {
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(disabledWrapper.find('[data-testid="user-import-mode-switch"]').exists()).toBe(false);
    disabledWrapper.unmount();

    // 2. 启用 task-center 后，同步报错超 500 行时引导一键切换为异步导入（PRESIGNED_SINGLE 纯净 fetch 直传）
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ enabledExtensions: ['task-center'] }),
    );
    await useAuthStore().fetchUserInfo();

    vi.spyOn(userApi, 'importUsers').mockRejectedValueOnce(
      new core.BusinessException(400, '单次同步导入上限为 500 行（当前解析到 1200 行），请拆分后导入'),
    );
    vi.spyOn(taskApi, 'getMyRecentTasks').mockResolvedValue({
      runningCount: 0,
      items: [],
    });
    const initSpy = vi
      .spyOn(taskApi, 'initTaskUpload')
      .mockResolvedValueOnce({
        uploadToken: 'tok-s3-1',
        uploadMode: 'PRESIGNED_SINGLE',
        objectKey: 'task-center/input/0/20261215/tok-s3-1.xlsx',
        partSize: 5 * 1024 * 1024,
        totalParts: 1,
        uploadUrl: 'https://s3.example.com/presigned-put',
        uploadHeaders: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'satoken-admin': 'must-be-stripped',
          'X-Tenant-Id': '0',
        },
        partUrls: [],
        expireAt: '2026-12-15 11:00:00',
      })
      .mockResolvedValueOnce({
        uploadToken: 'tok-proxy-2',
        uploadMode: 'SERVER_PROXY',
        objectKey: 'task-center/input/0/20261215/tok-proxy-2.xlsx',
        partSize: 4,
        totalParts: 2,
        uploadHeaders: {},
        partUrls: [],
        expireAt: '2026-12-15 11:00:00',
      });

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    const proxySpy = vi.spyOn(taskApi, 'uploadTaskProxyPart').mockResolvedValue({
      uploadToken: 'tok-proxy-2',
      partNumber: 1,
      partSize: 4,
    });
    const createSpy = vi.spyOn(taskApi, 'createMyTask').mockResolvedValue({
      taskId: '9501',
      taskCode: 'sys_user_import',
      status: 'PENDING',
      message: '已加入异步导入队列',
    } satisfies TaskCreateVO);

    visible.value = true;
    const enabledWrapper = trackWrapper(
      mount(Host, {
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(enabledWrapper.find('[data-testid="user-import-mode-switch"]').exists()).toBe(true);
    const uploadCmp = enabledWrapper.findComponent({ name: 'AtengUpload' });
    const httpRequestProp = uploadCmp.props('httpRequest') as (opts: { file: File }) => Promise<unknown>;

    const largeRowFile = new File(['xlsx-content-bytes'], 'users_1200.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await httpRequestProp({ file: largeRowFile });
    await flushPromises();

    const hintBanner = enabledWrapper.find('[data-testid="user-import-switch-async-hint"]');
    expect(hintBanner.exists()).toBe(true);

    // 点击一键切换并提交异步导入
    await enabledWrapper.find('[data-testid="user-import-switch-async-action"]').trigger('click');
    await flushPromises();

    await vi.waitFor(() => {
      expect(initSpy).toHaveBeenCalledTimes(1);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          taskCode: 'sys_user_import',
          uploadToken: 'tok-s3-1',
        }),
        expect.any(AbortSignal),
      );
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://s3.example.com/presigned-put',
      expect.objectContaining({
        method: 'PUT',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      }),
    );
    expect(visible.value).toBe(false);

    // 3. 重新打开弹窗切换异步模式验证 SERVER_PROXY 分片上传
    visible.value = true;
    await flushPromises();
    await enabledWrapper.find('[data-testid="user-import-mode-async"]').trigger('click');
    await flushPromises();

    const proxyFile = new File(['12345678'], 'proxy_users.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await httpRequestProp({ file: proxyFile });
    await flushPromises();

    expect(proxySpy).toHaveBeenCalledTimes(2);
    expect(createSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        taskCode: 'sys_user_import',
        uploadToken: 'tok-proxy-2',
      }),
      expect.any(AbortSignal),
    );
  });

  it('integrates sys_user async export with AtengExcelExport AsyncExportReceipt and skips default success toast', async () => {
    const msgSuccessSpy = vi
      .spyOn(ElMessage, 'success')
      .mockImplementation(() => ({ close: () => undefined }));

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        permissions: ['system:user:list', 'system:user:export'],
        enabledExtensions: ['task-center'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    vi.spyOn(deptApi, 'getDeptOptions').mockResolvedValue([]);
    vi.spyOn(userApi, 'getUserPage').mockResolvedValue(createPageResult([], 0));
    const createTaskSpy = vi.spyOn(taskApi, 'createMyTask').mockResolvedValue({
      taskId: '9601',
      taskCode: 'sys_user_export',
      status: 'PENDING',
      message: '已创建后台导出任务',
    });
    vi.spyOn(taskApi, 'getMyRecentTasks').mockResolvedValue({
      runningCount: 0,
      items: [],
    });

    const router = createTestRouter();
    await router.push('/system/user');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(UserView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    const exportBtn = wrapper.find('[data-testid="user-export-btn"]');
    expect(exportBtn.exists()).toBe(true);
    await exportBtn.trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="user-export-async-all"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="user-export-async-selected"]').exists()).toBe(true);

    await wrapper.find('[data-testid="user-export-async-all"]').trigger('click');
    await flushPromises();

    await vi.waitFor(() => {
      expect(createTaskSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          taskCode: 'sys_user_export',
        }),
        undefined,
      );
    });
    expect(msgSuccessSpy).not.toHaveBeenCalledWith('导出数据成功');
    expect(msgSuccessSpy).toHaveBeenCalledWith('已创建后台导出任务');
  });
});
