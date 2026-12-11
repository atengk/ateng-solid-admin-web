import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * {@code ext-auth-mfa} 多因素认证自研管理端模块自注册描述符（核心零静态依赖）：
 * 异步挂载登录挑战（`login-challenge`）与个人中心 MFA 管理（`profile-tab`）双核心壳位，
 * `54000` 管理台台账页面按 `views/index.vue` -> `ext/auth-mfa/index` 动态菜单公约自动解析。
 *
 * @author Ateng
 * @since 2026-12-11
 */
const extAuthMfaModuleDescriptor: SolidModuleDescriptor = {
  id: 'auth-mfa',
  name: '多因素认证',
  slots: [
    {
      target: 'login-challenge',
      key: 'mfa',
      label: '多因素认证',
      order: 10,
      isAvailable: context => context.hasExtension('auth-mfa'),
      loader: () => import('./components/MfaLoginChallenge.vue'),
    },
    {
      target: 'profile-tab',
      key: 'mfa',
      label: '多因素认证',
      order: 25,
      isAvailable: context => context.hasExtension('auth-mfa'),
      loader: () => import('./components/MfaProfileTab.vue'),
    },
  ],
};

export default extAuthMfaModuleDescriptor;
