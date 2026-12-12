import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 对外开放平台与出站 Webhook 扩展自研端模块自注册描述符（零核心静态依赖）。
 *
 * @author Ateng
 * @since 2026-12-12
 */
const extOpenPlatformModuleDescriptor: SolidModuleDescriptor = {
  id: 'open-platform',
  name: '开放平台',
};

export default extOpenPlatformModuleDescriptor;
