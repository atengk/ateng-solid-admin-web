import { ElMessage } from 'element-plus';
import type {
  GracePeriodHours,
  OpenAppStatus,
  OpenPlatformScopeDefinition,
  OpenWebhookDeliveryStatus,
  OpenWebhookEventDefinition,
  OpenWebhookLogVO,
  OpenWebhookStatus,
} from './api/openPlatform';

/**
 * 开放平台管理台权限码、状态语义映射、宽限剩余计算、自定义头校验与脱敏格式化纯函数。
 *
 * @author Ateng
 * @since 2026-12-12
 */

/**
 * 开放平台菜单按钮权限码（对齐服务端 sys_menu 55001 ~ 55007）。
 */
export const OPEN_PLATFORM_PERMS = {
  LIST: 'ext:open-platform:list',
  CREATE: 'ext:open-platform:create',
  UPDATE: 'ext:open-platform:update',
  DELETE: 'ext:open-platform:delete',
  ROTATE_SECRET: 'ext:open-platform:rotate-secret',
  WEBHOOK: 'ext:open-platform:webhook',
  LOG: 'ext:open-platform:log',
} as const;

export const DEFAULT_RATE_LIMIT_PER_MINUTE = 600;
export const DEFAULT_WEBHOOK_TIMEOUT_MS = 5000;
export const MIN_WEBHOOK_TIMEOUT_MS = 1000;
export const MAX_WEBHOOK_TIMEOUT_MS = 30_000;
export const DEFAULT_WEBHOOK_MAX_RETRIES = 5;
export const MAX_CUSTOM_HEADER_COUNT = 20;

export interface SelectOption<T> {
  label: string;
  value: T;
  hint?: string;
}

export interface TagVisualMeta {
  label: string;
  tagType: 'success' | 'warning' | 'danger' | 'info' | 'primary';
  effect: 'light' | 'plain' | 'dark';
}

export const GRACE_PERIOD_OPTIONS: readonly SelectOption<GracePeriodHours>[] = [
  { label: '0 小时（立即作废旧密钥）', value: 0, hint: '不保留副密钥，在线对接方会立即切失败' },
  { label: '1 小时', value: 1 },
  { label: '6 小时', value: 6 },
  { label: '24 小时（推荐默认）', value: 24 },
  { label: '72 小时', value: 72 },
];

export const APP_STATUS_OPTIONS: readonly SelectOption<OpenAppStatus>[] = [
  { label: '正常', value: 0 },
  { label: '停用', value: 1 },
];

export const WEBHOOK_STATUS_OPTIONS: readonly SelectOption<OpenWebhookStatus>[] = [
  { label: '正常启用', value: 'ACTIVE' },
  { label: '已停用', value: 'DISABLED' },
  { label: '已熔断', value: 'CIRCUIT_OPEN' },
];

export const WEBHOOK_DELIVERY_STATUS_OPTIONS: readonly SelectOption<OpenWebhookDeliveryStatus>[] = [
  { label: '投递成功', value: 'SUCCESS' },
  { label: '待退避重试', value: 'PENDING_RETRY' },
  { label: '重试投递中', value: 'RETRYING' },
  { label: '死信', value: 'DEAD_LETTER' },
];

export const WEBHOOK_LOG_TYPE_OPTIONS: readonly SelectOption<0 | 1>[] = [
  { label: '正式', value: 0 },
  { label: '测试', value: 1 },
];

export const HTTP_METHOD_OPTIONS: readonly string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * 禁止用户通过 customHeaders 注入的协议保留头及内部穿透头（全小写）。
 */
export const RESERVED_WEBHOOK_HEADER_NAMES = new Set<string>([
  'host',
  'connection',
  'content-length',
  'content-type',
  'transfer-encoding',
  'user-agent',
  'authorization',
  'cookie',
  'proxy-authorization',
  'satoken-admin',
  'same-token',
  'x-tenant-id',
  'x-forwarded-for',
  'x-real-ip',
  'x-webhook-id',
  'x-webhook-delivery-id',
  'x-webhook-timestamp',
  'x-webhook-signature',
  'x-app-key',
  'x-timestamp',
  'x-nonce',
  'x-signature',
]);

export const RESERVED_WEBHOOK_HEADER_PREFIXES = ['x-webhook-'] as const;

const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const CONTROL_CHAR_PATTERN = /[\r\n\0]/;

/**
 * 解析开放应用状态标签样式。
 *
 * @param status 应用状态（0 正常，1 停用）
 * @returns 标签渲染元信息
 */
export function resolveAppStatusMeta(status?: OpenAppStatus | number | null): TagVisualMeta {
  if (status === 1) {
    return { label: '停用', tagType: 'info', effect: 'plain' };
  }
  return { label: '正常', tagType: 'success', effect: 'light' };
}

/**
 * 解析出站 Webhook 端点状态标签样式（熔断态显式拼接跳过计数）。
 *
 * @param status       端点运行状态
 * @param skippedCount 熔断期静默跳过计数
 * @returns 标签渲染元信息
 */
export function resolveWebhookStatusMeta(
  status?: OpenWebhookStatus | string | null,
  skippedCount = 0,
): TagVisualMeta {
  if (status === 'CIRCUIT_OPEN') {
    const safeSkipped = Number.isFinite(skippedCount) ? Math.max(0, Math.trunc(skippedCount)) : 0;
    return {
      label: `已熔断 (跳过 ${safeSkipped} 次)`,
      tagType: 'danger',
      effect: 'dark',
    };
  }
  if (status === 'DISABLED') {
    return { label: '已停用', tagType: 'info', effect: 'plain' };
  }
  return { label: '正常', tagType: 'success', effect: 'light' };
}

/**
 * 解析 Webhook 投递台账状态标签样式。
 *
 * @param status 投递终态或中间态
 * @returns 标签渲染元信息
 */
export function resolveDeliveryStatusMeta(
  status?: OpenWebhookDeliveryStatus | string | null,
): TagVisualMeta {
  switch (status) {
    case 'SUCCESS':
      return { label: '投递成功', tagType: 'success', effect: 'light' };
    case 'PENDING_RETRY':
      return { label: '待退避重试', tagType: 'warning', effect: 'light' };
    case 'RETRYING':
      return { label: '重试投递中', tagType: 'primary', effect: 'plain' };
    default:
      return { label: '死信', tagType: 'danger', effect: 'light' };
  }
}

/**
 * 根据 HTTP 响应状态码映射标签语义色。
 *
 * @param code HTTP 状态码
 * @returns Element Plus Tag 类型
 */
export function resolveHttpStatusTagType(
  code?: number | null,
): 'success' | 'warning' | 'danger' | 'info' {
  if (typeof code !== 'number' || !Number.isFinite(code) || code <= 0) {
    return 'info';
  }
  if (code >= 200 && code < 300) {
    return 'success';
  }
  if (code >= 400 && code < 500) {
    return 'warning';
  }
  if (code >= 500) {
    return 'danger';
  }
  return 'info';
}

/**
 * 根据开放平台业务错误码映射标签语义色。
 *
 * @param bizCode 业务结果码
 * @returns Element Plus Tag 类型
 */
export function resolveBizCodeTagType(bizCode?: number | null): 'success' | 'danger' | 'info' {
  if (typeof bizCode !== 'number' || !Number.isFinite(bizCode) || bizCode <= 0) {
    return 'info';
  }
  return bizCode === 200 ? 'success' : 'danger';
}

/**
 * 判断出站 Webhook 投递台账记录是否允许管理员执行不可变重放。
 * 仅允许正式投递（isTest !== 1）且非 SUCCESS、非 RETRYING 状态触发重放。
 *
 * @param row 投递台账摘要
 * @returns 允许重放返回 true
 */
export function canReplayWebhookLog(
  row?: Pick<OpenWebhookLogVO, 'isTest' | 'deliveryStatus'> | null,
): boolean {
  if (!row) {
    return false;
  }
  return (
    row.isTest !== 1 && row.deliveryStatus !== 'SUCCESS' && row.deliveryStatus !== 'RETRYING'
  );
}

/**
 * 计算副密钥宽限期剩余可读时长文案。
 *
 * @param expireTime 后端返回的过期时间字符串（yyyy-MM-dd HH:mm:ss）
 * @param nowMs      基准时间戳（默认当前系统时间）
 * @returns 人类可读的剩余时长摘要
 */
export function formatSecondaryGraceRemaining(
  expireTime?: string | null,
  nowMs = Date.now(),
): string {
  const raw = expireTime?.trim();
  if (!raw) {
    return '宽限中';
  }
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const expireMs = Date.parse(normalized);
  if (!Number.isFinite(expireMs)) {
    return '宽限中';
  }
  const diffMs = expireMs - nowMs;
  if (diffMs <= 0) {
    return '已过期';
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) {
    return '不足 1 分钟';
  }
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `剩余 ${days} 天 ${hours} 小时` : `剩余 ${days} 天`;
  }
  if (hours > 0) {
    return minutes > 0 ? `剩余 ${hours} 小时 ${minutes} 分钟` : `剩余 ${hours} 小时`;
  }
  return `剩余 ${minutes} 分钟`;
}

/**
 * 格式化毫秒耗时为易读文本。
 *
 * @param durationMs 耗时毫秒数
 * @returns 格式化文本或 '--'
 */
export function formatDurationMs(durationMs?: number | null): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return '--';
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)} ms`;
  }
  return `${(durationMs / 1000).toFixed(2)} s`;
}

/**
 * 安全美化 JSON 字符串（仅用于纯文本 `<pre>` 渲染，解析失败原样返回）。
 *
 * @param raw 原始 JSON 字符串
 * @returns 格式化 JSON 文本
 */
export function formatJsonPretty(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return '';
  }
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return raw ?? '';
  }
}

/**
 * 按业务分组归类服务端返回的 Scope 目录。
 *
 * @param scopes 原始 Scope 目录列表
 * @returns 按组聚合的有序清单
 */
export function groupScopesByCategory(
  scopes: readonly OpenPlatformScopeDefinition[],
): Array<{ group: string; items: OpenPlatformScopeDefinition[] }> {
  const map = new Map<string, OpenPlatformScopeDefinition[]>();
  for (const item of scopes) {
    const groupName = item.group?.trim() || '其他能力';
    const bucket = map.get(groupName);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(groupName, [item]);
    }
  }
  return Array.from(map.entries(), ([group, items]) => ({ group, items }));
}

/**
 * 按业务分组归类服务端返回的 Webhook 事件目录。
 *
 * @param events 原始事件目录列表
 * @returns 按组聚合的有序清单
 */
export function groupEventsByCategory(
  events: readonly OpenWebhookEventDefinition[],
): Array<{ group: string; items: OpenWebhookEventDefinition[] }> {
  const map = new Map<string, OpenWebhookEventDefinition[]>();
  for (const item of events) {
    const groupName = item.group?.trim() || '其他事件';
    const bucket = map.get(groupName);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(groupName, [item]);
    }
  }
  return Array.from(map.entries(), ([group, items]) => ({ group, items }));
}

export interface CustomHeaderRow {
  key: string;
  value: string;
}

export interface CustomHeaderValidationResult {
  valid: boolean;
  message?: string;
  headers?: Record<string, string>;
}

/**
 * 校验并归一化表单中的自定义出站请求头键值对，阻止注入系统保留头或换行控制字符。
 *
 * @param entries 键值对表单行集合
 * @returns 校验结果及安全请求头映射
 */
export function validateCustomHeaderEntries(
  entries: readonly CustomHeaderRow[],
): CustomHeaderValidationResult {
  const headers: Record<string, string> = {};
  const seenLowerKeys = new Set<string>();
  let count = 0;

  for (const entry of entries) {
    const rawKey = entry.key.trim();
    const rawValue = entry.value.trim();
    if (!rawKey && !rawValue) {
      continue;
    }
    if (!rawKey || !rawValue) {
      return { valid: false, message: '自定义请求头的键名与键值均不能为空' };
    }
    if (CONTROL_CHAR_PATTERN.test(rawKey) || CONTROL_CHAR_PATTERN.test(rawValue)) {
      return { valid: false, message: `请求头 ${rawKey} 不能包含换行或空字符` };
    }
    if (!HEADER_NAME_PATTERN.test(rawKey)) {
      return { valid: false, message: `请求头名称 ${rawKey} 格式不合法` };
    }
    const lowerKey = rawKey.toLowerCase();
    if (
      RESERVED_WEBHOOK_HEADER_NAMES.has(lowerKey) ||
      RESERVED_WEBHOOK_HEADER_PREFIXES.some(prefix => lowerKey.startsWith(prefix))
    ) {
      return {
        valid: false,
        message: `禁止覆盖系统保留或签名请求头：${rawKey}`,
      };
    }
    if (seenLowerKeys.has(lowerKey)) {
      return { valid: false, message: `存在重复的自定义请求头：${rawKey}` };
    }
    seenLowerKeys.add(lowerKey);
    count += 1;
    if (count > MAX_CUSTOM_HEADER_COUNT) {
      return {
        valid: false,
        message: `自定义请求头数量不能超过 ${MAX_CUSTOM_HEADER_COUNT} 个`,
      };
    }
    headers[rawKey] = rawValue;
  }

  return { valid: true, headers };
}

/**
 * 将对象格式自定义请求头转换为表单可编辑键值对数组。
 *
 * @param headers 请求头对象
 * @returns 键值对数组
 */
export function toCustomHeaderRows(headers?: Record<string, string> | null): CustomHeaderRow[] {
  if (!headers || typeof headers !== 'object') {
    return [];
  }
  return Object.entries(headers).map(([key, value]) => ({
    key,
    value: value ?? '',
  }));
}

/**
 * 安全写入剪贴板并弹出一致的反馈提示。
 *
 * @param text           待复制纯文本
 * @param successMessage 成功提示文案
 * @returns 写入成功返回 true，不支持或失败返回 false
 */
export async function copyPlainText(text: string, successMessage: string): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(trimmed);
      ElMessage.success(successMessage);
      return true;
    }
    ElMessage.warning('当前浏览器环境不支持自动复制，请手动选择复制');
    return false;
  } catch {
    ElMessage.warning('剪贴板写入被拒绝，请手动选择复制');
    return false;
  }
}
