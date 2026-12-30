import { BusinessException } from '@atengk/core';
import { ElMessage } from 'element-plus';
import {
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  DEFAULT_RANGE_PICKER_TIME,
  resetQueryDateRange,
} from '@/utils/dateRange';
import { resolveContextualErrorMessage } from '@/utils/http';
import type {
  ExtFileVO,
  FileAccessUrlVO,
  FileBizScope,
  FileShareStatus,
  FileShareVO,
} from './api/file';

/**
 * 文件管理扩展模块共享纯函数与展示格式化工具。
 *
 * @author Ateng
 * @since 2026-12-04
 */

/**
 * 文件管理扩展权限编码常量（与后端 sys_menu 51001~51005 对齐）。
 */
export const FILE_PERMS = {
  LIST: 'ext:file:list',
  UPLOAD: 'ext:file:upload',
  DOWNLOAD: 'ext:file:download',
  DELETE: 'ext:file:delete',
  SHARE_MANAGE: 'ext:file:share:manage',
} as const;

/**
 * 单次批量删除最大允许勾选数量（对齐后端 50 条上限）。
 */
export const MAX_BATCH_DELETE_COUNT = 50;

/**
 * 外链分享默认有效天数、上限天数与最大下载次数上限（对齐 SolidExtFileProperties 默认配置）。
 */
export const FILE_SHARE_DEFAULT_EXPIRE_DAYS = 7;
export const FILE_SHARE_MAX_EXPIRE_DAYS = 30;
export const FILE_SHARE_MAX_DOWNLOADS_CAP = 10_000;
export const FILE_SHARE_EXPIRE_PRESET_DAYS = [1, 3, 7, 15, 30] as const;

/**
 * 文件业务空间域筛选选项。
 */
export const FILE_BIZ_SCOPE_OPTIONS: readonly { label: string; value: FileBizScope }[] = [
  { label: '后台台账', value: 'LEDGER' },
  { label: '个人快传', value: 'PERSONAL_DROP' },
];

/**
 * 外链分享状态筛选选项。
 */
export const FILE_SHARE_STATUS_OPTIONS: readonly { label: string; value: FileShareStatus }[] = [
  { label: '生效中', value: 'ACTIVE' },
  { label: '已撤销', value: 'REVOKED' },
];

/**
 * 外链分享与空间域错误码文案映射（110010 ~ 110016）。
 */
export const FILE_RESULT_CODE_MESSAGES: Readonly<Record<number, string>> = {
  110010: '外链分享不存在或已失效',
  110011: '外链分享已过期或已撤销',
  110012: '外链分享已达到最大下载次数上限',
  110013: '提取码不正确',
  110014: '提取码连续错误次数过多，请稍后再试',
  110015: '外链分享参数配置不合法，请检查有效期、提取码或下载上限',
  110016: '个人空间仅允许操作本人上传的个人快传文件',
};

const EXTRACT_CODE_REGEX = /^[a-zA-Z0-9]{4,8}$/;
const EXTRACT_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/**
 * 纯文本在线预览允许的最大字节体积（2MB）。
 */
export const TEXT_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

/**
 * 支持原生预览的图片扩展名集合。
 */
export const IMAGE_PREVIEW_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']);

/**
 * 支持纯文本转义预览的文本扩展名集合。
 */
export const TEXT_PREVIEW_EXTENSIONS = new Set(['txt', 'csv', 'md', 'json']);

export const FILE_QUERY_PICKER_TIME = DEFAULT_RANGE_PICKER_TIME;
export const createFileTimeRangeBinding = createDateTimeRangeBinding;
export const resetFileDateRange = resetQueryDateRange;
export const buildFileTimeShortcuts = buildDateTimeShortcuts;

/**
 * 支持的原生安全预览形态。
 */
export type FilePreviewKind = 'image' | 'pdf' | 'text' | 'unsupported';

/**
 * 根据文件扩展名、分类、MIME 与体积判断支持的原生安全预览方式。
 *
 * @param file 文件台账或预览元数据
 * @returns 预览类型（image / pdf / text / unsupported）
 */
export function resolveFilePreviewKind(
  file: Pick<ExtFileVO, 'fileExt' | 'fileCategory' | 'fileSize' | 'contentType'> | null | undefined,
): FilePreviewKind {
  if (!file) {
    return 'unsupported';
  }
  const ext = (file.fileExt ?? '').trim().toLowerCase();
  const mime = (file.contentType ?? '').trim().toLowerCase();
  if (file.fileCategory === 'IMAGE' || IMAGE_PREVIEW_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (ext === 'pdf' || mime === 'application/pdf') {
    return 'pdf';
  }
  if (TEXT_PREVIEW_EXTENSIONS.has(ext) && Number(file.fileSize ?? 0) <= TEXT_PREVIEW_MAX_BYTES) {
    return 'text';
  }
  return 'unsupported';
}

/**
 * 判断指定文件是否允许触发原生在线预览。
 *
 * @param file 文件台账记录
 * @returns 支持原生预览返回 `true`
 */
export function isFilePreviewSupported(
  file: Pick<ExtFileVO, 'fileExt' | 'fileCategory' | 'fileSize' | 'contentType'> | null | undefined,
): boolean {
  return resolveFilePreviewKind(file) !== 'unsupported';
}

/**
 * 解析后端返回的文件字节大小（兼容 Jackson Long 序列化为字符串的场景）。
 *
 * @param bytes 文件字节数（数字或数字字符串）
 * @returns 非负有限数值；非法或空值返回 `null`
 */
export function parseFileSize(bytes?: number | string | null): number | null {
  if (typeof bytes === 'number') {
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null;
  }
  if (typeof bytes === 'string') {
    const trimmed = bytes.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

/**
 * 格式化文件字节体积为人类可读文本（保留两位小数，使用紧凑单位）。
 *
 * @param bytes 文件字节数（数字或数字字符串）
 * @returns 格式化结果，非法或空值返回 `'--'`
 */
export function formatFileSize(bytes?: number | string | null): string {
  const normalized = parseFileSize(bytes);
  if (normalized === null) {
    return '--';
  }
  if (normalized < 1024) {
    return `${normalized} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = normalized / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[unitIndex] ?? 'KB'}`;
}

/**
 * 格式化链接复制到剪贴板后的差异化提示文案。
 *
 * @param access 访问链接响应模型
 * @returns 明确的中文反馈文案
 */
export function formatCopyAccessUrlMessage(access: Pick<FileAccessUrlVO, 'urlType' | 'expireAt'>): string {
  if (access.urlType === 'PUBLIC_DIRECT') {
    return '已复制公开直链（永久有效）';
  }
  const expireAt = access.expireAt?.trim();
  return expireAt ? `已复制临时访问链接（有效截止至 ${expireAt}）` : '已复制临时访问链接';
}

/**
 * 解析文件业务空间域展示标签与语义配色。
 *
 * @param bizScope 业务空间域编码（LEDGER / PERSONAL_DROP）
 * @returns 中文标签与 Tag 配色
 */
export function resolveBizScopeMeta(bizScope?: string | null): {
  label: string;
  tagType: 'info' | 'warning';
} {
  if (bizScope?.trim().toUpperCase() === 'PERSONAL_DROP') {
    return { label: '个人快传', tagType: 'warning' };
  }
  return { label: '后台台账', tagType: 'info' };
}

/**
 * 解析文件外链管理列表的综合运行状态（区分撤销、删源失效、已过期、次数耗尽与生效中）。
 *
 * @param share 外链视图对象
 * @param nowMs 当前时间戳（毫秒），默认取 Date.now()
 * @returns 展示标签、Tag 配色与是否允许撤销
 */
export function resolveShareDisplayStatus(
  share: Pick<FileShareVO, 'status' | 'expireTime' | 'maxDownloads' | 'downloadCount' | 'fileDeleted'>,
  nowMs = Date.now(),
): {
  code: 'REVOKED' | 'FILE_DELETED' | 'EXPIRED' | 'EXHAUSTED' | 'ACTIVE';
  label: string;
  tagType: 'info' | 'danger' | 'warning' | 'success';
  revocable: boolean;
} {
  if (share.status === 'REVOKED') {
    return { code: 'REVOKED', label: '已撤销', tagType: 'info', revocable: false };
  }
  if (share.fileDeleted) {
    return { code: 'FILE_DELETED', label: '源文件已删', tagType: 'danger', revocable: true };
  }
  if (share.expireTime) {
    const parsed = Date.parse(share.expireTime.replace(' ', 'T'));
    if (Number.isFinite(parsed) && parsed <= nowMs) {
      return { code: 'EXPIRED', label: '已过期', tagType: 'warning', revocable: true };
    }
  }
  if (
    share.maxDownloads !== null &&
    share.maxDownloads !== undefined &&
    share.downloadCount >= share.maxDownloads
  ) {
    return { code: 'EXHAUSTED', label: '次数耗尽', tagType: 'warning', revocable: true };
  }
  return { code: 'ACTIVE', label: '生效中', tagType: 'success', revocable: true };
}

/**
 * 校验可选外链提取码格式（空串允许，非空须为 4~8 位字母或数字）。
 *
 * @param raw 提取码原文
 * @returns 校验通过返回空串，否则返回中文错误提示
 */
export function validateShareExtractCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (!EXTRACT_CODE_REGEX.test(trimmed)) {
    return '提取码仅支持 4 ~ 8 位字母或数字组合';
  }
  return '';
}

/**
 * 生成易读的随机外链提取码（默认 4 位，规避 0/O/1/I/l 等易混淆字符）。
 *
 * @param length 提取码长度（默认 4）
 * @returns 随机字母数字提取码
 */
export function generateRandomExtractCode(length = 4): string {
  const safeLen = Math.min(8, Math.max(4, Math.trunc(length)));
  const chars: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(safeLen);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < safeLen; i += 1) {
      const idx = (bytes[i] ?? 0) % EXTRACT_CODE_ALPHABET.length;
      chars.push(EXTRACT_CODE_ALPHABET.charAt(idx));
    }
    return chars.join('');
  }
  for (let i = 0; i < safeLen; i += 1) {
    const idx = Math.floor(Math.random() * EXTRACT_CODE_ALPHABET.length);
    chars.push(EXTRACT_CODE_ALPHABET.charAt(idx));
  }
  return chars.join('');
}

/**
 * 组装受控外链的公开访问地址（对齐后端 /public/ext/file/share/{shareCode} 公开端点）。
 *
 * @param shareCode 12 位公开分享短码
 * @returns 可直接复制分发的公开访问地址
 */
export function buildPublicFileShareUrl(shareCode: string): string {
  const cleanCode = shareCode.trim();
  if (!cleanCode) {
    return '';
  }
  const encodedPath = `/public/ext/file/share/${encodeURIComponent(cleanCode)}`;
  const rawBase = String(import.meta.env.VITE_API_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (/^https?:\/\//i.test(rawBase)) {
    return `${rawBase}${encodedPath}`;
  }
  const normalizedPrefix = rawBase ? (rawBase.startsWith('/') ? rawBase : `/${rawBase}`) : '';
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${normalizedPrefix}${encodedPath}`;
  }
  return `${normalizedPrefix}${encodedPath}`;
}

/**
 * 拼装「分享链接 + 提取码」一键分发文案。
 *
 * @param shareUrl    公开分享地址
 * @param extractCode 可选明文提取码
 * @returns 适合直接粘贴发送的文本内容
 */
export function formatShareClipboardBundle(shareUrl: string, extractCode?: string | null): string {
  const cleanUrl = shareUrl.trim();
  const cleanCode = extractCode?.trim();
  if (!cleanCode) {
    return cleanUrl;
  }
  return `分享链接：${cleanUrl}\n提取码：${cleanCode}`;
}

/**
 * 优先使用扩展错误码映射解析文件与外链相关错误提示。
 *
 * @param error    异常对象
 * @param fallback 默认兜底提示
 * @returns 可读中文错误消息
 */
export function resolveFileErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof BusinessException && FILE_RESULT_CODE_MESSAGES[error.code]) {
    return error.msg || FILE_RESULT_CODE_MESSAGES[error.code] || fallback;
  }
  return resolveContextualErrorMessage(error, fallback);
}

function copyTextWithLegacyFallback(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.insetBlockStart = '0';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

/**
 * 将文本写入系统剪贴板（优先 Async Clipboard API，非安全上下文降级兼容并恢复焦点）。
 *
 * @param text           待复制文本
 * @param successMessage 复制成功提示文案
 * @returns 是否写入成功
 */
export async function copyPlainText(text: string, successMessage: string): Promise<boolean> {
  const value = text.trim();
  if (!value) {
    ElMessage.warning('未获取到可复制的内容');
    return false;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      ElMessage.success(successMessage);
      return true;
    }
  } catch {
    // 剪贴板权限受限时尝试降级方案
  }
  if (copyTextWithLegacyFallback(value)) {
    ElMessage.success(successMessage);
    return true;
  }
  ElMessage.warning('当前环境不支持自动写入剪贴板，请手动复制');
  return false;
}

/**
 * 复制文件访问链接到剪贴板，并根据 PUBLIC_DIRECT / PRESIGNED 精准给出有效截止时间提示。
 *
 * @param access 访问链接响应对象
 * @returns 是否写入剪贴板成功
 */
export async function copyFileAccessUrlText(access: FileAccessUrlVO): Promise<boolean> {
  const value = access.url?.trim() ?? '';
  if (!value) {
    ElMessage.warning('未获取到有效的访问链接');
    return false;
  }
  return copyPlainText(value, formatCopyAccessUrlMessage(access));
}

/**
 * 触发浏览器在新窗口或下载流打开目标文件地址。
 *
 * @param url        签发后的访问地址
 * @param fileName   建议下载文件名
 * @param openInline 是否新标签页内联打开
 */
export function triggerBrowserFileOpen(
  url: string,
  fileName?: string,
  openInline = false,
): void {
  if (typeof document === 'undefined') {
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.rel = 'noopener noreferrer';
  if (openInline) {
    anchor.target = '_blank';
  } else if (fileName?.trim()) {
    anchor.download = fileName.trim();
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
