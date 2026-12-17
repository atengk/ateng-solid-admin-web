import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 统一商业支付中心扩展自研端模块自注册描述符（零核心静态依赖，自动承接菜单 65000）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
const extPayModuleDescriptor: SolidModuleDescriptor = {
  id: 'pay',
  name: '支付中心',
};

export default extPayModuleDescriptor;
