import { defineComponent } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { type RouteMenuVO } from '@/api/auth';
import * as authApi from '@/api/auth';
import { solidSlotRegistry } from '@/extensions/registry';
import { registerExtraViewModules } from '@/extensions/viewResolver';
import { usePermissionStore } from '@/stores/permission';

/**
 * 权限菜单与动态路由 Store 单元测试（纯内存态、动态视图映射、404 安全降级与精确卸载）。
 *
 * @author Ateng
 * @since 2026-11-25
 */

function buildSampleMenus(): RouteMenuVO[] {
  return [
    {
      id: '2000',
      parentId: '0',
      menuType: 'M',
      title: '基础配置',
      path: '/config',
      sort: 2,
      visible: 0,
      platformOnly: false,
      children: [
        {
          id: '2200',
          parentId: '2000',
          menuType: 'C',
          title: '工作台直达',
          name: 'SysConfigDashboardMock',
          path: '/system/mock-dashboard',
          component: 'dashboard/index',
          icon: 'Operation',
          sort: 1,
          visible: 0,
          keepAlive: true,
          isExternal: false,
          platformOnly: false,
          children: [],
        },
        {
          id: '2201',
          parentId: '2000',
          menuType: 'C',
          title: '隐藏页面',
          name: 'HiddenPage',
          path: '/system/hidden',
          component: 'profile/index',
          sort: 2,
          visible: 1,
          keepAlive: false,
          isExternal: false,
          platformOnly: false,
          children: [],
        },
      ],
    },
    {
      id: '1000',
      parentId: '0',
      menuType: 'M',
      title: '组织权限',
      path: '/system',
      sort: 1,
      visible: 0,
      platformOnly: false,
      children: [
        {
          id: '1100',
          parentId: '1000',
          menuType: 'C',
          title: '未落地页面',
          name: 'SysMissingView',
          path: '/system/missing',
          component: 'system/missing/index',
          icon: 'User',
          sort: 1,
          visible: 0,
          keepAlive: false,
          isExternal: false,
          platformOnly: false,
          children: [
            {
              id: '1101',
              parentId: '1100',
              menuType: 'F',
              title: '查询按钮',
              path: '',
              sort: 1,
              visible: 0,
              children: [],
            },
          ],
        },
      ],
    },
    {
      id: '3000',
      parentId: '0',
      menuType: 'M',
      title: '空目录',
      path: '/empty',
      sort: 3,
      visible: 0,
      children: [],
    },
  ];
}

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/login',
        name: 'Login',
        component: { template: '<div>login</div>' },
      },
      {
        path: '/',
        name: 'RootLayout',
        component: { template: '<router-view />' },
        children: [
          {
            path: '/dashboard',
            name: 'Dashboard',
            component: { template: '<div>dashboard</div>' },
          },
        ],
      },
    ],
  });
}

describe('usePermissionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('builds sorted sidebarGroups and safely falls back to 404 when dynamic component is missing', async () => {
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(buildSampleMenus());
    const store = usePermissionStore();
    const router = createTestRouter();

    await store.buildRoutes(router);

    expect(store.routesLoaded).toBe(true);
    expect(store.sidebarGroups.map(group => group.title)).toEqual(['组织权限', '基础配置']);
    expect(store.sidebarGroups[1]?.items.map(item => item.title)).toEqual(['工作台直达']);
    expect(store.registeredRouteNames).toEqual(
      expect.arrayContaining(['SysConfigDashboardMock', 'SysMissingView']),
    );
    expect(router.hasRoute('SysConfigDashboardMock')).toBe(true);
    expect(router.hasRoute('SysMissingView')).toBe(true);

    // 未知组件路径安全降级至 404 视图，不抛异常也不产生白屏 undefined
    await router.push('/system/missing');
    const matchedRecord = router.currentRoute.value.matched.find(
      record => record.name === 'SysMissingView',
    );
    const resolvedComponent = matchedRecord?.components?.default as
      | { name?: string }
      | (() => Promise<{ default?: { name?: string }; name?: string }>)
      | undefined;
    let componentName: string | undefined;
    if (typeof resolvedComponent === 'function') {
      const resolvedModule = await resolvedComponent();
      componentName = resolvedModule?.default?.name ?? resolvedModule?.name;
    } else {
      componentName = resolvedComponent?.name;
    }
    expect(componentName).toBe('NotFound');

    // 严禁写入浏览器持久存储
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('removes all dynamic routes on resetRoutes while keeping static routes intact', async () => {
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(buildSampleMenus());
    const store = usePermissionStore();
    const router = createTestRouter();

    await store.buildRoutes(router);
    expect(router.hasRoute('SysConfigDashboardMock')).toBe(true);

    store.resetRoutes(router);

    expect(store.routesLoaded).toBe(false);
    expect(store.rawMenus).toEqual([]);
    expect(store.registeredRouteNames).toEqual([]);
    expect(router.hasRoute('SysConfigDashboardMock')).toBe(false);
    expect(router.hasRoute('SysMissingView')).toBe(false);
    expect(router.hasRoute('RootLayout')).toBe(true);
    expect(router.hasRoute('Dashboard')).toBe(true);
    expect(router.hasRoute('Login')).toBe(true);
  });

  it('normalizes ext-<id>/views/**/*.vue to ext/<id>/<page>/index, supports shorthand, falls back to 404, and cleans protected routes', async () => {
    registerExtraViewModules({
      '../modules/ext-demo/views/index.vue': async () => ({
        default: defineComponent({ name: 'ExtDemoIndex', template: '<div>demo-index</div>' }),
      }),
      '../modules/ext-demo/views/item/index.vue': async () => ({
        default: defineComponent({ name: 'ExtDemoItem', template: '<div>demo-item</div>' }),
      }),
      '../modules/ext-job-local/views/task/index.vue': async () => ({
        default: defineComponent({ name: 'ExtJobLocalTask', template: '<div>job-task</div>' }),
      }),
    });

    const extMenus: RouteMenuVO[] = [
      {
        id: '51000',
        parentId: '0',
        menuType: 'M',
        title: '扩展中心',
        path: '/ext',
        sort: 10,
        visible: 0,
        children: [
          {
            id: '51010',
            parentId: '51000',
            menuType: 'C',
            title: '示例主页',
            name: 'ExtDemoHome',
            path: '/ext/demo',
            component: 'ext/demo/index',
            sort: 1,
            visible: 0,
            children: [],
          },
          {
            id: '51020',
            parentId: '51000',
            menuType: 'C',
            title: '示例子页',
            name: 'ExtDemoItemPage',
            path: '/ext/demo/item',
            component: '/ext/demo/item/index.vue',
            sort: 2,
            visible: 0,
            children: [],
          },
          {
            id: '51030',
            parentId: '51000',
            menuType: 'C',
            title: '本地任务',
            name: 'ExtJobLocalTaskPage',
            path: '/ext/job-local/task',
            component: 'ext/job-local/task',
            sort: 3,
            visible: 0,
            children: [],
          },
          {
            id: '51040',
            parentId: '51000',
            menuType: 'C',
            title: '未装配扩展',
            name: 'ExtUninstalledPage',
            path: '/ext/uninstalled',
            component: 'ext/uninstalled/index',
            sort: 4,
            visible: 0,
            children: [],
          },
        ],
      },
    ];

    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(extMenus);
    solidSlotRegistry.registerModule({
      id: 'demo',
      protectedRoutes: [
        {
          path: '/ext/demo/inbox',
          name: 'ExtDemoInbox',
          component: defineComponent({ name: 'ExtDemoInbox', template: '<div>inbox</div>' }),
        },
      ],
    });

    const store = usePermissionStore();
    const router = createTestRouter();
    await store.buildRoutes(router);
    store.syncExtensionProtectedRoutes(router, ['demo']);

    const resolveRouteComponentName = async (targetPath: string, routeName: string) => {
      await router.push(targetPath);
      const matched = router.currentRoute.value.matched.find(item => item.name === routeName);
      const comp = matched?.components?.default as
        | { name?: string }
        | (() => Promise<{ default?: { name?: string }; name?: string }>)
        | undefined;
      if (typeof comp === 'function') {
        const mod = await comp();
        return mod?.default?.name ?? mod?.name;
      }
      return comp?.name;
    };

    expect(await resolveRouteComponentName('/ext/demo', 'ExtDemoHome')).toBe('ExtDemoIndex');
    expect(await resolveRouteComponentName('/ext/demo/item', 'ExtDemoItemPage')).toBe('ExtDemoItem');
    expect(await resolveRouteComponentName('/ext/job-local/task', 'ExtJobLocalTaskPage')).toBe(
      'ExtJobLocalTask',
    );
    expect(await resolveRouteComponentName('/ext/uninstalled', 'ExtUninstalledPage')).toBe(
      'NotFound',
    );
    expect(router.hasRoute('ExtDemoInbox')).toBe(true);
    expect(store.hasMenuPath('/ext/demo/inbox')).toBe(true);

    // 动态菜单重建归零后同步清理已挂载的扩展受保护路由，防止 hasMenuPath 残留
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce([]);
    await store.buildRoutes(router);
    store.syncExtensionProtectedRoutes(router, ['demo']);
    expect(router.hasRoute('ExtDemoInbox')).toBe(false);
    expect(store.hasMenuPath('/ext/demo/inbox')).toBe(false);

    store.resetRoutes(router);
    expect(router.hasRoute('ExtDemoHome')).toBe(false);
    expect(router.hasRoute('ExtDemoInbox')).toBe(false);
    expect(store.hasMenuPath('/ext/demo/inbox')).toBe(false);
  });

  it('mounts meta.noLayout extension protectedRoutes at top level and matches parameterized hasMenuPath', async () => {
    const extMenus: RouteMenuVO[] = [
      {
        id: '56000',
        parentId: '0',
        menuType: 'C',
        title: '大屏管理',
        name: 'ExtScreen',
        path: '/ext/screen',
        component: 'ext/screen/index',
        sort: 1,
        visible: 0,
        children: [],
      },
    ];

    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(extMenus);
    solidSlotRegistry.registerModule({
      id: 'screen-nolayout-test',
      protectedRoutes: [
        {
          path: '/ext/screen/view/:id',
          name: 'ExtScreenViewerTest',
          component: defineComponent({ name: 'ExtScreenViewerTest', template: '<div>viewer</div>' }),
          meta: { hidden: true, noLayout: true, requiresAuth: true },
        },
        {
          path: '/ext/screen/embedded',
          name: 'ExtScreenEmbeddedTest',
          component: defineComponent({ name: 'ExtScreenEmbeddedTest', template: '<div>embedded</div>' }),
        },
      ],
    });

    const store = usePermissionStore();
    const router = createTestRouter();
    await store.buildRoutes(router);
    store.syncExtensionProtectedRoutes(router, ['screen-nolayout-test']);

    const noLayoutResolved = router.resolve('/ext/screen/view/9001');
    expect(noLayoutResolved.matched.map(record => record.name)).toEqual(['ExtScreenViewerTest']);
    expect(noLayoutResolved.meta.noLayout).toBe(true);

    const embeddedResolved = router.resolve('/ext/screen/embedded');
    expect(embeddedResolved.matched.map(record => record.name)).toEqual([
      'RootLayout',
      'ExtScreenEmbeddedTest',
    ]);

    expect(store.hasMenuPath('/ext/screen/view/9001')).toBe(true);
    expect(store.hasMenuPath('/ext/screen/view/9001?mode=draft')).toBe(true);
    expect(store.hasMenuPath('/ext/screen/embedded')).toBe(true);

    store.syncExtensionProtectedRoutes(router, []);
    expect(router.hasRoute('ExtScreenViewerTest')).toBe(false);
    expect(router.hasRoute('ExtScreenEmbeddedTest')).toBe(false);
    expect(store.hasMenuPath('/ext/screen/view/9001')).toBe(false);

    store.resetRoutes(router);
  });

  it('mounts only allowZeroMenuAuth extension protectedRoutes when user has zero menus (#258)', async () => {
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);
    solidSlotRegistry.registerModule({
      id: 'sso-zero-test',
      protectedRoutes: [
        {
          path: '/sso/consent-zero-test',
          name: 'ExtSsoConsentZeroTest',
          component: defineComponent({ name: 'ExtSsoConsentZeroTest', template: '<div>consent</div>' }),
          meta: { hidden: true, noLayout: true, requiresAuth: true, allowZeroMenuAuth: true },
        },
        {
          path: '/ext/sso/admin-only-test',
          name: 'ExtSsoAdminOnlyTest',
          component: defineComponent({ name: 'ExtSsoAdminOnlyTest', template: '<div>admin</div>' }),
        },
      ],
    });

    const store = usePermissionStore();
    const router = createTestRouter();
    await store.buildRoutes(router);
    store.syncExtensionProtectedRoutes(router, ['sso-zero-test']);

    expect(store.hasAccessibleMenus).toBe(false);
    expect(router.hasRoute('ExtSsoConsentZeroTest')).toBe(true);
    expect(router.hasRoute('ExtSsoAdminOnlyTest')).toBe(false);
    expect(store.hasMenuPath('/sso/consent-zero-test')).toBe(true);
    expect(store.hasMenuPath('/ext/sso/admin-only-test')).toBe(false);

    store.resetRoutes(router);
    expect(router.hasRoute('ExtSsoConsentZeroTest')).toBe(false);
    expect(store.hasMenuPath('/sso/consent-zero-test')).toBe(false);
  });

  it('converges parent directory redirect to first visible authorized child menu to prevent 403 (#266)', async () => {
    const startOnlyMenus: RouteMenuVO[] = [
      {
        id: '59000',
        parentId: '0',
        menuType: 'M',
        title: '审批中心',
        path: '/ext/workflow',
        redirect: '/ext/workflow/workbench',
        sort: 5,
        visible: 0,
        children: [
          {
            id: '59100',
            parentId: '59000',
            menuType: 'C',
            title: '发起申请',
            name: 'ExtWorkflowStartTest',
            path: '/ext/workflow/start',
            component: 'ext/workflow/start/index',
            sort: 1,
            visible: 0,
            children: [],
          },
        ],
      },
    ];

    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce(startOnlyMenus);
    const store = usePermissionStore();
    const router = createTestRouter();

    await store.buildRoutes(router);
    expect(router.hasRoute('DynamicDir_59000')).toBe(true);
    await router.push('/ext/workflow');
    expect(router.currentRoute.value.path).toBe('/ext/workflow/start');

    const withWorkbenchMenus: RouteMenuVO[] = [
      {
        ...startOnlyMenus[0]!,
        children: [
          ...startOnlyMenus[0]!.children,
          {
            id: '59200',
            parentId: '59000',
            menuType: 'C',
            title: '我的审批',
            name: 'ExtWorkflowWorkbenchTest',
            path: '/ext/workflow/workbench',
            component: 'ext/workflow/workbench/index',
            sort: 2,
            visible: 0,
            children: [],
          },
        ],
      },
    ];

    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValueOnce(withWorkbenchMenus);
    await store.buildRoutes(router);
    await router.push('/ext/workflow');
    expect(router.currentRoute.value.path).toBe('/ext/workflow/workbench');

    store.resetRoutes(router);
    expect(router.hasRoute('DynamicDir_59000')).toBe(false);
  });
});
