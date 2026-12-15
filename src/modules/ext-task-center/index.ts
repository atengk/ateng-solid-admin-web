import { registerAsyncTaskBridge } from '@/extensions/asyncTaskBridge';
import type { SolidModuleDescriptor } from '@/extensions/types';

/**
 * 异步任务中心与大数据导入导出扩展自研端模块自注册描述符（零核心静态依赖）。
 * 同时向核心扩展无关运行时桥接注册惰性任务提交、源文件三模上传及顶栏抽屉附着委托。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 确保异步任务中心运行时委托已注册至核心扩展无关桥接器（模块加载时自动执行一次，亦可供测试复位后重绑）。
 */
export function registerExtTaskCenterBridge(): void {
  registerAsyncTaskBridge({
    submitTask: async (payload, signal) => {
      const { createMyTask } = await import('./api/task');
      return createMyTask(payload, signal);
    },
    uploadAndSubmitTask: async options => {
      const { uploadAndSubmitTaskFile } = await import('./composables/useTaskUpload');
      return uploadAndSubmitTaskFile(options);
    },
    attachTask: async (taskId, options) => {
      const { attachTaskToCenter } = await import('./composables/useTaskCenter');
      await attachTaskToCenter(taskId, options);
    },
  });
}

registerExtTaskCenterBridge();

const extTaskCenterModuleDescriptor: SolidModuleDescriptor = {
  id: 'task-center',
  name: '异步任务中心',
  slots: [
    {
      target: 'header-right',
      key: 'task-center-drawer-entry',
      label: '异步任务中心',
      order: 15,
      loader: () => import('./components/TaskCenterDrawerSlot.vue'),
    },
  ],
};

export default extTaskCenterModuleDescriptor;
