import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 多通道消息中心扩展自研端模块自注册描述符（零核心静态依赖，自动承接菜单 57000）。
 *
 * @author Ateng
 * @since 2026-12-13
 */
const extMessageModuleDescriptor: SolidModuleDescriptor = {
  id: 'message',
  name: '消息中心',
};

export default extMessageModuleDescriptor;
