import { ElMessage } from 'element-plus';
import {
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  DEFAULT_RANGE_PICKER_TIME,
  resetQueryDateRange,
} from '@/utils/dateRange';
import type { ExtFileVO, FileAccessUrlVO } from './api/file';

/**
 * 文件管理扩展模块共享纯函数与展示格式化工具。
 *
 * @author Ateng
 * @since 2026-12-04
 */

/**
 * 单次批量删除最大允许勾选数量（对齐后端 50 条上限）。
 */
export const MAX_BATCH_DELETE_COUNT = 50;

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
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      ElMessage.success(formatCopyAccessUrlMessage(access));
      return true;
    }
  } catch {
    // 剪贴板权限拒绝时回落温和提示
  }
  ElMessage.warning('当前环境不支持自动写入剪贴板，请手动复制');
  return false;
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
