import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 跨平台桌面端发版与终端治理扩展自研端模块自注册描述符（零核心静态依赖，自动承接菜单 68000）。
 *
 * @author Ateng
 * @since 2026-12-30
 */
const extDesktopModuleDescriptor: SolidModuleDescriptor = {
  id: 'desktop',
  name: '桌面工作台',
};

export default extDesktopModuleDescriptor;
