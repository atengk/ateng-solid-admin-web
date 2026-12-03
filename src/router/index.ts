import { createRouter, createWebHistory, type Router, type RouterHistory } from 'vue-router';
import { solidSlotRegistry } from '@/extensions/registry';
import { staticRoutes } from '@/router/routes';

/**
 * 创建管理端 Vue Router 实例（支持传入 MemoryHistory 用于离线测试隔离）。
 *
 * @param history 可选历史模式实现，默认使用 WebHistory
 * @returns 配置完成的 Router 实例
 * @author Ateng
 * @since 2026-11-25
 */
export function createAppRouter(history?: RouterHistory): Router {
  const publicExtensionRoutes = solidSlotRegistry.getPublicRoutes();
  const notFoundIndex = staticRoutes.findIndex(route => route.name === 'NotFound');
  const routes =
    notFoundIndex >= 0
      ? [
          ...staticRoutes.slice(0, notFoundIndex),
          ...publicExtensionRoutes,
          ...staticRoutes.slice(notFoundIndex),
        ]
      : [...staticRoutes, ...publicExtensionRoutes];

  return createRouter({
    history: history ?? createWebHistory(import.meta.env.BASE_URL),
    routes,
  });
}

export const router = createAppRouter();
export default router;
