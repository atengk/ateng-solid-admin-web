import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 实时数据大屏自研端扩展模块自注册描述符（零核心静态依赖）。
 * 注册全屏脱离主布局的设计器与运行态受保护路由，以及免登录公开投屏路由。
 *
 * @author Ateng
 * @since 2026-12-12
 */
const extScreenModuleDescriptor: SolidModuleDescriptor = {
  id: 'screen',
  name: '实时大屏',
  protectedRoutes: [
    {
      path: '/ext/screen/designer/:id',
      name: 'ExtScreenDesigner',
      component: () => import('./views/designer.vue'),
      meta: {
        title: '大屏编排设计',
        hidden: true,
        noLayout: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ext/screen/view/:id',
      name: 'ExtScreenViewer',
      component: () => import('./views/viewer.vue'),
      meta: {
        title: '大屏运行态',
        hidden: true,
        noLayout: true,
        requiresAuth: true,
      },
    },
  ],
  publicRoutes: [
    {
      path: '/screen/share/:shareToken',
      name: 'ExtScreenPublicShare',
      component: () => import('./views/share.vue'),
      meta: {
        title: '实时数据大屏投屏',
        hidden: true,
        public: true,
      },
    },
  ],
};

export default extScreenModuleDescriptor;
