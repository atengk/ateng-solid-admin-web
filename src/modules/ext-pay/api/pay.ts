import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 统一商业支付中心管理台 HTTP API 与强类型契约（1:1 对齐服务端 /admin/ext/pay/** 控制器与 DTO/VO）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 支付渠道类型枚举。
 */
export type PayChannelType = 'WECHAT_PAY' | 'ALIPAY' | 'MOCK';

/**
 * 统一支付交易场景类型枚举。
 */
export type PayTradeScene = 'NATIVE' | 'JSAPI' | 'H5' | 'APP' | 'PC_PAGE';

/**
 * 支付订单主生命周期状态枚举。
 */
export type PayOrderStatus = 'WAITING' | 'SUCCESS' | 'CLOSED' | 'EXPIRED';

/**
 * 支付订单正交退款聚合状态枚举。
 */
export type PayOrderRefundStatus = 'NONE' | 'PARTIAL' | 'FULL';

/**
 * 单笔退款单生命周期状态枚举。
 */
export type PayRefundStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

/**
 * 异步通知业务事件类型枚举。
 */
export type PayNotifyEventType = 'PAYMENT' | 'REFUND' | 'ORDER_CLOSED' | 'UNKNOWN';

/**
 * 异步通知验签结果枚举。
 */
export type PayNotifyVerifyStatus = 'VERIFIED' | 'VERIFY_FAILED' | 'REJECTED';

/**
 * 异步通知处理结果枚举。
 */
export type PayNotifyProcessStatus = 'PROCESSED' | 'IGNORED_DUPLICATE' | 'FAILED';

/**
 * 日终对账账单类型枚举。
 */
export type PayReconcileBillType = 'ALL' | 'SUCCESS' | 'REFUND';

/**
 * 日终对账来源方式枚举。
 */
export type PayReconcileSourceMode = 'CHANNEL_DOWNLOAD' | 'MOCK_GENERATE' | 'MANUAL_UPLOAD';

/**
 * 日终对账批次状态枚举。
 */
export type PayReconcileBatchStatus = 'RUNNING' | 'MATCHED' | 'HAS_DIFF' | 'FAILED';

/**
 * 日终对账差异分类枚举。
 */
export type PayReconcileDiffType =
  | 'CHANNEL_ONLY'
  | 'LOCAL_ONLY'
  | 'AMOUNT_MISMATCH'
  | 'STATUS_MISMATCH'
  | 'REFUND_MISMATCH';

/**
 * 日终对账差异处置状态枚举。
 */
export type PayReconcileHandleStatus = 'PENDING' | 'AUTO_FIXED' | 'HANDLED' | 'IGNORED';

/**
 * 微信支付验签模式枚举。
 */
export type PayWechatVerifyMode = 'PUBLIC_KEY' | 'AUTO_CERT';

/**
 * 可显式清除的商户敏感凭据字段名枚举。
 */
export type PaySecretFieldName =
  | 'privateKeyPem'
  | 'apiV3Key'
  | 'wechatPayPublicKey'
  | 'privateKey'
  | 'alipayPublicKey'
  | 'appCertContent'
  | 'alipayCertContent'
  | 'alipayRootCertContent'
  | 'mockSecret';

/**
 * 沙箱 MOCK 回调模拟事件类型枚举。
 */
export type PaySandboxMockEventType = 'PAYMENT' | 'ORDER_CLOSED' | 'REFUND';

/**
 * 支付商户非敏感公开配置模型。
 */
export interface PayMerchantPublicConfig {
  appId?: string | null;
  /** 微信 App 支付附加 AppId（仅 WECHAT_PAY 有效，留空回退主 appId）。 */
  appPayAppId?: string | null;
  mchId?: string | null;
  merchantSerialNumber?: string | null;
  verifyMode?: PayWechatVerifyMode | string | null;
  wechatPayPublicKeyId?: string | null;
  signType?: string | null;
  certMode?: boolean | null;
  serverUrl?: string | null;
  returnUrl?: string | null;
  defaultExpireMinutes?: number | null;
  notifyBaseUrl?: string | null;
}

/**
 * 支付商户敏感凭据写入模型（仅上行提交，服务端永不回显明文）。
 */
export interface PayMerchantSecretConfig {
  privateKeyPem?: string | null;
  apiV3Key?: string | null;
  wechatPayPublicKey?: string | null;
  privateKey?: string | null;
  alipayPublicKey?: string | null;
  appCertContent?: string | null;
  alipayCertContent?: string | null;
  alipayRootCertContent?: string | null;
  mockSecret?: string | null;
}

/**
 * 支付商户敏感凭据脱敏配置状态与不可逆摘要视图。
 */
export interface PayMerchantSecretStatusVO {
  privateKeyPemConfigured: boolean;
  privateKeyPemMasked?: string | null;
  apiV3KeyConfigured: boolean;
  apiV3KeyMasked?: string | null;
  wechatPayPublicKeyConfigured: boolean;
  wechatPayPublicKeyMasked?: string | null;
  privateKeyConfigured: boolean;
  privateKeyMasked?: string | null;
  alipayPublicKeyConfigured: boolean;
  alipayPublicKeyMasked?: string | null;
  appCertConfigured: boolean;
  alipayCertConfigured: boolean;
  alipayRootCertConfigured: boolean;
  mockSecretConfigured: boolean;
  mockSecretMasked?: string | null;
}

/**
 * 支付商户分页查询参数（status: 0=启用，1=停用）。
 */
export interface PayMerchantPageQuery extends PageQuery {
  merchantName?: string;
  merchantCode?: string;
  channelType?: PayChannelType;
  status?: 0 | 1;
}

/**
 * 支付商户列表项视图。
 */
export interface PayMerchantPageItemVO {
  id: string;
  merchantName: string;
  merchantCode: string;
  channelType: PayChannelType;
  appId?: string | null;
  externalMchId?: string | null;
  verifyMode: string;
  notifyUrl: string;
  notifyTokenMasked: string;
  isDefault: boolean;
  enabled: boolean;
  secretStatus: PayMerchantSecretStatusVO;
  remark?: string | null;
  createTime: string;
  updateTime: string;
}

/**
 * 支付商户详情视图。
 */
export interface PayMerchantDetailVO extends PayMerchantPageItemVO {
  publicConfig: PayMerchantPublicConfig;
}

/**
 * 启用态支付商户精简下拉选项视图。
 */
export interface PayMerchantOptionVO {
  id: string;
  merchantCode: string;
  merchantName: string;
  channelType: PayChannelType;
  isDefault: boolean;
}

/**
 * 新增支付商户请求参数。
 */
export interface PayMerchantCreateRequest {
  merchantName: string;
  merchantCode: string;
  channelType: PayChannelType;
  publicConfig?: PayMerchantPublicConfig;
  secretConfig?: PayMerchantSecretConfig;
  isDefault?: boolean;
  enabled?: boolean;
  remark?: string | null;
}

/**
 * 编辑支付商户请求参数（编码与渠道不可变，凭据留空保持原值）。
 */
export interface PayMerchantUpdateRequest {
  merchantName: string;
  publicConfig?: PayMerchantPublicConfig;
  secretConfig?: PayMerchantSecretConfig;
  clearSecretFields?: PaySecretFieldName[];
  isDefault?: boolean;
  remark?: string | null;
}

/**
 * 支付订单分页查询参数。
 */
export interface PayOrderPageQuery extends PageQuery {
  payOrderNo?: string;
  bizType?: string;
  bizOrderNo?: string;
  channelType?: PayChannelType;
  merchantId?: string;
  merchantCode?: string;
  status?: PayOrderStatus;
  refundStatus?: PayOrderRefundStatus;
  isSandboxTest?: 0 | 1;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/**
 * 支付订单分页列表项视图（金额以两位小数字符串表达防浮点偏差）。
 */
export interface PayOrderPageItemVO {
  id: string;
  payOrderNo: string;
  merchantId: string;
  merchantCode: string;
  channelType: PayChannelType;
  tradeScene: PayTradeScene;
  bizType: string;
  bizOrderNo: string;
  subject: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  currency: string;
  status: PayOrderStatus;
  refundStatus: PayOrderRefundStatus;
  channelTradeNo?: string | null;
  sandboxTest: boolean;
  expireTime: string;
  payTime?: string | null;
  closeTime?: string | null;
  createTime: string;
}

/**
 * 退款单台账视图。
 */
export interface PayRefundItemVO {
  id: string;
  refundNo: string;
  outRefundBizNo?: string | null;
  payOrderId: string;
  payOrderNo: string;
  merchantId: string;
  channelType: PayChannelType;
  refundAmount: string;
  status: PayRefundStatus;
  reason?: string | null;
  channelRefundNo?: string | null;
  userReceivedAccount?: string | null;
  failReason?: string | null;
  refundTime?: string | null;
  createTime: string;
  updateTime: string;
}

/**
 * 支付订单详情视图（含关联退款单列表与可退余额）。
 */
export interface PayOrderDetailVO extends PayOrderPageItemVO {
  idempotencyKey?: string | null;
  description?: string | null;
  refundableAmount: string;
  payerIdentity?: string | null;
  payPayloadJson?: string | null;
  attach?: string | null;
  clientIp?: string | null;
  notifyUrl: string;
  closeReason?: string | null;
  updateTime: string;
  refunds: PayRefundItemVO[];
}

/**
 * 退款单分页查询参数。
 */
export interface PayRefundPageQuery extends PageQuery {
  refundNo?: string;
  payOrderNo?: string;
  outRefundBizNo?: string;
  channelType?: PayChannelType;
  merchantId?: string;
  status?: PayRefundStatus;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/**
 * 发起原路退款请求参数。
 */
export interface PayRefundCreateRequest {
  payOrderNo: string;
  refundAmount: string | number;
  outRefundBizNo?: string | null;
  reason?: string | null;
}

/**
 * 异步回调通知日志分页查询参数。
 */
export interface PayNotifyLogPageQuery extends PageQuery {
  payOrderNo?: string;
  refundNo?: string;
  merchantId?: string;
  channelType?: PayChannelType;
  notifyEventType?: PayNotifyEventType;
  verifyStatus?: PayNotifyVerifyStatus;
  processStatus?: PayNotifyProcessStatus;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/**
 * 异步回调通知日志分页列表项视图。
 */
export interface PayNotifyLogPageItemVO {
  id: string;
  merchantId: string | null;
  merchantCode?: string | null;
  channelType: PayChannelType;
  notifyTokenMasked: string;
  notifyEventType: PayNotifyEventType;
  payOrderNo?: string | null;
  refundNo?: string | null;
  channelTradeNo?: string | null;
  verifyStatus: PayNotifyVerifyStatus;
  processStatus: PayNotifyProcessStatus;
  httpStatus: number;
  clientIp?: string | null;
  errorMessage?: string | null;
  durationMs: number;
  replayCount: number;
  replayable: boolean;
  createTime: string;
}

/**
 * 异步回调通知日志详情视图（含白名单请求头与截断原始报文快照）。
 */
export interface PayNotifyLogDetailVO extends PayNotifyLogPageItemVO {
  headersJson?: string | null;
  requestBody?: string | null;
  responseBody?: string | null;
}

/**
 * 日终对账批次分页查询参数。
 */
export interface PayReconcileBatchPageQuery extends PageQuery {
  batchNo?: string;
  merchantId?: string;
  channelType?: PayChannelType;
  billDate?: string;
  billType?: PayReconcileBillType;
  sourceMode?: PayReconcileSourceMode;
  status?: PayReconcileBatchStatus;
  latestOnly?: boolean;
}

/**
 * 日终对账不可变批次视图。
 */
export interface PayReconcileBatchVO {
  id: string;
  batchNo: string;
  merchantId: string;
  merchantCode: string;
  channelType: PayChannelType;
  billDate: string;
  billType: PayReconcileBillType;
  sourceMode: PayReconcileSourceMode;
  latest: boolean;
  status: PayReconcileBatchStatus;
  channelTotalCount: number;
  channelTotalAmount: string;
  channelRefundAmount: string;
  localTotalCount: number;
  localTotalAmount: string;
  localRefundAmount: string;
  diffCount: number;
  unresolvedDiffCount: number;
  errorMessage?: string | null;
  createBy?: string | null;
  createTime: string;
  finishTime?: string | null;
}

/**
 * 手动触发日终对账请求参数（MOCK 商户支持可选差异注入开关）。
 */
export interface PayReconcileTriggerRequest {
  merchantId: string;
  billDate: string;
  billType?: PayReconcileBillType;
  injectChannelOnly?: boolean;
  injectDropLocal?: boolean;
  injectAmountMismatch?: boolean;
  injectStatusMismatch?: boolean;
  injectRefundMismatch?: boolean;
}

/**
 * 上传离线对账单文件参数。
 */
export interface PayReconcileUploadParams {
  merchantId: string;
  billDate: string;
  billType?: PayReconcileBillType;
  file: File;
}

/**
 * 对账差异明细分页查询参数。
 */
export interface PayReconcileDiffPageQuery extends PageQuery {
  batchId?: string;
  merchantId?: string;
  billDate?: string;
  diffType?: PayReconcileDiffType;
  handleStatus?: PayReconcileHandleStatus;
  payOrderNo?: string;
  refundNo?: string;
}

/**
 * 对账差异明细视图。
 */
export interface PayReconcileDiffVO {
  id: string;
  batchId: string;
  merchantId: string;
  billDate: string;
  diffType: PayReconcileDiffType;
  payOrderNo?: string | null;
  refundNo?: string | null;
  channelTradeNo?: string | null;
  channelAmount: string | null;
  localAmount: string | null;
  channelState?: string | null;
  localState?: string | null;
  rawLineJson?: string | null;
  handleStatus: PayReconcileHandleStatus;
  handleRemark?: string | null;
  handledBy?: string | null;
  handledTime?: string | null;
  syncFixable: boolean;
  createTime: string;
}

/**
 * 人工核销或忽略对账差异请求参数。
 */
export interface PayReconcileDiffHandleRequest {
  handleStatus: 'HANDLED' | 'IGNORED';
  handleRemark: string;
}

/**
 * 沙箱收银测试下单请求参数。
 */
export interface PaySandboxOrderCreateRequest {
  merchantId: string;
  tradeScene: PayTradeScene;
  amount: string | number;
  subject?: string | null;
  description?: string | null;
  openid?: string | null;
  buyerId?: string | null;
  returnUrl?: string | null;
  expireMinutes?: number;
}

/**
 * 沙箱收银测试下单响应视图。
 */
export interface PaySandboxOrderVO {
  payOrderNo: string;
  channelType: PayChannelType;
  tradeScene: PayTradeScene;
  merchantCode: string;
  status: PayOrderStatus;
  amount: string;
  qrCode?: string | null;
  payUrl?: string | null;
  formHtml?: string | null;
  orderString?: string | null;
  prepayId?: string | null;
  jsapiParamsJson?: string | null;
  appParamsJson?: string | null;
  expireTime: string;
}

/**
 * 沙箱 MOCK 回调触发请求参数。
 */
export interface PaySandboxMockNotifyRequest {
  payOrderNo: string;
  eventType: PaySandboxMockEventType;
  refundNo?: string | null;
  refundAmount?: string | number | null;
  reason?: string | null;
}

/**
 * 沙箱 MOCK 回调触发结果视图。
 */
export interface PaySandboxMockNotifyVO {
  payOrderNo: string;
  refundNo?: string | null;
  eventType: PaySandboxMockEventType;
  notifyHttpStatus: number;
  notifyResponseBody?: string | null;
  orderStatus: PayOrderStatus;
  orderRefundStatus: PayOrderRefundStatus;
}

const ADMIN_PAY_BASE = '/admin/ext/pay';
const UPLOAD_TIMEOUT_MS = 120_000;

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

function toMoneyString(value: unknown, fallback = '0.00'): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value.toFixed(2) : fallback;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return fallback;
  }
  const match = /^(-?\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  const intPart = match[1] ?? '0';
  const fracPart = match[2] ?? '';
  if (fracPart.length === 0) {
    return `${intPart}.00`;
  }
  if (fracPart.length === 1) {
    return `${intPart}.${fracPart}0`;
  }
  return trimmed;
}

function toOptionalMoneyString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return toMoneyString(value, '');
}

function normalizeChannelType(value: unknown): PayChannelType {
  switch (value) {
    case 'WECHAT_PAY':
    case 'ALIPAY':
    case 'MOCK':
      return value;
    default:
      return 'MOCK';
  }
}

function normalizeTradeScene(value: unknown): PayTradeScene {
  switch (value) {
    case 'NATIVE':
    case 'JSAPI':
    case 'H5':
    case 'APP':
    case 'PC_PAGE':
      return value;
    default:
      return 'NATIVE';
  }
}

function normalizeOrderStatus(value: unknown): PayOrderStatus {
  switch (value) {
    case 'WAITING':
    case 'SUCCESS':
    case 'CLOSED':
    case 'EXPIRED':
      return value;
    default:
      return 'WAITING';
  }
}

function normalizeOrderRefundStatus(value: unknown): PayOrderRefundStatus {
  switch (value) {
    case 'NONE':
    case 'PARTIAL':
    case 'FULL':
      return value;
    default:
      return 'NONE';
  }
}

function normalizeRefundStatus(value: unknown): PayRefundStatus {
  switch (value) {
    case 'PENDING':
    case 'SUCCESS':
    case 'FAILED':
      return value;
    default:
      return 'PENDING';
  }
}

function normalizeNotifyEventType(value: unknown): PayNotifyEventType {
  switch (value) {
    case 'PAYMENT':
    case 'REFUND':
    case 'ORDER_CLOSED':
    case 'UNKNOWN':
      return value;
    default:
      return 'UNKNOWN';
  }
}

function normalizeNotifyVerifyStatus(value: unknown): PayNotifyVerifyStatus {
  switch (value) {
    case 'VERIFIED':
    case 'VERIFY_FAILED':
    case 'REJECTED':
      return value;
    default:
      return 'REJECTED';
  }
}

function normalizeNotifyProcessStatus(value: unknown): PayNotifyProcessStatus {
  switch (value) {
    case 'PROCESSED':
    case 'IGNORED_DUPLICATE':
    case 'FAILED':
      return value;
    default:
      return 'FAILED';
  }
}

function normalizeBillType(value: unknown): PayReconcileBillType {
  switch (value) {
    case 'ALL':
    case 'SUCCESS':
    case 'REFUND':
      return value;
    default:
      return 'ALL';
  }
}

function normalizeSourceMode(value: unknown): PayReconcileSourceMode {
  switch (value) {
    case 'CHANNEL_DOWNLOAD':
    case 'MOCK_GENERATE':
    case 'MANUAL_UPLOAD':
      return value;
    default:
      return 'CHANNEL_DOWNLOAD';
  }
}

function normalizeBatchStatus(value: unknown): PayReconcileBatchStatus {
  switch (value) {
    case 'RUNNING':
    case 'MATCHED':
    case 'HAS_DIFF':
    case 'FAILED':
      return value;
    default:
      return 'RUNNING';
  }
}

function normalizeDiffType(value: unknown): PayReconcileDiffType {
  switch (value) {
    case 'CHANNEL_ONLY':
    case 'LOCAL_ONLY':
    case 'AMOUNT_MISMATCH':
    case 'STATUS_MISMATCH':
    case 'REFUND_MISMATCH':
      return value;
    default:
      return 'STATUS_MISMATCH';
  }
}

function normalizeHandleStatus(value: unknown): PayReconcileHandleStatus {
  switch (value) {
    case 'PENDING':
    case 'AUTO_FIXED':
    case 'HANDLED':
    case 'IGNORED':
      return value;
    default:
      return 'PENDING';
  }
}

function normalizeSecretStatus(
  status?: Partial<PayMerchantSecretStatusVO> | null,
): PayMerchantSecretStatusVO {
  return {
    privateKeyPemConfigured: Boolean(status?.privateKeyPemConfigured),
    privateKeyPemMasked: status?.privateKeyPemMasked ?? null,
    apiV3KeyConfigured: Boolean(status?.apiV3KeyConfigured),
    apiV3KeyMasked: status?.apiV3KeyMasked ?? null,
    wechatPayPublicKeyConfigured: Boolean(status?.wechatPayPublicKeyConfigured),
    wechatPayPublicKeyMasked: status?.wechatPayPublicKeyMasked ?? null,
    privateKeyConfigured: Boolean(status?.privateKeyConfigured),
    privateKeyMasked: status?.privateKeyMasked ?? null,
    alipayPublicKeyConfigured: Boolean(status?.alipayPublicKeyConfigured),
    alipayPublicKeyMasked: status?.alipayPublicKeyMasked ?? null,
    appCertConfigured: Boolean(status?.appCertConfigured),
    alipayCertConfigured: Boolean(status?.alipayCertConfigured),
    alipayRootCertConfigured: Boolean(status?.alipayRootCertConfigured),
    mockSecretConfigured: Boolean(status?.mockSecretConfigured),
    mockSecretMasked: status?.mockSecretMasked ?? null,
  };
}

function normalizeMerchantPageItem(item: PayMerchantPageItemVO): PayMerchantPageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    channelType: normalizeChannelType(item.channelType),
    isDefault: Boolean(item.isDefault),
    enabled: Boolean(item.enabled),
    secretStatus: normalizeSecretStatus(item.secretStatus),
    notifyUrl: item.notifyUrl ?? '',
    notifyTokenMasked: item.notifyTokenMasked ?? '',
    verifyMode: item.verifyMode ?? '',
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeMerchantDetail(item: PayMerchantDetailVO): PayMerchantDetailVO {
  return {
    ...normalizeMerchantPageItem(item),
    publicConfig: item.publicConfig ? { ...item.publicConfig } : {},
  };
}

function normalizeMerchantOption(item: PayMerchantOptionVO): PayMerchantOptionVO {
  return {
    id: toRequiredStringId(item.id),
    merchantCode: item.merchantCode ?? '',
    merchantName: item.merchantName ?? '',
    channelType: normalizeChannelType(item.channelType),
    isDefault: Boolean(item.isDefault),
  };
}

function normalizeRefundItem(item: PayRefundItemVO): PayRefundItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    payOrderId: toRequiredStringId(item.payOrderId),
    merchantId: toRequiredStringId(item.merchantId),
    channelType: normalizeChannelType(item.channelType),
    refundAmount: toMoneyString(item.refundAmount),
    status: normalizeRefundStatus(item.status),
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeOrderPageItem(item: PayOrderPageItemVO): PayOrderPageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    merchantId: toRequiredStringId(item.merchantId),
    channelType: normalizeChannelType(item.channelType),
    tradeScene: normalizeTradeScene(item.tradeScene),
    totalAmount: toMoneyString(item.totalAmount),
    paidAmount: toMoneyString(item.paidAmount),
    refundedAmount: toMoneyString(item.refundedAmount),
    currency: item.currency || 'CNY',
    status: normalizeOrderStatus(item.status),
    refundStatus: normalizeOrderRefundStatus(item.refundStatus),
    sandboxTest: Boolean(item.sandboxTest),
    expireTime: item.expireTime ?? '',
    createTime: item.createTime ?? '',
  };
}

function normalizeOrderDetail(item: PayOrderDetailVO): PayOrderDetailVO {
  return {
    ...normalizeOrderPageItem(item),
    refundableAmount: toMoneyString(item.refundableAmount),
    notifyUrl: item.notifyUrl ?? '',
    updateTime: item.updateTime ?? '',
    refunds: Array.isArray(item.refunds) ? item.refunds.map(normalizeRefundItem) : [],
  };
}

function normalizeNotifyLogItem(item: PayNotifyLogPageItemVO): PayNotifyLogPageItemVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    merchantId: toOptionalStringId(item.merchantId),
    channelType: normalizeChannelType(item.channelType),
    notifyEventType: normalizeNotifyEventType(item.notifyEventType),
    verifyStatus: normalizeNotifyVerifyStatus(item.verifyStatus),
    processStatus: normalizeNotifyProcessStatus(item.processStatus),
    httpStatus: toSafeNumber(item.httpStatus, 0),
    durationMs: toSafeNumber(item.durationMs, 0),
    replayCount: toSafeNumber(item.replayCount, 0),
    replayable: Boolean(item.replayable),
    createTime: item.createTime ?? '',
  };
}

function normalizeNotifyLogDetail(item: PayNotifyLogDetailVO): PayNotifyLogDetailVO {
  return {
    ...normalizeNotifyLogItem(item),
    headersJson: item.headersJson ?? null,
    requestBody: item.requestBody ?? null,
    responseBody: item.responseBody ?? null,
  };
}

function normalizeReconcileBatch(item: PayReconcileBatchVO): PayReconcileBatchVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    merchantId: toRequiredStringId(item.merchantId),
    channelType: normalizeChannelType(item.channelType),
    billType: normalizeBillType(item.billType),
    sourceMode: normalizeSourceMode(item.sourceMode),
    latest: Boolean(item.latest),
    status: normalizeBatchStatus(item.status),
    channelTotalCount: toSafeNumber(item.channelTotalCount, 0),
    channelTotalAmount: toMoneyString(item.channelTotalAmount),
    channelRefundAmount: toMoneyString(item.channelRefundAmount),
    localTotalCount: toSafeNumber(item.localTotalCount, 0),
    localTotalAmount: toMoneyString(item.localTotalAmount),
    localRefundAmount: toMoneyString(item.localRefundAmount),
    diffCount: toSafeNumber(item.diffCount, 0),
    unresolvedDiffCount: toSafeNumber(item.unresolvedDiffCount, 0),
    createTime: item.createTime ?? '',
  };
}

function normalizeReconcileDiff(item: PayReconcileDiffVO): PayReconcileDiffVO {
  return {
    ...item,
    id: toRequiredStringId(item.id),
    batchId: toRequiredStringId(item.batchId),
    merchantId: toRequiredStringId(item.merchantId),
    diffType: normalizeDiffType(item.diffType),
    channelAmount: toOptionalMoneyString(item.channelAmount),
    localAmount: toOptionalMoneyString(item.localAmount),
    handleStatus: normalizeHandleStatus(item.handleStatus),
    syncFixable: Boolean(item.syncFixable),
    createTime: item.createTime ?? '',
  };
}

function normalizeSandboxOrder(item: PaySandboxOrderVO): PaySandboxOrderVO {
  return {
    ...item,
    channelType: normalizeChannelType(item.channelType),
    tradeScene: normalizeTradeScene(item.tradeScene),
    status: normalizeOrderStatus(item.status),
    amount: toMoneyString(item.amount),
    expireTime: item.expireTime ?? '',
  };
}

function normalizeSandboxMockNotify(item: PaySandboxMockNotifyVO): PaySandboxMockNotifyVO {
  return {
    ...item,
    notifyHttpStatus: toSafeNumber(item.notifyHttpStatus, 0),
    orderStatus: normalizeOrderStatus(item.orderStatus),
    orderRefundStatus: normalizeOrderRefundStatus(item.orderRefundStatus),
  };
}

/**
 * 分页查询当前租户支付商户列表（仅返脱敏配置状态与只读回调地址）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全商户分页结果
 */
export async function getPayMerchantPage(
  params?: PayMerchantPageQuery,
): Promise<PageResult<PayMerchantPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<PayMerchantPageItemVO>>(
    `${ADMIN_PAY_BASE}/merchants/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeMerchantPageItem), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 获取当前租户启用态支付商户精简下拉选项。
 *
 * @param channelType 可选支付渠道过滤
 * @returns 启用态商户选项数组
 */
export async function getPayMerchantOptions(
  channelType?: PayChannelType,
): Promise<PayMerchantOptionVO[]> {
  const list = await adminHttpClient.get<PayMerchantOptionVO[]>(
    `${ADMIN_PAY_BASE}/merchants/options`,
    { params: channelType ? { channelType } : undefined },
  );
  return Array.isArray(list) ? list.map(normalizeMerchantOption) : [];
}

/**
 * 查询指定支付商户详情（含公开配置、脱敏状态与只读回调 URL）。
 *
 * @param id 商户主键
 * @returns 商户详情视图
 */
export async function getPayMerchantDetail(id: string): Promise<PayMerchantDetailVO> {
  const detail = await adminHttpClient.get<PayMerchantDetailVO>(
    `${ADMIN_PAY_BASE}/merchants/${encodeURIComponent(id.trim())}`,
  );
  return normalizeMerchantDetail(detail);
}

/**
 * 新增支付商户配置。
 *
 * @param data 新增请求参数
 * @returns 创建后的商户详情视图
 */
export async function createPayMerchant(
  data: PayMerchantCreateRequest,
): Promise<PayMerchantDetailVO> {
  const detail = await adminHttpClient.post<PayMerchantDetailVO, PayMerchantCreateRequest>(
    `${ADMIN_PAY_BASE}/merchants`,
    data,
  );
  return normalizeMerchantDetail(detail);
}

/**
 * 编辑支付商户配置（编码与渠道不可变，敏感凭据留空保留原值）。
 *
 * @param id   商户主键
 * @param data 编辑请求参数
 * @returns 更新后的商户详情视图
 */
export async function updatePayMerchant(
  id: string,
  data: PayMerchantUpdateRequest,
): Promise<PayMerchantDetailVO> {
  const detail = await adminHttpClient.put<PayMerchantDetailVO, PayMerchantUpdateRequest>(
    `${ADMIN_PAY_BASE}/merchants/${encodeURIComponent(id.trim())}`,
    data,
  );
  return normalizeMerchantDetail(detail);
}

/**
 * 切换支付商户启停状态（停用仅拦截新收单，放行在途回调与退款）。
 *
 * @param id      商户主键
 * @param enabled true 启用，false 停用
 * @returns 更新后的商户详情视图
 */
export async function updatePayMerchantStatus(
  id: string,
  enabled: boolean,
): Promise<PayMerchantDetailVO> {
  const detail = await adminHttpClient.put<PayMerchantDetailVO, { enabled: boolean }>(
    `${ADMIN_PAY_BASE}/merchants/${encodeURIComponent(id.trim())}/status`,
    { enabled },
  );
  return normalizeMerchantDetail(detail);
}

/**
 * 独立轮换 24 位防伪回调令牌并即时失效旧回调地址。
 *
 * @param id 商户主键
 * @returns 更新后的商户详情视图
 */
export async function rotatePayMerchantNotifyToken(id: string): Promise<PayMerchantDetailVO> {
  const detail = await adminHttpClient.post<PayMerchantDetailVO>(
    `${ADMIN_PAY_BASE}/merchants/${encodeURIComponent(id.trim())}/rotate-notify-token`,
  );
  return normalizeMerchantDetail(detail);
}

/**
 * 软删无历史订单或退款单的支付商户（支持单个或逗号分隔批量 ID）。
 *
 * @param ids 商户主键或主键列表
 */
export async function deletePayMerchants(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`${ADMIN_PAY_BASE}/merchants/${pathIds}`);
}

/**
 * 分页查询当前租户支付订单台账。
 *
 * @param params 分页与多维筛选参数
 * @returns 空安全订单分页结果
 */
export async function getPayOrderPage(
  params?: PayOrderPageQuery,
): Promise<PageResult<PayOrderPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<PayOrderPageItemVO>>(
    `${ADMIN_PAY_BASE}/orders/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeOrderPageItem), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询支付订单详情（含关联退款单列表与可退余额）。
 *
 * @param id 订单主键
 * @returns 订单详情视图
 */
export async function getPayOrderDetail(id: string): Promise<PayOrderDetailVO> {
  const detail = await adminHttpClient.get<PayOrderDetailVO>(
    `${ADMIN_PAY_BASE}/orders/${encodeURIComponent(id.trim())}`,
  );
  return normalizeOrderDetail(detail);
}

/**
 * 主动向支付渠道查单并同步最新状态。
 *
 * @param id 订单主键
 * @returns 同步后的订单详情视图
 */
export async function syncPayOrder(id: string): Promise<PayOrderDetailVO> {
  const detail = await adminHttpClient.post<PayOrderDetailVO>(
    `${ADMIN_PAY_BASE}/orders/${encodeURIComponent(id.trim())}/sync`,
  );
  return normalizeOrderDetail(detail);
}

/**
 * 手动关闭 WAITING 状态支付订单。
 *
 * @param id     订单主键
 * @param reason 可选关单原因
 * @returns 关单后的订单详情视图
 */
export async function closePayOrder(id: string, reason?: string): Promise<PayOrderDetailVO> {
  const detail = await adminHttpClient.post<PayOrderDetailVO, { reason?: string }>(
    `${ADMIN_PAY_BASE}/orders/${encodeURIComponent(id.trim())}/close`,
    reason ? { reason } : {},
  );
  return normalizeOrderDetail(detail);
}

/**
 * 分页查询当前租户退款单台账。
 *
 * @param params 分页与筛选参数
 * @returns 空安全退款单分页结果
 */
export async function getPayRefundPage(
  params?: PayRefundPageQuery,
): Promise<PageResult<PayRefundItemVO>> {
  const page = await adminHttpClient.get<PageResult<PayRefundItemVO>>(
    `${ADMIN_PAY_BASE}/refunds/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeRefundItem), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询指定退款单详情。
 *
 * @param id 退款单主键
 * @returns 退款单详情视图
 */
export async function getPayRefundDetail(id: string): Promise<PayRefundItemVO> {
  const detail = await adminHttpClient.get<PayRefundItemVO>(
    `${ADMIN_PAY_BASE}/refunds/${encodeURIComponent(id.trim())}`,
  );
  return normalizeRefundItem(detail);
}

/**
 * 发起原路退款申请。
 *
 * @param data 退款申请参数
 * @returns 退款单视图
 */
export async function createPayRefund(data: PayRefundCreateRequest): Promise<PayRefundItemVO> {
  const detail = await adminHttpClient.post<PayRefundItemVO, PayRefundCreateRequest>(
    `${ADMIN_PAY_BASE}/refunds`,
    data,
  );
  return normalizeRefundItem(detail);
}

/**
 * 主动向支付渠道查询并同步 PENDING 退款单终态。
 *
 * @param id 退款单主键
 * @returns 同步后的退款单视图
 */
export async function syncPayRefund(id: string): Promise<PayRefundItemVO> {
  const detail = await adminHttpClient.post<PayRefundItemVO>(
    `${ADMIN_PAY_BASE}/refunds/${encodeURIComponent(id.trim())}/sync`,
  );
  return normalizeRefundItem(detail);
}

/**
 * 分页查询当前租户异步回调通知日志（只读）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全通知日志分页结果
 */
export async function getPayNotifyLogPage(
  params?: PayNotifyLogPageQuery,
): Promise<PageResult<PayNotifyLogPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<PayNotifyLogPageItemVO>>(
    `${ADMIN_PAY_BASE}/notify-logs/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeNotifyLogItem), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询异步回调通知日志详情（含白名单头与截断原始报文快照）。
 *
 * @param id 日志主键
 * @returns 通知日志详情视图
 */
export async function getPayNotifyLogDetail(id: string): Promise<PayNotifyLogDetailVO> {
  const detail = await adminHttpClient.get<PayNotifyLogDetailVO>(
    `${ADMIN_PAY_BASE}/notify-logs/${encodeURIComponent(id.trim())}`,
  );
  return normalizeNotifyLogDetail(detail);
}

/**
 * 受控重放已验签但处理失败（VERIFIED + FAILED）的异步回调通知记录。
 *
 * @param id 日志主键
 * @returns 重放后的日志详情视图
 */
export async function replayPayNotifyLog(id: string): Promise<PayNotifyLogDetailVO> {
  const detail = await adminHttpClient.post<PayNotifyLogDetailVO>(
    `${ADMIN_PAY_BASE}/notify-logs/${encodeURIComponent(id.trim())}/replay`,
  );
  return normalizeNotifyLogDetail(detail);
}

/**
 * 分页查询日终对账不可变批次列表。
 *
 * @param params 分页与筛选参数
 * @returns 空安全批次分页结果
 */
export async function getPayReconcileBatchPage(
  params?: PayReconcileBatchPageQuery,
): Promise<PageResult<PayReconcileBatchVO>> {
  const page = await adminHttpClient.get<PageResult<PayReconcileBatchVO>>(
    `${ADMIN_PAY_BASE}/reconcile/batches/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeReconcileBatch), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 手动触发指定商户与日期的日终对账。
 *
 * @param data 触发对账参数
 * @returns 新建的对账批次视图
 */
export async function triggerPayReconcile(
  data: PayReconcileTriggerRequest,
): Promise<PayReconcileBatchVO> {
  const batch = await adminHttpClient.post<PayReconcileBatchVO, PayReconcileTriggerRequest>(
    `${ADMIN_PAY_BASE}/reconcile/batches/trigger`,
    data,
  );
  return normalizeReconcileBatch(batch);
}

/**
 * 上传本地 CSV / ZIP / GZIP 离线对账单文件并执行流式核对（上限 20MB）。
 *
 * @param params 商户、日期、账单类型与文件对象
 * @returns 新建的对账批次视图
 */
export async function uploadPayReconcileBill(
  params: PayReconcileUploadParams,
): Promise<PayReconcileBatchVO> {
  const formData = new FormData();
  formData.append('merchantId', params.merchantId.trim());
  formData.append('billDate', params.billDate.trim());
  formData.append('billType', params.billType ?? 'ALL');
  formData.append('file', params.file);

  const batch = await adminHttpClient.post<PayReconcileBatchVO, FormData>(
    `${ADMIN_PAY_BASE}/reconcile/batches/upload`,
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: UPLOAD_TIMEOUT_MS,
    },
  );
  return normalizeReconcileBatch(batch);
}

/**
 * 分页查询对账差异明细。
 *
 * @param params 分页与筛选参数
 * @returns 空安全差异明细分页结果
 */
export async function getPayReconcileDiffPage(
  params?: PayReconcileDiffPageQuery,
): Promise<PageResult<PayReconcileDiffVO>> {
  const page = await adminHttpClient.get<PageResult<PayReconcileDiffVO>>(
    `${ADMIN_PAY_BASE}/reconcile/diffs/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizeReconcileDiff), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 对 STATUS_MISMATCH 或 REFUND_MISMATCH 差异发起渠道实时复核自动补账。
 *
 * @param id 差异明细主键
 * @returns 更新后的差异视图
 */
export async function syncFixPayReconcileDiff(id: string): Promise<PayReconcileDiffVO> {
  const diff = await adminHttpClient.post<PayReconcileDiffVO>(
    `${ADMIN_PAY_BASE}/reconcile/diffs/${encodeURIComponent(id.trim())}/sync-fix`,
  );
  return normalizeReconcileDiff(diff);
}

/**
 * 人工核销或忽略对账差异（强制非空备注）。
 *
 * @param id   差异明细主键
 * @param data 处置状态与备注
 * @returns 更新后的差异视图
 */
export async function handlePayReconcileDiff(
  id: string,
  data: PayReconcileDiffHandleRequest,
): Promise<PayReconcileDiffVO> {
  const diff = await adminHttpClient.post<PayReconcileDiffVO, PayReconcileDiffHandleRequest>(
    `${ADMIN_PAY_BASE}/reconcile/diffs/${encodeURIComponent(id.trim())}/handle`,
    data,
  );
  return normalizeReconcileDiff(diff);
}

/**
 * 发起沙箱收银测试试单（真实微信/支付宝通道单笔上限 1.00 元）。
 *
 * @param data 沙箱试单参数
 * @returns 试单凭据视图
 */
export async function createPaySandboxOrder(
  data: PaySandboxOrderCreateRequest,
): Promise<PaySandboxOrderVO> {
  const order = await adminHttpClient.post<PaySandboxOrderVO, PaySandboxOrderCreateRequest>(
    `${ADMIN_PAY_BASE}/sandbox/create-order`,
    data,
  );
  return normalizeSandboxOrder(order);
}

/**
 * 仅限 MOCK 商户订单由后端代签触发模拟异步回调闭环。
 *
 * @param data 模拟事件参数
 * @returns 回调结果与订单最新状态
 */
export async function triggerPaySandboxMockNotify(
  data: PaySandboxMockNotifyRequest,
): Promise<PaySandboxMockNotifyVO> {
  const result = await adminHttpClient.post<PaySandboxMockNotifyVO, PaySandboxMockNotifyRequest>(
    `${ADMIN_PAY_BASE}/sandbox/mock-notify`,
    data,
  );
  return normalizeSandboxMockNotify(result);
}
