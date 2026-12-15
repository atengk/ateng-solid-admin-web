import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 异步任务中心扩展模块 HTTP API 与强类型契约（对齐后端 MyTaskController / MyTaskUploadController / ManageTaskController）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 异步任务业务大类（与后端 AsyncTaskType 对齐）。
 */
export type AsyncTaskType = 'IMPORT' | 'EXPORT' | 'BATCH';

/**
 * 异步任务写入提交模式（与后端 AsyncTaskCommitMode 对齐）。
 */
export type AsyncTaskCommitMode = 'PARTIAL_COMMIT' | 'VALIDATE_ALL_FIRST' | 'READ_ONLY';

/**
 * 异步任务 6 态执行状态（与后端 AsyncTaskStatus 对齐）。
 */
export type AsyncTaskStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'SUCCESS'
  | 'PARTIAL_SUCCESS'
  | 'FAILED'
  | 'CANCELLED';

/**
 * 异步任务导入源文件三模自适应上传传输模式。
 */
export type TaskUploadMode = 'PRESIGNED_SINGLE' | 'PRESIGNED_MULTIPART' | 'SERVER_PROXY';

/**
 * 当前登录用户有权使用的异步任务处理器元数据。
 */
export interface TaskHandlerMetaVO {
  taskCode: string;
  displayName: string;
  taskType: AsyncTaskType;
  commitMode: AsyncTaskCommitMode;
  rerunnable: boolean;
  sourceFileRequired: boolean;
  allowedSourceExtensions: string[];
  maxSourceFileBytes: number;
  maxRows: number;
}

/**
 * 异步任务导入源文件三模上传初始化请求。
 */
export interface TaskUploadInitRequest {
  taskCode: string;
  originalName: string;
  contentType?: string;
  fileSize: number;
}

/**
 * 分片预签名直传调度地址条目。
 */
export interface TaskUploadPartUrlVO {
  partNumber: number;
  uploadUrl: string;
  headers?: Record<string, string>;
}

/**
 * 异步任务导入源文件上传初始化响应。
 */
export interface TaskUploadInitVO {
  uploadToken: string;
  uploadMode: TaskUploadMode;
  objectKey: string;
  partSize: number;
  totalParts: number;
  uploadUrl?: string | null;
  uploadHeaders?: Record<string, string>;
  partUrls?: TaskUploadPartUrlVO[];
  expireAt: string;
}

/**
 * 服务端代理分片上传回执。
 */
export interface TaskUploadPartVO {
  uploadToken: string;
  partNumber: number;
  partSize: number;
}

/**
 * 提交新建异步任务请求参数。
 */
export interface TaskCreateRequest {
  taskCode: string;
  taskName?: string;
  params?: Record<string, unknown>;
  uploadToken?: string;
}

/**
 * 异步任务提交与重跑统一回执视图（与 AsyncExportReceipt 对齐）。
 */
export interface TaskCreateVO {
  taskId: string;
  taskCode: string;
  status: string;
  message: string;
}

/**
 * 异步导入前 200 条截断脱敏纠错预览条目。
 */
export interface AsyncTaskPreviewError {
  rowNum: number;
  columnName?: string | null;
  errorMessage: string;
  rawValue?: string | null;
}

/**
 * 异步任务结构化结果摘要。
 */
export interface AsyncTaskResultSummary {
  totalCount: number;
  processedCount: number;
  successCount: number;
  failCount: number;
  previewTruncated: boolean;
  previewErrors: AsyncTaskPreviewError[];
  extra: Record<string, unknown>;
}

/**
 * 异步任务列表行与抽屉摘要视图对象（永不包含加密原始业务参数 paramsJson）。
 */
export interface TaskItemVO {
  id: string;
  tenantId: string;
  rerunFromTaskId?: string | null;
  taskCode: string;
  taskName: string;
  taskType: AsyncTaskType;
  commitMode: AsyncTaskCommitMode;
  status: AsyncTaskStatus;
  progress: number;
  stageMessage?: string | null;
  totalCount: number;
  processedCount: number;
  successCount: number;
  failCount: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  operatorUserId: string;
  operatorUsername: string;
  paramsDisplay: Record<string, unknown>;
  sourceFilename?: string | null;
  sourceFileSize: number;
  artifactFilename?: string | null;
  artifactFileSize: number;
  artifactExpireTime?: string | null;
  artifactCleaned: boolean;
  hasArtifact: boolean;
  canCancel: boolean;
  canDownload: boolean;
  canRerun: boolean;
  startedAt?: string | null;
  finishedAt?: string | null;
  createTime: string;
}

/**
 * 异步任务详情抽屉视图对象。
 */
export interface TaskDetailVO extends TaskItemVO {
  resultSummary?: AsyncTaskResultSummary | null;
  traceId?: string | null;
}

/**
 * 顶栏任务中心轻量抽屉近期概览视图。
 */
export interface TaskRecentOverviewVO {
  runningCount: number;
  items: TaskItemVO[];
}

/**
 * 产物 5 分钟预签名直链下载响应视图。
 */
export interface TaskDownloadUrlVO {
  taskId: string;
  url: string;
  filename: string;
  fileSize: number;
  expireAt: string;
}

/**
 * 个人任务分页检索查询参数。
 */
export interface MyTaskPageQuery extends PageQuery {
  taskCode?: string;
  taskType?: AsyncTaskType;
  status?: AsyncTaskStatus;
  keyword?: string;
  beginTime?: string;
  endTime?: string;
}

/**
 * 全租户任务治理分页检索查询参数。
 */
export interface ManageTaskPageQuery extends PageQuery {
  taskCode?: string;
  taskType?: AsyncTaskType;
  status?: AsyncTaskStatus;
  operatorUsername?: string;
  beginTime?: string;
  endTime?: string;
}

const DIRECT_FORBIDDEN_HEADER_NAMES = new Set([
  'satoken-admin',
  'authorization',
  'x-tenant-id',
  'content-length',
  'host',
  'connection',
]);

function normalizeTaskItem(item: TaskItemVO, forceManageReadonly = false): TaskItemVO {
  return {
    ...item,
    progress: Number.isFinite(Number(item.progress)) ? Number(item.progress) : 0,
    totalCount: Number(item.totalCount ?? 0),
    processedCount: Number(item.processedCount ?? 0),
    successCount: Number(item.successCount ?? 0),
    failCount: Number(item.failCount ?? 0),
    sourceFileSize: Number(item.sourceFileSize ?? 0),
    artifactFileSize: Number(item.artifactFileSize ?? 0),
    artifactCleaned: Boolean(item.artifactCleaned),
    hasArtifact: Boolean(item.hasArtifact),
    canCancel: Boolean(item.canCancel),
    canDownload: forceManageReadonly ? false : Boolean(item.canDownload),
    canRerun: forceManageReadonly ? false : Boolean(item.canRerun),
    paramsDisplay: item.paramsDisplay ?? {},
  };
}

function normalizeTaskDetail(detail: TaskDetailVO, forceManageReadonly = false): TaskDetailVO {
  const base = normalizeTaskItem(detail, forceManageReadonly);
  const rawSummary = detail.resultSummary;
  const normalizedSummary: AsyncTaskResultSummary | null = rawSummary
    ? {
        totalCount: Number(rawSummary.totalCount ?? 0),
        processedCount: Number(rawSummary.processedCount ?? 0),
        successCount: Number(rawSummary.successCount ?? 0),
        failCount: Number(rawSummary.failCount ?? 0),
        previewTruncated: Boolean(rawSummary.previewTruncated),
        previewErrors: Array.isArray(rawSummary.previewErrors) ? rawSummary.previewErrors : [],
        extra: rawSummary.extra ?? {},
      }
    : null;
  return {
    ...base,
    resultSummary: normalizedSummary,
  };
}

/**
 * 清洗 S3 预签名直传请求头，严格剥离管理端认证头、租户头与浏览器禁止自定义请求头。
 *
 * @param rawHeaders 后端下发的直传签名请求头
 * @returns 可安全透传给纯净 fetch 的请求头对象
 */
export function sanitizeTaskDirectUploadHeaders(
  rawHeaders?: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!rawHeaders) {
    return {};
  }
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    const cleanKey = key.trim();
    if (!cleanKey || DIRECT_FORBIDDEN_HEADER_NAMES.has(cleanKey.toLowerCase())) {
      continue;
    }
    if (typeof value === 'string' && value.length > 0) {
      sanitized[cleanKey] = value;
    }
  }
  return sanitized;
}

/**
 * 获取当前用户在当前工作租户下拥有业务权限的异步任务处理器元数据列表。
 *
 * @returns 有权访问的处理器元数据列表，兜底为空数组
 */
export async function getMyTaskHandlers(): Promise<TaskHandlerMetaVO[]> {
  const list = await adminHttpClient.get<TaskHandlerMetaVO[]>('/admin/ext/task-center/my/handlers');
  return (list ?? []).map(item => ({
    ...item,
    allowedSourceExtensions: item.allowedSourceExtensions ?? [],
  }));
}

/**
 * 初始化异步导入源文件三模自适应上传会话。
 *
 * @param data   源文件元数据声明
 * @param signal 可选取消信号
 * @returns 上传会话令牌与传输调度信息
 */
export async function initTaskUpload(
  data: TaskUploadInitRequest,
  signal?: AbortSignal,
): Promise<TaskUploadInitVO> {
  const result = await adminHttpClient.post<TaskUploadInitVO, TaskUploadInitRequest>(
    '/admin/ext/task-center/my/upload/init',
    data,
    { signal },
  );
  return {
    ...result,
    uploadHeaders: result.uploadHeaders ?? {},
    partUrls: result.partUrls ?? [],
  };
}

/**
 * 使用无凭证纯净 fetch 向 S3 预签名地址直传源文件或单个分片（严禁附带 Cookie、鉴权头与租户头）。
 *
 * @param uploadUrl  预签名上传地址
 * @param payload    二进制文件或切片
 * @param rawHeaders 后端返回的签名建议头
 * @param signal     可选取消信号
 */
export async function putTaskPresignedObject(
  uploadUrl: string,
  payload: Blob,
  rawHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const headers = sanitizeTaskDirectUploadHeaders(rawHeaders);
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    body: payload,
    headers,
    signal,
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error(`对象存储直传失败（HTTP ${response.status}）`);
  }
}

/**
 * 经服务端代理接口流式上传单个分片（保留管理端认证与工作租户头）。
 *
 * @param uploadToken 上传会话令牌
 * @param partNumber  1-based 分片序号
 * @param chunk       二进制分片切片
 * @param options     取消信号与上传进度回调
 * @returns 分片写入回执
 */
export async function uploadTaskProxyPart(
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<TaskUploadPartVO> {
  return adminHttpClient.put<TaskUploadPartVO, Blob>(
    `/admin/ext/task-center/my/upload/proxy/${encodeURIComponent(uploadToken)}/${partNumber}`,
    chunk,
    {
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      timeout: 120_000,
      signal: options?.signal,
      onUploadProgress: options?.onUploadProgress
        ? event => {
            const total = event.total ?? chunk.size;
            options.onUploadProgress?.(event.loaded, total);
          }
        : undefined,
    },
  );
}

/**
 * 幂等中止进行中的上传会话并清理未决分片与存储残留对象。
 *
 * @param uploadToken 上传会话令牌
 */
export async function abortTaskUpload(uploadToken: string): Promise<void> {
  const trimmed = uploadToken.trim();
  if (!trimmed) {
    return;
  }
  await adminHttpClient.post<void, { uploadToken: string }>(
    '/admin/ext/task-center/my/upload/abort',
    { uploadToken: trimmed },
  );
}

/**
 * 提交新建个人异步任务（含源文件导入的一步原子消费 uploadToken 安全闸）。
 *
 * @param data   任务提交参数
 * @param signal 可选取消信号
 * @returns 新建任务入队回执
 */
export async function createMyTask(
  data: TaskCreateRequest,
  signal?: AbortSignal,
): Promise<TaskCreateVO> {
  return adminHttpClient.post<TaskCreateVO, TaskCreateRequest>(
    '/admin/ext/task-center/my/tasks',
    data,
    {
      timeout: 120_000,
      signal,
    },
  );
}

/**
 * 分页查询当前用户在当前工作租户下的个人任务列表。
 *
 * @param params 分页与筛选参数
 * @returns 空安全任务分页结果
 */
export async function getMyTaskPage(params?: MyTaskPageQuery): Promise<PageResult<TaskItemVO>> {
  const page = await adminHttpClient.get<PageResult<TaskItemVO>>(
    '/admin/ext/task-center/my/tasks/page',
    { params },
  );
  const records = (page?.records ?? []).map(item => normalizeTaskItem(item, false));
  return createPageResult(records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询顶栏任务中心抽屉所需的近期个人任务概览（进行中优先，最多 20 条）。
 *
 * @param limit  返回条数上限（默认 20）
 * @param signal 可选取消信号
 * @returns 近期概览对象
 */
export async function getMyRecentTasks(
  limit = 20,
  signal?: AbortSignal,
): Promise<TaskRecentOverviewVO> {
  const overview = await adminHttpClient.get<TaskRecentOverviewVO>(
    '/admin/ext/task-center/my/tasks/recent',
    {
      params: { limit },
      signal,
    },
  );
  return {
    runningCount: Number(overview?.runningCount ?? 0),
    items: (overview?.items ?? []).map(item => normalizeTaskItem(item, false)),
  };
}

/**
 * 查询本人单条异步任务详情（含脱敏参数摘要与前 200 条纠错预览）。
 *
 * @param id     任务台账主键
 * @param signal 可选取消信号
 * @returns 个人任务详情视图
 */
export async function getMyTaskDetail(id: string, signal?: AbortSignal): Promise<TaskDetailVO> {
  const detail = await adminHttpClient.get<TaskDetailVO>(
    `/admin/ext/task-center/my/tasks/${encodeURIComponent(id.trim())}`,
    { signal },
  );
  return normalizeTaskDetail(detail, false);
}

/**
 * 取消本人尚处于 PENDING 或 RUNNING 的异步任务。
 *
 * @param id 任务台账主键
 */
export async function cancelMyTask(id: string): Promise<void> {
  await adminHttpClient.post<void>(`/admin/ext/task-center/my/tasks/${encodeURIComponent(id.trim())}/cancel`);
}

/**
 * 为本人任务现签 5 分钟产物直链下载 URL（强制 attachment）。
 *
 * @param id 任务台账主键
 * @returns 预签名下载短链与文件名信息
 */
export async function getMyTaskDownloadUrl(id: string): Promise<TaskDownloadUrlVO> {
  return adminHttpClient.get<TaskDownloadUrlVO>(
    `/admin/ext/task-center/my/tasks/${encodeURIComponent(id.trim())}/download-url`,
  );
}

/**
 * 对已达终态且可重跑的本人只读任务发起不可变重跑（新建独立任务记录）。
 *
 * @param id 来源任务主键
 * @returns 新建任务提交回执
 */
export async function rerunMyTask(id: string): Promise<TaskCreateVO> {
  return adminHttpClient.post<TaskCreateVO>(
    `/admin/ext/task-center/my/tasks/${encodeURIComponent(id.trim())}/rerun`,
  );
}

/**
 * 分页查询当前工作租户全员任务只读治理台账（强制锁定 canDownload / canRerun 为 false）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全任务分页结果
 */
export async function getManageTaskPage(
  params?: ManageTaskPageQuery,
): Promise<PageResult<TaskItemVO>> {
  const page = await adminHttpClient.get<PageResult<TaskItemVO>>(
    '/admin/ext/task-center/manage/tasks/page',
    { params },
  );
  const records = (page?.records ?? []).map(item => normalizeTaskItem(item, true));
  return createPageResult(records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询当前工作租户任意任务脱敏详情（强制锁定 canDownload / canRerun 为 false）。
 *
 * @param id 任务台账主键
 * @returns 脱敏治理任务详情视图
 */
export async function getManageTaskDetail(id: string): Promise<TaskDetailVO> {
  const detail = await adminHttpClient.get<TaskDetailVO>(
    `/admin/ext/task-center/manage/tasks/${encodeURIComponent(id.trim())}`,
  );
  return normalizeTaskDetail(detail, true);
}

/**
 * 管理员在当前工作租户下强制取消未决异步任务。
 *
 * @param id     任务台账主键
 * @param reason 可选强制取消原因备注
 */
export async function forceCancelManageTask(id: string, reason?: string): Promise<void> {
  const trimmedReason = reason?.trim();
  await adminHttpClient.post<void, { reason?: string }>(
    `/admin/ext/task-center/manage/tasks/${encodeURIComponent(id.trim())}/cancel`,
    trimmedReason ? { reason: trimmedReason } : {},
  );
}
