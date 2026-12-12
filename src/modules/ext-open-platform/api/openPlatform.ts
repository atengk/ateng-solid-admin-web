import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 对外开放平台与出站 Webhook 管理台 HTTP API 与强类型契约（对齐服务端 OpenPlatform 系列控制器）。
 *
 * @author Ateng
 * @since 2026-12-12
 */

/**
 * 开放应用启停状态（0 正常，1 停用）。
 */
export type OpenAppStatus = 0 | 1;

/**
 * 出站 Webhook 订阅端点运行状态。
 */
export type OpenWebhookStatus = 'ACTIVE' | 'DISABLED' | 'CIRCUIT_OPEN';

/**
 * 允许手动切换的 Webhook 运行状态。
 */
export type OpenWebhookToggleStatus = 'ACTIVE' | 'DISABLED';

/**
 * 出站 Webhook 投递台账状态。
 */
export type OpenWebhookDeliveryStatus = 'SUCCESS' | 'PENDING_RETRY' | 'RETRYING' | 'DEAD_LETTER';

/**
 * 双密钥平滑轮换允许的宽限小时数。
 */
export type GracePeriodHours = 0 | 1 | 6 | 24 | 72;

/**
 * 可授权开放平台 API Scope 目录条目。
 */
export interface OpenPlatformScopeDefinition {
  scope: string;
  group: string;
  label: string;
  description: string;
}

/**
 * 可订阅出站 Webhook 标准事件目录条目。
 */
export interface OpenWebhookEventDefinition {
  eventType: string;
  group: string;
  label: string;
  description: string;
  samplePayload: string;
}

/**
 * 开放应用分页检索参数。
 */
export interface OpenAppPageQuery extends PageQuery {
  appName?: string;
  appKey?: string;
  status?: OpenAppStatus;
}

/**
 * 开放应用脱敏列表与详情视图（不含明文密钥）。
 */
export interface OpenAppVO {
  id: string;
  tenantId: string;
  appName: string;
  appKey: string;
  secretMasked: string;
  hasSecondarySecret: boolean;
  secondarySecretExpireTime?: string | null;
  signAlgorithm: string;
  scopes: string[];
  ipWhitelist?: string | null;
  rateLimitPerMinute?: number | null;
  status: OpenAppStatus;
  expireTime?: string | null;
  lastCallTime?: string | null;
  remark?: string | null;
  createBy?: string | null;
  createTime: string;
  updateTime: string;
}

/**
 * 新增开放应用请求体。
 */
export interface OpenAppCreateRequest {
  appName: string;
  scopes: string[];
  ipWhitelist?: string;
  rateLimitPerMinute?: number | null;
  expireTime?: string | null;
  remark?: string;
}

/**
 * 编辑开放应用请求体（不支持变更 appKey）。
 */
export interface OpenAppUpdateRequest {
  appName: string;
  scopes: string[];
  ipWhitelist?: string;
  rateLimitPerMinute?: number | null;
  expireTime?: string | null;
  remark?: string;
}

/**
 * 切换开放应用启停状态请求体。
 */
export interface OpenAppStatusRequest {
  status: OpenAppStatus;
}

/**
 * 双密钥平滑轮换宽限期请求体。
 */
export interface SecretRotateRequest {
  gracePeriodHours?: GracePeriodHours;
}

/**
 * 创建或轮换开放应用密钥后唯一一次返回明文 appSecret 的响应视图。
 */
export interface OpenAppSecretCreatedVO {
  id: string;
  appName: string;
  appKey: string;
  appSecret: string;
  secondarySecretExpireTime?: string | null;
  createTime: string;
}

/**
 * 出站 Webhook 订阅端点分页检索参数。
 */
export interface OpenWebhookPageQuery extends PageQuery {
  webhookName?: string;
  status?: OpenWebhookStatus;
  appId?: string;
}

/**
 * 出站 Webhook 订阅端点脱敏视图（不含签名密钥明文）。
 */
export interface OpenWebhookVO {
  id: string;
  tenantId: string;
  appId?: string | null;
  appName?: string | null;
  webhookName: string;
  targetUrl: string;
  targetUrlMasked: string;
  secretMasked: string;
  hasSecondarySecret: boolean;
  secondarySecretExpireTime?: string | null;
  subscribedEvents: string[];
  customHeaders: Record<string, string>;
  timeoutMs: number;
  maxRetries: number;
  status: OpenWebhookStatus;
  consecutiveFailures: number;
  skippedCount: number;
  lastSkippedTime?: string | null;
  circuitOpenedTime?: string | null;
  lastDeliveryTime?: string | null;
  remark?: string | null;
  createBy?: string | null;
  createTime: string;
  updateTime: string;
}

/**
 * 新增出站 Webhook 订阅请求体。
 */
export interface OpenWebhookCreateRequest {
  appId?: string | null;
  webhookName: string;
  targetUrl: string;
  subscribedEvents: string[];
  customHeaders?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  remark?: string;
}

/**
 * 编辑出站 Webhook 订阅请求体。
 */
export interface OpenWebhookUpdateRequest {
  appId?: string | null;
  webhookName: string;
  targetUrl: string;
  subscribedEvents: string[];
  customHeaders?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  remark?: string;
}

/**
 * 切换 Webhook 订阅启停状态请求体。
 */
export interface OpenWebhookStatusRequest {
  status: OpenWebhookToggleStatus;
}

/**
 * 创建或轮换 Webhook 签名密钥后唯一一次返回明文 webhookSecret 的响应视图。
 */
export interface OpenWebhookSecretCreatedVO {
  id: string;
  webhookName: string;
  webhookSecret: string;
  secondarySecretExpireTime?: string | null;
  createTime: string;
}

/**
 * 管理台发起 Webhook 测试推送即时诊断回执视图。
 */
export interface OpenWebhookTestResultVO {
  logId: string;
  eventId: string;
  success: boolean;
  deliveryStatus: OpenWebhookDeliveryStatus;
  httpStatus?: number | null;
  failureCategory?: string | null;
  resolvedIp?: string | null;
  durationMs: number;
  responseSnippet?: string | null;
  errorMessage?: string | null;
  occurredTime: string;
}

/**
 * 入站开放 API 调用审计日志分页查询参数。
 */
export interface OpenCallLogPageQuery extends PageQuery {
  appId?: string;
  appKey?: string;
  httpMethod?: string;
  httpStatus?: number;
  bizCode?: number;
  beginTime?: string;
  endTime?: string;
}

/**
 * 入站开放 API 调用审计日志只读视图（不含请求体与签名）。
 */
export interface OpenCallLogVO {
  id: string;
  tenantId: string;
  appId: string;
  appKey: string;
  httpMethod: string;
  requestPath: string;
  clientIp: string;
  httpStatus: number;
  bizCode: number;
  errorMsg?: string | null;
  durationMs: number;
  traceId?: string | null;
  createTime: string;
}

/**
 * 出站 Webhook 投递台账分页查询参数。
 */
export interface OpenWebhookLogPageQuery extends PageQuery {
  webhookId?: string;
  eventId?: string;
  eventType?: string;
  deliveryStatus?: OpenWebhookDeliveryStatus;
  isTest?: 0 | 1;
  beginTime?: string;
  endTime?: string;
}

/**
 * 出站 Webhook 投递台账与死信重放视图。
 */
export interface OpenWebhookLogVO {
  id: string;
  tenantId: string;
  webhookId: string;
  eventId: string;
  eventType: string;
  targetUrlMasked: string;
  payloadJson: string;
  deliveryStatus: OpenWebhookDeliveryStatus;
  failureCategory?: string | null;
  httpStatus?: number | null;
  resolvedIp?: string | null;
  responseSnippet?: string | null;
  errorMessage?: string | null;
  durationMs: number;
  retryCount: number;
  maxRetries: number;
  nextRetryTime?: string | null;
  lockUntil?: string | null;
  isTest: 0 | 1;
  replayFromLogId?: string | null;
  traceId?: string | null;
  createTime: string;
  updateTime: string;
}

const ADMIN_OPEN_PLATFORM_BASE = '/admin/ext/open-platform';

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
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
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

function normalizeCustomHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === 'string') {
      result[key] = val;
    } else if (val !== null && val !== undefined) {
      result[key] = String(val);
    }
  }
  return result;
}

function normalizeAppStatus(value: unknown): OpenAppStatus {
  return Number(value) === 1 ? 1 : 0;
}

function normalizeWebhookStatus(value: unknown): OpenWebhookStatus {
  if (value === 'DISABLED' || value === 'CIRCUIT_OPEN') {
    return value;
  }
  return 'ACTIVE';
}

function normalizeDeliveryStatus(value: unknown): OpenWebhookDeliveryStatus {
  if (
    value === 'SUCCESS' ||
    value === 'PENDING_RETRY' ||
    value === 'RETRYING' ||
    value === 'DEAD_LETTER'
  ) {
    return value;
  }
  return 'DEAD_LETTER';
}

function normalizeOpenAppVO(item: OpenAppVO): OpenAppVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    hasSecondarySecret: Boolean(item.hasSecondarySecret),
    scopes: normalizeStringArray(item.scopes),
    rateLimitPerMinute: toOptionalNumber(item.rateLimitPerMinute),
    status: normalizeAppStatus(item.status),
  };
}

function normalizeOpenWebhookVO(item: OpenWebhookVO): OpenWebhookVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    appId: toOptionalStringId(item.appId),
    hasSecondarySecret: Boolean(item.hasSecondarySecret),
    subscribedEvents: normalizeStringArray(item.subscribedEvents),
    customHeaders: normalizeCustomHeaders(item.customHeaders),
    timeoutMs: toSafeNumber(item.timeoutMs, 5000),
    maxRetries: toSafeNumber(item.maxRetries, 5),
    status: normalizeWebhookStatus(item.status),
    consecutiveFailures: toSafeNumber(item.consecutiveFailures, 0),
    skippedCount: toSafeNumber(item.skippedCount, 0),
  };
}

function normalizeOpenCallLogVO(item: OpenCallLogVO): OpenCallLogVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    appId: toRequiredStringId(item.appId, '0'),
    httpStatus: toSafeNumber(item.httpStatus, 0),
    bizCode: toSafeNumber(item.bizCode, 0),
    durationMs: toSafeNumber(item.durationMs, 0),
  };
}

function normalizeOpenWebhookLogVO(item: OpenWebhookLogVO): OpenWebhookLogVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    webhookId: toRequiredStringId(item.webhookId),
    deliveryStatus: normalizeDeliveryStatus(item.deliveryStatus),
    httpStatus: toOptionalNumber(item.httpStatus),
    durationMs: toSafeNumber(item.durationMs, 0),
    retryCount: toSafeNumber(item.retryCount, 0),
    maxRetries: toSafeNumber(item.maxRetries, 5),
    isTest: Number(item.isTest) === 1 ? 1 : 0,
    replayFromLogId: toOptionalStringId(item.replayFromLogId),
  };
}

/**
 * 获取当前服务端聚合注册的全部开放 API Scope 目录列表。
 *
 * @returns Scope 定义列表（空安全兜底为数组）
 */
export async function getOpenPlatformScopes(): Promise<OpenPlatformScopeDefinition[]> {
  const list = await adminHttpClient.get<OpenPlatformScopeDefinition[]>(
    `${ADMIN_OPEN_PLATFORM_BASE}/scopes`,
  );
  return Array.isArray(list) ? list : [];
}

/**
 * 获取当前服务端聚合注册的全部出站 Webhook 标准事件目录列表。
 *
 * @returns Webhook 事件定义列表（空安全兜底为数组）
 */
export async function getOpenWebhookEventTypes(): Promise<OpenWebhookEventDefinition[]> {
  const list = await adminHttpClient.get<OpenWebhookEventDefinition[]>(
    `${ADMIN_OPEN_PLATFORM_BASE}/event-types`,
  );
  return Array.isArray(list) ? list : [];
}

/**
 * 分页查询当前租户下的开放应用（永久脱敏密钥）。
 *
 * @param params 分页与筛选条件
 * @returns 空安全应用分页结果
 */
export async function getOpenAppPage(params?: OpenAppPageQuery): Promise<PageResult<OpenAppVO>> {
  const page = await adminHttpClient.get<PageResult<OpenAppVO>>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeOpenAppVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单个开放应用脱敏详情（不含密钥明文）。
 *
 * @param id 应用主键
 * @returns 应用脱敏详情视图
 */
export async function getOpenAppDetail(id: string): Promise<OpenAppVO> {
  const detail = await adminHttpClient.get<OpenAppVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}`,
  );
  return normalizeOpenAppVO(detail);
}

/**
 * 新增开放应用并签发高熵凭据（仅本次响应一次性返回明文 appSecret）。
 *
 * @param data 新增应用请求参数
 * @returns 包含一次性明文密钥的响应视图
 */
export async function createOpenApp(
  data: OpenAppCreateRequest,
): Promise<OpenAppSecretCreatedVO> {
  const created = await adminHttpClient.post<OpenAppSecretCreatedVO, OpenAppCreateRequest>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps`,
    data,
  );
  return {
    ...created,
    id: toRequiredStringId(created.id),
  };
}

/**
 * 编辑开放应用基础配置（不可变更 appKey）。
 *
 * @param id   应用主键
 * @param data 编辑参数
 */
export async function updateOpenApp(id: string, data: OpenAppUpdateRequest): Promise<void> {
  await adminHttpClient.put<void, OpenAppUpdateRequest>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 切换开放应用启停状态（0 正常 / 1 停用）。
 *
 * @param id     应用主键
 * @param status 目标状态
 */
export async function updateOpenAppStatus(id: string, status: OpenAppStatus): Promise<void> {
  await adminHttpClient.put<void, OpenAppStatusRequest>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
}

/**
 * 逻辑删除开放应用，服务端自动解绑关联 Webhook 订阅的 app_id。
 *
 * @param id 应用主键
 */
export async function deleteOpenApp(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 执行开放应用双密钥平滑轮换并一次性返回新明文主密钥。
 *
 * @param id   应用主键
 * @param data 可选宽限期小时配置
 * @returns 新一次性明文密钥响应视图
 */
export async function rotateOpenAppSecret(
  id: string,
  data?: SecretRotateRequest,
): Promise<OpenAppSecretCreatedVO> {
  const rotated = await adminHttpClient.post<
    OpenAppSecretCreatedVO,
    SecretRotateRequest | undefined
  >(`${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}/rotate-secret`, data);
  return {
    ...rotated,
    id: toRequiredStringId(rotated.id),
  };
}

/**
 * 立即吊销当前开放应用处于宽限期内的副密钥。
 *
 * @param id 应用主键
 */
export async function revokeOpenAppSecondarySecret(id: string): Promise<void> {
  await adminHttpClient.post<void>(
    `${ADMIN_OPEN_PLATFORM_BASE}/apps/${encodeURIComponent(id.trim())}/revoke-secondary-secret`,
  );
}

/**
 * 分页查询当前租户下的出站 Webhook 订阅端点。
 *
 * @param params 分页与筛选参数
 * @returns 空安全订阅分页结果
 */
export async function getOpenWebhookPage(
  params?: OpenWebhookPageQuery,
): Promise<PageResult<OpenWebhookVO>> {
  const page = await adminHttpClient.get<PageResult<OpenWebhookVO>>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeOpenWebhookVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单个出站 Webhook 订阅脱敏详情。
 *
 * @param id 订阅端点主键
 * @returns 脱敏订阅详情视图
 */
export async function getOpenWebhookDetail(id: string): Promise<OpenWebhookVO> {
  const detail = await adminHttpClient.get<OpenWebhookVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}`,
  );
  return normalizeOpenWebhookVO(detail);
}

/**
 * 新增出站 Webhook 订阅端点并一次性返回明文 whsec_ 密钥。
 *
 * @param data 新增订阅请求参数
 * @returns 包含一次性明文密钥的响应视图
 */
export async function createOpenWebhook(
  data: OpenWebhookCreateRequest,
): Promise<OpenWebhookSecretCreatedVO> {
  const created = await adminHttpClient.post<
    OpenWebhookSecretCreatedVO,
    OpenWebhookCreateRequest
  >(`${ADMIN_OPEN_PLATFORM_BASE}/webhooks`, data);
  return {
    ...created,
    id: toRequiredStringId(created.id),
  };
}

/**
 * 编辑出站 Webhook 订阅配置。
 *
 * @param id   订阅端点主键
 * @param data 编辑参数
 */
export async function updateOpenWebhook(
  id: string,
  data: OpenWebhookUpdateRequest,
): Promise<void> {
  await adminHttpClient.put<void, OpenWebhookUpdateRequest>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 切换出站 Webhook 订阅启停状态（ACTIVE / DISABLED）。
 *
 * @param id     订阅端点主键
 * @param status 目标运行状态
 */
export async function updateOpenWebhookStatus(
  id: string,
  status: OpenWebhookToggleStatus,
): Promise<void> {
  await adminHttpClient.put<void, OpenWebhookStatusRequest>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
}

/**
 * 逻辑删除出站 Webhook 订阅端点。
 *
 * @param id 订阅端点主键
 */
export async function deleteOpenWebhook(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 执行 Webhook 双密钥平滑轮换并一次性返回新明文 whsec_。
 *
 * @param id   订阅端点主键
 * @param data 可选宽限期小时配置
 * @returns 新一次性明文密钥响应视图
 */
export async function rotateOpenWebhookSecret(
  id: string,
  data?: SecretRotateRequest,
): Promise<OpenWebhookSecretCreatedVO> {
  const rotated = await adminHttpClient.post<
    OpenWebhookSecretCreatedVO,
    SecretRotateRequest | undefined
  >(`${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}/rotate-secret`, data);
  return {
    ...rotated,
    id: toRequiredStringId(rotated.id),
  };
}

/**
 * 立即吊销处于宽限期内的 Webhook 副密钥。
 *
 * @param id 订阅端点主键
 */
export async function revokeOpenWebhookSecondarySecret(id: string): Promise<void> {
  await adminHttpClient.post<void>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}/revoke-secondary-secret`,
  );
}

/**
 * 触发管理台同步测试推送（is_test = 1，不影响熔断计数）。
 *
 * @param id 订阅端点主键
 * @returns 测试投递即时诊断结果视图
 */
export async function testOpenWebhook(id: string): Promise<OpenWebhookTestResultVO> {
  const res = await adminHttpClient.post<OpenWebhookTestResultVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}/test`,
  );
  return {
    ...res,
    logId: toRequiredStringId(res.logId),
    success: Boolean(res.success),
    deliveryStatus: normalizeDeliveryStatus(res.deliveryStatus),
    httpStatus: toOptionalNumber(res.httpStatus),
    durationMs: toSafeNumber(res.durationMs, 0),
  };
}

/**
 * 手动重置处于 CIRCUIT_OPEN 熔断状态的订阅端点。
 *
 * @param id 订阅端点主键
 */
export async function resetOpenWebhookCircuit(id: string): Promise<void> {
  await adminHttpClient.post<void>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhooks/${encodeURIComponent(id.trim())}/reset-circuit`,
  );
}

/**
 * 分页查询入站开放 API 调用审计日志。
 *
 * @param params 分页与多维筛选参数
 * @returns 空安全调用日志分页结果
 */
export async function getOpenCallLogPage(
  params?: OpenCallLogPageQuery,
): Promise<PageResult<OpenCallLogVO>> {
  const page = await adminHttpClient.get<PageResult<OpenCallLogVO>>(
    `${ADMIN_OPEN_PLATFORM_BASE}/call-logs/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeOpenCallLogVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条入站开放 API 调用审计日志详情。
 *
 * @param id 调用日志主键
 * @returns 调用日志只读详情视图
 */
export async function getOpenCallLogDetail(id: string): Promise<OpenCallLogVO> {
  const detail = await adminHttpClient.get<OpenCallLogVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/call-logs/${encodeURIComponent(id.trim())}`,
  );
  return normalizeOpenCallLogVO(detail);
}

/**
 * 分页查询出站 Webhook 投递台账。
 *
 * @param params 分页与筛选参数
 * @returns 空安全投递台账分页结果
 */
export async function getOpenWebhookLogPage(
  params?: OpenWebhookLogPageQuery,
): Promise<PageResult<OpenWebhookLogVO>> {
  const page = await adminHttpClient.get<PageResult<OpenWebhookLogVO>>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhook-logs/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeOpenWebhookLogVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条出站 Webhook 投递台账完整详情。
 *
 * @param id 投递台账主键
 * @returns 投递台账详情视图
 */
export async function getOpenWebhookLogDetail(id: string): Promise<OpenWebhookLogVO> {
  const detail = await adminHttpClient.get<OpenWebhookLogVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhook-logs/${encodeURIComponent(id.trim())}`,
  );
  return normalizeOpenWebhookLogVO(detail);
}

/**
 * 对非 SUCCESS 且非 RETRYING 的正式投递台账发起不可变重放。
 *
 * @param id 原历史投递台账主键
 * @returns 本次重放新产生的台账详情视图
 */
export async function replayOpenWebhookLog(id: string): Promise<OpenWebhookLogVO> {
  const replayed = await adminHttpClient.post<OpenWebhookLogVO>(
    `${ADMIN_OPEN_PLATFORM_BASE}/webhook-logs/${encodeURIComponent(id.trim())}/replay`,
  );
  return normalizeOpenWebhookLogVO(replayed);
}
