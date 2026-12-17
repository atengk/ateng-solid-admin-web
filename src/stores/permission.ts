import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { RouteRecordRaw, Router } from 'vue-router';
import { getAuthRoutes, type RouteMenuVO } from '@/api/auth';
import { solidSlotRegistry } from '@/extensions/registry';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import type { SidebarMenuGroup, SidebarMenuItem } from '@/types/router';

const EXTERNAL_URL_PATTERN = /^(https?:)?\/\//i;

function normalizeInternalPath(rawPath?: string | null): string {
  const trimmed = rawPath?.trim() ?? '';
  if (!trimmed) {
    return '/';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function matchesRegisteredRoutePath(registeredPattern: string, targetPath: string): boolean {
  const cleanTarget = targetPath.split(/[?#]/, 1)[0] || '/';
  if (registeredPattern === cleanTarget) {
    return true;
  }
  const patternSegments = registeredPattern.split('/').filter(Boolean);
  const targetSegments = cleanTarget.split('/').filter(Boolean);
  if (patternSegments.length !== targetSegments.length) {
    return false;
  }
  return patternSegments.every((segment, index) => {
    if (segment.startsWith(':')) {
      return Boolean(targetSegments[index]);
    }
    return segment === targetSegments[index];
  });
}

function isExternalMenu(node: RouteMenuVO): boolean {
  return Boolean(node.isExternal) || EXTERNAL_URL_PATTERN.test(node.path.trim());
}

function sortByOrder<T extends { sort?: number | null }>(items: T[]): T[] {
  return [...items].sort((left, right) => (left.sort ?? 0) - (right.sort ?? 0));
}

function collectVisibleItems(nodes: RouteMenuVO[]): SidebarMenuItem[] {
  const items: SidebarMenuItem[] = [];
  for (const node of sortByOrder(nodes)) {
    if (node.visible !== 0) {
      continue;
    }
    if (node.menuType === 'C') {
      items.push({
        id: node.id,
        title: node.title,
        name: node.name,
        path: isExternalMenu(node) ? node.path.trim() : normalizeInternalPath(node.path),
        icon: node.icon,
        sort: node.sort ?? 0,
        platformOnly: Boolean(node.platformOnly),
        keepAlive: Boolean(node.keepAlive),
        isExternal: isExternalMenu(node),
      });
    } else if (node.menuType === 'M' && node.children.length > 0) {
      items.push(...collectVisibleItems(node.children));
    }
  }
  return items;
}

interface DynamicRouteNode {
  menu: RouteMenuVO;
  groupTitle?: string;
}

interface DirectoryRedirectNode {
  id: string;
  path: string;
  redirect: string;
}

function collectRoutableMenus(nodes: RouteMenuVO[], groupTitle?: string): DynamicRouteNode[] {
  const collected: DynamicRouteNode[] = [];
  for (const node of sortByOrder(nodes)) {
    if (node.menuType === 'M') {
      collected.push(...collectRoutableMenus(node.children, node.title));
      continue;
    }
    if (node.menuType === 'C' && !isExternalMenu(node)) {
      collected.push({ menu: node, groupTitle });
    }
  }
  return collected;
}

function collectDirectoryRedirects(nodes: RouteMenuVO[]): DirectoryRedirectNode[] {
  const redirects: DirectoryRedirectNode[] = [];
  for (const node of sortByOrder(nodes)) {
    if (node.menuType !== 'M') {
      continue;
    }
    const descendantNodes = collectRoutableMenus(node.children);
    const dirPath = normalizeInternalPath(node.path);
    if (dirPath !== '/' && descendantNodes.length > 0) {
      const routablePaths = new Set(
        descendantNodes.map(({ menu }) => normalizeInternalPath(menu.path)),
      );
      const declaredRedirect = node.redirect?.trim()
        ? normalizeInternalPath(node.redirect)
        : undefined;
      const firstVisible = descendantNodes.find(({ menu }) => menu.visible === 0);
      const fallbackPath = normalizeInternalPath(
        (firstVisible ?? descendantNodes[0])?.menu.path,
      );
      const targetRedirect =
        declaredRedirect && routablePaths.has(declaredRedirect) ? declaredRedirect : fallbackPath;
      redirects.push({
        id: node.id,
        path: dirPath,
        redirect: targetRedirect,
      });
    }
    if (node.children.length > 0) {
      redirects.push(...collectDirectoryRedirects(node.children));
    }
  }
  return redirects;
}

/**
 * 权限菜单与动态路由 Pinia Setup Store（纯内存状态，禁止写入本地持久存储）。
 *
 * @author Ateng
 * @since 2026-11-25
 */
export const usePermissionStore = defineStore('permission', () => {
  const rawMenus = ref<RouteMenuVO[]>([]);
  const routesLoaded = ref(false);
  const registeredRouteNames = ref<string[]>([]);
  const registeredExtensionRouteNames = ref<string[]>([]);
  const registeredExtensionRoutePaths = ref<string[]>([]);

  const sidebarGroups = computed<SidebarMenuGroup[]>(() => {
    const groups: SidebarMenuGroup[] = [];
    const rootItems: SidebarMenuItem[] = [];

    for (const node of sortByOrder(rawMenus.value)) {
      if (node.visible !== 0) {
        continue;
      }
      if (node.menuType === 'M') {
        const items = collectVisibleItems(node.children);
        if (items.length === 0) {
          continue;
        }
        groups.push({
          id: node.id,
          title: node.title,
          path: normalizeInternalPath(node.path),
          icon: node.icon,
          sort: node.sort ?? 0,
          platformOnly: Boolean(node.platformOnly),
          items,
        });
      } else if (node.menuType === 'C') {
        rootItems.push(...collectVisibleItems([node]));
      }
    }

    if (rootItems.length > 0) {
      groups.unshift({
        id: 'root',
        title: '快捷功能',
        path: '/',
        sort: -1,
        platformOnly: false,
        items: rootItems,
      });
    }

    return groups;
  });

  const accessibleRoutePaths = computed<string[]>(() =>
    collectRoutableMenus(rawMenus.value).map(({ menu }) => normalizeInternalPath(menu.path)),
  );

  const hasAccessibleMenus = computed<boolean>(() => accessibleRoutePaths.value.length > 0);

  const routeMetaByPath = computed<ReadonlyMap<string, { title: string; groupTitle?: string }>>(
    () => {
      const mapping = new Map<string, { title: string; groupTitle?: string }>();
      for (const { menu, groupTitle } of collectRoutableMenus(rawMenus.value)) {
        mapping.set(normalizeInternalPath(menu.path), {
          title: menu.title,
          groupTitle,
        });
      }
      return mapping;
    },
  );

  function removeRoutesByNames(router: Router | undefined, names: readonly string[]): void {
    if (!router) {
      return;
    }
    for (const name of names) {
      if (router.hasRoute(name)) {
        router.removeRoute(name);
      }
    }
  }

  function unregisterDynamicRoutes(router?: Router): void {
    removeRoutesByNames(router, registeredRouteNames.value);
    registeredRouteNames.value = [];
  }

  function unregisterExtensionRoutes(router?: Router): void {
    removeRoutesByNames(router, registeredExtensionRouteNames.value);
    registeredExtensionRouteNames.value = [];
    registeredExtensionRoutePaths.value = [];
  }

  /**
   * 按后端已启用扩展清单同步挂载或卸载扩展受保护静态路由（零菜单账号仅放行显式声明 allowZeroMenuAuth 的极简自管理路由）。
   *
   * @param router Vue Router 实例
   * @param enabledExtensions 后端返回的已启用扩展唯一标识列表
   */
  function syncExtensionProtectedRoutes(
    router?: Router,
    enabledExtensions?: readonly string[],
  ): void {
    unregisterExtensionRoutes(router);
    if (!router) {
      return;
    }

    const parentName = router.hasRoute('RootLayout') ? 'RootLayout' : undefined;
    const candidateRoutes = solidSlotRegistry.getProtectedRoutes(enabledExtensions);
    const routes = hasAccessibleMenus.value
      ? candidateRoutes
      : candidateRoutes.filter(route => route.meta?.allowZeroMenuAuth === true);
    const addedNames: string[] = [];
    const addedPaths: string[] = [];

    for (const route of routes) {
      const routeName = typeof route.name === 'string' ? route.name.trim() : '';
      if (!routeName || router.hasRoute(routeName)) {
        continue;
      }
      const noLayout = route.meta?.noLayout === true;
      if (!noLayout && parentName) {
        router.addRoute(parentName, route);
      } else {
        router.addRoute(route);
      }
      addedNames.push(routeName);
      addedPaths.push(normalizeInternalPath(route.path));
    }

    registeredExtensionRouteNames.value = addedNames;
    registeredExtensionRoutePaths.value = addedPaths;
  }

  /**
   * 从后端拉取动态菜单树、构建侧栏分组并注册动态路由至 Vue Router。
   *
   * @param router Vue Router 实例（单测无路由实例时可省略）
   * @returns 规范化后的嵌套菜单树集合
   */
  async function buildRoutes(router?: Router): Promise<RouteMenuVO[]> {
    const menus = await getAuthRoutes();
    unregisterDynamicRoutes(router);
    unregisterExtensionRoutes(router);

    const routableNodes = collectRoutableMenus(menus);
    const addedNames: string[] = [];

    if (router) {
      const parentName = router.hasRoute('RootLayout') ? 'RootLayout' : undefined;
      const registeredPagePaths = new Set<string>();
      for (const { menu, groupTitle } of routableNodes) {
        const routeName = menu.name?.trim() || `DynamicMenu_${menu.id}`;
        const normalizedPath = normalizeInternalPath(menu.path);
        const routeRecord: RouteRecordRaw = {
          name: routeName,
          path: normalizedPath,
          component: resolveDynamicViewComponent(menu.component),
          meta: {
            title: menu.title,
            icon: menu.icon ?? undefined,
            hidden: menu.visible !== 0,
            requiresAuth: true,
            keepAlive: Boolean(menu.keepAlive),
            isExternal: false,
            platformOnly: Boolean(menu.platformOnly),
            menuId: menu.id,
            groupTitle,
          },
        };
        if (parentName) {
          router.addRoute(parentName, routeRecord);
        } else {
          router.addRoute(routeRecord);
        }
        registeredPagePaths.add(normalizedPath);
        addedNames.push(routeName);
      }

      // 为存在可路由子菜单的目录注册首跳重定向，防止仅持局部权限点击父目录误落 403/404
      for (const dir of collectDirectoryRedirects(menus)) {
        if (registeredPagePaths.has(dir.path)) {
          continue;
        }
        const dirRouteName = `DynamicDir_${dir.id}`;
        if (router.hasRoute(dirRouteName)) {
          continue;
        }
        const dirRecord: RouteRecordRaw = {
          name: dirRouteName,
          path: dir.path,
          redirect: dir.redirect,
          meta: {
            hidden: true,
            requiresAuth: true,
            menuId: dir.id,
          },
        };
        if (parentName) {
          router.addRoute(parentName, dirRecord);
        } else {
          router.addRoute(dirRecord);
        }
        registeredPagePaths.add(dir.path);
        addedNames.push(dirRouteName);
      }
    }

    rawMenus.value = menus;
    registeredRouteNames.value = addedNames;
    routesLoaded.value = true;
    return menus;
  }

  /**
   * 精确卸载所有动态注册路由并重置纯内存菜单状态。
   *
   * @param router Vue Router 实例（可选）
   */
  function resetRoutes(router?: Router): void {
    unregisterDynamicRoutes(router);
    unregisterExtensionRoutes(router);
    rawMenus.value = [];
    routesLoaded.value = false;
  }

  /**
   * 判断指定业务路径是否在当前动态菜单或已授权扩展路由视角内可见（供切租户后路由校准使用）。
   *
   * @param path 目标路由路径
   * @returns 是否属于当前权限表内的有效路径
   */
  function hasMenuPath(path: string): boolean {
    const normalized = normalizeInternalPath(path).split(/[?#]/, 1)[0] || '/';
    return (
      accessibleRoutePaths.value.includes(normalized) ||
      registeredExtensionRoutePaths.value.some(pattern =>
        matchesRegisteredRoutePath(pattern, normalized),
      )
    );
  }

  return {
    rawMenus,
    routesLoaded,
    registeredRouteNames,
    registeredExtensionRouteNames,
    sidebarGroups,
    accessibleRoutePaths,
    hasAccessibleMenus,
    routeMetaByPath,
    buildRoutes,
    syncExtensionProtectedRoutes,
    resetRoutes,
    hasMenuPath,
  };
});
