import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 平台轻量定时任务管理扩展 HTTP API 与强类型契约（对齐后端 ExtJobLocalController）。
 *
 * @author Ateng
 * @since 2026-12-08
 */

/**
 * 任务来源离散分类（STATIC=代码注解静态任务，DYNAMIC=白名单受控动态任务）。
 */
export type JobSource = 'STATIC' | 'DYNAMIC';

/**
 * 本节点调度引擎运行态可用性。
 */
export type JobRuntimeState = 'REGISTERED' | 'UNREGISTERED' | 'MISSING_HANDLER';

/**
 * 任务运行生命周期状态。
 */
export type LocalJobStatus = 'RUNNING' | 'PAUSED';

/**
 * 可配置的调度触发类型（包含纯手动触发 MANUAL）。
 */
export type EditableJobTriggerType = 'CRON' | 'FIXED_RATE' | 'FIXED_DELAY' | 'MANUAL';

/**
 * 执行日志触发来源类型。
 */
export type LocalJobTriggerType = EditableJobTriggerType;

/**
 * 并发重叠防卫策略。
 */
export type LocalJobStrategy = 'DISCARD' | 'QUEUE' | 'CONCURRENT' | 'INTERRUPT';

/**
 * 多租户调度模态。
 */
export type LocalJobTenantMode = 'IGNORE' | 'PARAM' | 'ITERATE';

/**
 * 任务执行日志终态。
 */
export type JobLogStatus =
  | 'SUCCESS'
  | 'PARTIAL_SUCCESS'
  | 'FAILED'
  | 'TIMEOUT'
  | 'DISCARDED'
  | 'SKIPPED_CLUSTER_LOCKED'
  | 'CLUSTER_LOCK_ERROR';

/**
 * 定时任务台账分页检索参数。
 */
export interface JobPageQuery extends PageQuery {
  jobName?: string;
  jobSource?: JobSource;
  status?: LocalJobStatus;
  triggerType?: EditableJobTriggerType;
}

/**
 * 定时任务台账列表视图对象（叠加当前节点实时运行态与集群最近摘要）。
 */
export interface JobInfoVO {
  id: string;
  jobName: string;
  jobSource: JobSource;
  handlerCode?: string | null;
  handlerDisplayName?: string | null;
  triggerType: EditableJobTriggerType;
  cronExpression?: string | null;
  fixedRateMs?: number | null;
  fixedDelayMs?: number | null;
  status: LocalJobStatus;
  runtimeState: JobRuntimeState;
  clusterLock: boolean;
  zone?: string | null;
  effectiveZone?: string | null;
  clusterLockAutoRenew?: boolean | null;
  effectiveClusterLockAutoRenew?: boolean | null;
  tenantMode: LocalJobTenantMode;
  description?: string | null;
  nextExecutionTime?: string | null;
  executing: boolean;
  clusterLocked: boolean;
  lastFireTime?: string | null;
  lastFinishTime?: string | null;
  lastDurationMs?: number | null;
  lastStatus?: JobLogStatus | null;
  lastTraceId?: string | null;
  lastResultMsg?: string | null;
  createTime: string;
  updateTime: string;
}

/**
 * 定时任务完整详情视图对象。
 */
export interface JobDetailVO extends JobInfoVO {
  initialDelayMs?: number | null;
  strategy: LocalJobStrategy;
  timeoutMs?: number | null;
  maxRetries: number;
  retryIntervalMs: number;
  clusterLockLeaseMs: number;
  clusterLockMinHoldMs?: number | null;
  fallbackMethod?: string | null;
  tenantConcurrency: number;
  defaultParams?: string | null;
  remark?: string | null;
  createBy?: string | null;
  updateBy?: string | null;
}

/**
 * 新增白名单动态定时任务请求体。
 */
export interface JobCreateRequest {
  jobName: string;
  handlerCode: string;
  triggerType: EditableJobTriggerType;
  cronExpression?: string;
  fixedRateMs?: number;
  fixedDelayMs?: number;
  initialDelayMs?: number;
  strategy?: LocalJobStrategy;
  timeoutMs?: number;
  maxRetries?: number;
  retryIntervalMs?: number;
  clusterLock?: boolean;
  clusterLockLeaseMs?: number;
  clusterLockMinHoldMs?: number;
  zone?: string | null;
  clusterLockAutoRenew?: boolean | null;
  tenantMode?: LocalJobTenantMode;
  tenantConcurrency?: number;
  status?: LocalJobStatus;
  description?: string;
  defaultParams?: string;
  remark?: string;
}

/**
 * 修改定时任务请求体（STATIC 仅传触发规则、启停与描述备注；DYNAMIC 不传变更后的 jobName）。
 */
export interface JobUpdateRequest {
  jobName?: string;
  handlerCode?: string;
  triggerType?: EditableJobTriggerType;
  cronExpression?: string;
  fixedRateMs?: number;
  fixedDelayMs?: number;
  initialDelayMs?: number;
  strategy?: LocalJobStrategy;
  timeoutMs?: number;
  maxRetries?: number;
  retryIntervalMs?: number;
  clusterLock?: boolean;
  clusterLockLeaseMs?: number;
  clusterLockMinHoldMs?: number;
  zone?: string | null;
  clusterLockAutoRenew?: boolean | null;
  clearClusterLockAutoRenew?: boolean;
  tenantMode?: LocalJobTenantMode;
  tenantConcurrency?: number;
  status?: LocalJobStatus;
  description?: string;
  defaultParams?: string;
  remark?: string;
}

/**
 * 切换定时任务运行状态请求体。
 */
export interface JobStatusUpdateRequest {
  status: LocalJobStatus;
}

/**
 * 手动异步触发请求体。
 */
export interface JobTriggerRequest {
  params?: string;
  targetTenantId?: string;
}

/**
 * 手动异步触发受理回执视图对象。
 */
export interface JobTriggerAcceptedVO {
  jobId: string;
  jobName: string;
  triggerTime: string;
  accepted: boolean;
}

/**
 * 白名单任务处理器选项视图对象。
 */
export interface JobHandlerOptionVO {
  handlerCode: string;
  displayName: string;
  description?: string | null;
  defaultParamsExample?: string | null;
}

/**
 * Cron 表达式未来触发时间预演结果视图对象。
 */
export interface CronPreviewVO {
  valid: boolean;
  zone?: string;
  nextExecutionTimes: string[];
}

/**
 * 调度节点运行态自省、集群锁、同步驱动与异步日志队列监控指标视图对象。
 */
export interface JobClusterStatusVO {
  nodeId: string;
  namespace?: string;
  zone?: string;
  clusterLockEnabled?: boolean;
  clusterLockType: string;
  clusterLockAutoRenew?: boolean;
  clusterSyncEnabled: boolean;
  clusterSyncProvider: string;
  clusterSyncTopic: string;
  workerMode?: string;
  activeExecutionCount?: number;
  registeredJobCount?: number;
  asyncLogQueueSize: number;
  asyncLogQueueCapacity: number;
  asyncLogDroppedCount: number;
}

/**
 * 任务执行日志分页查询参数。
 */
export interface JobLogPageQuery extends PageQuery {
  jobName?: string;
  status?: JobLogStatus;
  triggerType?: LocalJobTriggerType;
  traceId?: string;
  nodeId?: string;
  executionTenantId?: string;
  fireTimeStart?: string;
  fireTimeEnd?: string;
}

/**
 * 任务执行日志分页列表轻量视图对象（不含大字段堆栈与日志正文）。
 */
export interface JobLogVO {
  id: string;
  jobName: string;
  traceId: string;
  nodeId?: string | null;
  executionTenantId?: string | null;
  triggerType: LocalJobTriggerType;
  fireTime: string;
  finishTime?: string | null;
  durationMs?: number | null;
  status: JobLogStatus;
  retryCount: number;
  resultMsg?: string | null;
  errorMessage?: string | null;
  createTime: string;
}

/**
 * 任务执行日志详情视图对象（按需加载异常完整堆栈与实时执行日志行）。
 */
export interface JobLogDetailVO extends JobLogVO {
  errorStack?: string | null;
  logs: string[];
}

/**
 * 手工清理历史日志响应视图对象。
 */
export interface JobLogCleanResultVO {
  deletedCount: number;
  batchLimitReached: boolean;
}

function toOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  const num = toOptionalNumber(value);
  return num ?? fallback;
}

function normalizeJobInfoVO(item: JobInfoVO): JobInfoVO {
  return {
    ...item,
    id: String(item.id),
    fixedRateMs: toOptionalNumber(item.fixedRateMs),
    fixedDelayMs: toOptionalNumber(item.fixedDelayMs),
    lastDurationMs: toOptionalNumber(item.lastDurationMs),
    clusterLock: Boolean(item.clusterLock),
    zone: item.zone ?? null,
    effectiveZone: item.effectiveZone ?? null,
    clusterLockAutoRenew: item.clusterLockAutoRenew ?? null,
    effectiveClusterLockAutoRenew: item.effectiveClusterLockAutoRenew ?? null,
    executing: Boolean(item.executing),
    clusterLocked: Boolean(item.clusterLocked),
  };
}

function normalizeJobDetailVO(item: JobDetailVO): JobDetailVO {
  return {
    ...item,
    ...normalizeJobInfoVO(item),
    initialDelayMs: toOptionalNumber(item.initialDelayMs),
    timeoutMs: toOptionalNumber(item.timeoutMs),
    maxRetries: toSafeNumber(item.maxRetries, 0),
    retryIntervalMs: toSafeNumber(item.retryIntervalMs, 1000),
    clusterLockLeaseMs: toSafeNumber(item.clusterLockLeaseMs, 300000),
    clusterLockMinHoldMs: toOptionalNumber(item.clusterLockMinHoldMs),
    tenantConcurrency: toSafeNumber(item.tenantConcurrency, 1),
  };
}

function normalizeJobLogVO(item: JobLogVO): JobLogVO {
  return {
    ...item,
    id: String(item.id),
    durationMs: toOptionalNumber(item.durationMs),
    retryCount: toSafeNumber(item.retryCount, 0),
  };
}

/**
 * 分页查询平台轻量定时任务台账。
 *
 * @param params 分页与筛选参数
 * @returns 空安全任务分页结果
 */
export async function getJobPage(params?: JobPageQuery): Promise<PageResult<JobInfoVO>> {
  const page = await adminHttpClient.get<PageResult<JobInfoVO>>('/admin/ext/job-local/page', {
    params,
  });
  return createPageResult((page?.records ?? []).map(normalizeJobInfoVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条定时任务完整配置详情。
 *
 * @param id 任务主键
 * @returns 任务完整详情视图
 */
export async function getJobDetail(id: string): Promise<JobDetailVO> {
  const detail = await adminHttpClient.get<JobDetailVO>(
    `/admin/ext/job-local/${encodeURIComponent(id.trim())}`,
  );
  return normalizeJobDetailVO(detail);
}

/**
 * 新增白名单受控动态定时任务。
 *
 * @param data 新增动态任务请求体
 * @returns 新建任务主键字符串
 */
export async function createJob(data: JobCreateRequest): Promise<string> {
  const createdId = await adminHttpClient.post<string | number, JobCreateRequest>(
    '/admin/ext/job-local',
    data,
  );
  return String(createdId);
}

/**
 * 更新定时任务配置（按 STATIC / DYNAMIC 分层约束提交字段）。
 *
 * @param id   任务主键
 * @param data 修改请求体
 * @returns 空完成 Promise
 */
export async function updateJob(id: string, data: JobUpdateRequest): Promise<void> {
  await adminHttpClient.put<void, JobUpdateRequest>(
    `/admin/ext/job-local/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 批量软删除定时任务（仍在调度中的静态任务禁止删除）。
 *
 * @param ids 单个主键、逗号串或主键数组
 * @returns 空完成 Promise
 */
export async function deleteJobs(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/job-local/${pathIds}`);
}

/**
 * 切换定时任务运行状态（RUNNING / PAUSED）。
 *
 * @param id     任务主键
 * @param status 目标运行状态
 * @returns 空完成 Promise
 */
export async function updateJobStatus(id: string, status: LocalJobStatus): Promise<void> {
  await adminHttpClient.put<void, JobStatusUpdateRequest>(
    `/admin/ext/job-local/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
}

/**
 * 异步手动触发定时任务单次执行。
 *
 * @param id   任务主键
 * @param data 可选运行参数与目标执行租户
 * @returns 异步受理回执视图
 */
export async function triggerJob(
  id: string,
  data?: JobTriggerRequest,
): Promise<JobTriggerAcceptedVO> {
  const accepted = await adminHttpClient.post<JobTriggerAcceptedVO, JobTriggerRequest | undefined>(
    `/admin/ext/job-local/${encodeURIComponent(id.trim())}/trigger`,
    data,
  );
  return {
    ...accepted,
    jobId: String(accepted.jobId),
    accepted: Boolean(accepted.accepted),
  };
}

/**
 * 查询当前节点注册的白名单任务处理器选项清单。
 *
 * @returns 白名单处理器列表（空安全兜底为空数组）
 */
export async function getJobHandlers(): Promise<JobHandlerOptionVO[]> {
  const list = await adminHttpClient.get<JobHandlerOptionVO[]>('/admin/ext/job-local/handlers');
  return list ?? [];
}

/**
 * 校验并预演 Cron 表达式未来触发时刻。
 *
 * @param cron   标准 Spring 6 位 Cron 表达式
 * @param count  预演条数（默认 5）
 * @param signal 可选取消信号
 * @param zone   可选调度时区标识（为空沿用引擎默认时区）
 * @returns Cron 预演结果视图
 */
export async function previewJobCron(
  cron: string,
  count = 5,
  signal?: AbortSignal,
  zone?: string,
): Promise<CronPreviewVO> {
  const trimmedZone = zone?.trim();
  const params: { cron: string; count: number; zone?: string } = { cron, count };
  if (trimmedZone) {
    params.zone = trimmedZone;
  }
  const res = await adminHttpClient.get<CronPreviewVO>('/admin/ext/job-local/cron-preview', {
    params,
    signal,
  });
  return {
    valid: Boolean(res?.valid),
    zone: res?.zone ?? trimmedZone,
    nextExecutionTimes: Array.isArray(res?.nextExecutionTimes) ? res.nextExecutionTimes : [],
  };
}

/**
 * 查询当前节点运行态自省快照、集群锁、同步驱动及异步微批日志队列监控指标。
 *
 * @returns 集群运行态指标视图
 */
export async function getJobClusterStatus(): Promise<JobClusterStatusVO> {
  const status = await adminHttpClient.get<JobClusterStatusVO>(
    '/admin/ext/job-local/cluster-status',
  );
  return {
    nodeId: status?.nodeId ?? '',
    namespace: status?.namespace ?? '',
    zone: status?.zone ?? '',
    clusterLockEnabled: Boolean(status?.clusterLockEnabled),
    clusterLockType: status?.clusterLockType ?? '',
    clusterLockAutoRenew: Boolean(status?.clusterLockAutoRenew),
    clusterSyncEnabled: Boolean(status?.clusterSyncEnabled),
    clusterSyncProvider: status?.clusterSyncProvider ?? '',
    clusterSyncTopic: status?.clusterSyncTopic ?? '',
    workerMode: status?.workerMode ?? '',
    activeExecutionCount: toSafeNumber(status?.activeExecutionCount, 0),
    registeredJobCount: toSafeNumber(status?.registeredJobCount, 0),
    asyncLogQueueSize: toSafeNumber(status?.asyncLogQueueSize, 0),
    asyncLogQueueCapacity: toSafeNumber(status?.asyncLogQueueCapacity, 0),
    asyncLogDroppedCount: toSafeNumber(status?.asyncLogDroppedCount, 0),
  };
}

/**
 * 分页查询任务执行历史日志（不含堆栈与逐行日志大字段）。
 *
 * @param params 分页与多维检索条件
 * @returns 空安全日志分页结果
 */
export async function getJobLogPage(params?: JobLogPageQuery): Promise<PageResult<JobLogVO>> {
  const page = await adminHttpClient.get<PageResult<JobLogVO>>('/admin/ext/job-local/logs/page', {
    params,
  });
  return createPageResult((page?.records ?? []).map(normalizeJobLogVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 按需加载单条执行日志完整详情（含异常完整堆栈与逐行日志正文）。
 *
 * @param logId 日志主键
 * @returns 日志完整详情视图
 */
export async function getJobLogDetail(logId: string): Promise<JobLogDetailVO> {
  const detail = await adminHttpClient.get<JobLogDetailVO>(
    `/admin/ext/job-local/logs/${encodeURIComponent(logId.trim())}`,
  );
  return {
    ...normalizeJobLogVO(detail),
    logs: Array.isArray(detail?.logs) ? detail.logs : [],
  };
}

/**
 * 手工触发有界 ANSI 两步分批物理清理过期日志（保留天数强制限定 1~365）。
 *
 * @param retentionDays 保留最近天数
 * @returns 本轮清理条数与批数上限标记
 */
export async function cleanJobLogs(retentionDays: number): Promise<JobLogCleanResultVO> {
  const result = await adminHttpClient.post<JobLogCleanResultVO, { retentionDays: number }>(
    '/admin/ext/job-local/logs/clean',
    { retentionDays },
  );
  return {
    deletedCount: toSafeNumber(result?.deletedCount, 0),
    batchLimitReached: Boolean(result?.batchLimitReached),
  };
}
