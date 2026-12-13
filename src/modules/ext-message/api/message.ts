import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 多通道消息中心管理台 HTTP API 与强类型契约（1:1 对齐服务端 /admin/ext/message/** 控制器与 DTO/VO）。
 *
 * @author Ateng
 * @since 2026-12-13
 */

/**
 * 消息中心官方收敛的五类触达通道枚举。
 */
export type MessageChannelType = 'WECOM' | 'DINGTALK' | 'FEISHU' | 'SMS' | 'EMAIL';

/**
 * 模板正文体裁枚举（受通道白名单约束）。
 */
export type MessageContentType = 'TEXT' | 'MARKDOWN' | 'CARD' | 'HTML';

/**
 * 单目标发送台账投递状态。
 */
export type MessageLogStatus = 'SUCCESS' | 'FAILED';

/**
 * 批次发信汇总状态（对齐 Common SPI MessageSendStatus）。
 */
export type MessageSendStatus = 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED' | 'SKIPPED';

/**
 * 发送台账收件目标类型枚举。
 */
export type MessageReceiverType = 'PHONE' | 'EMAIL' | 'USER_ID' | 'ROBOT';

/**
 * 通用二值状态/标记位（0=正常/否，1=停用/是）。
 */
export type MessageBinaryFlag = 0 | 1;

/**
 * SMTP 邮件认证模式枚举。
 */
export type EmailAuthMode = 'AUTO' | 'PASSWORD' | 'XOAUTH2' | 'NONE';

/**
 * 交互卡片顶栏主题色枚举。
 */
export type CardHeaderColor =
  | 'BLUE'
  | 'GREEN'
  | 'RED'
  | 'ORANGE'
  | 'GREY'
  | 'PURPLE'
  | 'CARMINE'
  | 'TURQUOISE'
  | 'YELLOW'
  | 'WATHET';

/**
 * 交互卡片按钮排版方向枚举。
 */
export type CardButtonOrientation = 'VERTICAL' | 'HORIZONTAL';

/**
 * 交互卡片按钮样式枚举。
 */
export type CardButtonType = 'PRIMARY' | 'DEFAULT' | 'DANGER';

/**
 * 渠道非敏感公开配置模型。
 */
export interface MessageChannelPublicConfig {
  permitsPerMinute?: number | null;
  burstPermitsPerSecond?: number | null;
  connectTimeoutMs?: number | null;
  readTimeoutMs?: number | null;
  supplier?: string | null;
  providerCode?: string | null;
  accessKeyId?: string | null;
  signName?: string | null;
  signId?: string | null;
  extCode?: string | null;
  appId?: string | null;
  region?: string | null;
  endpoint?: string | null;
  defaultTemplateId?: string | null;
  statusCallback?: string | null;
  dailyQuota?: number | null;
  host?: string | null;
  port?: number | null;
  username?: string | null;
  authMode?: EmailAuthMode | string | null;
  protocol?: string | null;
  ssl?: boolean | null;
  starttls?: boolean | null;
  sslTrust?: string | null;
  defaultFrom?: string | null;
  defaultFromName?: string | null;
  archiveBcc?: string | null;
}

/**
 * 渠道敏感凭据写入模型（仅用于新建/更新/试发上行，永不从详情接口回显明文）。
 */
export interface MessageChannelSecretConfig {
  webhookUrl?: string | null;
  webhookSecret?: string | null;
  accessKeySecret?: string | null;
  password?: string | null;
  accessToken?: string | null;
}

/**
 * 渠道敏感凭据脱敏配置状态摘要视图。
 */
export interface MessageChannelSecretStatusVO {
  webhookUrlConfigured: boolean;
  webhookUrlMasked?: string | null;
  webhookSecretConfigured: boolean;
  accessKeySecretConfigured: boolean;
  passwordConfigured: boolean;
  accessTokenConfigured: boolean;
}

/**
 * 消息渠道分页查询参数。
 */
export interface MessageChannelPageQuery extends PageQuery {
  channelName?: string;
  channelCode?: string;
  channelType?: MessageChannelType;
  status?: MessageBinaryFlag;
}

/**
 * 消息渠道列表项视图。
 */
export interface MessageChannelPageItemVO {
  id: string;
  tenantId: string;
  channelName: string;
  channelCode: string;
  channelType: MessageChannelType;
  providerCode?: string | null;
  publicConfig: MessageChannelPublicConfig;
  secretStatus: MessageChannelSecretStatusVO;
  isDefault: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark?: string | null;
  version: number;
  updateTime: string;
}

/**
 * 消息渠道详情视图。
 */
export interface MessageChannelDetailVO extends MessageChannelPageItemVO {
  createBy?: string | null;
  createTime: string;
  updateBy?: string | null;
}

/**
 * 消息渠道轻量下拉选项视图。
 */
export interface MessageChannelOptionVO {
  id: string;
  channelName: string;
  channelCode: string;
  channelType: MessageChannelType;
  isDefault: MessageBinaryFlag;
}

/**
 * 新增消息渠道请求体。
 */
export interface MessageChannelCreateRequest {
  channelName: string;
  channelCode: string;
  channelType: MessageChannelType;
  providerCode?: string | null;
  publicConfig: MessageChannelPublicConfig;
  secretConfig: MessageChannelSecretConfig;
  isDefault: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark?: string | null;
}

/**
 * 编辑消息渠道请求体（编码与通道类型不可变；留空秘钥维持不变）。
 */
export interface MessageChannelUpdateRequest {
  channelName: string;
  channelCode?: string;
  channelType?: MessageChannelType;
  providerCode?: string | null;
  publicConfig: MessageChannelPublicConfig;
  secretConfig?: MessageChannelSecretConfig;
  clearWebhookSecret?: boolean;
  clearAccessKeySecret?: boolean;
  clearPassword?: boolean;
  clearAccessToken?: boolean;
  isDefault: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  remark?: string | null;
  version?: number;
}

/**
 * 状态切换请求体。
 */
export interface MessageStatusUpdateRequest {
  status: MessageBinaryFlag;
}

/**
 * 渠道连通性探针或直发测试请求体。
 */
export interface MessageChannelTestRequest {
  channelId?: string | null;
  channelType?: MessageChannelType;
  providerCode?: string | null;
  publicConfig?: MessageChannelPublicConfig;
  secretConfig?: MessageChannelSecretConfig;
  testReceiver?: string | null;
  providerTemplateId?: string | null;
  templateId?: string | null;
  variables?: Record<string, string>;
  testSubject?: string | null;
  testContent?: string | null;
}

/**
 * 渠道连通性测试回执视图。
 */
export interface MessageChannelTestResultVO {
  logId: string;
  success: boolean;
  providerMsgId?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  durationMs: number;
}

/**
 * 模板声明变量 Schema 条目。
 */
export interface MessageTemplateVariableSchema {
  key: string;
  label?: string | null;
  required?: boolean;
  defaultValue?: string | null;
  exampleValue?: string | null;
}

/**
 * 交互卡片底部动作按钮条目。
 */
export interface MessageCardButtonItem {
  text: string;
  url: string;
  type?: CardButtonType | string;
}

/**
 * 交互卡片扩展结构配置模型。
 */
export interface MessageCardConfig {
  headerColor?: CardHeaderColor | string | null;
  btnOrientation?: CardButtonOrientation | string | null;
  singleActionText?: string | null;
  singleActionUrl?: string | null;
  mainImageUrl?: string | null;
  buttons?: MessageCardButtonItem[];
}

/**
 * 消息模板分页查询参数。
 */
export interface MessageTemplatePageQuery extends PageQuery {
  templateName?: string;
  templateCode?: string;
  channelType?: MessageChannelType;
  status?: MessageBinaryFlag;
}

/**
 * 消息模板列表项视图。
 */
export interface MessageTemplatePageItemVO {
  id: string;
  tenantId: string;
  templateName: string;
  templateCode: string;
  channelType: MessageChannelType;
  channelId?: string | null;
  contentType: MessageContentType;
  providerTemplateId?: string | null;
  allowMentionAll: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark?: string | null;
  version: number;
  updateTime: string;
}

/**
 * 消息模板详情视图。
 */
export interface MessageTemplateDetailVO extends MessageTemplatePageItemVO {
  titleTemplate?: string | null;
  contentTemplate: string;
  variableSchema: MessageTemplateVariableSchema[];
  cardConfig?: MessageCardConfig | null;
  createBy?: string | null;
  createTime: string;
  updateBy?: string | null;
}

/**
 * 消息模板下拉选项视图（含变量 Schema 供发送抽屉动态建表）。
 */
export interface MessageTemplateOptionVO {
  id: string;
  templateName: string;
  templateCode: string;
  channelType: MessageChannelType;
  channelId?: string | null;
  contentType: MessageContentType;
  providerTemplateId?: string | null;
  allowMentionAll: MessageBinaryFlag;
  variableSchema: MessageTemplateVariableSchema[];
}

/**
 * 新增消息模板请求体。
 */
export interface MessageTemplateCreateRequest {
  templateName: string;
  templateCode: string;
  channelType: MessageChannelType;
  channelId?: string | null;
  contentType: MessageContentType;
  providerTemplateId?: string | null;
  titleTemplate?: string | null;
  contentTemplate: string;
  variableSchema: MessageTemplateVariableSchema[];
  cardConfig?: MessageCardConfig | null;
  allowMentionAll: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  status: MessageBinaryFlag;
  remark?: string | null;
}

/**
 * 编辑消息模板请求体。
 */
export interface MessageTemplateUpdateRequest {
  templateName: string;
  templateCode?: string;
  channelType?: MessageChannelType;
  channelId?: string | null;
  contentType: MessageContentType;
  providerTemplateId?: string | null;
  titleTemplate?: string | null;
  contentTemplate: string;
  variableSchema: MessageTemplateVariableSchema[];
  cardConfig?: MessageCardConfig | null;
  allowMentionAll: MessageBinaryFlag;
  platformShared: MessageBinaryFlag;
  remark?: string | null;
  version?: number;
}

/**
 * 后端权威模板预览请求体。
 */
export interface MessageTemplatePreviewRequest {
  channelType: MessageChannelType;
  contentType: MessageContentType;
  titleTemplate?: string | null;
  contentTemplate: string;
  variableSchema: MessageTemplateVariableSchema[];
  cardConfig?: MessageCardConfig | null;
  variables?: Record<string, string>;
}

/**
 * 后端权威模板预览响应视图。
 */
export interface MessageTemplatePreviewVO {
  renderedSubject?: string | null;
  renderedContent: string;
  renderedCard?: MessageCardConfig | null;
  missingVariables: string[];
}

/**
 * 零 PII 内部收件人下拉选项（严格对应 RecipientUserDTO，绝对不含手机号/邮箱）。
 */
export interface MessageRecipientUserVO {
  userId: string;
  username: string;
  nickname?: string | null;
  deptId?: string | null;
  deptName?: string | null;
}

/**
 * 管理台手动发送或试发请求体。
 */
export interface MessageManualSendRequest {
  templateId?: string | null;
  templateCode?: string | null;
  channelId?: string | null;
  channelCode?: string | null;
  receivers?: string[];
  userIds?: string[];
  variables?: Record<string, string>;
  mentionMobiles?: string[];
  mentionUserIds?: string[];
  mentionAll?: boolean;
  isTest?: boolean;
  bizType?: string | null;
  bizId?: string | null;
}

/**
 * 单目标投递结果明细（脱敏）。
 */
export interface MessageSendItemResult {
  logId?: string | null;
  receiverMasked: string;
  success: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
}

/**
 * 批次发信返回结果视图。
 */
export interface MessageSendResult {
  batchId: string;
  status: MessageSendStatus;
  totalCount: number;
  successCount: number;
  failedCount: number;
  items: MessageSendItemResult[];
}

/**
 * 发送台账分页查询参数。
 */
export interface MessageLogPageQuery extends PageQuery {
  batchId?: string;
  channelType?: MessageChannelType;
  channelCode?: string;
  templateCode?: string;
  status?: MessageLogStatus;
  isTest?: MessageBinaryFlag;
  bizType?: string;
  beginTime?: string;
  endTime?: string;
}

/**
 * 发送台账列表项视图（零密文）。
 */
export interface MessageLogPageItemVO {
  id: string;
  tenantId: string;
  batchId: string;
  rootLogId: string;
  retryFromLogId?: string | null;
  channelId?: string | null;
  channelCode?: string | null;
  channelTenantId?: string | null;
  channelType: MessageChannelType;
  templateId?: string | null;
  templateCode?: string | null;
  receiverType: MessageReceiverType | string;
  receiverUserId?: string | null;
  receiverMasked: string;
  renderedSubject?: string | null;
  status: MessageLogStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  providerMsgId?: string | null;
  durationMs: number;
  isTest: MessageBinaryFlag;
  retryable: MessageBinaryFlag;
  retryCount: number;
  retryResolved: MessageBinaryFlag;
  canResend: boolean;
  bizType?: string | null;
  bizId?: string | null;
  traceId?: string | null;
  createBy?: string | null;
  createTime: string;
}

/**
 * 发送台账详情视图（含截断渲染正文摘要与重发链状态）。
 */
export interface MessageLogDetailVO extends MessageLogPageItemVO {
  renderedSnippet?: string | null;
  updateTime: string;
}

const ADMIN_MESSAGE_BASE = '/admin/ext/message';

function toOptionalStringId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return String(value);
}

function toRequiredStringId(value: unknown, fallback = ''): string {
  return toOptionalStringId(value) ?? fallback;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBinaryFlag(value: unknown): MessageBinaryFlag {
  return Number(value) === 1 ? 1 : 0;
}

function normalizeChannelType(value: unknown): MessageChannelType {
  switch (value) {
    case 'WECOM':
    case 'DINGTALK':
    case 'FEISHU':
    case 'SMS':
    case 'EMAIL':
      return value;
    default:
      return 'WECOM';
  }
}

function normalizeContentType(value: unknown): MessageContentType {
  switch (value) {
    case 'TEXT':
    case 'MARKDOWN':
    case 'CARD':
    case 'HTML':
      return value;
    default:
      return 'TEXT';
  }
}

function normalizeLogStatus(value: unknown): MessageLogStatus {
  return value === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
}

function normalizeSendStatus(value: unknown): MessageSendStatus {
  switch (value) {
    case 'SUCCESS':
    case 'PARTIAL_SUCCESS':
    case 'FAILED':
    case 'SKIPPED':
      return value;
    default:
      return 'FAILED';
  }
}

function normalizeSecretStatus(
  status?: Partial<MessageChannelSecretStatusVO> | null,
): MessageChannelSecretStatusVO {
  return {
    webhookUrlConfigured: Boolean(status?.webhookUrlConfigured),
    webhookUrlMasked: status?.webhookUrlMasked ?? null,
    webhookSecretConfigured: Boolean(status?.webhookSecretConfigured),
    accessKeySecretConfigured: Boolean(status?.accessKeySecretConfigured),
    passwordConfigured: Boolean(status?.passwordConfigured),
    accessTokenConfigured: Boolean(status?.accessTokenConfigured),
  };
}

function normalizeChannelPageItemVO(item: MessageChannelPageItemVO): MessageChannelPageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    channelType: normalizeChannelType(item.channelType),
    publicConfig: item.publicConfig ? { ...item.publicConfig } : {},
    secretStatus: normalizeSecretStatus(item.secretStatus),
    isDefault: toBinaryFlag(item.isDefault),
    platformShared: toBinaryFlag(item.platformShared),
    status: toBinaryFlag(item.status),
    version: toSafeNumber(item.version, 0),
  };
}

function normalizeChannelDetailVO(item: MessageChannelDetailVO): MessageChannelDetailVO {
  return {
    ...normalizeChannelPageItemVO(item),
    createBy: item.createBy ?? null,
    createTime: item.createTime ?? '',
    updateBy: item.updateBy ?? null,
  };
}

function normalizeChannelOptionVO(item: MessageChannelOptionVO): MessageChannelOptionVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    channelType: normalizeChannelType(item.channelType),
    isDefault: toBinaryFlag(item.isDefault),
  };
}

function normalizeVariableSchemaList(
  list?: readonly MessageTemplateVariableSchema[] | null,
): MessageTemplateVariableSchema[] {
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((item): item is MessageTemplateVariableSchema => Boolean(item && typeof item.key === 'string'))
    .map(item => ({
      key: item.key,
      label: item.label ?? '',
      required: item.required !== false,
      defaultValue: item.defaultValue ?? '',
      exampleValue: item.exampleValue ?? '',
    }));
}

function normalizeCardConfig(card?: MessageCardConfig | null): MessageCardConfig | null {
  if (!card) {
    return null;
  }
  return {
    headerColor: card.headerColor ?? 'BLUE',
    btnOrientation: card.btnOrientation ?? 'VERTICAL',
    singleActionText: card.singleActionText ?? null,
    singleActionUrl: card.singleActionUrl ?? null,
    mainImageUrl: card.mainImageUrl ?? null,
    buttons: Array.isArray(card.buttons)
      ? card.buttons.map(btn => ({
          text: btn.text ?? '',
          url: btn.url ?? '',
          type: btn.type ?? 'DEFAULT',
        }))
      : [],
  };
}

function normalizeTemplatePageItemVO(item: MessageTemplatePageItemVO): MessageTemplatePageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    channelType: normalizeChannelType(item.channelType),
    channelId: toOptionalStringId(item.channelId),
    contentType: normalizeContentType(item.contentType),
    allowMentionAll: toBinaryFlag(item.allowMentionAll),
    platformShared: toBinaryFlag(item.platformShared),
    status: toBinaryFlag(item.status),
    version: toSafeNumber(item.version, 0),
  };
}

function normalizeTemplateDetailVO(item: MessageTemplateDetailVO): MessageTemplateDetailVO {
  return {
    ...normalizeTemplatePageItemVO(item),
    titleTemplate: item.titleTemplate ?? null,
    contentTemplate: item.contentTemplate ?? '',
    variableSchema: normalizeVariableSchemaList(item.variableSchema),
    cardConfig: normalizeCardConfig(item.cardConfig),
    createBy: item.createBy ?? null,
    createTime: item.createTime ?? '',
    updateBy: item.updateBy ?? null,
  };
}

function normalizeTemplateOptionVO(item: MessageTemplateOptionVO): MessageTemplateOptionVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    channelType: normalizeChannelType(item.channelType),
    channelId: toOptionalStringId(item.channelId),
    contentType: normalizeContentType(item.contentType),
    allowMentionAll: toBinaryFlag(item.allowMentionAll),
    variableSchema: normalizeVariableSchemaList(item.variableSchema),
  };
}

function normalizeRecipientUserVO(item: MessageRecipientUserVO): MessageRecipientUserVO {
  return {
    userId: toRequiredStringId(item.userId),
    username: item.username ?? '',
    nickname: item.nickname ?? null,
    deptId: toOptionalStringId(item.deptId),
    deptName: item.deptName ?? null,
  };
}

function normalizeLogPageItemVO(item: MessageLogPageItemVO): MessageLogPageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    tenantId: toRequiredStringId(item.tenantId, '0'),
    rootLogId: toRequiredStringId(item.rootLogId, toRequiredStringId(item.id)),
    retryFromLogId: toOptionalStringId(item.retryFromLogId),
    channelId: toOptionalStringId(item.channelId),
    channelTenantId: toOptionalStringId(item.channelTenantId),
    channelType: normalizeChannelType(item.channelType),
    templateId: toOptionalStringId(item.templateId),
    receiverUserId: toOptionalStringId(item.receiverUserId),
    status: normalizeLogStatus(item.status),
    durationMs: toSafeNumber(item.durationMs, 0),
    isTest: toBinaryFlag(item.isTest),
    retryable: toBinaryFlag(item.retryable),
    retryCount: toSafeNumber(item.retryCount, 0),
    retryResolved: toBinaryFlag(item.retryResolved),
    canResend: Boolean(item.canResend),
  };
}

function normalizeLogDetailVO(item: MessageLogDetailVO): MessageLogDetailVO {
  return {
    ...normalizeLogPageItemVO(item),
    renderedSnippet: item.renderedSnippet ?? null,
    updateTime: item.updateTime ?? '',
  };
}

/**
 * 分页查询当前租户消息渠道列表（绝对零明文凭据）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全渠道分页结果
 */
export async function getMessageChannelPage(
  params?: MessageChannelPageQuery,
): Promise<PageResult<MessageChannelPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MessageChannelPageItemVO>>(
    `${ADMIN_MESSAGE_BASE}/channels/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeChannelPageItemVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 获取当前租户启用态消息渠道精简下拉选项。
 *
 * @param channelType 可选通道类型过滤
 * @returns 启用渠道选项列表
 */
export async function getMessageChannelOptions(
  channelType?: MessageChannelType,
): Promise<MessageChannelOptionVO[]> {
  const list = await adminHttpClient.get<MessageChannelOptionVO[]>(
    `${ADMIN_MESSAGE_BASE}/channels/options`,
    { params: channelType ? { channelType } : undefined },
  );
  return Array.isArray(list) ? list.map(normalizeChannelOptionVO) : [];
}

/**
 * 查询单个消息渠道详情（含公开配置与脱敏凭据状态摘要）。
 *
 * @param id 渠道主键
 * @returns 渠道详情视图
 */
export async function getMessageChannelDetail(id: string): Promise<MessageChannelDetailVO> {
  const detail = await adminHttpClient.get<MessageChannelDetailVO>(
    `${ADMIN_MESSAGE_BASE}/channels/${encodeURIComponent(id.trim())}`,
  );
  return normalizeChannelDetailVO(detail);
}

/**
 * 新增消息渠道。
 *
 * @param data 新增渠道请求参数
 * @returns 创建后的渠道详情视图
 */
export async function createMessageChannel(
  data: MessageChannelCreateRequest,
): Promise<MessageChannelDetailVO> {
  const created = await adminHttpClient.post<MessageChannelDetailVO, MessageChannelCreateRequest>(
    `${ADMIN_MESSAGE_BASE}/channels`,
    data,
  );
  return normalizeChannelDetailVO(created);
}

/**
 * 编辑消息渠道（编码与通道类型不可修改，留空密钥不变）。
 *
 * @param id   渠道主键
 * @param data 编辑请求参数
 * @returns 更新后的渠道详情视图
 */
export async function updateMessageChannel(
  id: string,
  data: MessageChannelUpdateRequest,
): Promise<MessageChannelDetailVO> {
  const updated = await adminHttpClient.put<MessageChannelDetailVO, MessageChannelUpdateRequest>(
    `${ADMIN_MESSAGE_BASE}/channels/${encodeURIComponent(id.trim())}`,
    data,
  );
  return normalizeChannelDetailVO(updated);
}

/**
 * 切换消息渠道启用/停用状态并触发后端集群驱逐。
 *
 * @param id     渠道主键
 * @param status 目标状态（0 正常，1 停用）
 * @returns 更新后的渠道详情视图
 */
export async function updateMessageChannelStatus(
  id: string,
  status: MessageBinaryFlag,
): Promise<MessageChannelDetailVO> {
  const updated = await adminHttpClient.put<MessageChannelDetailVO, MessageStatusUpdateRequest>(
    `${ADMIN_MESSAGE_BASE}/channels/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
  return normalizeChannelDetailVO(updated);
}

/**
 * 删除指定消息渠道（仍被有效模板绑定时后端抛出 118005 阻断）。
 *
 * @param id 渠道主键
 */
export async function deleteMessageChannel(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_MESSAGE_BASE}/channels/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 执行消息渠道连通性探针或试发测试（记入 is_test=1 审计台账）。
 *
 * @param data 渠道测试请求
 * @returns 即时连通性测试结果
 */
export async function testMessageChannel(
  data: MessageChannelTestRequest,
): Promise<MessageChannelTestResultVO> {
  const res = await adminHttpClient.post<MessageChannelTestResultVO, MessageChannelTestRequest>(
    `${ADMIN_MESSAGE_BASE}/channels/test`,
    data,
  );
  return {
    logId: toRequiredStringId(res.logId),
    success: Boolean(res.success),
    providerMsgId: res.providerMsgId ?? null,
    errorCode: res.errorCode ?? null,
    errorMessage: res.errorMessage ?? null,
    durationMs: toSafeNumber(res.durationMs, 0),
  };
}

/**
 * 分页查询当前租户消息模板列表。
 *
 * @param params 分页与筛选参数
 * @returns 空安全模板分页结果
 */
export async function getMessageTemplatePage(
  params?: MessageTemplatePageQuery,
): Promise<PageResult<MessageTemplatePageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MessageTemplatePageItemVO>>(
    `${ADMIN_MESSAGE_BASE}/templates/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeTemplatePageItemVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 获取当前租户启用态消息模板下拉选项（含变量 Schema）。
 *
 * @param channelType 可选通道类型过滤
 * @returns 启用模板选项列表
 */
export async function getMessageTemplateOptions(
  channelType?: MessageChannelType,
): Promise<MessageTemplateOptionVO[]> {
  const list = await adminHttpClient.get<MessageTemplateOptionVO[]>(
    `${ADMIN_MESSAGE_BASE}/templates/options`,
    { params: channelType ? { channelType } : undefined },
  );
  return Array.isArray(list) ? list.map(normalizeTemplateOptionVO) : [];
}

/**
 * 查询单个消息模板完整详情。
 *
 * @param id 模板主键
 * @returns 模板详情视图
 */
export async function getMessageTemplateDetail(id: string): Promise<MessageTemplateDetailVO> {
  const detail = await adminHttpClient.get<MessageTemplateDetailVO>(
    `${ADMIN_MESSAGE_BASE}/templates/${encodeURIComponent(id.trim())}`,
  );
  return normalizeTemplateDetailVO(detail);
}

/**
 * 新增消息模板。
 *
 * @param data 新增模板请求参数
 * @returns 创建后的模板详情视图
 */
export async function createMessageTemplate(
  data: MessageTemplateCreateRequest,
): Promise<MessageTemplateDetailVO> {
  const created = await adminHttpClient.post<MessageTemplateDetailVO, MessageTemplateCreateRequest>(
    `${ADMIN_MESSAGE_BASE}/templates`,
    data,
  );
  return normalizeTemplateDetailVO(created);
}

/**
 * 编辑消息模板（编码与通道类型不可变）。
 *
 * @param id   模板主键
 * @param data 编辑模板请求参数
 * @returns 更新后的模板详情视图
 */
export async function updateMessageTemplate(
  id: string,
  data: MessageTemplateUpdateRequest,
): Promise<MessageTemplateDetailVO> {
  const updated = await adminHttpClient.put<MessageTemplateDetailVO, MessageTemplateUpdateRequest>(
    `${ADMIN_MESSAGE_BASE}/templates/${encodeURIComponent(id.trim())}`,
    data,
  );
  return normalizeTemplateDetailVO(updated);
}

/**
 * 切换消息模板启用/停用状态。
 *
 * @param id     模板主键
 * @param status 目标状态（0 正常，1 停用）
 * @returns 更新后的模板详情视图
 */
export async function updateMessageTemplateStatus(
  id: string,
  status: MessageBinaryFlag,
): Promise<MessageTemplateDetailVO> {
  const updated = await adminHttpClient.put<MessageTemplateDetailVO, MessageStatusUpdateRequest>(
    `${ADMIN_MESSAGE_BASE}/templates/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
  return normalizeTemplateDetailVO(updated);
}

/**
 * 逻辑删除消息模板（不影响历史发送台账）。
 *
 * @param id 模板主键
 */
export async function deleteMessageTemplate(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_MESSAGE_BASE}/templates/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 调用唯一后端权威防注入渲染预览接口。
 *
 * @param data 模板预览请求载荷
 * @returns 分通道安全渲染结果与未解析变量列表
 */
export async function previewMessageTemplate(
  data: MessageTemplatePreviewRequest,
): Promise<MessageTemplatePreviewVO> {
  const preview = await adminHttpClient.post<
    MessageTemplatePreviewVO,
    MessageTemplatePreviewRequest
  >(`${ADMIN_MESSAGE_BASE}/templates/preview`, data);
  return {
    renderedSubject: preview?.renderedSubject ?? null,
    renderedContent: preview?.renderedContent ?? '',
    renderedCard: normalizeCardConfig(preview?.renderedCard),
    missingVariables: Array.isArray(preview?.missingVariables) ? preview.missingVariables : [],
  };
}

/**
 * 搜索当前租户启用态系统内部收件人选项（零手机号/邮箱暴露，单次上限 50 条）。
 *
 * @param keyword 账号或昵称模糊关键字
 * @param limit   返回上限（默认 20，最大 50）
 * @returns 非敏感内部用户选项列表
 */
export async function getMessageRecipientUsers(
  keyword?: string,
  limit = 20,
): Promise<MessageRecipientUserVO[]> {
  const trimmedKeyword = keyword?.trim();
  const list = await adminHttpClient.get<MessageRecipientUserVO[]>(
    `${ADMIN_MESSAGE_BASE}/recipient-users`,
    {
      params: {
        ...(trimmedKeyword ? { keyword: trimmedKeyword } : {}),
        limit,
      },
    },
  );
  return Array.isArray(list) ? list.map(normalizeRecipientUserVO) : [];
}

/**
 * 发起管理台手动发信或试发请求。
 *
 * @param data 手动发信参数
 * @returns 批次脱敏投递汇总结果
 */
export async function sendManualMessage(data: MessageManualSendRequest): Promise<MessageSendResult> {
  const result = await adminHttpClient.post<MessageSendResult, MessageManualSendRequest>(
    `${ADMIN_MESSAGE_BASE}/send`,
    data,
  );
  return {
    batchId: result.batchId ?? '',
    status: normalizeSendStatus(result.status),
    totalCount: toSafeNumber(result.totalCount, 0),
    successCount: toSafeNumber(result.successCount, 0),
    failedCount: toSafeNumber(result.failedCount, 0),
    items: Array.isArray(result.items)
      ? result.items.map(item => ({
          logId: toOptionalStringId(item.logId),
          receiverMasked: item.receiverMasked ?? '',
          success: Boolean(item.success),
          errorCode: item.errorCode ?? null,
          errorMessage: item.errorMessage ?? null,
        }))
      : [],
  };
}

/**
 * 分页查询当前租户消息发送台账列表（绝对零密文出库）。
 *
 * @param params 分页与多维筛选参数
 * @returns 空安全发送台账分页结果
 */
export async function getMessageLogPage(
  params?: MessageLogPageQuery,
): Promise<PageResult<MessageLogPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MessageLogPageItemVO>>(
    `${ADMIN_MESSAGE_BASE}/logs/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeLogPageItemVO), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条消息发送台账详情。
 *
 * @param id 台账主键
 * @returns 台账详情视图
 */
export async function getMessageLogDetail(id: string): Promise<MessageLogDetailVO> {
  const detail = await adminHttpClient.get<MessageLogDetailVO>(
    `${ADMIN_MESSAGE_BASE}/logs/${encodeURIComponent(id.trim())}`,
  );
  return normalizeLogDetailVO(detail);
}

/**
 * 对可重发的正式失败台账触发不可变人工重发（基于根行 CAS 并发保护）。
 *
 * @param id 待重发失败台账主键
 * @returns 新生成的不可变重发子台账详情
 */
export async function resendMessageLog(id: string): Promise<MessageLogDetailVO> {
  const created = await adminHttpClient.post<MessageLogDetailVO>(
    `${ADMIN_MESSAGE_BASE}/logs/${encodeURIComponent(id.trim())}/resend`,
  );
  return normalizeLogDetailVO(created);
}
