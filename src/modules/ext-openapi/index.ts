import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 开发期接口文档开关（方案 B1）自研端模块自注册描述符（零核心静态依赖）。
 *
 * @author Ateng
 * @since 2026-12-06
 */
const extOpenApiModuleDescriptor: SolidModuleDescriptor = {
  id: 'openapi',
  name: '接口文档',
  protectedRoutes: [
    {
      path: '/ext/openapi',
      name: 'ExtOpenApiDocs',
      component: () => import('./views/index.vue'),
      meta: {
        title: '接口文档',
        hidden: true,
        keepAlive: true,
        requiresAuth: true,
        roles: ['super_admin'],
      },
    },
  ],
  slots: [
    {
      target: 'header-right',
      key: 'openapi-docs-entry',
      label: '接口文档',
      order: 20,
      isAvailable: context => context.hasRole('super_admin'),
      loader: () => import('./components/OpenApiHeaderSlot.vue'),
    },
  ],
};

export default extOpenApiModuleDescriptor;
