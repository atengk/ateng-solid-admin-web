import { adminHttpClient } from '@/utils/http';

/**
 * 第三方社交登录扩展 API 契约、公开渠道元信息解析与安全头像过滤工具。
 *
 * @author Ateng
 * @since 2026-12-08
 */

/**
 * 社交授权回调静态公开路径（全站前后端统一锚点）。
 */
export const SOCIAL_CALLBACK_PATH = '/auth/social/callback';

/**
 * 社交登录扩展业务错误码集合（与后端 ExtAuthSocialResultCode `113001~113012` 严格对齐）。
 */
export const SOCIAL_ERROR_EXTENSION_DISABLED = 113001;
export const SOCIAL_ERROR_PROVIDER_UNAVAILABLE = 113002;
export const SOCIAL_ERROR_REDIRECT_URI_INVALID = 113003;
export const SOCIAL_ERROR_STATE_INVALID = 113004;
export const SOCIAL_ERROR_TICKET_INVALID = 113005;
export const SOCIAL_ERROR_ACCOUNT_ALREADY_BOUND = 113006;
export const SOCIAL_ERROR_CHANNEL_ALREADY_BOUND = 113007;
export const SOCIAL_ERROR_BINDING_NOT_FOUND = 113008;
export const SOCIAL_ERROR_BIND_PRINCIPAL_MISMATCH = 113009;
export const SOCIAL_ERROR_STORE_UNAVAILABLE = 113010;
export const SOCIAL_ERROR_EXCHANGE_FAILED = 113011;
export const SOCIAL_ERROR_SNAPSHOT_USER_REJECTED = 113012;

/**
 * 登录绑定提交失败时需自动撤回登录覆盖层与暂存绑定凭据的业务错误码列表。
 */
export const SOCIAL_OVERLAY_CLEAR_ERROR_CODES = [
  SOCIAL_ERROR_TICKET_INVALID,
  SOCIAL_ERROR_ACCOUNT_ALREADY_BOUND,
  SOCIAL_ERROR_CHANNEL_ALREADY_BOUND,
] as const;

/**
 * 支持的第三方社交平台协议类型枚举。
 */
export type SocialProviderType =
  | 'WECOM'
  | 'DINGTALK'
  | 'FEISHU'
  | 'WECHAT_OPEN'
  | 'GITHUB'
  | 'GITEE'
  | 'OIDC';

/**
 * 社交授权意图模式。
 */
export type SocialAuthorizeMode = 'login' | 'bind';

/**
 * 社交回调分流结果状态枚举。
 */
export type SocialCallbackStatus = 'LOGIN_READY' | 'BIND_REQUIRED' | 'BOUND' | 'CANCELLED';

/**
 * 登录前 `login-config` 暴露的公开非密社交渠道描述符。
 */
export interface SocialPublicProviderVO {
  /**
   * 社交渠道配置键（小写，如 github、wecom-main）
   */
  providerKey: string;
  /**
   * 社交平台协议类型（如 WECOM/DINGTALK/FEISHU/WECHAT_OPEN/GITHUB/GITEE/OIDC）
   */
  providerType: SocialProviderType | string;
  /**
   * 前端展示名称
   */
  displayName: string;
  /**
   * 前端图标标识
   */
  icon: string;
  /**
   * 按钮排序权重（升序）
   */
  sort: number;
}

/**
 * 申请社交授权跳转链接请求体（POST /admin/ext/auth-social/authorize）。
 */
export interface SocialAuthorizeRequest {
  /**
   * 目标社交渠道配置键（小写）
   */
  providerKey: string;
  /**
   * 授权意图模式（login 或 bind，默认 login）
   */
  mode?: SocialAuthorizeMode;
  /**
   * 可选目标租户编码（仅 mode=login 生效）
   */
  tenantCode?: string;
  /**
   * 动态前端回调 URL（路径须严格为 /auth/social/callback）
   */
  redirectUri?: string;
  /**
   * 站内单斜杠安全回跳路径
   */
  postLoginRedirect?: string;
}

/**
 * 社交授权链接申请响应视图（SocialAuthorizeVO）。
 */
export interface SocialAuthorizeVO {
  /**
   * 拼接 state/PKCE/动态回调后的第三方授权页 URL
   */
  authorizeUrl: string;
}

/**
 * 社交授权回调换码与分流校验请求体（POST /admin/ext/auth-social/callback）。
 */
export interface SocialCallbackRequest {
  /**
   * 防伪状态令牌（必填）
   */
  state: string;
  /**
   * 标准 OAuth2 / OIDC 授权码
   */
  code?: string;
  /**
   * 钉钉授权回调兼容授权码参数
   */
  authCode?: string;
  /**
   * 第三方平台回调错误标识（如 access_denied）
   */
  error?: string;
  /**
   * 第三方平台回调错误补充描述
   */
  errorDescription?: string;
  /**
   * 可选渠道配置键校验值
   */
  providerKey?: string;
}

/**
 * 首登待绑定界面非敏外部社交账号预览快照（SocialPreviewVO）。
 */
export interface SocialPreviewVO {
  /**
   * 社交渠道配置键（小写）
   */
  providerKey: string;
  /**
   * 社交平台协议类型
   */
  providerType: string;
  /**
   * 外部昵称快照
   */
  nickname?: string | null;
  /**
   * 外部安全头像 URL 快照
   */
  avatar?: string | null;
  /**
   * 外部登录名快照
   */
  username?: string | null;
}

/**
 * 社交授权回调分流响应视图（SocialCallbackVO）。
 */
export interface SocialCallbackVO {
  /**
   * 本次授权意图模式（login 或 bind）
   */
  mode: SocialAuthorizeMode | string;
  /**
   * 回调四态结果（LOGIN_READY | BIND_REQUIRED | BOUND | CANCELLED）
   */
  status: SocialCallbackStatus | string;
  /**
   * 社交直登一次性票据（仅 LOGIN_READY 返回）
   */
  loginTicket?: string | null;
  /**
   * 首登待绑定一次性票据（仅 BIND_REQUIRED 返回）
   */
  bindTicket?: string | null;
  /**
   * 票据有效时长（秒）
   */
  expireSeconds?: number | null;
  /**
   * 锁定的租户业务编码
   */
  tenantCode?: string | null;
  /**
   * 站内安全回跳路径
   */
  postLoginRedirect?: string | null;
  /**
   * 非敏外部账号展示预览
   */
  socialPreview?: SocialPreviewVO | null;
  /**
   * 状态或取消授权提示文案
   */
  message?: string | null;
}

/**
 * 个人中心当前已绑定第三方社交账号展示视图（SocialBindingVO）。
 */
export interface SocialBindingVO {
  /**
   * 社交渠道配置键（小写）
   */
  providerKey: string;
  /**
   * 社交平台协议类型
   */
  providerType: string;
  /**
   * 外部昵称快照
   */
  externalNickname?: string | null;
  /**
   * 外部登录名快照
   */
  externalUsername?: string | null;
  /**
   * 外部安全头像链接快照
   */
  externalAvatar?: string | null;
  /**
   * 首次绑定时间
   */
  boundTime?: string | null;
  /**
   * 最近一次社交登录时间
   */
  lastLoginTime?: string | null;
}

const PROVIDER_DISPLAY_LABEL_MAP: Readonly<Record<string, string>> = {
  WECOM: '企业微信',
  DINGTALK: '钉钉',
  FEISHU: '飞书',
  WECHAT_OPEN: '微信',
  GITHUB: 'GitHub',
  GITEE: 'Gitee',
  OIDC: 'OIDC',
};

const DEFAULT_PROVIDER_SORT = 100;

/**
 * 解析并排序后端 `login-config` 中下发的公开社交渠道列表。
 *
 * @param metadata 登录扩展公开元数据对象（对应 `loginExtensionMetadata['auth-social']`）
 * @returns 去重并按 `sort ASC, providerKey ASC` 排序的渠道列表（异常/缺失返回 `[]`）
 */
export function parsePublicSocialProviders(
  metadata?: Readonly<Record<string, unknown>> | null,
): SocialPublicProviderVO[] {
  const rawList = metadata?.providers;
  if (!Array.isArray(rawList)) {
    return [];
  }

  const seen = new Set<string>();
  const parsed: SocialPublicProviderVO[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const candidate = item as Record<string, unknown>;
    const rawKey = typeof candidate.providerKey === 'string' ? candidate.providerKey.trim().toLowerCase() : '';
    const rawType = typeof candidate.providerType === 'string' ? candidate.providerType.trim().toUpperCase() : '';
    if (!rawKey || !rawType || seen.has(rawKey)) {
      continue;
    }
    seen.add(rawKey);
    const displayName =
      typeof candidate.displayName === 'string' && candidate.displayName.trim()
        ? candidate.displayName.trim()
        : resolveSocialProviderLabel(rawType, rawKey);
    const icon =
      typeof candidate.icon === 'string' && candidate.icon.trim()
        ? candidate.icon.trim().toLowerCase()
        : rawType.toLowerCase();
    const sort =
      typeof candidate.sort === 'number' && Number.isFinite(candidate.sort)
        ? Math.trunc(candidate.sort)
        : DEFAULT_PROVIDER_SORT;

    parsed.push({
      providerKey: rawKey,
      providerType: rawType,
      displayName,
      icon,
      sort,
    });
  }

  return parsed.sort((left, right) => {
    if (left.sort !== right.sort) {
      return left.sort - right.sort;
    }
    return left.providerKey.localeCompare(right.providerKey);
  });
}

/**
 * 基于当前运行环境或指定 Origin 生成后端认可的 `/auth/social/callback` 动态回调地址。
 *
 * @param origin 可选显式 Origin，缺省读取 `window.location.origin`
 * @returns 完整动态回调 URL；无可用 Origin 时返回空串
 */
export function buildSocialCallbackRedirectUri(origin?: string): string {
  const candidate =
    typeof origin === 'string'
      ? origin.trim()
      : typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin.trim()
        : '';
  if (!candidate) {
    return '';
  }
  return `${candidate.replace(/\/+$/, '')}${SOCIAL_CALLBACK_PATH}`;
}

/**
 * 根据社交平台协议枚举解析中文展示名，未知协议时优雅回退至渠道标识。
 *
 * @param providerType 平台协议类型枚举字符串
 * @param fallback 回退展示文案
 * @returns 面向用户的平台名称
 */
export function resolveSocialProviderLabel(
  providerType?: string | null,
  fallback = '第三方账号',
): string {
  const normalized = typeof providerType === 'string' ? providerType.trim().toUpperCase() : '';
  return (normalized ? PROVIDER_DISPLAY_LABEL_MAP[normalized] : undefined) ?? fallback;
}

/**
 * 过滤并清洗外部社交头像链接，仅放行 `http://` 或 `https://` 协议地址以防脚本伪协议注入。
 *
 * @param rawUrl 第三方平台返回的头像 URL
 * @returns 安全的 `http(s)` 链接；非法或非安全协议返回 `undefined`
 */
export function sanitizeExternalAvatarUrl(rawUrl?: string | null): string | undefined {
  if (typeof rawUrl !== 'string') {
    return undefined;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return undefined;
  }
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : undefined;
}

/**
 * 申请第三方社交授权跳转 URL（未登录扫码与已登录主动绑定共用入口）。
 *
 * @param data 渠道标识、模式、可选租户编码及动态回调参数
 * @returns 拼接完成的第三方授权地址
 */
export async function requestSocialAuthorize(
  data: SocialAuthorizeRequest,
): Promise<SocialAuthorizeVO> {
  return adminHttpClient.post<SocialAuthorizeVO, SocialAuthorizeRequest>(
    '/admin/ext/auth-social/authorize',
    data,
  );
}

/**
 * 提交第三方回调参数完成服务端 state 消费、换码与四态结果分流。
 *
 * @param data 回调 Query 中的 state、code/authCode 或取消 error 参数
 * @returns 回调状态、一次性票据与非敏外部账号预览
 */
export async function submitSocialCallback(
  data: SocialCallbackRequest,
): Promise<SocialCallbackVO> {
  return adminHttpClient.post<SocialCallbackVO, SocialCallbackRequest>(
    '/admin/ext/auth-social/callback',
    data,
  );
}

/**
 * 查询当前登录主体归属租户下已绑定的社交账号列表（空集合保底）。
 *
 * @returns 当前用户已绑定的社交渠道视图列表
 */
export async function getSocialBindings(): Promise<SocialBindingVO[]> {
  const list = await adminHttpClient.get<SocialBindingVO[]>('/admin/ext/auth-social/bindings');
  return Array.isArray(list) ? list : [];
}

/**
 * 解绑当前登录主体在指定社交渠道的绑定记录。
 *
 * @param providerKey 社交渠道配置键（小写）
 * @returns 空完成 Promise
 */
export async function unbindSocialAccount(providerKey: string): Promise<void> {
  const normalized = providerKey.trim();
  if (!normalized) {
    return;
  }
  await adminHttpClient.delete<void>(
    `/admin/ext/auth-social/bindings/${encodeURIComponent(normalized)}`,
  );
}
