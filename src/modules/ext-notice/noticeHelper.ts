import {
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  DEFAULT_RANGE_PICKER_TIME,
  resetQueryDateRange,
} from '@/utils/dateRange';
import type {
  ExtNoticeVO,
  NoticeLevel,
  NoticeSseEnvelopeVO,
  NoticeStatus,
  NoticeTargetType,
  NoticeType,
} from './api/notice';

/**
 * 通知公告与站内信扩展共享常量、生命周期校验、防外链路由校验与 SSE 帧解析纯函数。
 *
 * @author Ateng
 * @since 2026-12-05
 */

/**
 * 单次批量删除最大允许勾选数量（对齐后端 batchDeleteMaxSize=50）。
 */
export const MAX_BATCH_DELETE_COUNT = 50;

/**
 * 顶栏铃铛抽屉默认展示的最近通知数量上限。
 */
export const RECENT_INBOX_LIMIT = 8;

/**
 * 通知 SSE 实时通道相对路径（严禁拼接查询参数令牌）。
 */
export const NOTICE_SSE_STREAM_PATH = '/admin/ext/notice/stream';

/**
 * 未启用实时通道或断线降级时的未读计数轮询周期（60 秒）。
 */
export const NOTICE_POLL_INTERVAL_MS = 60_000;

/**
 * 通知实时通道未启用或无权访问业务错误码（ExtNoticeResultCode.NOTICE_REALTIME_FORBIDDEN）。
 */
export const NOTICE_REALTIME_FORBIDDEN_CODE = 111009;

/**
 * 站内跳转路由允许的最大长度。
 */
export const MAX_BIZ_URL_LENGTH = 255;

export const NOTICE_QUERY_PICKER_TIME = DEFAULT_RANGE_PICKER_TIME;
export const createNoticeTimeRangeBinding = createDateTimeRangeBinding;
export const resetNoticeDateRange = resetQueryDateRange;
export const buildNoticeTimeShortcuts = buildDateTimeShortcuts;

export type NoticeTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type NoticeTagEffect = 'light' | 'plain' | 'dark';

export interface NoticeEnumMeta {
  label: string;
  tagType: NoticeTagType;
  effect: NoticeTagEffect;
}

const NOTICE_TYPE_META: Record<NoticeType, NoticeEnumMeta> = {
  ANNOUNCEMENT: { label: '公告', tagType: 'primary', effect: 'light' },
  MESSAGE: { label: '站内信', tagType: 'info', effect: 'light' },
};

const NOTICE_LEVEL_META: Record<NoticeLevel, NoticeEnumMeta> = {
  NORMAL: { label: '普通', tagType: 'info', effect: 'plain' },
  IMPORTANT: { label: '重要', tagType: 'warning', effect: 'light' },
  URGENT: { label: '紧急', tagType: 'danger', effect: 'light' },
};

const NOTICE_STATUS_META: Record<NoticeStatus, NoticeEnumMeta> = {
  DRAFT: { label: '草稿', tagType: 'info', effect: 'light' },
  SCHEDULED: { label: '待发布', tagType: 'warning', effect: 'light' },
  PUBLISHED: { label: '已发布', tagType: 'success', effect: 'light' },
  REVOKED: { label: '已撤回', tagType: 'danger', effect: 'plain' },
};

const NOTICE_TARGET_TYPE_META: Record<NoticeTargetType, NoticeEnumMeta> = {
  ALL: { label: '全员', tagType: 'primary', effect: 'plain' },
  DEPT: { label: '指定部门', tagType: 'success', effect: 'plain' },
  ROLE: { label: '指定角色', tagType: 'warning', effect: 'plain' },
  USER: { label: '指定人员', tagType: 'info', effect: 'plain' },
};

export interface BizUrlValidationResult {
  valid: boolean;
  normalized: string | null;
  message?: string;
}

function hasWhitespaceOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || /\s/.test(value[i]!)) {
      return true;
    }
  }
  return false;
}

/**
 * 校验并归一化站内跳转路径（与后端 ExtNoticeContextSupport.validateAndNormalizeBizUrl 同源约束）：
 * 仅允许单斜杠开头的站内相对路径，禁止外链协议头、双斜杠、路径穿越、查询串、片段或控制空白符。
 *
 * @param rawBizUrl 原始输入路径
 * @returns 校验结果与归一化路径
 */
export function validateNoticeBizUrl(rawBizUrl?: string | null): BizUrlValidationResult {
  const trimmed = typeof rawBizUrl === 'string' ? rawBizUrl.trim() : '';
  if (!trimmed) {
    return { valid: true, normalized: null };
  }
  if (trimmed.length > MAX_BIZ_URL_LENGTH) {
    return {
      valid: false,
      normalized: null,
      message: `站内跳转路径长度不能超过 ${MAX_BIZ_URL_LENGTH} 个字符`,
    };
  }
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes(':') ||
    trimmed.includes('#') ||
    hasWhitespaceOrControlChar(trimmed)
  ) {
    return {
      valid: false,
      normalized: null,
      message: '仅允许以单斜杠开头的合法站内路由（如 /system/user），禁止外链、参数或特殊符号',
    };
  }
  return { valid: true, normalized: trimmed };
}

/**
 * 判断通知是否携带安全可跳转的站内路由。
 *
 * @param bizUrl 原始站内跳转路径
 * @returns 校验通过且非空时返回 true
 */
export function canNavigateNoticeBizUrl(bizUrl?: string | null): bizUrl is string {
  const result = validateNoticeBizUrl(bizUrl);
  return result.valid && Boolean(result.normalized);
}

/**
 * 解析兼容 Jackson Long 字符串的计数值。
 *
 * @param value 原始数字或数字字符串
 * @returns 非负整数；空或非法值返回 null
 */
export function resolveNoticeCount(value?: number | string | null): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : null;
  }
  return null;
}

/**
 * 格式化管理列表的已读统计文本（全员广播展示已读人数，定向展示已读/快照基数）。
 *
 * @param row 通知管理视图行
 * @returns 人类可读的已读统计字符串
 */
export function formatNoticeReadSummary(
  row: Pick<ExtNoticeVO, 'status' | 'targetType' | 'readCount' | 'snapshotRecipientCount'>,
): string {
  if (row.status === 'DRAFT' || row.status === 'SCHEDULED') {
    return '--';
  }
  const readCount = resolveNoticeCount(row.readCount) ?? 0;
  if (row.targetType === 'ALL') {
    return `${readCount} (全员)`;
  }
  const snapshot = resolveNoticeCount(row.snapshotRecipientCount) ?? 0;
  return `${readCount} / ${snapshot}`;
}

export function canEditNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'DRAFT' || status === 'SCHEDULED';
}

export function canPublishNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'DRAFT';
}

export function canCancelScheduleNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'SCHEDULED';
}

export function canRevokeNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'PUBLISHED';
}

export function canDeleteNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'DRAFT' || status === 'REVOKED';
}

export function canViewReceiptsNotice(status?: NoticeStatus | string | null): boolean {
  return status === 'PUBLISHED' || status === 'REVOKED';
}

export function resolveNoticeTypeMeta(code?: string | null): NoticeEnumMeta {
  const key = (code ?? '').trim().toUpperCase() as NoticeType;
  return NOTICE_TYPE_META[key] ?? { label: code || '--', tagType: 'info', effect: 'plain' };
}

export function resolveNoticeLevelMeta(code?: string | null): NoticeEnumMeta {
  const key = (code ?? '').trim().toUpperCase() as NoticeLevel;
  return NOTICE_LEVEL_META[key] ?? { label: code || '--', tagType: 'info', effect: 'plain' };
}

export function resolveNoticeStatusMeta(code?: string | null): NoticeEnumMeta {
  const key = (code ?? '').trim().toUpperCase() as NoticeStatus;
  return NOTICE_STATUS_META[key] ?? { label: code || '--', tagType: 'info', effect: 'plain' };
}

export function resolveNoticeTargetTypeMeta(code?: string | null): NoticeEnumMeta {
  const key = (code ?? '').trim().toUpperCase() as NoticeTargetType;
  return NOTICE_TARGET_TYPE_META[key] ?? { label: code || '--', tagType: 'info', effect: 'plain' };
}

/**
 * 校验本地选择的定时发布时间是否严格晚于当前时刻。
 *
 * @param rawTime 格式化时间字符串（YYYY-MM-DD HH:mm:ss）
 * @param nowMs   当前基准毫秒时间戳（支持单测注入）
 * @returns 严格晚于当前时间返回 true
 */
export function isFutureScheduleTime(rawTime?: string | null, nowMs = Date.now()): boolean {
  const trimmed = rawTime?.trim();
  if (!trimmed) {
    return false;
  }
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) && timestamp > nowMs;
}

/**
 * SSE 增量文本流解析事件数据结构。
 */
export interface ParsedSseEvent {
  event: string;
  data: string;
}

/**
 * 解析一条完整 `event: notice` 的 JSON 载荷为轻量通知信封对象。
 *
 * @param rawData SSE `data:` 拼接后的 JSON 文本
 * @returns 解析成功返回信封对象，非合法通知信封返回 null
 */
export function parseNoticeSseEnvelope(rawData: string): NoticeSseEnvelopeVO | null {
  const trimmed = rawData.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as Partial<NoticeSseEnvelopeVO> | null;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const noticeId = parsed.noticeId != null ? String(parsed.noticeId).trim() : '';
    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    if (!noticeId || !title) {
      return null;
    }
    return {
      noticeId,
      title,
      noticeType: parsed.noticeType === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT' : 'MESSAGE',
      level:
        parsed.level === 'IMPORTANT' || parsed.level === 'URGENT' ? parsed.level : 'NORMAL',
      publishTime: typeof parsed.publishTime === 'string' ? parsed.publishTime : null,
      bizUrl: typeof parsed.bizUrl === 'string' ? parsed.bizUrl : null,
    };
  } catch {
    return null;
  }
}

/**
 * 创建可增量喂入分块文本的 SSE 帧解析器，自动忽略 `:keepalive` 注释行并兼容 `\r\n`/`\n` 分隔符。
 *
 * @param onEvent 每完成一个完整 SSE 帧时触发的回调
 * @returns `feed(chunk)` 与 `flush()` 控制句柄
 */
export function createSseFrameParser(onEvent: (event: ParsedSseEvent) => void) {
  let buffer = '';
  let currentEvent = 'message';
  let dataLines: string[] = [];

  function dispatchPending(): void {
    if (dataLines.length === 0) {
      currentEvent = 'message';
      return;
    }
    onEvent({
      event: currentEvent,
      data: dataLines.join('\n'),
    });
    currentEvent = 'message';
    dataLines = [];
  }

  function processLine(rawLine: string): void {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatchPending();
      return;
    }
    if (line.startsWith(':')) {
      // 忽略服务端心跳注释帧（如 :keepalive）
      return;
    }
    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    const rawValue = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

    if (field === 'event') {
      currentEvent = value.trim() || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  return {
    feed(chunk: string): void {
      buffer += chunk;
      let newlineIndex = buffer.indexOf('\n');
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        processLine(line);
        newlineIndex = buffer.indexOf('\n');
      }
    },
    flush(): void {
      if (buffer.length > 0) {
        processLine(buffer);
        buffer = '';
      }
      dispatchPending();
    },
  };
}
