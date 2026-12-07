import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 邮箱与短信验证码登录扩展模块自注册描述符（仅挂载登录页 `login-tab` 平级页签壳位）。
 *
 * @author Ateng
 * @since 2026-12-07
 */
const extAuthOtpModuleDescriptor: SolidModuleDescriptor = {
  id: 'auth-otp',
  name: '验证码登录',
  slots: [
    {
      target: 'login-tab',
      key: 'sms',
      label: '短信登录',
      order: 10,
      isAvailable: context => context.enabledGrantTypes.includes('sms'),
      loader: () => import('./components/OtpLoginTab.vue'),
    },
    {
      target: 'login-tab',
      key: 'email',
      label: '邮箱登录',
      order: 20,
      isAvailable: context => context.enabledGrantTypes.includes('email'),
      loader: () => import('./components/OtpLoginTab.vue'),
    },
  ],
};

export default extAuthOtpModuleDescriptor;
