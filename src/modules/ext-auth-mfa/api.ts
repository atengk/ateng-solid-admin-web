import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * {@code ext-auth-mfa} 多因素认证前端强类型契约与工具函数（对齐后端 `/admin/ext/auth-mfa/**` 端点）。
 *
 * @author Ateng
 * @since 2026-12-11
 */

/**
 * 全局 MFA 强制开启策略枚举。
 */
export type MfaEnforcePolicy = 'OPTIONAL' | 'SUPER_ADMIN_ONLY' | 'ALL_USERS';

/**
 * 二阶段 MFA 登录核验方式编码。
 */
export type MfaVerifyMethod = 'totp' | 'recovery_code';

/**
 * 个人中心高敏操作二次核验方式编码。
 */
export type MfaSelfVerifyMode = 'totp' | 'password';

/**
 * 剩余恢复码低水位告警阈值（小于等于该值时触发醒目补齐提醒）。
 */
export const MFA_RECOVERY_LOW_THRESHOLD = 2;

/**
 * 强制首绑 MFA 二维码初始化请求载荷。
 */
export interface MfaSetupInitRequest {
  /**
   * 登录挑战态颁发的 SETUP 阶段挑战令牌
   */
  challengeToken: string;
}

/**
 * 强制首绑 MFA 幂等初始化响应视图。
 */
export interface MfaSetupInitVO {
  /**
   * 无填充大写 Base32 密钥（用于手工录入）
   */
  secret: string;
  /**
   * 标准 otpauth://totp/ URI
   */
  otpauthUri: string;
  /**
   * 签发方显示名称
   */
  issuer: string;
  /**
   * 认证器账户标签（username 或 username@tenantCode）
   */
  account: string;
  /**
   * 动态口令位数
   */
  digits: number;
  /**
   * 时间步长周期（秒）
   */
  period: number;
  /**
   * 当前挑战令牌剩余有效秒数
   */
  expireSeconds: number;
}

/**
 * 个人中心当前账号 MFA 状态响应视图。
 */
export interface PersonalMfaStatusVO {
  /**
   * 当前账号是否已启用 MFA
   */
  enabled: boolean;
  /**
   * 当前账号是否命中系统全局强制策略
   */
  enforceRequired: boolean;
  /**
   * 是否允许自助解绑
   */
  canSelfUnbind: boolean;
  /**
   * 激活绑定时间
   */
  boundTime?: string | null;
  /**
   * 最近一次二阶段 MFA 验证通过时间
   */
  lastVerifiedTime?: string | null;
  /**
   * 最近一次重新生成恢复码时间
   */
  recoveryRegeneratedTime?: string | null;
  /**
   * 剩余可用一次性恢复码数量
   */
  remainingRecoveryCodes: number;
}

/**
 * 个人中心初始化绑定二维码响应视图。
 */
export interface MfaBindInitVO {
  /**
   * 一次性绑定确认会话令牌
   */
  bindToken: string;
  /**
   * 无填充大写 Base32 密钥
   */
  secret: string;
  /**
   * 标准 otpauth://totp/ URI
   */
  otpauthUri: string;
  /**
   * 签发方显示名称
   */
  issuer: string;
  /**
   * 认证器账户标签
   */
  account: string;
  /**
   * 动态口令位数
   */
  digits: number;
  /**
   * 时间步长周期（秒）
   */
  period: number;
  /**
   * 绑定会话剩余有效秒数
   */
  expireSeconds: number;
}

/**
 * 个人中心绑定激活确认请求载荷。
 */
export interface MfaBindConfirmRequest {
  /**
   * 初始化绑定颁发的会话令牌
   */
  bindToken: string;
  /**
   * 动态口令验证码
   */
  totpCode: string;
}

/**
 * 个人中心高敏操作二选一核验请求载荷。
 */
export interface MfaSelfVerifyRequest {
  /**
   * 核验方式（totp 或 password）
   */
  verifyMode: MfaSelfVerifyMode;
  /**
   * 动态口令或当前登录密码
   */
  verifyCode: string;
}

/**
 * 绑定确认或重新生成后一次性下发的明文恢复码响应视图。
 */
export interface MfaRecoveryCodesVO {
  /**
   * 一次性明文应急恢复码列表
   */
  recoveryCodes: string[];
}

/**
 * 管理台全局 MFA 安全策略摘要响应视图。
 */
export interface MfaAdminPolicyVO {
  /**
   * 当前全局生效的强制绑定策略编码
   */
  enforcePolicy: string;
  /**
   * 豁免二阶段 MFA 挑战的一阶段主授权模式列表
   */
  exemptGrantTypes: string[];
}

/**
 * 管理台已启用 MFA 用户台账分页查询参数。
 */
export interface MfaAdminPageQuery extends PageQuery {
  /**
   * 按登录账号或用户昵称模糊筛选的关键字
   */
  keyword?: string;
}

/**
 * 管理台已启用 MFA 用户台账单条记录视图（仅含非敏感脱敏摘要）。
 */
export interface MfaAdminRecordVO {
  /**
   * 用户主键（64 位雪花 ID 字符串）
   */
  userId: string;
  /**
   * 登录账号
   */
  username?: string | null;
  /**
   * 用户昵称
   */
  nickname?: string | null;
  /**
   * 归属部门名称
   */
  deptName?: string | null;
  /**
   * 激活绑定时间
   */
  boundTime?: string | null;
  /**
   * 最近一次二阶段 MFA 验证时间
   */
  lastVerifiedTime?: string | null;
  /**
   * 最近一次重新生成恢复码时间
   */
  recoveryRegeneratedTime?: string | null;
  /**
   * 当前剩余可用一次性恢复码数量
   */
  remainingRecoveryCodes: number;
}

/**
 * 全局安全策略展示元信息。
 */
export interface MfaPolicyMeta {
  /**
   * 策略枚举编码
   */
  policy: MfaEnforcePolicy;
  /**
   * 中文标签
   */
  label: string;
  /**
   * 说明文案
   */
  description: string;
  /**
   * Tag 语义色调
   */
  tagType: 'info' | 'warning' | 'danger';
}

/**
 * 登录前扩展 metadata 解析结果。
 */
export interface MfaLoginMetadata {
  /**
   * 全局强制策略
   */
  enforcePolicy: MfaEnforcePolicy;
  /**
   * TOTP 动态口令位数
   */
  totpDigits: number;
  /**
   * TOTP 时间步长周期（秒）
   */
  totpPeriodSeconds: number;
}

const DEFAULT_TOTP_DIGITS = 6;
const DEFAULT_TOTP_PERIOD_SECONDS = 30;

const POLICY_META_MAP: Record<MfaEnforcePolicy, MfaPolicyMeta> = {
  OPTIONAL: {
    policy: 'OPTIONAL',
    label: '用户自愿开启',
    description: '用户可在个人中心自主选择启用或解绑多因素认证',
    tagType: 'info',
  },
  SUPER_ADMIN_ONLY: {
    policy: 'SUPER_ADMIN_ONLY',
    label: '仅超级管理员强制',
    description: '拥有 super_admin 角色的账号强制启用 MFA 且禁止自助解绑',
    tagType: 'warning',
  },
  ALL_USERS: {
    policy: 'ALL_USERS',
    label: '全员强制启用',
    description: '所有管理端账号均须启用 MFA 且禁止自助解绑',
    tagType: 'danger',
  },
};

/**
 * 归一化后端返回的全局强制策略编码为已知字面量。
 *
 * @param rawPolicy 原始策略字符串
 * @returns 归一化策略枚举
 */
export function normalizeEnforcePolicy(rawPolicy?: string | null): MfaEnforcePolicy {
  const upper = typeof rawPolicy === 'string' ? rawPolicy.trim().toUpperCase() : '';
  if (upper === 'ALL_USERS') {
    return 'ALL_USERS';
  }
  if (upper === 'SUPER_ADMIN_ONLY') {
    return 'SUPER_ADMIN_ONLY';
  }
  return 'OPTIONAL';
}

/**
 * 获取全局 MFA 强制策略的语义标签、说明与色彩分级信息。
 *
 * @param rawPolicy 后端策略编码
 * @returns 策略展示元数据
 */
export function formatEnforcePolicyMeta(rawPolicy?: string | null): MfaPolicyMeta {
  return POLICY_META_MAP[normalizeEnforcePolicy(rawPolicy)];
}

/**
 * 从登录前扩展 metadata 安全提取 `auth-mfa` 非敏感参数。
 *
 * @param metadata 登录前公开扩展元数据
 * @returns 规范化策略与 TOTP 位数/步长参数
 */
export function parseMfaLoginMetadata(
  metadata?: Readonly<Record<string, unknown>> | null,
): MfaLoginMetadata {
  const rawPolicy = typeof metadata?.enforcePolicy === 'string' ? metadata.enforcePolicy : undefined;
  const rawDigits = metadata?.totpDigits;
  const rawPeriod = metadata?.totpPeriodSeconds;
  const totpDigits =
    typeof rawDigits === 'number' && Number.isFinite(rawDigits) && rawDigits >= 4 && rawDigits <= 8
      ? Math.trunc(rawDigits)
      : DEFAULT_TOTP_DIGITS;
  const totpPeriodSeconds =
    typeof rawPeriod === 'number' && Number.isFinite(rawPeriod) && rawPeriod > 0
      ? Math.trunc(rawPeriod)
      : DEFAULT_TOTP_PERIOD_SECONDS;

  return {
    enforcePolicy: normalizeEnforcePolicy(rawPolicy),
    totpDigits,
    totpPeriodSeconds,
  };
}

/**
 * 匿名初始化强制首绑 MFA 二维码与 Base32 密钥（同挑战令牌幂等返回）。
 *
 * @param data 强制首绑挑战令牌请求
 * @returns 开户二维码 URI 与密钥载荷
 */
export async function initForcedMfaSetup(data: MfaSetupInitRequest): Promise<MfaSetupInitVO> {
  return adminHttpClient.post<MfaSetupInitVO, MfaSetupInitRequest>(
    '/admin/ext/auth-mfa/setup/init',
    data,
  );
}

/**
 * 查询当前登录账号归属租户下的 MFA 状态与合规摘要。
 *
 * @returns 个人 MFA 状态视图
 */
export async function getPersonalMfaStatus(): Promise<PersonalMfaStatusVO> {
  return adminHttpClient.get<PersonalMfaStatusVO>('/admin/ext/auth-mfa/personal/status');
}

/**
 * 初始化个人中心 TOTP 绑定二维码与临时绑定会话令牌。
 *
 * @returns 个人绑定初始化载荷
 */
export async function initPersonalMfaBind(): Promise<MfaBindInitVO> {
  return adminHttpClient.post<MfaBindInitVO>('/admin/ext/auth-mfa/personal/bind/init');
}

/**
 * 确认个人中心 TOTP 绑定并获取一次性明文恢复码。
 *
 * @param data 绑定令牌与动态验证码
 * @returns 一次性 8 组应急恢复码
 */
export async function confirmPersonalMfaBind(
  data: MfaBindConfirmRequest,
): Promise<MfaRecoveryCodesVO> {
  const res = await adminHttpClient.post<MfaRecoveryCodesVO, MfaBindConfirmRequest>(
    '/admin/ext/auth-mfa/personal/bind/confirm',
    data,
  );
  return {
    recoveryCodes: Array.isArray(res?.recoveryCodes) ? res.recoveryCodes : [],
  };
}

/**
 * 在个人中心经二选一高敏核验后自助解绑当前账号 MFA。
 *
 * @param data TOTP 或登录密码二次核验请求
 */
export async function unbindPersonalMfa(data: MfaSelfVerifyRequest): Promise<void> {
  await adminHttpClient.post<void, MfaSelfVerifyRequest>('/admin/ext/auth-mfa/personal/unbind', data);
}

/**
 * 在个人中心经二选一高敏核验后作废旧恢复码并重新生成新批次。
 *
 * @param data TOTP 或登录密码二次核验请求
 * @returns 新签发的一次性 8 组明文恢复码
 */
export async function regeneratePersonalRecoveryCodes(
  data: MfaSelfVerifyRequest,
): Promise<MfaRecoveryCodesVO> {
  const res = await adminHttpClient.post<MfaRecoveryCodesVO, MfaSelfVerifyRequest>(
    '/admin/ext/auth-mfa/personal/recovery-codes/regenerate',
    data,
  );
  return {
    recoveryCodes: Array.isArray(res?.recoveryCodes) ? res.recoveryCodes : [],
  };
}

/**
 * 获取管理台页头只读全局 MFA 安全策略摘要。
 *
 * @returns 全局安全策略与豁免授权列表
 */
export async function getMfaAdminPolicy(): Promise<MfaAdminPolicyVO> {
  const res = await adminHttpClient.get<MfaAdminPolicyVO>('/admin/ext/auth-mfa/admin/policy');
  return {
    enforcePolicy: normalizeEnforcePolicy(res?.enforcePolicy),
    exemptGrantTypes: Array.isArray(res?.exemptGrantTypes) ? res.exemptGrantTypes : [],
  };
}

/**
 * 分页查询当前工作租户下已启用 MFA 的用户台账。
 *
 * @param params 分页与关键字查询参数
 * @returns 空安全标准分页结果
 */
export async function getMfaAdminPage(
  params?: MfaAdminPageQuery,
): Promise<PageResult<MfaAdminRecordVO>> {
  const keyword = params?.keyword?.trim();
  const normalizedParams: MfaAdminPageQuery = {
    ...(params ?? {}),
    keyword: keyword || undefined,
  };
  const page = await adminHttpClient.get<PageResult<MfaAdminRecordVO>>(
    '/admin/ext/auth-mfa/admin/page',
    { params: normalizedParams },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 管理台紧急重置指定用户的 MFA 凭据、恢复码与防重放状态并强退其全部在线会话。
 *
 * @param userId 目标用户主键
 */
export async function resetUserMfa(userId: string): Promise<void> {
  const trimmed = userId.trim();
  if (!trimmed) {
    return;
  }
  await adminHttpClient.post<void>(
    `/admin/ext/auth-mfa/admin/${encodeURIComponent(trimmed)}/reset`,
  );
}

function legacyCopyText(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const previousFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.top = '0';
  field.style.left = '-9999px';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
  } finally {
    field.remove();
    if (previousFocus instanceof HTMLElement && typeof previousFocus.focus === 'function') {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

/**
 * 将文本写入系统剪贴板（优先使用 Clipboard API，安全上下文受限时降级并恢复原有焦点）。
 *
 * @param text 待复制纯文本
 * @returns 复制是否成功
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  const content = text.trim();
  if (!content) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return true;
    } catch {
      return legacyCopyText(content);
    }
  }
  return legacyCopyText(content);
}

/**
 * 组装纯文本格式的 MFA 应急恢复码备份文件内容。
 *
 * @param codes 恢复码列表
 * @param accountLabel 可选账号标识
 * @returns 规范化的多行纯文本内容
 */
export function buildRecoveryCodesBackupText(
  codes: readonly string[],
  accountLabel?: string,
): string {
  const headerLines = [
    'MFA 多因素认证一次性应急恢复码备份',
    accountLabel?.trim() ? `绑定账号：${accountLabel.trim()}` : null,
    '说明：每组恢复码仅可使用一次，请打印或存于离线安全密码库中，切勿泄露给他人。',
    '----------------------------------------',
  ].filter((line): line is string => Boolean(line));

  const codeLines = codes.map((code, idx) => `${String(idx + 1).padStart(2, '0')}. ${code}`);
  return [...headerLines, ...codeLines, ''].join('\n');
}

/**
 * 触发浏览器下载一次性应急恢复码纯文本备份文件，并在触发后释放临时对象 URL。
 *
 * @param codes 恢复码列表
 * @param accountLabel 可选账号标识
 * @returns 是否成功触发下载
 */
export function downloadRecoveryCodesTxt(
  codes: readonly string[],
  accountLabel?: string,
): boolean {
  if (
    codes.length === 0 ||
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }
  const content = buildRecoveryCodesBackupText(codes, accountLabel);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const safeLabel = (accountLabel ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = safeLabel ? `mfa-recovery-codes-${safeLabel}.txt` : 'mfa-recovery-codes.txt';

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
    return true;
  } finally {
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      queueMicrotask(() => {
        URL.revokeObjectURL(objectUrl);
      });
    }
  }
}
