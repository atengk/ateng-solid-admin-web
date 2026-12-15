import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * {@code ext-sso-server} 企业统一身份源（OAuth 2.0 / OIDC 1.0 Core IdP）自研管理端模块自注册描述符（核心零静态依赖）：
 * 注册全屏零菜单认证豁免授权确认页 `/sso/consent` 与个人中心「已授权应用」页签，
 * `61000` 三 Tab 管理台按 `views/index.vue` -> `ext/sso-server/index` 动态菜单公约自动解析。
 *
 * @author Ateng
 * @since 2026-12-15
 */
const extSsoServerModuleDescriptor: SolidModuleDescriptor = {
  id: 'sso-server',
  name: '统一身份源',
  protectedRoutes: [
    {
      path: '/sso/consent',
      name: 'ExtSsoServerConsent',
      component: () => import('./views/consent.vue'),
      meta: {
        title: '应用授权确认',
        hidden: true,
        noLayout: true,
        requiresAuth: true,
        allowZeroMenuAuth: true,
      },
    },
  ],
  slots: [
    {
      target: 'profile-tab',
      key: 'sso-grants',
      label: '已授权应用',
      order: 30,
      allowZeroMenuAuth: true,
      isAvailable: context => context.hasExtension('sso-server'),
      loader: () => import('./components/ProfileSsoGrantsTab.vue'),
    },
  ],
};

export default extSsoServerModuleDescriptor;
