import { computed, type WritableComputedRef } from 'vue';
import {
  buildDateTimeShortcuts,
  DEFAULT_RANGE_PICKER_TIME,
  type DateRangePickerValue,
} from '@/utils/dateRange';
import type {
  EditableJobTriggerType,
  JobInfoVO,
  JobLogPageQuery,
  JobLogStatus,
  JobRuntimeState,
  JobSource,
  LocalJobStrategy,
  LocalJobTenantMode,
  LocalJobTriggerType,
} from './api/jobLocal';

/**
 * 平台轻量定时任务管理扩展共享常量、生命周期校验、友好时间换算与枚举元信息纯函数。
 *
 * @author Ateng
 * @since 2026-12-08
 */

export const MAX_BATCH_DELETE_COUNT = 50;
export const MAX_PARAMS_LENGTH = 16384;
export const CRON_PREVIEW_DEBOUNCE_MS = 300;
export const MIN_PERIOD_INTERVAL_MS = 100;
export const DYNAMIC_JOB_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,99}$/;

/**
 * 服务端强制剥离防上下文伪造的保留参数键名。
 */
export const RESERVED_PARAM_KEYS = ['traceId', 'userId', 'tenantId'] as const;

/**
 * 系统受管静态枚举预热编码列表。
 */
export const JOB_LOCAL_ENUM_CODES = [
  'jobSource',
  'jobRuntimeState',
  'jobLogStatus',
  'localJobStatus',
  'localJobTriggerType',
  'localJobStrategy',
  'localJobTenantMode',
] as const;

export const LOG_QUERY_PICKER_TIME = DEFAULT_RANGE_PICKER_TIME;
export const buildLogTimeShortcuts = buildDateTimeShortcuts;

export type JobTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type JobTagEffect = 'light' | 'plain' | 'dark';

export interface JobEnumMeta {
  label: string;
  tagType: JobTagType;
  effect: JobTagEffect;
}

export interface CronPresetOption {
  label: string;
  cron: string;
}

/**
 * 常用 Spring 6 位 Cron 快捷预设选项。
 */
export const CRON_PRESETS: readonly CronPresetOption[] = [
  { label: '每分钟', cron: '0 * * * * ?' },
  { label: '每 5 分钟', cron: '0 0/5 * * * ?' },
  { label: '每 30 分钟', cron: '0 0/30 * * * ?' },
  { label: '每小时整点', cron: '0 0 * * * ?' },
  { label: '每天 00:00', cron: '0 0 0 * * ?' },
  { label: '每天 03:30', cron: '0 30 3 * * ?' },
  { label: '每周一 02:00', cron: '0 0 2 ? * MON' },
] as const;

export type DurationUnit = 'ms' | 's' | 'm' | 'h';

export interface DurationUnitOption {
  value: DurationUnit;
  label: string;
  multiplierMs: number;
}

export const DURATION_UNIT_OPTIONS: readonly DurationUnitOption[] = [
  { value: 'ms', label: '毫秒', multiplierMs: 1 },
  { value: 's', label: '秒', multiplierMs: 1_000 },
  { value: 'm', label: '分钟', multiplierMs: 60_000 },
  { value: 'h', label: '小时', multiplierMs: 3_600_000 },
] as const;

export const EDITABLE_TRIGGER_TYPE_OPTIONS: ReadonlyArray<{
  value: EditableJobTriggerType;
  label: string;
}> = [
  { value: 'CRON', label: 'Cron 表达式' },
  { value: 'FIXED_RATE', label: '固定频率' },
  { value: 'FIXED_DELAY', label: '固定延迟' },
  { value: 'MANUAL', label: '纯手动' },
];

export const COMMON_TIME_ZONE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: 'Asia/Shanghai', label: 'Asia/Shanghai (UTC+8 中国标准时间)' },
  { value: 'UTC', label: 'UTC (协调世界时)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (UTC+9 东京时间)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (UTC+8 新加坡时间)' },
  { value: 'Europe/London', label: 'Europe/London (伦敦时间)' },
  { value: 'America/New_York', label: 'America/New_York (美东时间)' },
];

export type ClusterLockAutoRenewChoice = 'INHERIT' | 'ENABLE' | 'DISABLE';

export const CLUSTER_LOCK_AUTO_RENEW_OPTIONS: ReadonlyArray<{
  value: ClusterLockAutoRenewChoice;
  label: string;
}> = [
  { value: 'INHERIT', label: '沿用引擎全局设置' },
  { value: 'ENABLE', label: '强制开启自动续期' },
  { value: 'DISABLE', label: '强制关闭自动续期' },
];

export const STRATEGY_OPTIONS: ReadonlyArray<{
  value: LocalJobStrategy;
  label: string;
  hint: string;
}> = [
  { value: 'DISCARD', label: '丢弃新触发 (DISCARD)', hint: '前序未结束时直接跳过本次触发' },
  { value: 'QUEUE', label: '串行排队 (QUEUE)', hint: '保留一次等待在前序结束后串行执行' },
  { value: 'CONCURRENT', label: '允许并发 (CONCURRENT)', hint: '不互斥重叠，允许并发执行多个实例' },
  { value: 'INTERRUPT', label: '中断前序 (INTERRUPT)', hint: '尝试中断仍在运行的旧实例并启动本次' },
];

export const TENANT_MODE_OPTIONS: ReadonlyArray<{
  value: LocalJobTenantMode;
  label: string;
  hint: string;
}> = [
  { value: 'IGNORE', label: '平台全局 (IGNORE)', hint: '锁定平台默认租户 0 上下文执行' },
  { value: 'PARAM', label: '入参指定 (PARAM)', hint: '手动触发时由受控 targetTenantId 指定执行租户' },
  { value: 'ITERATE', label: '全租户轮询 (ITERATE)', hint: '调度期自动遍历当前所有可用租户依次执行' },
];

const JOB_SOURCE_META_MAP = new Map<JobSource, JobEnumMeta>([
  ['STATIC', { label: '静态', tagType: 'info', effect: 'plain' }],
  ['DYNAMIC', { label: '动态', tagType: 'primary', effect: 'light' }],
]);

const RUNTIME_STATE_META_MAP = new Map<JobRuntimeState, JobEnumMeta>([
  ['REGISTERED', { label: '已纳管', tagType: 'success', effect: 'plain' }],
  ['UNREGISTERED', { label: '未注册', tagType: 'danger', effect: 'light' }],
  ['MISSING_HANDLER', { label: '处理器缺失', tagType: 'warning', effect: 'light' }],
]);

const JOB_LOG_STATUS_META_MAP = new Map<JobLogStatus, JobEnumMeta>([
  ['SUCCESS', { label: '成功', tagType: 'success', effect: 'light' }],
  ['PARTIAL_SUCCESS', { label: '部分成功', tagType: 'warning', effect: 'light' }],
  ['FAILED', { label: '失败', tagType: 'danger', effect: 'light' }],
  ['TIMEOUT', { label: '超时', tagType: 'danger', effect: 'plain' }],
  ['DISCARDED', { label: '并发丢弃', tagType: 'warning', effect: 'plain' }],
  ['SKIPPED_CLUSTER_LOCKED', { label: '抢锁跳过', tagType: 'info', effect: 'plain' }],
  ['CLUSTER_LOCK_ERROR', { label: '锁异常', tagType: 'warning', effect: 'light' }],
]);

const TRIGGER_TYPE_LABEL_MAP = new Map<LocalJobTriggerType, string>([
  ['CRON', 'Cron 表达式'],
  ['FIXED_RATE', '固定频率'],
  ['FIXED_DELAY', '固定延迟'],
  ['MANUAL', '手动触发'],
]);

const CLUSTER_LOCK_TYPE_LABEL_MAP = new Map<string, string>([
  ['REDIS', 'Redis 分布式锁'],
  ['JDBC', 'JDBC 数据库锁'],
  ['LOCAL', '单机内存锁'],
  ['NONE', '未启用集群锁'],
  ['NOOP', '无锁直跑'],
  ['CUSTOM', '自定义集群锁'],
]);

const WORKER_MODE_LABEL_MAP = new Map<string, string>([
  ['AUTO', '自动推导'],
  ['PLATFORM', '平台线程池'],
  ['VIRTUAL', '虚拟线程'],
]);

const SYNC_PROVIDER_LABEL_MAP = new Map<string, string>([
  ['REDIS', 'Redis Pub/Sub'],
  ['NOOP', '单机直连 (无广播)'],
]);

/**
 * 解析任务来源标签元数据（离线兜底对齐后端 JobSourceEnum）。
 *
 * @param source 任务来源编码
 * @returns 展示标签与 Tag 风格
 */
export function resolveJobSourceMeta(source?: string | null): JobEnumMeta {
  return (
    JOB_SOURCE_META_MAP.get(source as JobSource) ?? {
      label: source || '--',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/**
 * 解析本节点调度引擎运行态标签元数据。
 *
 * @param state 运行态编码
 * @returns 展示标签与 Tag 风格
 */
export function resolveRuntimeStateMeta(state?: string | null): JobEnumMeta {
  return (
    RUNTIME_STATE_META_MAP.get(state as JobRuntimeState) ?? {
      label: state || '--',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/**
 * 解析执行日志终态标签元数据。
 *
 * @param status 日志终态编码
 * @returns 展示标签与 Tag 风格
 */
export function resolveJobLogStatusMeta(status?: string | null): JobEnumMeta {
  return (
    JOB_LOG_STATUS_META_MAP.get(status as JobLogStatus) ?? {
      label: status || '--',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/**
 * 解析触发类型展示名称。
 *
 * @param triggerType 触发类型编码
 * @returns 中文展示名
 */
export function resolveTriggerTypeLabel(triggerType?: string | null): string {
  return TRIGGER_TYPE_LABEL_MAP.get(triggerType as LocalJobTriggerType) ?? (triggerType || '--');
}

/**
 * 解析多租户模态展示名称。
 *
 * @param mode 多租户模态编码
 * @returns 中文展示名
 */
export function resolveTenantModeLabel(mode?: string | null): string {
  return TENANT_MODE_OPTIONS.find(item => item.value === mode)?.label ?? (mode || '平台全局 (IGNORE)');
}

/**
 * 解析集群互斥锁驱动中文标签。
 *
 * @param type 锁驱动类型
 * @returns 可读展示文本
 */
export function resolveClusterLockTypeLabel(type?: string | null): string {
  const normalized = type?.trim().toUpperCase() ?? '';
  return CLUSTER_LOCK_TYPE_LABEL_MAP.get(normalized) ?? (type || '--');
}

/**
 * 解析集群同步驱动中文标签。
 *
 * @param provider 同步提供者编码
 * @returns 可读展示文本
 */
export function resolveSyncProviderLabel(provider?: string | null): string {
  const normalized = provider?.trim().toUpperCase() ?? '';
  return SYNC_PROVIDER_LABEL_MAP.get(normalized) ?? (provider || '--');
}

/**
 * 解析 Worker 执行线程模式中文标签。
 *
 * @param mode Worker 线程模式
 * @returns 可读展示文本
 */
export function resolveWorkerModeLabel(mode?: string | null): string {
  const normalized = mode?.trim().toUpperCase() ?? '';
  return WORKER_MODE_LABEL_MAP.get(normalized) ?? (mode || '--');
}

/**
 * 格式化执行耗时显示（毫秒/秒）。
 *
 * @param ms 耗时毫秒数
 * @returns 可读耗时文本，空值返回 `--`
 */
export function formatDurationMs(ms?: number | null): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return '--';
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(2)} s`;
  }
  const minutes = Math.floor(ms / 60_000);
  const seconds = ((ms % 60_000) / 1000).toFixed(1);
  return `${minutes}m ${seconds}s`;
}

/**
 * 将固定频率或固定延迟毫秒数格式化为友好的中文周期描述。
 *
 * @param ms 间隔毫秒数
 * @returns 友好间隔文案
 */
export function formatDurationFriendly(ms?: number | null): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return '--';
  }
  if (ms % 3_600_000 === 0) {
    return `${ms / 3_600_000} 小时`;
  }
  if (ms % 60_000 === 0) {
    return `${ms / 60_000} 分钟`;
  }
  if (ms % 1_000 === 0) {
    return `${ms / 1_000} 秒`;
  }
  return `${ms} 毫秒`;
}

/**
 * 格式化任务主表触发规则摘要文本。
 *
 * @param job 任务台账记录
 * @returns 可读触发规则文案
 */
export function formatTriggerRule(
  job: Pick<JobInfoVO, 'triggerType' | 'cronExpression' | 'fixedRateMs' | 'fixedDelayMs'>,
): string {
  if (job.triggerType === 'CRON') {
    return job.cronExpression?.trim() || '--';
  }
  if (job.triggerType === 'FIXED_RATE') {
    return `固定频率 · 每 ${formatDurationFriendly(job.fixedRateMs)}`;
  }
  if (job.triggerType === 'FIXED_DELAY') {
    return `固定延迟 · 间隔 ${formatDurationFriendly(job.fixedDelayMs)}`;
  }
  if (job.triggerType === 'MANUAL') {
    return '仅手动触发';
  }
  return '--';
}

/**
 * 将毫秒值拆分为最贴近整数展示的数值与时间单位（供表单编辑回显）。
 *
 * @param ms 原始毫秒数
 * @returns 友好数值与单位
 */
export function splitDurationToUnit(ms?: number | null): { value: number; unit: DurationUnit } {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return { value: 60, unit: 's' };
  }
  if (ms % 3_600_000 === 0) {
    return { value: ms / 3_600_000, unit: 'h' };
  }
  if (ms % 60_000 === 0) {
    return { value: ms / 60_000, unit: 'm' };
  }
  if (ms % 1_000 === 0) {
    return { value: ms / 1_000, unit: 's' };
  }
  return { value: ms, unit: 'ms' };
}

/**
 * 将表单输入的时间数值与单位换算回毫秒数。
 *
 * @param value 数值
 * @param unit  时间单位
 * @returns 毫秒整数
 */
export function combineDurationFromUnit(value: number, unit: DurationUnit): number {
  const matched = DURATION_UNIT_OPTIONS.find(item => item.value === unit);
  const multiplier = matched?.multiplierMs ?? 1;
  return Math.round(value * multiplier);
}

export interface JsonObjectValidationResult {
  valid: boolean;
  message?: string;
}

/**
 * 校验参数文本是否为空或合法的顶层 JSON 对象（且不超过字符长度上限）。
 *
 * @param raw       原始 JSON 文本
 * @param maxLength 最大允许字符长度（默认 16384）
 * @returns 校验结果与错误说明
 */
export function validateJsonObjectString(
  raw?: string | null,
  maxLength = MAX_PARAMS_LENGTH,
): JsonObjectValidationResult {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { valid: true };
  }
  if (trimmed.length > maxLength) {
    return {
      valid: false,
      message: `JSON 参数长度不能超过 ${maxLength} 个字符`,
    };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        valid: false,
        message: '参数必须为顶层 JSON 对象（例如 {"key":"value"}）',
      };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      message: 'JSON 参数格式不合法，请检查引号与括号匹配',
    };
  }
}

/**
 * 判断任务当前节点是否处于未注册或处理器缺失异常不可运行态。
 *
 * @param job 任务记录
 * @returns 处于不可用状态时返回 `true`
 */
export function isJobRuntimeUnavailable(job: Pick<JobInfoVO, 'runtimeState'>): boolean {
  return job.runtimeState === 'UNREGISTERED' || job.runtimeState === 'MISSING_HANDLER';
}

/**
 * 判断是否允许在线切换启停开关（纯手动与运行态不可用任务禁用启停开关）。
 *
 * @param job 任务记录
 * @returns 允许切换时返回 `true`
 */
export function canToggleJobStatus(
  job: Pick<JobInfoVO, 'runtimeState'> & { triggerType?: LocalJobTriggerType },
): boolean {
  if (job.triggerType === 'MANUAL') {
    return false;
  }
  return !isJobRuntimeUnavailable(job);
}

/**
 * 判断是否允许手动异步触发（PAUSED 暂停态同样允许试跑，孤儿/缺失处理器态禁止）。
 *
 * @param job 任务记录
 * @returns 允许触发时返回 `true`
 */
export function canTriggerJob(job: Pick<JobInfoVO, 'runtimeState'>): boolean {
  return !isJobRuntimeUnavailable(job);
}

/**
 * 判断是否允许修改任务（静态注解已注册或静态仅未移除？仅 UNREGISTERED 静态任务只读禁止调周期）。
 *
 * @param job 任务记录
 * @returns 允许编辑时返回 `true`
 */
export function canEditJob(job: Pick<JobInfoVO, 'jobSource' | 'runtimeState'>): boolean {
  return !(job.jobSource === 'STATIC' && job.runtimeState === 'UNREGISTERED');
}

/**
 * 判断是否允许删除任务（仍在调度中的静态任务绝对禁止删除）。
 *
 * @param job 任务记录
 * @returns 允许删除时返回 `true`
 */
export function canDeleteJob(job: Pick<JobInfoVO, 'jobSource' | 'runtimeState'>): boolean {
  return !(job.jobSource === 'STATIC' && job.runtimeState === 'REGISTERED');
}

/**
 * 为执行日志分页查询构造触发时间范围双向绑定计算属性（映射至 fireTimeStart / fireTimeEnd）。
 *
 * @param query 日志分页查询对象
 * @returns 适用于 AtengDateRange v-model 的可写计算属性
 */
export function createLogTimeRangeBinding(
  query: Pick<JobLogPageQuery, 'fireTimeStart' | 'fireTimeEnd'>,
): WritableComputedRef<[DateRangePickerValue, DateRangePickerValue] | null> {
  return computed<[DateRangePickerValue, DateRangePickerValue] | null>({
    get: (): [DateRangePickerValue, DateRangePickerValue] | null =>
      query.fireTimeStart && query.fireTimeEnd
        ? [query.fireTimeStart, query.fireTimeEnd]
        : null,
    set: (value: [DateRangePickerValue, DateRangePickerValue] | null | undefined) => {
      const start = value?.[0];
      const end = value?.[1];
      query.fireTimeStart = typeof start === 'string' && start.trim() ? start : undefined;
      query.fireTimeEnd = typeof end === 'string' && end.trim() ? end : undefined;
    },
  });
}

/**
 * 清空执行日志查询对象上的触发时间范围边界。
 *
 * @param query 日志分页查询对象
 */
export function resetLogDateRange(
  query: Pick<JobLogPageQuery, 'fireTimeStart' | 'fireTimeEnd'>,
): void {
  query.fireTimeStart = undefined;
  query.fireTimeEnd = undefined;
}
