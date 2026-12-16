import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import ElementPlus, { ElMessage } from 'element-plus';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import * as logApi from '@/api/system/log';
import type { OperLogVO } from '@/api/system/log';
import { solidSlotRegistry } from '@/extensions/registry';
import type { SolidSlotContext } from '@/extensions/types';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import * as auditDiffApi from '@/modules/ext-audit-diff/api/auditDiff';
import type {
  AuditDiffBizTypeVO,
  AuditDiffDetailVO,
  AuditDiffSummaryVO,
  AuditDiffTraceListVO,
} from '@/modules/ext-audit-diff/api/auditDiff';
import {
  AUDIT_DIFF_PERMS,
  formatAuditDiffChangedCount,
  mapAuditDiffItemsToFieldDiff,
} from '@/modules/ext-audit-diff/auditDiffHelper';
import OperLogAuditDiffPanel from '@/modules/ext-audit-diff/components/OperLogAuditDiffPanel.vue';
import ExtAuditDiffView from '@/modules/ext-audit-diff/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';
import OperLogDetailDrawer from '@/views/system/oper-log/components/OperLogDetailDrawer.vue';
import OperLogView from '@/views/system/oper-log/index.vue';

/**
 * `ext-audit-diff` 扩展模块、第 6 核心壳位 `'oper-log-detail'`、`/ext/audit-diff` 独立页及
 * 与 `/system/oper-log` 双向 Trace 闭环行为契约测试（#250）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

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
    username: 'auditor',
    nickname: '审计员',
    avatar: null,
    roles: ['auditor'],
    permissions: [AUDIT_DIFF_PERMS.LIST, AUDIT_DIFF_PERMS.OPER_LOG_LIST],
    enabledExtensions: ['audit-diff'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-15 10:00:00',
    ...overrides,
  };
}

function createSampleMenus(): RouteMenuVO[] {
  return [
    {
      id: '60000',
      parentId: '2000',
      menuType: 'C',
      title: '数据变更审计',
      name: 'ExtAuditDiff',
      path: '/ext/audit-diff',
      component: 'ext/audit-diff/index',
      sort: 10,
      visible: 0,
      keepAlive: false,
      children: [],
    },
  ];
}

function createDictMap(): Record<string, DictItem[]> {
  return {
    operateType: [
      { label: '新增', value: 1, tagType: 'primary' },
      { label: '修改', value: 2, tagType: 'warning' },
      { label: '删除', value: 3, tagType: 'danger' },
    ],
    logStatus: [
      { label: '成功', value: 0, tagType: 'success' },
      { label: '失败', value: 1, tagType: 'danger' },
    ],
  };
}

function createSlotContext(enabledIds: string[], permissions: string[]): SolidSlotContext {
  const normalizedIds = enabledIds.map(id => id.trim().toLowerCase());
  return {
    enabledExtensions: normalizedIds,
    loginExtensionMetadata: {},
    enabledGrantTypes: ['password'],
    tenantEnabled: true,
    roles: ['auditor'],
    permissions,
    hasExtension: id => normalizedIds.includes(id.trim().toLowerCase()),
    hasRole: role => (Array.isArray(role) ? role.includes('auditor') : role === 'auditor'),
    hasPermission: code =>
      Array.isArray(code) ? code.some(item => permissions.includes(item)) : permissions.includes(code),
  };
}

function createSampleSummary(overrides: Partial<AuditDiffSummaryVO> = {}): AuditDiffSummaryVO {
  return {
    id: '88001',
    traceId: 'trace-diff-88001',
    bizType: 'sys_user',
    bizName: '系统用户',
    bizId: '10001',
    bizLabel: 'zhangmin',
    operateType: 2,
    operatorUserId: '1001',
    operatorUserName: 'auditor',
    originalUserId: '1000',
    runAs: true,
    changedCount: 3,
    totalChangedCount: 3,
    truncated: false,
    changeSummary: '手机号变更，分配角色变更',
    occurredAt: '2026-12-15 11:20:00',
    ...overrides,
  };
}

function createSampleDetail(overrides: Partial<AuditDiffDetailVO> = {}): AuditDiffDetailVO {
  return {
    ...createSampleSummary(),
    items: [
      {
        fieldPath: 'phone',
        fieldName: 'phone',
        fieldLabel: '手机号',
        changeType: 'MODIFIED',
        protectionMode: 'MASKED',
        masked: true,
        truncated: false,
        order: 1,
        oldDisplayValue: '138****1111',
        newDisplayValue: '139****2222',
        oldRawValue: null,
        newRawValue: null,
        addedItems: [],
        removedItems: [],
      },
      {
        fieldPath: 'password',
        fieldName: 'password',
        fieldLabel: '登录口令',
        changeType: 'MODIFIED',
        protectionMode: 'ENCRYPTED',
        masked: true,
        truncated: false,
        order: 2,
        oldDisplayValue: '***[ENCRYPTED_CHANGED]',
        newDisplayValue: '***[ENCRYPTED_CHANGED]',
        oldRawValue: null,
        newRawValue: null,
        addedItems: [],
        removedItems: [],
      },
      {
        fieldPath: 'roleIds',
        fieldName: 'roleIds',
        fieldLabel: '分配角色',
        changeType: 'MODIFIED',
        protectionMode: 'NONE',
        masked: false,
        truncated: false,
        order: 3,
        oldDisplayValue: null,
        newDisplayValue: null,
        oldRawValue: null,
        newRawValue: null,
        addedItems: ['审计管理员'],
        removedItems: ['访客角色'],
      },
    ],
    extra: {},
    ...overrides,
  };
}

function createSampleOperLog(overrides: Partial<OperLogVO> = {}): OperLogVO {
  return {
    id: '9001',
    traceId: 'trace-oper-001',
    userId: '1001',
    userName: 'auditor',
    module: '用户管理',
    operateType: 2,
    description: '修改用户',
    requestMethod: 'PUT',
    requestUrl: '/admin/system/user',
    clientIp: '127.0.0.1',
    operateLocation: '内网',
    browser: 'Chrome 130',
    os: 'Windows 11',
    requestParams: '{"userId":"10001"}',
    responseResult: '{"code":200}',
    status: 0,
    costTime: 25,
    errorMsg: null,
    extraJson: null,
    operateTime: '2026-12-15 11:20:00',
    ...overrides,
  };
}

function createTestRouter(): Router {
  const EmptyView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: EmptyView },
      { path: '/dashboard', name: 'Dashboard', component: EmptyView },
      { path: '/system/oper-log', name: 'SysOperLog', component: OperLogView },
      { path: '/ext/audit-diff', name: 'ExtAuditDiff', component: ExtAuditDiffView },
    ],
  });
}

describe('ext-audit-diff views, U34 FieldDiffTable & oper-log-detail slot (#250)', () => {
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
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('maps AuditDiffItemVO to FieldDiffItem with server protection and registers dynamic view & slot', async () => {
    const viewLoader = resolveDynamicViewComponent('ext/audit-diff/index');
    const viewMod = (await viewLoader()) as { default?: { name?: string } };
    expect(viewMod.default?.name).toBe('ExtAuditDiff');

    expect(
      solidSlotRegistry.resolveSlots('oper-log-detail', createSlotContext([], [AUDIT_DIFF_PERMS.LIST])),
    ).toEqual([]);
    expect(
      solidSlotRegistry.resolveSlots('oper-log-detail', createSlotContext(['audit-diff'], [])),
    ).toEqual([]);
    const activeSlots = solidSlotRegistry.resolveSlots(
      'oper-log-detail',
      createSlotContext(['audit-diff'], [AUDIT_DIFF_PERMS.LIST]),
    );
    expect(activeSlots.map(slot => `${slot.moduleId}:${slot.key}:${slot.order}`)).toEqual([
      'audit-diff:oper-log-audit-diff:10',
    ]);

    const mapped = mapAuditDiffItemsToFieldDiff([
      {
        fieldName: 'username',
        fieldLabel: '账号',
        changeType: 'ADDED',
        protectionMode: 'NONE',
        masked: false,
        truncated: false,
        newDisplayValue: 'alice',
        newRawValue: 'alice',
      },
      {
        fieldName: 'phone',
        fieldLabel: '手机号',
        changeType: 'MODIFIED',
        protectionMode: 'MASKED',
        masked: true,
        truncated: false,
        oldDisplayValue: '138****1111',
        newDisplayValue: '139****2222',
        oldRawValue: 'should-be-stripped',
        newRawValue: 'should-be-stripped',
      },
      {
        fieldName: 'configValue',
        fieldLabel: '系统密钥',
        changeType: 'MODIFIED',
        protectionMode: 'REDACTED',
        masked: true,
        truncated: true,
        oldDisplayValue: '***[PROTECTED]',
        newDisplayValue: '***[PROTECTED]',
      },
      {
        fieldName: 'legacyTag',
        fieldLabel: '旧标签',
        changeType: 'REMOVED',
        protectionMode: 'NONE',
        masked: false,
        truncated: false,
        oldDisplayValue: 'v1',
        removedItems: ['v1'],
      },
    ]);

    expect(mapped[0]).toMatchObject({
      fieldName: 'username',
      fieldLabel: '账号',
      changeType: 'ADDED',
      masked: false,
      newRawValue: 'alice',
    });
    expect(mapped[1]).toMatchObject({
      fieldName: 'phone',
      changeType: 'UPDATED',
      masked: true,
      oldRawValue: undefined,
      newRawValue: undefined,
    });
    expect(mapped[2]).toMatchObject({
      fieldName: 'configValue',
      changeType: 'REDACTED',
      masked: true,
      truncated: true,
    });
    expect(mapped[3]).toMatchObject({
      fieldName: 'legacyTag',
      changeType: 'REMOVED',
      removedItems: ['v1'],
    });
    expect(formatAuditDiffChangedCount(3, 3, false)).toBe('3');
    expect(formatAuditDiffChangedCount(20, 35, true)).toBe('20 / 35');
  });

  it('silently hides oper-log-detail outlet without API calls when audit-diff disabled or lacking permission', async () => {
    const router = createTestRouter();
    await router.push('/system/oper-log');
    await router.isReady();

    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());
    vi.spyOn(logApi, 'getOperLogDetail').mockResolvedValue(createSampleOperLog());
    const byTraceSpy = vi.spyOn(auditDiffApi, 'getAuditDiffByTrace');

    // 场景 A：扩展关闭（enabledExtensions 不包含 audit-diff）
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({ enabledExtensions: [], permissions: [AUDIT_DIFF_PERMS.LIST] }),
    );
    await useAuthStore().fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const drawerDisabled = trackWrapper(
      mount(OperLogDetailDrawer, {
        props: { modelValue: true, logId: '9001' },
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(
      document.body.querySelector('[data-testid="extension-slot-oper-log-detail"]'),
    ).toBeNull();
    expect(byTraceSpy).not.toHaveBeenCalled();
    drawerDisabled.unmount();

    // 场景 B：扩展启用但无 ext:audit-diff:list 权限
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({ enabledExtensions: ['audit-diff'], permissions: ['system:oper-log:list'] }),
    );
    await useAuthStore().fetchUserInfo();

    trackWrapper(
      mount(OperLogDetailDrawer, {
        props: { modelValue: true, logId: '9001' },
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(
      document.body.querySelector('[data-testid="extension-slot-oper-log-detail"]'),
    ).toBeNull();
    expect(byTraceSpy).not.toHaveBeenCalled();
  });

  it('mounts oper-log-detail slot when dual-gated, renders inline default, expands 1st record, and aborts stale trace fetches', async () => {
    const router = createTestRouter();
    await router.push('/system/oper-log');
    await router.isReady();

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleMenus());
    await useAuthStore().fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const traceList: AuditDiffTraceListVO = {
      traceId: 'trace-oper-001',
      totalCount: 25,
      truncated: true,
      records: [
        createSampleDetail({ id: '88001', bizLabel: 'zhangmin' }),
        createSampleDetail({ id: '88002', bizType: 'sys_role', bizName: '角色管理', bizLabel: 'auditor' }),
      ],
    };
    const byTraceSpy = vi
      .spyOn(auditDiffApi, 'getAuditDiffByTrace')
      .mockResolvedValue(traceList);
    vi.spyOn(logApi, 'getOperLogDetail').mockResolvedValue(createSampleOperLog());

    // 先通过 OperLogDetailDrawer 验证第 6 壳位异步装载成功
    const drawerWrapper = trackWrapper(
      mount(OperLogDetailDrawer, {
        props: { modelValue: true, logId: '9001' },
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    await vi.waitFor(() => {
      expect(
        document.body.querySelector('[data-testid="extension-slot-oper-log-detail"]'),
      ).not.toBeNull();
    });
    expect(byTraceSpy).toHaveBeenCalledWith('trace-oper-001', 20, expect.any(AbortSignal));
    drawerWrapper.unmount();

    // 直接挂载 OperLogAuditDiffPanel 验证首条展开/次条折叠、inline 默认、超 20 跳走及空态
    const panelWrapper = trackWrapper(
      mount(OperLogAuditDiffPanel, {
        props: {
          context: createSlotContext(['audit-diff'], [AUDIT_DIFF_PERMS.LIST]),
          traceId: 'trace-oper-001',
          operLogId: '9001',
        },
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    const firstCard = panelWrapper.find('[data-testid="audit-diff-oper-log-item-0"]');
    const secondCard = panelWrapper.find('[data-testid="audit-diff-oper-log-item-1"]');
    expect(firstCard.exists()).toBe(true);
    expect(secondCard.exists()).toBe(true);
    expect(firstCard.find('[data-testid="field-diff-table"]').exists()).toBe(true);
    expect(secondCard.find('[data-testid="field-diff-table"]').exists()).toBe(false);

    const diffTableCmp = firstCard.findComponent({ name: 'AtengFieldDiffTable' });
    expect(diffTableCmp.exists()).toBe(true);
    expect(diffTableCmp.props('layout')).toBe('inline');
    expect(diffTableCmp.props('onlyChanged')).toBe(true);
    expect(diffTableCmp.props('showLayoutToggle')).toBe(true);

    // 点击更多链路跳转 /ext/audit-diff?traceId=...
    const pushSpy = vi.spyOn(router, 'push');
    await panelWrapper.find('[data-testid="audit-diff-oper-log-more-link"]').trigger('click');
    await flushPromises();
    expect(pushSpy).toHaveBeenCalledWith({
      path: '/ext/audit-diff',
      query: { traceId: 'trace-oper-001' },
    });

    // 快速切换 traceId 时前一个请求 AbortSignal 应立即触发中断
    let capturedFirstSignal: AbortSignal | undefined;
    byTraceSpy.mockImplementationOnce(
      (_trace, _limit, signal) =>
        new Promise<AuditDiffTraceListVO>(resolve => {
          capturedFirstSignal = signal;
          signal?.addEventListener('abort', () => {
            resolve({ traceId: 'trace-a', totalCount: 0, truncated: false, records: [] });
          });
        }),
    );
    byTraceSpy.mockResolvedValueOnce({
      traceId: 'trace-b',
      totalCount: 0,
      truncated: false,
      records: [],
    });

    await panelWrapper.setProps({ traceId: 'trace-a' });
    await panelWrapper.setProps({ traceId: 'trace-b' });
    await flushPromises();
    expect(capturedFirstSignal?.aborted).toBe(true);
    expect(panelWrapper.find('[data-testid="audit-diff-oper-log-empty"]').exists()).toBe(true);
  });

  it('renders read-only ExtAuditDiff page with ?traceId= init, split detail drawer, and permission-gated bidirectional jump to OperLogView', async () => {
    const router = createTestRouter();
    await router.push('/ext/audit-diff?traceId=trace-diff-88001');
    await router.isReady();

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const bizTypes: AuditDiffBizTypeVO[] = [{ bizType: 'sys_user', bizName: '系统用户' }];
    vi.spyOn(auditDiffApi, 'getAuditDiffBizTypes').mockResolvedValue(bizTypes);

    const summary = createSampleSummary();
    const detail = createSampleDetail();
    const pageSpy = vi
      .spyOn(auditDiffApi, 'getAuditDiffPage')
      .mockResolvedValue(createPageResult([summary], 1, { current: 1, size: 10, pages: 1 }));
    const detailSpy = vi.spyOn(auditDiffApi, 'getAuditDiffDetail').mockResolvedValue(detail);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const wrapper = trackWrapper(
      mount(ExtAuditDiffView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();

    expect(pageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ traceId: 'trace-diff-88001', current: 1, size: 10 }),
    );
    const diffTable = wrapper.findComponent({ name: 'AtengTable' });
    expect(diffTable.props('storageKey')).toBe('solid:table:ext-audit-diff');
    expect(diffTable.props('defaultHiddenColumns')).toEqual(['id', 'bizId', 'traceId']);

    // 严格只读：禁止出现写操作按钮
    for (const btn of wrapper.findAll('button')) {
      expect(btn.text().trim()).not.toMatch(/新增|编辑|删除|清空|导出/);
    }

    // 打开 880px 详情抽屉
    await wrapper.find('[data-testid="audit-diff-detail-btn-88001"]').trigger('click');
    await flushPromises();
    expect(detailSpy).toHaveBeenCalledWith('88001');

    const drawerWrapper = wrapper.findComponent({ name: 'AtengDrawer' });
    expect(drawerWrapper.props('size')).toBe('880px');

    const drawerBody = document.body.querySelector('[data-testid="audit-diff-detail-drawer"]');
    expect(drawerBody).not.toBeNull();
    expect(drawerBody?.textContent).toContain('代理自 1000');

    const detailDiffTable = wrapper.findComponent({ name: 'AtengFieldDiffTable' });
    expect(detailDiffTable.exists()).toBe(true);
    expect(detailDiffTable.props('layout')).toBe('split');
    expect(detailDiffTable.props('showLayoutToggle')).toBe(true);
    expect(detailDiffTable.props('expandMode')).toBe('dialog');
    expect(drawerBody?.querySelectorAll('.at-field-diff__chip').length).toBeGreaterThanOrEqual(2);
    expect(drawerBody?.querySelector('.at-field-diff__cell.is-protected')).not.toBeNull();

    // 无 system:oper-log:list 权限时隐藏跳转按钮，恢复权限后立即可见
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(
      createProfile({ permissions: [AUDIT_DIFF_PERMS.LIST] }),
    );
    await useAuthStore().fetchUserInfo();
    await flushPromises();
    expect(document.body.querySelector('[data-testid="audit-diff-jump-oper-log"]')).toBeNull();

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValueOnce(createProfile());
    await useAuthStore().fetchUserInfo();
    await flushPromises();

    // 具备 system:oper-log:list 权限时渲染双向跳转按钮并联动到 /system/oper-log?traceId=...
    const operLogPageSpy = vi
      .spyOn(logApi, 'getOperLogPage')
      .mockResolvedValue(createPageResult([createSampleOperLog()], 1, { current: 1, size: 10 }));

    const jumpBtn = document.body.querySelector(
      '[data-testid="audit-diff-jump-oper-log"]',
    ) as HTMLButtonElement | null;
    expect(jumpBtn).not.toBeNull();
    const pushSpy = vi.spyOn(router, 'push');
    jumpBtn?.click();
    await flushPromises();
    expect(pushSpy).toHaveBeenCalledWith({
      path: '/system/oper-log',
      query: { traceId: 'trace-diff-88001' },
    });

    // 验证 OperLogView 挂载时读取初始 ?traceId= 并下发至分页查询
    const operLogWrapper = trackWrapper(
      mount(OperLogView, {
        global: { plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus] },
      }),
    );
    await flushPromises();
    expect(operLogPageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ traceId: 'trace-diff-88001', current: 1, size: 10 }),
    );
    operLogWrapper.unmount();
  });
});
