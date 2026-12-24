import { BusinessException, formatMaskPhone } from '@atengk/core';
import { DEFAULT_TENANT_ID } from '@/utils/http';
import type {
  MemberClientChannelType,
  MemberGenderValue,
  MemberQrCodeEnvVersion,
  MemberRegisterChannel,
  MemberStatusValue,
} from './api/member';

/**
 * C 端会员中心权限常量、枚举标签映射、业务错误码与纯函数校验工具。
 *
 * @author Ateng
 * @since 2026-12-24
 */

/** Element Plus 标签语义类型（禁止使用 'default' 非法值）。 */
export type MemberTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** 会员中心 10 项细粒度权限编码（1:1 对齐后端菜单种子 66100~66205）。 */
export const MEMBER_PERMS = {
  USER_LIST: 'ext:member:user:list',
  USER_QUERY: 'ext:member:user:query',
  USER_UPDATE: 'ext:member:user:update',
  USER_KICKOUT: 'ext:member:user:kickout',
  CLIENT_LIST: 'ext:member:client:list',
  CLIENT_CREATE: 'ext:member:client:create',
  CLIENT_UPDATE: 'ext:member:client:update',
  CLIENT_DELETE: 'ext:member:client:delete',
  CLIENT_PROBE: 'ext:member:client:probe',
  CLIENT_QRCODE: 'ext:member:client:qrcode',
} as const;

/** 会员中心关键业务错误码（独占号段 127000 ~ 127999）。 */
export const MEMBER_ERROR_CODES = {
  CLIENT_APP_ID_DUPLICATE: 127007,
  CLIENT_PLATFORM_SHARED_FORBIDDEN: 127009,
  CLIENT_HAS_IDENTITIES: 127010,
  CLIENT_SECRET_REQUIRED: 127011,
  WECHAT_QRCODE_FAILED: 127016,
} as const;

/** 精确手机号检索统一占位文案。 */
export const EXACT_PHONE_PLACEHOLDER = '输入完整 11 位手机号精确查询';

/** 精确手机号检索持久提示文案。 */
export const EXACT_PHONE_HINT = '手机号采用确定性加密存储，请输入完整 11 位手机号精确查询';

/** 停用会员二次确认提示语。 */
export const MEMBER_DISABLE_CONFIRM_TIP = '停用将立即踢除全部端在线会话';

/** 终端应用已绑定身份禁止删除提示语。 */
export const CLIENT_DELETE_BOUND_ALERT =
  '该终端应用已绑定会员身份，禁止删除。如需停止接入，请改用「停用」状态开关。';

/** 会员状态下拉选项。 */
export const MEMBER_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: MemberStatusValue }> = [
  { label: '正常', value: 0 },
  { label: '停用', value: 1 },
];

/** 终端应用状态下拉选项。 */
export const MEMBER_CLIENT_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: MemberStatusValue;
}> = [
  { label: '启用', value: 0 },
  { label: '停用', value: 1 },
];

/** 会员注册渠道筛选选项。 */
export const MEMBER_REGISTER_CHANNEL_OPTIONS: ReadonlyArray<{
  label: string;
  value: MemberRegisterChannel;
}> = [
  { label: '微信小程序', value: 'WECHAT_MP' },
  { label: '短信验证码', value: 'SMS' },
  { label: '模拟登录', value: 'MOCK' },
];

/** 终端应用渠道类型选项（首期开放微信小程序）。 */
export const MEMBER_CLIENT_CHANNEL_OPTIONS: ReadonlyArray<{
  label: string;
  value: MemberClientChannelType;
}> = [{ label: '微信小程序', value: 'WECHAT_MP' }];

/** 小程序码目标版本选项。 */
export const MEMBER_QR_ENV_VERSION_OPTIONS: ReadonlyArray<{
  label: string;
  value: MemberQrCodeEnvVersion;
  description: string;
}> = [
  { label: '正式版 (release)', value: 'release', description: '已发布线上正式版' },
  { label: '体验版 (trial)', value: 'trial', description: '当前体验版预览' },
  { label: '开发版 (develop)', value: 'develop', description: '开发调试预览版' },
];

export interface MemberTagMeta {
  label: string;
  tagType: MemberTagType;
  effect: 'light' | 'plain';
}

const REGISTER_CHANNEL_META: Readonly<Record<string, MemberTagMeta>> = {
  WECHAT_MP: { label: '微信小程序', tagType: 'success', effect: 'light' },
  SMS: { label: '短信验证码', tagType: 'primary', effect: 'light' },
  MOCK: { label: '模拟登录', tagType: 'warning', effect: 'plain' },
};

const CLIENT_CHANNEL_META: Readonly<Record<string, MemberTagMeta>> = {
  WECHAT_MP: { label: '微信小程序', tagType: 'success', effect: 'light' },
  WECHAT_APP: { label: '微信移动应用', tagType: 'success', effect: 'plain' },
  APPLE: { label: 'Apple 登录', tagType: 'info', effect: 'plain' },
  ALIPAY_MP: { label: '支付宝小程序', tagType: 'primary', effect: 'plain' },
};

const GENDER_LABELS: Readonly<Record<MemberGenderValue, string>> = {
  0: '男',
  1: '女',
  2: '未知',
};

/**
 * 解析会员性别展示文案。
 */
export function resolveGenderLabel(gender: MemberGenderValue | number): string {
  if (gender === 0 || gender === 1 || gender === 2) {
    return GENDER_LABELS[gender];
  }
  return GENDER_LABELS[2];
}

/**
 * 解析会员注册渠道标签元数据。
 */
export function resolveRegisterChannelMeta(channel?: string | null): MemberTagMeta {
  const key = channel?.trim().toUpperCase() ?? '';
  return (
    REGISTER_CHANNEL_META[key] ?? {
      label: key || '未知渠道',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/**
 * 解析终端应用渠道类型标签元数据。
 */
export function resolveClientChannelMeta(channel?: string | null): MemberTagMeta {
  const key = channel?.trim().toUpperCase() ?? '';
  return (
    CLIENT_CHANNEL_META[key] ?? {
      label: key || '未知渠道',
      tagType: 'info',
      effect: 'plain',
    }
  );
}

/**
 * 判断当前工作租户是否为平台默认租户（仅 '0' 允许配置跨租户共享应用）。
 */
export function isPlatformTenantWorkspace(activeTenantId?: string | null): boolean {
  return (activeTenantId?.trim() ?? '') === DEFAULT_TENANT_ID;
}

/**
 * 判断异常是否命中「终端应用已绑定会员身份禁止删除（127010）」。
 */
export function isClientHasIdentitiesError(error: unknown): boolean {
  if (error instanceof BusinessException) {
    return error.code === MEMBER_ERROR_CODES.CLIENT_HAS_IDENTITIES;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    return (error as { code?: unknown }).code === MEMBER_ERROR_CODES.CLIENT_HAS_IDENTITIES;
  }
  return false;
}

/**
 * 校验微信小程序码 scene 参数（必填且不超过 32 个字符）。
 *
 * @returns 错误文案；校验通过返回空字符串
 */
export function validateQrCodeScene(scene?: string | null): string {
  const trimmed = scene?.trim() ?? '';
  if (!trimmed) {
    return '请输入 scene 场景参数';
  }
  if (trimmed.length > 32) {
    return 'scene 场景参数长度不能超过 32 个字符';
  }
  return '';
}

/**
 * 校验可选公开扩展配置 JSON（留空合法；非空须为合法 JSON 对象）。
 *
 * @returns 错误文案；校验通过返回空字符串
 */
export function validateOptionalPublicConfigJson(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return '公开配置必须为合法的 JSON 对象（如 {}）';
    }
    return '';
  } catch {
    return '公开配置 JSON 语法不合法，请检查括号与引号';
  }
}

/**
 * 生成安全的小程序码本地下载文件名。
 */
export function buildQrCodeFilename(appId?: string | null, scene?: string | null): string {
  const safeAppId = (appId?.trim() || 'client').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeScene = (scene?.trim() || 'code').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  return `wxacode-${safeAppId}-${safeScene}.png`;
}

/**
 * 格式化列表侧会员手机号展示（未绑定返提示；已脱敏直通，未脱敏调用核心掩码工具）。
 */
export function formatMemberPhoneDisplay(phone?: string | null): string {
  const trimmed = phone?.trim() ?? '';
  if (!trimmed) {
    return '未绑定';
  }
  if (trimmed.includes('*')) {
    return trimmed;
  }
  return formatMaskPhone(trimmed);
}

/**
 * 提取会员头像占位字符（优先取昵称首字符，空回退「会」）。
 */
export function resolveMemberAvatarFallback(nickname?: string | null): string {
  const trimmed = nickname?.trim() ?? '';
  return trimmed ? Array.from(trimmed)[0] ?? '会' : '会';
}

/**
 * 安全写入系统剪贴板。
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
