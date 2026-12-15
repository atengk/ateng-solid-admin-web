import { isSafeDownloadUrl, triggerUrlDownload } from '@atengk/core';
import type { SelectOption, TagType } from '@/api/types';
import {
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  DEFAULT_RANGE_PICKER_TIME,
  resetQueryDateRange,
} from '@/utils/dateRange';
import {
  getMyTaskDownloadUrl,
  type AsyncTaskCommitMode,
  type AsyncTaskStatus,
  type AsyncTaskType,
  type TaskDownloadUrlVO,
} from './api/task';

/**
 * 异步任务中心领域常量、状态元数据映射、格式化与安全直链下载工具。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 任务中心权限编码集合（对应种子权限 58001 / 58002）。
 */
export const TASK_CENTER_PERMS = {
  LIST: 'ext:task-center:list',
  MANAGE: 'ext:task-center:manage',
} as const;

/**
 * 顶栏任务抽屉最近任务默认拉取条数上限。
 */
export const TASK_RECENT_LIMIT = 20;

/**
 * 异步任务退避轮询默认间隔序列（1s -> 2s -> 5s 封顶）。
 */
export const TASK_POLL_BACKOFF_MS = [1_000, 2_000, 5_000] as const;

export const TASK_QUERY_PICKER_TIME = DEFAULT_RANGE_PICKER_TIME;
export const createTaskTimeRangeBinding = createDateTimeRangeBinding;
export const resetTaskDateRange = resetQueryDateRange;
export const buildTaskTimeShortcuts = buildDateTimeShortcuts;

/**
 * 任务类型筛选选项列表。
 */
export const TASK_TYPE_OPTIONS: readonly SelectOption<AsyncTaskType>[] = [
  { label: '数据导入', value: 'IMPORT' },
  { label: '数据导出', value: 'EXPORT' },
  { label: '批处理', value: 'BATCH' },
];

/**
 * 任务执行状态筛选选项列表。
 */
export const TASK_STATUS_OPTIONS: readonly SelectOption<AsyncTaskStatus>[] = [
  { label: '排队中', value: 'PENDING' },
  { label: '执行中', value: 'RUNNING' },
  { label: '已完成', value: 'SUCCESS' },
  { label: '部分成功', value: 'PARTIAL_SUCCESS' },
  { label: '执行失败', value: 'FAILED' },
  { label: '已取消', value: 'CANCELLED' },
];

interface TaskTagMeta {
  label: string;
  tagType: Exclude<TagType, ''>;
}

const TASK_TYPE_META_MAP: Record<AsyncTaskType, TaskTagMeta> = {
  IMPORT: { label: '数据导入', tagType: 'primary' },
  EXPORT: { label: '数据导出', tagType: 'success' },
  BATCH: { label: '批处理', tagType: 'info' },
};

const TASK_STATUS_META_MAP: Record<AsyncTaskStatus, TaskTagMeta> = {
  PENDING: { label: '排队中', tagType: 'info' },
  RUNNING: { label: '执行中', tagType: 'primary' },
  SUCCESS: { label: '已完成', tagType: 'success' },
  PARTIAL_SUCCESS: { label: '部分成功', tagType: 'warning' },
  FAILED: { label: '执行失败', tagType: 'danger' },
  CANCELLED: { label: '已取消', tagType: 'info' },
};

const COMMIT_MODE_LABEL_MAP: Record<AsyncTaskCommitMode, string> = {
  PARTIAL_COMMIT: '分批提交',
  VALIDATE_ALL_FIRST: '全检提交',
  READ_ONLY: '只读导出',
};

const ACTIVE_STATUS_SET = new Set<AsyncTaskStatus>(['PENDING', 'RUNNING']);

/**
 * 判断任务状态是否仍处于未决运行态（PENDING / RUNNING）。
 *
 * @param status 任务执行状态
 * @returns 仍处于未决态返回 `true`
 */
export function isActiveTaskStatus(status?: string | null): boolean {
  if (!status) {
    return false;
  }
  return ACTIVE_STATUS_SET.has(status as AsyncTaskStatus);
}

/**
 * 判断任务状态是否已进入不可逆终态。
 *
 * @param status 任务执行状态
 * @returns 处于终态返回 `true`
 */
export function isTerminalTaskStatus(status?: string | null): boolean {
  return Boolean(status) && !isActiveTaskStatus(status);
}

/**
 * 解析任务类型对应的展示文案与标签色阶。
 *
 * @param taskType 任务业务大类
 */
export function resolveTaskTypeMeta(taskType?: string | null): TaskTagMeta {
  if (taskType && taskType in TASK_TYPE_META_MAP) {
    return TASK_TYPE_META_MAP[taskType as AsyncTaskType];
  }
  return { label: taskType || '未知', tagType: 'info' };
}

/**
 * 解析任务 6 态执行状态对应的展示文案与标签色阶。
 *
 * @param status 任务状态
 */
export function resolveTaskStatusMeta(status?: string | null): TaskTagMeta {
  if (status && status in TASK_STATUS_META_MAP) {
    return TASK_STATUS_META_MAP[status as AsyncTaskStatus];
  }
  return { label: status || '未知', tagType: 'info' };
}

/**
 * 解析事务提交模式展示名称。
 *
 * @param commitMode 提交模式编码
 */
export function resolveCommitModeLabel(commitMode?: string | null): string {
  if (commitMode && commitMode in COMMIT_MODE_LABEL_MAP) {
    return COMMIT_MODE_LABEL_MAP[commitMode as AsyncTaskCommitMode];
  }
  return commitMode || '--';
}

/**
 * 将进度百分比夹紧至 `[0, 100]` 整数范围。
 *
 * @param progress 原始进度值
 */
export function clampTaskProgress(progress?: number | null): number {
  const num = Number(progress ?? 0);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round(num)));
}

/**
 * 将任务字节大小格式化为人类可读文本。
 *
 * @param bytes 字节数
 */
export function formatTaskFileSize(bytes?: number | null): string {
  const normalized = Number(bytes ?? 0);
  if (!Number.isFinite(normalized) || normalized <= 0) {
    return '--';
  }
  if (normalized < 1024) {
    return `${normalized} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = normalized / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[idx] ?? 'KB'}`;
}

function parseServerDateTime(raw?: string | null): number | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Date.parse(trimmed.replace(' ', 'T'));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * 计算并格式化任务执行耗时（起止时间缺失时安全返回 `--`）。
 *
 * @param startedAt  开始执行时间
 * @param finishedAt 终态完成时间
 */
export function formatTaskDuration(startedAt?: string | null, finishedAt?: string | null): string {
  const startMs = parseServerDateTime(startedAt);
  if (startMs === null) {
    return '--';
  }
  const endMs = parseServerDateTime(finishedAt);
  if (endMs === null) {
    return '进行中';
  }
  const diffSeconds = Math.max(0, Math.floor((endMs - startMs) / 1000));
  if (diffSeconds < 60) {
    return `${diffSeconds} 秒`;
  }
  const minutes = Math.floor(diffSeconds / 60);
  const seconds = diffSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分`;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes > 0 ? `${hours} 小时 ${restMinutes} 分` : `${hours} 小时`;
}

/**
 * 将后端脱敏参数摘要映射表格式化为只读键值对条目列表。
 *
 * @param paramsDisplay 脱敏后的参数摘要对象
 */
export function formatParamsDisplayEntries(
  paramsDisplay?: Readonly<Record<string, unknown>> | null,
): Array<{ key: string; value: string }> {
  if (!paramsDisplay) {
    return [];
  }
  const entries: Array<{ key: string; value: string }> = [];
  for (const [key, val] of Object.entries(paramsDisplay)) {
    if (val === undefined || val === null || val === '') {
      continue;
    }
    const text =
      typeof val === 'string'
        ? val
        : Array.isArray(val)
          ? val.map(item => String(item)).join('、')
          : JSON.stringify(val);
    if (text) {
      entries.push({ key, value: text });
    }
  }
  return entries;
}

/**
 * 请求本人任务现签产物直链，经 `[U32]` `isSafeDownloadUrl` 校验后直接触发浏览器原生落盘下载（零内存 Blob 堆积）。
 *
 * @param taskId 任务主键
 * @returns 现签下载元信息
 */
export async function downloadTaskArtifactSafely(taskId: string): Promise<TaskDownloadUrlVO> {
  const vo = await getMyTaskDownloadUrl(taskId);
  if (!isSafeDownloadUrl(vo.url)) {
    throw new Error('后端返回的产物下载地址未通过安全协议校验');
  }
  const triggered = triggerUrlDownload(vo.url, vo.filename);
  if (!triggered) {
    throw new Error('当前环境无法触发文件安全直链下载');
  }
  return vo;
}
