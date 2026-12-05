import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineComponent } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import { solidSlotRegistry } from '@/extensions/registry';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import * as noticeApi from '@/modules/ext-notice/api/notice';
import type { ExtNoticeVO, NoticeInboxVO } from '@/modules/ext-notice/api/notice';
import NoticeBellSlot from '@/modules/ext-notice/components/NoticeBellSlot.vue';
import NoticeInboxDetailDialog from '@/modules/ext-notice/components/NoticeInboxDetailDialog.vue';
import { resetNoticeCenterForTest } from '@/modules/ext-notice/composables/useNoticeCenter';
import { validateNoticeBizUrl } from '@/modules/ext-notice/noticeHelper';
import ExtNoticeInboxView from '@/modules/ext-notice/views/inbox/index.vue';
import ExtNoticeManageView from '@/modules/ext-notice/views/index.vue';
import { createAppRouter } from '@/router';
import { setupRouterGuards } from '@/router/guards';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-notice 扩展插槽门控、受保护收件箱路由、1440px 列宽预算、防 XSS 纯文本渲染与防外链校验测试（#148）。
 *
 * @author Ateng
 * @since 2026-12-05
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
    enabledExtensions: ['notice'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-05 12:00:00',
    ...overrides,
  };
}

function createSampleRoutes(): RouteMenuVO[] {
  return [
    {
      id: '52000',
      parentId: '2000',
      menuType: 'C',
      title: '通知公告',
      name: 'ExtNotice',
      path: '/ext/notice',
      component: 'ext/notice/index',
      sort: 4,
      visible: 0,
      keepAlive: true,
      children: [],
    },
  ];
}

function createDictMap(): Record<string, DictItem[]> {
  return {
    noticeType: [
      { label: '公告', value: 'ANNOUNCEMENT', tagType: 'primary' },
      { label: '站内信', value: 'MESSAGE', tagType: 'info' },
    ],
    noticeLevel: [
      { label: '普通', value: 'NORMAL', tagType: 'info' },
      { label: '重要', value: 'IMPORTANT', tagType: 'warning' },
      { label: '紧急', value: 'URGENT', tagType: 'danger' },
    ],
    noticeStatus: [
      { label: '草稿', value: 'DRAFT', tagType: 'info' },
      { label: '待发布', value: 'SCHEDULED', tagType: 'warning' },
      { label: '已发布', value: 'PUBLISHED', tagType: 'success' },
      { label: '已撤回', value: 'REVOKED', tagType: 'danger' },
    ],
    noticeTargetType: [
      { label: '全员', value: 'ALL', tagType: 'primary' },
      { label: '指定部门', value: 'DEPT', tagType: 'info' },
      { label: '指定角色', value: 'ROLE', tagType: 'info' },
      { label: '指定人员', value: 'USER', tagType: 'info' },
    ],
  };
}

function createTestRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/system/user', name: 'SysUser', component: StubView },
      { path: '/ext/notice', name: 'ExtNotice', component: ExtNoticeManageView },
      { path: '/ext/notice/inbox', name: 'ExtNoticeInbox', component: ExtNoticeInboxView },
    ],
  });
}

describe('ext-notice slot gating, protected routes, XSS-safe rendering and 1440px table budget (#148)', () => {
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
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    resetNoticeCenterForTest();
    localStorage.clear();
    setupDictManager();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('resolves dynamic views and enforces header-right slot & /ext/notice/inbox zero-menu Fail-Closed gating', async () => {
    const manageLoader = resolveDynamicViewComponent('ext/notice/index');
    const inboxLoader = resolveDynamicViewComponent('ext/notice/inbox/index');
    expect(((await manageLoader()) as { default?: { name?: string } }).default?.name).toBe(
      'ExtNotice',
    );
    expect(((await inboxLoader()) as { default?: { name?: string } }).default?.name).toBe(
      'ExtNoticeInbox',
    );

    const enabledProtected = solidSlotRegistry.getProtectedRoutes(['notice']);
    expect(enabledProtected.map(route => route.path)).toContain('/ext/notice/inbox');
    expect(solidSlotRegistry.getProtectedRoutes([])).toEqual([]);

    // 零菜单账号即使 enabledExtensions 含 notice 也不允许挂载 /ext/notice/inbox 并导向 /403
    const guardRouter = createAppRouter(createMemoryHistory());
    setupRouterGuards(guardRouter, pinia);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ roles: ['empty_role'], permissions: [], enabledExtensions: ['notice'] }),
    );
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);

    await guardRouter.push('/ext/notice/inbox');
    await guardRouter.isReady();
    expect(guardRouter.currentRoute.value.path).toBe('/403');
    expect(usePermissionStore().registeredExtensionRouteNames).toEqual([]);
    expect(usePermissionStore().hasMenuPath('/ext/notice/inbox')).toBe(false);
  });

  it('validates bizUrl strictly against external protocols, double slashes, traversal and queries', () => {
    expect(validateNoticeBizUrl('')).toEqual({ valid: true, normalized: null });
    expect(validateNoticeBizUrl('/system/user')).toEqual({
      valid: true,
      normalized: '/system/user',
    });
    expect(validateNoticeBizUrl('https://evil.com').valid).toBe(false);
    expect(validateNoticeBizUrl('//evil.com').valid).toBe(false);
    expect(validateNoticeBizUrl('/../secret').valid).toBe(false);
    expect(validateNoticeBizUrl('/system/user?id=1').valid).toBe(false);
    expect(validateNoticeBizUrl('/system/user#hash').valid).toBe(false);
  });

  it('renders plain text with white-space: pre-wrap (zero v-html) and navigates safe bizUrl', async () => {
    const router = createTestRouter();
    await router.push('/ext/notice/inbox');
    await router.isReady();

    vi.spyOn(noticeApi, 'getNoticeInboxDetail').mockResolvedValue({
      id: '88',
      noticeType: 'MESSAGE',
      level: 'IMPORTANT',
      title: '审批待办',
      content: '<script>alert(1)</script>\n第一行\n第二行',
      targetType: 'USER',
      bizUrl: '/system/user',
      publishTime: '2026-12-05 14:00:00',
      isRead: 1,
      readTime: '2026-12-05 14:01:00',
    } satisfies NoticeInboxVO);

    const wrapper = trackWrapper(
      mount(NoticeInboxDetailDialog, {
        props: { modelValue: true, noticeId: '88' },
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: true },
        },
      }),
    );
    await flushPromises();

    const pre = wrapper.find('[data-testid="notice-inbox-detail-content"]');
    expect(pre.exists()).toBe(true);
    expect(pre.classes()).toContain('whitespace-pre-wrap');
    expect(pre.text()).toContain('<script>alert(1)</script>');
    expect(pre.element.querySelector('script')).toBeNull();

    await wrapper.find('[data-testid="notice-inbox-detail-biz-btn"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/system/user');
  });

  it('supports bell drawer recent-8, mark-all-read, inbox hide without faking read, and management 1440px column budget', async () => {
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createSampleRoutes());
    vi.spyOn(noticeApi, 'getNoticeUnreadCount').mockResolvedValue(2);
    vi.spyOn(noticeApi, 'getRecentNoticeInbox').mockResolvedValue([
      {
        id: '11',
        noticeType: 'ANNOUNCEMENT',
        level: 'URGENT',
        title: '紧急安全公告',
        targetType: 'ALL',
        isRead: 0,
        publishTime: '2026-12-05 12:30:00',
      },
    ]);
    const markAllSpy = vi.spyOn(noticeApi, 'markAllNoticesRead').mockResolvedValue();
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    await useAuthStore().fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const router = createTestRouter();
    await router.push('/dashboard');
    await router.isReady();

    const bellWrapper = trackWrapper(
      mount(NoticeBellSlot, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: true },
        },
      }),
    );
    await flushPromises();

    await bellWrapper.find('[data-testid="notice-bell-trigger"]').trigger('click');
    await flushPromises();
    expect(bellWrapper.text()).toContain('紧急安全公告');

    await bellWrapper.find('[data-testid="notice-bell-read-all-btn"]').trigger('click');
    await flushPromises();
    expect(markAllSpy).toHaveBeenCalledTimes(1);

    // 个人收件箱隐藏通知
    const hideSpy = vi.spyOn(noticeApi, 'hideInboxNotice').mockResolvedValue();
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never);
    vi.spyOn(noticeApi, 'getNoticeInboxPage').mockResolvedValue(
      createPageResult(
        [
          {
            id: '12',
            noticeType: 'MESSAGE',
            level: 'NORMAL',
            title: '站内待办提醒',
            targetType: 'USER',
            isRead: 0,
            publishTime: '2026-12-05 13:00:00',
          },
        ],
        1,
      ),
    );

    await router.push('/ext/notice/inbox');
    await router.isReady();
    const inboxWrapper = trackWrapper(
      mount(ExtNoticeInboxView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    await inboxWrapper.find('[data-testid="notice-inbox-hide-btn-12"]').trigger('click');
    await flushPromises();
    expect(hideSpy).toHaveBeenCalledWith('12');

    // 管理列表 1440px 列宽预算、defaultHiddenColumns 与状态机动作校验
    const manageSource = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'src/modules/ext-notice/views/index.vue'),
      'utf8',
    );
    expect(manageSource).toContain("'ext:table:ext-notice'");
    expect(manageSource).toContain(':default-hidden-columns=');
    expect(manageSource).not.toMatch(/\bas\s+any\b|@ts-expect-error|!important/);

    vi.spyOn(noticeApi, 'getExtNoticePage').mockResolvedValue(
      createPageResult<ExtNoticeVO>(
        [
          {
            id: '201',
            tenantId: '0',
            title: '草稿通知',
            content: '正文',
            noticeType: 'ANNOUNCEMENT',
            level: 'NORMAL',
            status: 'DRAFT',
            targetType: 'ALL',
            targetIds: [],
            targetNames: [],
            snapshotRecipientCount: 0,
            readCount: 0,
            createBy: 'superadmin',
            createTime: '2026-12-05 10:00:00',
            updateTime: '2026-12-05 10:00:00',
          },
          {
            id: '202',
            tenantId: '0',
            title: '已发布通知',
            content: '正文',
            noticeType: 'MESSAGE',
            level: 'IMPORTANT',
            status: 'PUBLISHED',
            targetType: 'USER',
            targetIds: ['1001'],
            targetNames: ['超级管理员'],
            snapshotRecipientCount: 1,
            readCount: 1,
            createBy: 'superadmin',
            createTime: '2026-12-05 10:00:00',
            updateTime: '2026-12-05 10:00:00',
          },
        ],
        2,
      ),
    );

    const manageWrapper = trackWrapper(
      mount(ExtNoticeManageView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(manageWrapper.find('[data-testid="ext-notice-edit-btn-201"]').exists()).toBe(true);
    expect(manageWrapper.find('[data-testid="ext-notice-publish-btn-201"]').exists()).toBe(true);
    expect(manageWrapper.find('[data-testid="ext-notice-edit-btn-202"]').exists()).toBe(false);
    expect(manageWrapper.find('[data-testid="ext-notice-revoke-btn-202"]').exists()).toBe(true);
    expect(manageWrapper.find('[data-testid="ext-notice-receipts-btn-202"]').exists()).toBe(true);
  });
});
