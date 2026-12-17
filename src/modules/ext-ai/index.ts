import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * AI 知识库与企业助手扩展自研端模块自注册描述符（零核心静态依赖，自动承接菜单 62000）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
const extAiModuleDescriptor: SolidModuleDescriptor = {
  id: 'ai',
  name: 'AI 中心',
};

export default extAiModuleDescriptor;
