import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 企业动态多语言国际化治理自研端模块自注册描述符（零核心静态依赖）：
 * 向第 7 核心壳位 `'login-header-right'` 与登录后主顶栏 `'header-right'`（order: 20）挂载语言切换器，
 * 后台 `64000 多语言管理` 页面由 `viewResolver` 按 `ext/i18n/index` 自动映射发现。
 *
 * @author Ateng
 * @since 2026-12-17
 */
const extI18nModuleDescriptor: SolidModuleDescriptor = {
  id: 'i18n',
  name: '多语言管理',
  slots: [
    {
      target: 'login-header-right',
      key: 'i18n-locale-switcher',
      label: '切换语言',
      order: 10,
      loader: () => import('./components/I18nLocaleSwitcherSlot.vue'),
    },
    {
      target: 'header-right',
      key: 'i18n-locale-switcher',
      label: '切换语言',
      order: 20,
      loader: () => import('./components/I18nLocaleSwitcherSlot.vue'),
    },
  ],
};

export default extI18nModuleDescriptor;
