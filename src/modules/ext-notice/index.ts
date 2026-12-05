import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 通知公告、站内信与可选 SSE 实时通道自研端模块自注册描述符（零核心静态依赖）。
 *
 * @author Ateng
 * @since 2026-12-05
 */
const extNoticeModuleDescriptor: SolidModuleDescriptor = {
  id: 'notice',
  name: '通知公告',
  protectedRoutes: [
    {
      path: '/ext/notice/inbox',
      name: 'ExtNoticeInbox',
      component: () => import('./views/inbox/index.vue'),
      meta: {
        title: '我的通知',
        hidden: true,
        keepAlive: true,
        requiresAuth: true,
      },
    },
  ],
  slots: [
    {
      target: 'header-right',
      key: 'notice-bell',
      label: '通知铃铛',
      order: 10,
      loader: () => import('./components/NoticeBellSlot.vue'),
    },
  ],
};

export default extNoticeModuleDescriptor;
