import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 分布式任务调度中心（外接 ateng-job）自研管理端模块自注册描述符（零核心静态依赖）。
 *
 * @author Ateng
 * @since 2027-01-01
 */
const extJobModuleDescriptor: SolidModuleDescriptor = {
  id: 'job',
  name: '任务调度中心',
};

export default extJobModuleDescriptor;
