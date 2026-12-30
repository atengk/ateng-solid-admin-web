import { BusinessException } from '@atengk/core';
import type {
  DesktopArch,
  DesktopChannel,
  DesktopDeviceTrustStatus,
  DesktopOsType,
  DesktopReleaseStatus,
  DesktopTarget,
} from './api/desktop';

/**
 * 跨平台桌面端发版与终端治理权限常量、枚举标签映射、业务错误码、
 * SemVer 2.0 校验与比较、HTTPS 下载地址与 Ed25519 Base64 签名纯函数工具。
 *
 * @author Ateng
 * @since 2026-12-30
 */

/** Element Plus 合法标签语义类型（禁止使用 'default' 非法值）。 */
export type DesktopTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** 桌面端扩展 9 项细粒度权限编码（1:1 对齐后端菜单种子 68100~68204）。 */
export const DESKTOP_PERMS = {
  RELEASE_LIST: 'ext:desktop:release:list',
  RELEASE_CREATE: 'ext:desktop:release:create',
  RELEASE_UPDATE: 'ext:desktop:release:update',
  RELEASE_PUBLISH: 'ext:desktop:release:publish',
  RELEASE_DELETE: 'ext:desktop:release:delete',
  DEVICE_LIST: 'ext:desktop:device:list',
  DEVICE_REVOKE: 'ext:desktop:device:revoke',
  DEVICE_WIPE: 'ext:desktop:device:wipe',
  DEVICE_TRUST: 'ext:desktop:device:trust',
} as const;

/** 桌面端扩展业务错误码（独占分段 129000 ~ 129999，实际占用 129001 ~ 129013）。 */
export const DESKTOP_ERROR_CODES = {
  RELEASE_NOT_FOUND: 129001,
  RELEASE_INVALID: 129002,
  RELEASE_DUPLICATE: 129003,
  RELEASE_PUBLISHED_CANNOT_DELETE: 129004,
  RELEASE_DOWNLOAD_URL_INSECURE: 129005,
  DEVICE_NOT_FOUND: 129006,
  DEVICE_REQUEST_INVALID: 129007,
  DEVICE_STATE_INVALID: 129008,
  DEVICE_REVOKED: 129009,
  DEVICE_WIPE_REQUIRED: 129010,
  DEVICE_ALREADY_WIPED: 129011,
  DEVICE_PROOF_INVALID: 129012,
  RELEASE_PLATFORM_ONLY: 129013,
} as const;

/** 已发布版本禁用删除按钮提示语。 */
export const DESKTOP_RELEASE_PUBLISHED_DELETE_TIP = '已发布版本禁止直接删除，请先下线后再操作';

/** 恢复终端信任密钥轮换提示语。 */
export const DESKTOP_DEVICE_TRUST_CONFIRM_TIP =
  '恢复信任将清空该终端既有防伪密钥，迫使终端下次心跳时强制轮换签发全新密钥。确认继续恢复吗？';

/** 发布通道筛选项。 */
export const DESKTOP_CHANNEL_OPTIONS: ReadonlyArray<{ label: string; value: DesktopChannel }> = [
  { label: '正式通道 (stable)', value: 'stable' },
  { label: '测试通道 (beta)', value: 'beta' },
];

/** Tauri 目标系统筛选项。 */
export const DESKTOP_TARGET_OPTIONS: ReadonlyArray<{ label: string; value: DesktopTarget }> = [
  { label: 'Windows', value: 'windows' },
  { label: 'macOS (darwin)', value: 'darwin' },
  { label: 'Linux', value: 'linux' },
];

/** Tauri 目标 CPU 架构筛选项。 */
export const DESKTOP_ARCH_OPTIONS: ReadonlyArray<{ label: string; value: DesktopArch }> = [
  { label: 'x86_64', value: 'x86_64' },
  { label: 'ARM64 (aarch64)', value: 'aarch64' },
];

/** 版本发布状态筛选项。 */
export const DESKTOP_RELEASE_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: DesktopReleaseStatus;
}> = [
  { label: '已发布', value: 0 },
  { label: '草稿/下线', value: 1 },
];

/** 终端操作系统类型筛选项。 */
export const DESKTOP_OS_TYPE_OPTIONS: ReadonlyArray<{ label: string; value: DesktopOsType }> = [
  { label: 'Windows', value: 'WINDOWS' },
  { label: 'macOS', value: 'MACOS' },
  { label: 'Linux', value: 'LINUX' },
];

/** 终端 4 态信任状态筛选项。 */
export const DESKTOP_DEVICE_TRUST_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: DesktopDeviceTrustStatus;
}> = [
  { label: '正常受信任', value: 'ACTIVE' },
  { label: '已吊销', value: 'REVOKED' },
  { label: '待远程擦除', value: 'WIPE_PENDING' },
  { label: '已擦除', value: 'WIPED' },
];

export interface DesktopTagMeta {
  label: string;
  tagType: DesktopTagType;
  effect: 'light' | 'plain';
}

const CHANNEL_META: Readonly<Record<string, DesktopTagMeta>> = {
  stable: { label: 'stable', tagType: 'primary', effect: 'light' },
  beta: { label: 'beta', tagType: 'warning', effect: 'light' },
};

const TARGET_LABELS: Readonly<Record<string, string>> = {
  windows: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

const ARCH_LABELS: Readonly<Record<string, string>> = {
  x86_64: 'x86_64',
  aarch64: 'aarch64',
};

const RELEASE_STATUS_META: Readonly<Record<number, DesktopTagMeta>> = {
  0: { label: '已发布', tagType: 'success', effect: 'light' },
  1: { label: '草稿/下线', tagType: 'info', effect: 'plain' },
};

const OS_TYPE_META: Readonly<Record<string, DesktopTagMeta>> = {
  WINDOWS: { label: 'Windows', tagType: 'primary', effect: 'plain' },
  MACOS: { label: 'macOS', tagType: 'info', effect: 'plain' },
  LINUX: { label: 'Linux', tagType: 'success', effect: 'plain' },
};

const DEVICE_TRUST_STATUS_META: Readonly<Record<string, DesktopTagMeta>> = {
  ACTIVE: { label: '正常受信任', tagType: 'success', effect: 'light' },
  REVOKED: { label: '已吊销', tagType: 'warning', effect: 'light' },
  WIPE_PENDING: { label: '待远程擦除', tagType: 'danger', effect: 'light' },
  WIPED: { label: '已擦除', tagType: 'info', effect: 'plain' },
};

/** 标准 SemVer 2.0 匹配正则（严格对齐后端 DesktopSemVerSupport）。 */
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const NUMERIC_ONLY_PATTERN = /^\d+$/;
const BASE64_COMPACT_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

const MAX_SEMVER_LENGTH = 32;
const MAX_DOWNLOAD_URL_LENGTH = 1024;
const MAX_SIGNATURE_LENGTH = 2048;
const MAX_ACTION_REASON_LENGTH = 255;

export interface ParsedSemVer {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  prereleaseIds: readonly string[];
}

/**
 * 解析并校验 SemVer 2.0 语义版本号（禁止 v 前缀、前导零与构建元数据）。
 *
 * @param raw 原始版本字符串
 * @returns 解析后的语义版本结构；非法返回 null
 */
export function parseSemVer(raw?: string | null): ParsedSemVer | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || trimmed.length > MAX_SEMVER_LENGTH) {
    return null;
  }
  const match = SEMVER_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const prereleaseRaw = match[4];
  const prereleaseIds: string[] = [];
  if (prereleaseRaw) {
    const parts = prereleaseRaw.split('.');
    for (const part of parts) {
      if (NUMERIC_ONLY_PATTERN.test(part) && part.length > 1 && part.startsWith('0')) {
        return null;
      }
      prereleaseIds.push(part);
    }
  }
  return { raw: trimmed, major, minor, patch, prereleaseIds };
}

/**
 * 依据 SemVer 2.0 规范比较两个已解析版本的大小。
 *
 * @returns 小于返回负数，相等返回 0，大于返回正数
 */
export function compareParsedSemVer(left: ParsedSemVer, right: ParsedSemVer): number {
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  if (left.patch !== right.patch) {
    return left.patch - right.patch;
  }
  const leftPre = left.prereleaseIds.length > 0;
  const rightPre = right.prereleaseIds.length > 0;
  if (!leftPre && !rightPre) {
    return 0;
  }
  if (!leftPre) {
    return 1;
  }
  if (!rightPre) {
    return -1;
  }
  const minLen = Math.min(left.prereleaseIds.length, right.prereleaseIds.length);
  for (let i = 0; i < minLen; i += 1) {
    const a = left.prereleaseIds[i] ?? '';
    const b = right.prereleaseIds[i] ?? '';
    if (a === b) {
      continue;
    }
    const aNum = NUMERIC_ONLY_PATTERN.test(a);
    const bNum = NUMERIC_ONLY_PATTERN.test(b);
    if (aNum && bNum) {
      const aBig = BigInt(a);
      const bBig = BigInt(b);
      if (aBig !== bBig) {
        return aBig < bBig ? -1 : 1;
      }
    } else if (aNum) {
      return -1;
    } else if (bNum) {
      return 1;
    } else {
      return a < b ? -1 : 1;
    }
  }
  return left.prereleaseIds.length - right.prereleaseIds.length;
}

/**
 * 校验单个 SemVer 2.0 版本号输入（对齐后端 129002 规则）。
 *
 * @returns 校验失败返回单行中文错误提示；通过返回空字符串
 */
export function validateSemVer(
  raw?: string | null,
  fieldLabel = '版本号',
  required = true,
): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return required ? `请输入${fieldLabel}` : '';
  }
  if (trimmed.length > MAX_SEMVER_LENGTH) {
    return `${fieldLabel}长度不能超过 ${MAX_SEMVER_LENGTH} 个字符`;
  }
  if (!parseSemVer(trimmed)) {
    return `${fieldLabel}须符合 SemVer 2.0 格式（如 1.2.0 或 1.2.0-beta.1）`;
  }
  return '';
}

/**
 * 校验可选最低兼容版本号（非空时须符合 SemVer 2.0 且 <= 当前发布版本号）。
 *
 * @returns 校验失败返回单行中文错误提示；通过返回空字符串
 */
export function validateMinSupportedVersion(
  minSupportedRaw?: string | null,
  versionRaw?: string | null,
): string {
  const trimmedMin = minSupportedRaw?.trim() ?? '';
  if (!trimmedMin) {
    return '';
  }
  const formatErr = validateSemVer(trimmedMin, '最低兼容版本号', false);
  if (formatErr) {
    return formatErr;
  }
  const parsedMin = parseSemVer(trimmedMin);
  const parsedVersion = parseSemVer(versionRaw);
  if (parsedMin && parsedVersion && compareParsedSemVer(parsedMin, parsedVersion) > 0) {
    return '最低兼容版本号不能大于当前发布版本号';
  }
  return '';
}

/**
 * 校验桌面安装包外部下载地址（强制 https:// 协议与有效主机名，<= 1024 字符）。
 *
 * @returns 校验失败返回单行中文错误提示；通过返回空字符串
 */
export function validateDesktopDownloadUrl(rawUrl?: string | null): string {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed) {
    return '请输入安装包 HTTPS 下载地址';
  }
  if (trimmed.length > MAX_DOWNLOAD_URL_LENGTH) {
    return `安装包下载地址长度不能超过 ${MAX_DOWNLOAD_URL_LENGTH} 个字符`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol.toLowerCase() !== 'https:' || !parsed.hostname) {
      return '安装包下载地址必须使用安全的 https:// 协议';
    }
    return '';
  } catch {
    return '安装包下载地址格式不合法，请检查 https:// 链接';
  }
}

/**
 * 校验 Tauri Ed25519 minisign Base64 签名文本（去除空白后须为合法非空 Base64，<= 2048 字符）。
 *
 * @returns 校验失败返回单行中文错误提示；通过返回空字符串
 */
export function validateEd25519Signature(rawSignature?: string | null): string {
  const trimmed = rawSignature?.trim() ?? '';
  if (!trimmed) {
    return '请输入 Ed25519 签名文本';
  }
  if (trimmed.length > MAX_SIGNATURE_LENGTH) {
    return `Ed25519 签名文本长度不能超过 ${MAX_SIGNATURE_LENGTH} 个字符`;
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (!compact || compact.length % 4 !== 0 || !BASE64_COMPACT_PATTERN.test(compact)) {
    return 'Ed25519 签名文本必须为有效的 Base64 编码';
  }
  try {
    if (typeof atob === 'function') {
      const decoded = atob(compact);
      if (!decoded.length) {
        return 'Ed25519 签名文本必须为有效的 Base64 编码';
      }
    }
    return '';
  } catch {
    return 'Ed25519 签名文本必须为有效的 Base64 编码';
  }
}

/**
 * 校验吊销或远程擦除可选操作原因（<= 255 字符）。
 */
export function validateDeviceActionReason(rawReason?: string | null): string {
  const trimmed = rawReason?.trim() ?? '';
  if (trimmed.length > MAX_ACTION_REASON_LENGTH) {
    return `原因说明长度不能超过 ${MAX_ACTION_REASON_LENGTH} 个字符`;
  }
  return '';
}

/** 解析发布通道语义标签。 */
export function resolveDesktopChannelMeta(channel?: string | null): DesktopTagMeta {
  const key = channel?.trim().toLowerCase() ?? '';
  return (
    CHANNEL_META[key] ?? {
      label: key || '未知通道',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/** 解析 Tauri 目标系统中文/通用标签。 */
export function resolveDesktopTargetLabel(target?: string | null): string {
  const key = target?.trim().toLowerCase() ?? '';
  return TARGET_LABELS[key] ?? (target?.trim() || '未知平台');
}

/** 解析 Tauri 目标架构展示标签。 */
export function resolveDesktopArchLabel(arch?: string | null): string {
  const key = arch?.trim().toLowerCase() ?? '';
  return ARCH_LABELS[key] ?? (arch?.trim() || '--');
}

/** 组合展示版本发布行的「平台 / 架构」。 */
export function formatReleasePlatformArch(
  target?: string | null,
  arch?: string | null,
): string {
  return `${resolveDesktopTargetLabel(target)} / ${resolveDesktopArchLabel(arch)}`;
}

/** 解析版本发布状态语义标签。 */
export function resolveDesktopReleaseStatusMeta(status?: number | null): DesktopTagMeta {
  const normalized = Number(status) === 0 ? 0 : 1;
  return (
    RELEASE_STATUS_META[normalized] ?? {
      label: '草稿/下线',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/** 解析桌面终端操作系统标签。 */
export function resolveDesktopOsMeta(osType?: string | null): DesktopTagMeta {
  const key = osType?.trim().toUpperCase() ?? '';
  return (
    OS_TYPE_META[key] ?? {
      label: osType?.trim() || '未知系统',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/** 组合展示终端 OS 与架构摘要。 */
export function formatDeviceOsSummary(
  osType?: string | null,
  osVersion?: string | null,
  arch?: string | null,
): string {
  const osLabel = resolveDesktopOsMeta(osType).label;
  const parts = [osLabel];
  if (osVersion?.trim()) {
    parts.push(osVersion.trim());
  }
  if (arch?.trim()) {
    parts.push(arch.trim());
  }
  return parts.join(' · ');
}

/** 解析桌面终端 4 态信任状态语义标签。 */
export function resolveDesktopTrustStatusMeta(status?: string | null): DesktopTagMeta {
  const key = status?.trim().toUpperCase() ?? '';
  return (
    DEVICE_TRUST_STATUS_META[key] ?? {
      label: key || '未知状态',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/** 判断终端当前状态是否允许执行「仅吊销」（仅 ACTIVE）。 */
export function canRevokeDeviceStatus(status?: string | null): boolean {
  return (status?.trim().toUpperCase() ?? '') === 'ACTIVE';
}

/** 判断终端当前状态是否允许发起「远程擦除」（ACTIVE 或 REVOKED）。 */
export function canWipeDeviceStatus(status?: string | null): boolean {
  const normalized = status?.trim().toUpperCase() ?? '';
  return normalized === 'ACTIVE' || normalized === 'REVOKED';
}

/** 判断终端当前状态是否允许执行「恢复信任」（REVOKED 或 WIPED）。 */
export function canTrustDeviceStatus(status?: string | null): boolean {
  const normalized = status?.trim().toUpperCase() ?? '';
  return normalized === 'REVOKED' || normalized === 'WIPED';
}

/** 判断异常是否命中「已发布桌面版本禁止直接删除（129004）」。 */
export function isDesktopReleasePublishedDeleteError(error: unknown): boolean {
  if (error instanceof BusinessException) {
    return error.code === DESKTOP_ERROR_CODES.RELEASE_PUBLISHED_CANNOT_DELETE;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    return (
      (error as { code?: unknown }).code === DESKTOP_ERROR_CODES.RELEASE_PUBLISHED_CANNOT_DELETE
    );
  }
  return false;
}

/**
 * 安全写入系统剪贴板（基于 Async Clipboard API）。
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = text.trim();
  if (!value || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
