import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 企业官网与多租户 CMS 内容门户扩展自研管理端模块自注册描述符（零核心静态依赖，自动承接菜单 70000）。
 *
 * @author Ateng
 * @since 2026-12-31
 */
const extPortalModuleDescriptor: SolidModuleDescriptor = {
  id: 'portal',
  name: '门户管理',
};

export default extPortalModuleDescriptor;
