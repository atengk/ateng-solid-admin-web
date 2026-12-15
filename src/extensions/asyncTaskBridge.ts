/**
 * 异步任务中心扩展无关运行时桥接契约：
 * 核心业务视图（如用户管理导入/导出）仅依赖本抽象接口提交与跟踪异步任务，
 * 运行态由已注册的任务中心模块惰性注入真实实现，未启用或物理裁剪时零编译耦合。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 异步任务入队提交回执（字段与后端 TaskCreateVO 及 AtengExcelExport AsyncExportReceipt 对齐）。
 */
export interface AsyncTaskReceipt {
  /**
   * 新建异步任务台账主键（64 位雪花 ID 字符串）
   */
  taskId: string;
  /**
   * 处理器唯一编码（如 sys_user_export / sys_user_import）
   */
  taskCode: string;
  /**
   * 初始状态（通常为 PENDING）
   */
  status: string;
  /**
   * 服务端提示文案
   */
  message?: string;
}

/**
 * 通过桥接层直接提交非源文件异步任务的请求载荷。
 */
export interface AsyncTaskSubmitPayload {
  /**
   * 处理器唯一编码
   */
  taskCode: string;
  /**
   * 可选任务展示名称
   */
  taskName?: string;
  /**
   * 可选业务筛选或执行参数对象
   */
  params?: Record<string, unknown>;
  /**
   * 可选已消费的上传会话令牌
   */
  uploadToken?: string;
}

/**
 * 异步源文件三模上传与提交组合流程实时进度信息。
 */
export interface AsyncTaskUploadProgress {
  /**
   * 已传输字节数
   */
  loaded: number;
  /**
   * 源文件总字节数
   */
  total: number;
  /**
   * 综合进度百分比（0~100）
   */
  percent: number;
  /**
   * 当前执行阶段
   */
  phase: 'init' | 'uploading' | 'submitting';
}

/**
 * 上传本地源文件并一步提交异步任务的参数配置。
 */
export interface AsyncTaskUploadSubmitOptions {
  /**
   * 处理器唯一编码
   */
  taskCode: string;
  /**
   * 可选任务展示名称
   */
  taskName?: string;
  /**
   * 待上传的本地源文件对象
   */
  file: File;
  /**
   * 可选附加业务参数
   */
  params?: Record<string, unknown>;
  /**
   * 可选取消中断信号
   */
  signal?: AbortSignal;
  /**
   * 进度变更回调
   */
  onProgress?: (progress: AsyncTaskUploadProgress) => void;
}

/**
 * 任务抽屉附着与视图联动可选配置。
 */
export interface AsyncTaskAttachOptions {
  /**
   * 附着后是否自动展开顶栏任务抽屉，默认 false
   */
  openDrawer?: boolean;
}

/**
 * 异步任务中心向核心层注册的运行时能力委托契约。
 */
export interface AsyncTaskBridgeDelegate {
  submitTask: (payload: AsyncTaskSubmitPayload, signal?: AbortSignal) => Promise<AsyncTaskReceipt>;
  uploadAndSubmitTask: (options: AsyncTaskUploadSubmitOptions) => Promise<AsyncTaskReceipt>;
  attachTask: (taskId: string, options?: AsyncTaskAttachOptions) => Promise<void>;
}

let activeBridgeDelegate: AsyncTaskBridgeDelegate | null = null;

/**
 * 注册或替换异步任务中心运行时委托，返回对称注销回调。
 *
 * @param delegate 任务中心模块实现的委托对象
 * @returns 清理当前注册委托的注销函数
 */
export function registerAsyncTaskBridge(delegate: AsyncTaskBridgeDelegate): () => void {
  activeBridgeDelegate = delegate;
  return () => {
    if (activeBridgeDelegate === delegate) {
      activeBridgeDelegate = null;
    }
  };
}

/**
 * 获取当前已注册的异步任务中心委托实例。
 *
 * @returns 已注册委托或 null
 */
export function getAsyncTaskBridge(): AsyncTaskBridgeDelegate | null {
  return activeBridgeDelegate;
}

function requireAsyncTaskBridge(): AsyncTaskBridgeDelegate {
  if (!activeBridgeDelegate) {
    throw new Error('异步任务中心扩展尚未启用或未就绪，请刷新后重试');
  }
  return activeBridgeDelegate;
}

/**
 * 通过桥接委托提交异步任务（如后台异步导出）。
 *
 * @param payload 任务提交参数
 * @param signal  可选取消信号
 * @returns 任务入队回执
 */
export async function submitAsyncTaskViaBridge(
  payload: AsyncTaskSubmitPayload,
  signal?: AbortSignal,
): Promise<AsyncTaskReceipt> {
  return requireAsyncTaskBridge().submitTask(payload, signal);
}

/**
 * 通过桥接委托执行源文件三模上传并一步原子提交异步任务。
 *
 * @param options 文件上传与任务提交配置
 * @returns 任务入队回执
 */
export async function uploadAndSubmitAsyncTaskViaBridge(
  options: AsyncTaskUploadSubmitOptions,
): Promise<AsyncTaskReceipt> {
  return requireAsyncTaskBridge().uploadAndSubmitTask(options);
}

/**
 * 通知顶栏异步任务中心附着跟踪指定任务并刷新角标。
 *
 * @param taskId  异步任务主键
 * @param options 附着展示选项
 */
export async function notifyAsyncTaskAttached(
  taskId: string,
  options?: AsyncTaskAttachOptions,
): Promise<void> {
  const normalizedId = taskId.trim();
  if (!normalizedId || !activeBridgeDelegate) {
    return;
  }
  await activeBridgeDelegate.attachTask(normalizedId, options);
}

/**
 * 仅用于 Vitest 单元测试隔离：清空当前已注册的异步任务桥接委托。
 */
export function resetAsyncTaskBridgeForTest(): void {
  activeBridgeDelegate = null;
}
