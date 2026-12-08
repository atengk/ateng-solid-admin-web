import type { SolidModuleDescriptor } from '@/extensions/types';
import { SOCIAL_CALLBACK_PATH, parsePublicSocialProviders } from './api';

/**
 * 第三方社交登录、首登实名绑定与个人中心解绑自研端模块自注册描述符（核心零静态依赖）。
 *
 * @author Ateng
 * @since 2026-12-08
 */
const extAuthSocialModuleDescriptor: SolidModuleDescriptor = {
  id: 'auth-social',
  name: '社交登录',
  publicRoutes: [
    {
      path: SOCIAL_CALLBACK_PATH,
      name: 'ExtAuthSocialCallback',
      component: () => import('./views/SocialCallbackView.vue'),
      meta: {
        title: '社交账号授权回调',
        hidden: true,
      },
    },
  ],
  slots: [
    {
      target: 'login-extra',
      key: 'social-login',
      order: 10,
      isAvailable: context =>
        context.hasExtension('auth-social') &&
        parsePublicSocialProviders(context.loginExtensionMetadata['auth-social']).length > 0,
      loader: () => import('./components/SocialLoginExtra.vue'),
    },
    {
      target: 'profile-tab',
      key: 'social',
      label: '社交账号绑定',
      order: 20,
      isAvailable: context => context.hasExtension('auth-social'),
      loader: () => import('./components/SocialProfileTab.vue'),
    },
  ],
};

export default extAuthSocialModuleDescriptor;
