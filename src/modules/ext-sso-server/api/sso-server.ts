import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 企业统一身份源（OAuth 2.0 / OIDC 1.0 Core IdP）管理端 HTTP API 与强类型契约。
 * 严格对齐服务端 `ext-sso-server-auth` 与 `ext-sso-server-storage` 控制器契约，
 * 全量雪花主键及 `tenantId` 均统一为 `string`。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * OIDC 客户端类型（CONFIDENTIAL=机密客户端，PUBLIC=公开客户端）。
 */
export type SsoClientType = 'CONFIDENTIAL' | 'PUBLIC';

/**
 * 客户端启停状态（0=正常，1=停用）。
 */
export type SsoClientStatus = 0 | 1;

/**
 * 双密钥平滑轮换宽限小时数。
 */
export type SsoSecretGraceHours = 0 | 1 | 6 | 24 | 72;

/**
 * JWK 签名密钥生命周期状态。
 */
export type SsoJwkKeyStatus = 'ACTIVE' | 'RETIRED_VERIFY_ONLY' | 'EXPIRED';

/**
 * 两阶段授权探测状态。
 */
export type SsoAuthorizeInspectStatus = 'REDIRECT' | 'CONSENT_REQUIRED' | 'REAUTH_REQUIRED';

/**
 * 两阶段授权确认探测请求体。
 */
export interface SsoAuthorizeInspectRequest {
  authReqId: string;
}

/**
 * 两阶段授权确认探测响应视图。
 */
export interface SsoAuthorizeInspectVO {
  status: SsoAuthorizeInspectStatus;
  authReqId?: string | null;
  redirectTo?: string | null;
  clientId?: string | null;
  clientName?: string | null;
  logoUrl?: string | null;
  description?: string | null;
  requestedScopes: string[];
  rememberableScopes: string[];
  tenantCode?: string | null;
  username?: string | null;
}

/**
 * 两阶段授权同意或拒绝确认请求体。
 */
export interface SsoAuthorizeConfirmRequest {
  authReqId: string;
  approved: boolean;
  approvedScopes?: string[];
}

/**
 * 两阶段授权同意确认响应视图。
 */
export interface SsoAuthorizeConfirmVO {
  status: 'REDIRECT';
  redirectTo: string;
}

/**
 * 客户端分页检索参数。
 */
export interface SsoClientPageQuery extends PageQuery {
  keyword?: string;
  clientType?: SsoClientType;
  status?: SsoClientStatus;
}

/**
 * 客户端安全视图（仅含脱敏掩码，绝不含明文密钥或哈希）。
 */
export interface SsoClientVO {
  id: string;
  tenantId: string;
  clientId: string;
  clientName: string;
  clientType: SsoClientType;
  secretMask?: string | null;
  secondarySecretMask?: string | null;
  secondarySecretExpireTime?: string | null;
  tokenEndpointAuthMethods: string[];
  authorizedGrantTypes: string[];
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  allowedOrigins: string[];
  allowedScopes: string[];
  requirePkce: boolean;
  autoApprove: boolean;
  allowCrossTenant: boolean;
  accessTokenTtlSeconds?: number | null;
  idTokenTtlSeconds?: number | null;
  refreshTokenTtlSeconds?: number | null;
  status: SsoClientStatus;
  logoUrl?: string | null;
  description?: string | null;
  version: number;
  createTime: string;
  updateTime: string;
}

/**
 * 新增客户端请求体。
 */
export interface SsoClientCreateRequest {
  clientId?: string;
  clientName: string;
  clientType: SsoClientType;
  tokenEndpointAuthMethods: string[];
  authorizedGrantTypes: string[];
  redirectUris: string[];
  postLogoutRedirectUris?: string[];
  allowedOrigins?: string[];
  allowedScopes: string[];
  requirePkce?: boolean;
  autoApprove?: boolean;
  allowCrossTenant?: boolean;
  accessTokenTtlSeconds?: number | null;
  idTokenTtlSeconds?: number | null;
  refreshTokenTtlSeconds?: number | null;
  logoUrl?: string;
  description?: string;
}

/**
 * 编辑客户端请求体（锁定 clientId 与 clientType 不可修改）。
 */
export interface SsoClientUpdateRequest {
  clientName: string;
  tokenEndpointAuthMethods: string[];
  authorizedGrantTypes: string[];
  redirectUris: string[];
  postLogoutRedirectUris?: string[];
  allowedOrigins?: string[];
  allowedScopes: string[];
  requirePkce?: boolean;
  autoApprove?: boolean;
  allowCrossTenant?: boolean;
  accessTokenTtlSeconds?: number | null;
  idTokenTtlSeconds?: number | null;
  refreshTokenTtlSeconds?: number | null;
  logoUrl?: string;
  description?: string;
  version?: number;
}

/**
 * 切换客户端启停状态请求体。
 */
export interface SsoClientStatusRequest {
  status: SsoClientStatus;
}

/**
 * 客户端密钥轮换请求体。
 */
export interface SsoClientRotateSecretRequest {
  graceHours?: SsoSecretGraceHours;
}

/**
 * 机密客户端创建或密钥轮换一次性响应视图。
 */
export interface SsoClientSecretOnceVO {
  client: SsoClientVO;
  plainSecret?: string | null;
}

/**
 * 管理台授权同意记录分页检索参数。
 */
export interface SsoGrantPageQuery extends PageQuery {
  clientId?: string;
  userId?: string;
}

/**
 * 管理台授权同意记录视图。
 */
export interface SsoGrantVO {
  id: string;
  tenantId: string;
  userId: string;
  clientId: string;
  clientName?: string | null;
  logoUrl?: string | null;
  grantedScopes: string[];
  grantedTime: string;
}

/**
 * JWK 签名密钥元信息只读条目（零私钥）。
 */
export interface SsoJwkKeyItemVO {
  id: string;
  kid: string;
  alg: string;
  keySize: number;
  status: SsoJwkKeyStatus;
  activatedTime: string;
  retiredTime?: string | null;
  expireTime?: string | null;
}

/**
 * Discovery 端点与平台 JWKS 公钥集只读总览（零私钥）。
 */
export interface SsoJwkOverviewVO {
  issuer?: string | null;
  endpoints: Record<string, string>;
  keys: SsoJwkKeyItemVO[];
  publicJwks: Array<Record<string, unknown>>;
}

/**
 * 个人中心「已授权应用」只读条目。
 */
export interface SsoPersonalGrantVO {
  id: string;
  clientId: string;
  clientName?: string | null;
  logoUrl?: string | null;
  description?: string | null;
  grantedScopes: string[];
  grantedTime: string;
}

const ADMIN_SSO_SERVER_BASE = '/admin/ext/sso-server';

function toOptionalStringId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return String(value);
}

function toRequiredStringId(value: unknown, fallback = ''): string {
  return toOptionalStringId(value) ?? fallback;
}

function toOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  return toOptionalNumber(value) ?? fallback;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function normalizeClientType(value: unknown): SsoClientType {
  return String(value).toUpperCase() === 'PUBLIC' ? 'PUBLIC' : 'CONFIDENTIAL';
}

function normalizeClientStatus(value: unknown): SsoClientStatus {
  return Number(value) === 1 ? 1 : 0;
}

function normalizeJwkStatus(value: unknown): SsoJwkKeyStatus {
  if (value === 'RETIRED_VERIFY_ONLY' || value === 'EXPIRED') {
    return value;
  }
  return 'ACTIVE';
}

function normalizeInspectStatus(value: unknown): SsoAuthorizeInspectStatus {
  if (value === 'REDIRECT' || value === 'REAUTH_REQUIRED') {
    return value;
  }
  return 'CONSENT_REQUIRED';
}

function normalizeSsoClientVO(item: SsoClientVO): SsoClientVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    clientType: normalizeClientType(item.clientType),
    tokenEndpointAuthMethods: normalizeStringArray(item.tokenEndpointAuthMethods),
    authorizedGrantTypes: normalizeStringArray(item.authorizedGrantTypes),
    redirectUris: normalizeStringArray(item.redirectUris),
    postLogoutRedirectUris: normalizeStringArray(item.postLogoutRedirectUris),
    allowedOrigins: normalizeStringArray(item.allowedOrigins),
    allowedScopes: normalizeStringArray(item.allowedScopes),
    requirePkce: Boolean(item.requirePkce),
    autoApprove: Boolean(item.autoApprove),
    allowCrossTenant: Boolean(item.allowCrossTenant),
    accessTokenTtlSeconds: toOptionalNumber(item.accessTokenTtlSeconds),
    idTokenTtlSeconds: toOptionalNumber(item.idTokenTtlSeconds),
    refreshTokenTtlSeconds: toOptionalNumber(item.refreshTokenTtlSeconds),
    status: normalizeClientStatus(item.status),
    version: toSafeNumber(item.version, 0),
  };
}

function normalizeSsoGrantVO(item: SsoGrantVO): SsoGrantVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    userId: toRequiredStringId(item.userId),
    grantedScopes: normalizeStringArray(item.grantedScopes),
  };
}

function normalizeSsoJwkKeyItemVO(item: SsoJwkKeyItemVO): SsoJwkKeyItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    keySize: toSafeNumber(item.keySize, 2048),
    status: normalizeJwkStatus(item.status),
  };
}

function normalizeSsoPersonalGrantVO(item: SsoPersonalGrantVO): SsoPersonalGrantVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    grantedScopes: normalizeStringArray(item.grantedScopes),
  };
}

function normalizeEndpointsMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const normalized: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === 'string' && val.trim()) {
      normalized[key] = val.trim();
    }
  }
  return normalized;
}

/**
 * 探测并推进待决授权请求（`req1 -> req2`、免同意直跳或触发 `REAUTH_REQUIRED` 重登）。
 *
 * @param data 授权请求句柄参数
 * @returns 授权推进状态与同意页展示元数据
 */
export async function inspectSsoAuthorize(
  data: SsoAuthorizeInspectRequest,
): Promise<SsoAuthorizeInspectVO> {
  const res = await adminHttpClient.post<SsoAuthorizeInspectVO, SsoAuthorizeInspectRequest>(
    `${ADMIN_SSO_SERVER_BASE}/authorize/inspect`,
    data,
  );
  return {
    ...res,
    status: normalizeInspectStatus(res?.status),
    requestedScopes: normalizeStringArray(res?.requestedScopes),
    rememberableScopes: normalizeStringArray(res?.rememberableScopes),
  };
}

/**
 * 提交用户对绑定态 `req2` 的批准或拒绝决策并返回客户端回调地址。
 *
 * @param data 授权确认或拒绝参数
 * @returns 包含回调地址的重定向响应
 */
export async function confirmSsoAuthorize(
  data: SsoAuthorizeConfirmRequest,
): Promise<SsoAuthorizeConfirmVO> {
  return adminHttpClient.post<SsoAuthorizeConfirmVO, SsoAuthorizeConfirmRequest>(
    `${ADMIN_SSO_SERVER_BASE}/authorize/confirm`,
    data,
  );
}

/**
 * 分页查询当前租户下的 OIDC 客户端应用列表（脱敏视图）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全客户端分页结果
 */
export async function getSsoClientPage(
  params?: SsoClientPageQuery,
): Promise<PageResult<SsoClientVO>> {
  const page = await adminHttpClient.get<PageResult<SsoClientVO>>(
    `${ADMIN_SSO_SERVER_BASE}/clients/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeSsoClientVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询当前租户下指定 OIDC 客户端应用详情。
 *
 * @param id 客户端主键
 * @returns 客户端安全视图
 */
export async function getSsoClientDetail(id: string): Promise<SsoClientVO> {
  const detail = await adminHttpClient.get<SsoClientVO>(
    `${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}`,
  );
  return normalizeSsoClientVO(detail);
}

/**
 * 新增 OIDC 客户端应用（机密客户端仅本次响应一次性返回明文密钥）。
 *
 * @param data 新增客户端请求参数
 * @returns 创建结果与可选一次性密钥
 */
export async function createSsoClient(
  data: SsoClientCreateRequest,
): Promise<SsoClientSecretOnceVO> {
  const created = await adminHttpClient.post<SsoClientSecretOnceVO, SsoClientCreateRequest>(
    `${ADMIN_SSO_SERVER_BASE}/clients`,
    data,
  );
  return {
    client: normalizeSsoClientVO(created.client),
    plainSecret: created.plainSecret ?? null,
  };
}

/**
 * 编辑当前租户下的 OIDC 客户端配置（锁定 clientId 与 clientType）。
 *
 * @param id   客户端主键
 * @param data 编辑请求参数
 * @returns 更新后的客户端视图
 */
export async function updateSsoClient(
  id: string,
  data: SsoClientUpdateRequest,
): Promise<SsoClientVO> {
  const updated = await adminHttpClient.put<SsoClientVO, SsoClientUpdateRequest>(
    `${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}`,
    data,
  );
  return normalizeSsoClientVO(updated);
}

/**
 * 切换客户端启停状态（停用时级联吊销活跃令牌并刷新 CORS 投影）。
 *
 * @param id     客户端主键
 * @param status 目标状态（0=正常，1=停用）
 */
export async function updateSsoClientStatus(id: string, status: SsoClientStatus): Promise<void> {
  await adminHttpClient.put<void, SsoClientStatusRequest>(
    `${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
}

/**
 * 逻辑删除客户端应用并广播令牌吊销与缓存驱逐。
 *
 * @param id 客户端主键
 */
export async function deleteSsoClient(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 轮换机密客户端密钥并按宽限期保留旧主密钥至副密钥槽位。
 *
 * @param id   客户端主键
 * @param data 宽限期配置
 * @returns 更新后的客户端与一次性新明文密钥
 */
export async function rotateSsoClientSecret(
  id: string,
  data?: SsoClientRotateSecretRequest,
): Promise<SsoClientSecretOnceVO> {
  const rotated = await adminHttpClient.post<
    SsoClientSecretOnceVO,
    SsoClientRotateSecretRequest | undefined
  >(`${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}/rotate-secret`, data);
  return {
    client: normalizeSsoClientVO(rotated.client),
    plainSecret: rotated.plainSecret ?? null,
  };
}

/**
 * 立即作废机密客户端处于宽限期的副密钥。
 *
 * @param id 客户端主键
 * @returns 更新后的客户端视图
 */
export async function revokeSsoClientSecondarySecret(id: string): Promise<SsoClientVO> {
  const updated = await adminHttpClient.post<SsoClientVO>(
    `${ADMIN_SSO_SERVER_BASE}/clients/${encodeURIComponent(id.trim())}/revoke-secondary-secret`,
  );
  return normalizeSsoClientVO(updated);
}

/**
 * 分页查询当前租户下的用户授权同意记录。
 *
 * @param params 分页与筛选参数
 * @returns 空安全授权记录分页结果
 */
export async function getSsoGrantPage(
  params?: SsoGrantPageQuery,
): Promise<PageResult<SsoGrantVO>> {
  const page = await adminHttpClient.get<PageResult<SsoGrantVO>>(
    `${ADMIN_SSO_SERVER_BASE}/grants/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeSsoGrantVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 强制撤销指定用户授权记录并级联吊销活跃令牌家族。
 *
 * @param id 授权记录主键
 */
export async function revokeSsoGrant(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_SSO_SERVER_BASE}/grants/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 获取 Discovery 端点摘要、RSA 签名密钥列表与公开 JWKS 视图（零私钥）。
 *
 * @returns 密钥与端点只读总览
 */
export async function getSsoJwkOverview(): Promise<SsoJwkOverviewVO> {
  const overview = await adminHttpClient.get<SsoJwkOverviewVO>(
    `${ADMIN_SSO_SERVER_BASE}/keys/overview`,
  );
  return {
    issuer: overview?.issuer ?? null,
    endpoints: normalizeEndpointsMap(overview?.endpoints),
    keys: Array.isArray(overview?.keys) ? overview.keys.map(normalizeSsoJwkKeyItemVO) : [],
    publicJwks: Array.isArray(overview?.publicJwks) ? overview.publicJwks : [],
  };
}

/**
 * 平台管理员手动轮换主签名密钥（旧主密钥转入宽限验签态）。
 *
 * @returns 新激活密钥元信息
 */
export async function rotateSsoJwkKey(): Promise<SsoJwkKeyItemVO> {
  const rotated = await adminHttpClient.post<SsoJwkKeyItemVO>(
    `${ADMIN_SSO_SERVER_BASE}/keys/rotate`,
  );
  return normalizeSsoJwkKeyItemVO(rotated);
}

/**
 * 平台管理员提前退役处于宽限验签态的旧签名密钥。
 *
 * @param id 密钥记录主键
 * @returns 更新后的密钥元信息
 */
export async function expireSsoJwkKey(id: string): Promise<SsoJwkKeyItemVO> {
  const expired = await adminHttpClient.post<SsoJwkKeyItemVO>(
    `${ADMIN_SSO_SERVER_BASE}/keys/${encodeURIComponent(id.trim())}/expire`,
  );
  return normalizeSsoJwkKeyItemVO(expired);
}

/**
 * 查询当前登录用户本人（强绑定归属租户）的已授权应用列表。
 *
 * @returns 已授权应用列表（空数组兜底）
 */
export async function getPersonalSsoGrants(): Promise<SsoPersonalGrantVO[]> {
  const list = await adminHttpClient.get<SsoPersonalGrantVO[]>(
    `${ADMIN_SSO_SERVER_BASE}/personal/grants`,
  );
  return Array.isArray(list) ? list.map(normalizeSsoPersonalGrantVO) : [];
}

/**
 * 本人自助撤销指定应用授权并级联吊销活跃令牌家族。
 *
 * @param id 授权记录主键
 */
export async function revokePersonalSsoGrant(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_SSO_SERVER_BASE}/personal/grants/${encodeURIComponent(id.trim())}`,
  );
}
