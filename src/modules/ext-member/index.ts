import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * C 端会员中心扩展自研端模块自注册描述符（零核心静态依赖，自动承接菜单 66000）。
 *
 * @author Ateng
 * @since 2026-12-24
 */
const extMemberModuleDescriptor: SolidModuleDescriptor = {
  id: 'member',
  name: '会员中心',
};

export default extMemberModuleDescriptor;
