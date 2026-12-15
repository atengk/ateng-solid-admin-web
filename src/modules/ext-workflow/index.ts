import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 轻量审批工作流自研端扩展模块自注册描述符（零核心静态依赖、零新增核心壳位）。
 * 仅注册全屏脱离主布局的流程表单可视化设计器受保护路由，运行态四页均由后端动态菜单挂载。
 *
 * @author Ateng
 * @since 2026-12-15
 */
const extWorkflowModuleDescriptor: SolidModuleDescriptor = {
  id: 'workflow',
  name: '审批中心',
  protectedRoutes: [
    {
      path: '/ext/workflow/designer/:id',
      name: 'ExtWorkflowDesigner',
      component: () => import('./views/designer.vue'),
      meta: {
        title: '流程编排设计器',
        hidden: true,
        noLayout: true,
        requiresAuth: true,
        extensionId: 'workflow',
      },
    },
  ],
};

export default extWorkflowModuleDescriptor;
