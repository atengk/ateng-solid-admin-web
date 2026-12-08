import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 平台轻量定时任务与执行日志扩展自研端模块自注册描述符（零核心静态依赖）。
 *
 * @author Ateng
 * @since 2026-12-08
 */
const extJobLocalModuleDescriptor: SolidModuleDescriptor = {
  id: 'job-local',
  name: '定时任务',
};

export default extJobLocalModuleDescriptor;
