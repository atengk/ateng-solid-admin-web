import type {
  PayChannelType,
  PayNotifyEventType,
  PayNotifyLogPageItemVO,
  PayNotifyProcessStatus,
  PayNotifyVerifyStatus,
  PayOrderRefundStatus,
  PayOrderStatus,
  PayReconcileBatchStatus,
  PayReconcileBillType,
  PayReconcileDiffType,
  PayReconcileDiffVO,
  PayReconcileHandleStatus,
  PayReconcileSourceMode,
  PayRefundStatus,
  PayTradeScene,
} from './api/pay';

/**
 * 统一商业支付中心自研端共享常量、枚举展示元数据、精确分单位金额校验与剪贴板工具。
 *
 * @author Ateng
 * @since 2026-12-17
 */

export type PayTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

export interface PayOptionMeta<T extends string | number = string> {
  value: T;
  label: string;
  tagType: PayTagType;
  effect: 'light' | 'plain' | 'dark';
}

/**
 * 支付中心 11 项细粒度按钮/查询权限标识（精确对齐 sys_menu 65001 ~ 65011）。
 */
export const PAY_PERMS = {
  MERCHANT_QUERY: 'ext:pay:merchant:query',
  MERCHANT_MANAGE: 'ext:pay:merchant:manage',
  ORDER_QUERY: 'ext:pay:order:query',
  ORDER_OPERATE: 'ext:pay:order:operate',
  REFUND_QUERY: 'ext:pay:refund:query',
  REFUND_CREATE: 'ext:pay:refund:create',
  NOTIFY_QUERY: 'ext:pay:notify:query',
  NOTIFY_REPLAY: 'ext:pay:notify:replay',
  RECONCILE_QUERY: 'ext:pay:reconcile:query',
  RECONCILE_OPERATE: 'ext:pay:reconcile:operate',
  SANDBOX_TEST: 'ext:pay:sandbox:test',
} as const;

export const MERCHANT_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const APP_PAY_APP_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const SANDBOX_REAL_CHANNEL_MAX_AMOUNT = 1;
export const SANDBOX_REAL_CHANNEL_MAX_CENTS = 100;
export const SANDBOX_POLL_INTERVAL_MS = 2_000;
export const RECONCILE_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
export const RECONCILE_UPLOAD_ALLOWED_EXTS = ['.csv', '.zip', '.gz', '.gzip'] as const;
export const ALIPAY_PROD_GATEWAY_URL = 'https://openapi.alipay.com/gateway.do';
export const ALIPAY_SANDBOX_GATEWAY_URL = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';

const MONEY_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

export const PAY_CHANNEL_OPTIONS: ReadonlyArray<PayOptionMeta<PayChannelType>> = [
  { value: 'WECHAT_PAY', label: '微信支付', tagType: 'success', effect: 'light' },
  { value: 'ALIPAY', label: '支付宝', tagType: 'primary', effect: 'light' },
  { value: 'MOCK', label: 'MOCK 模拟', tagType: 'warning', effect: 'plain' },
];

export const PAY_TRADE_SCENE_OPTIONS: ReadonlyArray<{ value: PayTradeScene; label: string }> = [
  { value: 'NATIVE', label: '扫码支付 (NATIVE)' },
  { value: 'PC_PAGE', label: 'PC 网页 (PC_PAGE)' },
  { value: 'H5', label: 'H5 手机网页' },
  { value: 'JSAPI', label: '公众号/小程序 (JSAPI)' },
  { value: 'APP', label: '移动 App 支付' },
];

export const MERCHANT_STATUS_OPTIONS: ReadonlyArray<{ value: 0 | 1; label: string }> = [
  { value: 0, label: '启用' },
  { value: 1, label: '停用' },
];

export const PAY_ORDER_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayOrderStatus>> = [
  { value: 'WAITING', label: '待支付', tagType: 'warning', effect: 'light' },
  { value: 'SUCCESS', label: '已支付', tagType: 'success', effect: 'light' },
  { value: 'CLOSED', label: '已关闭', tagType: 'info', effect: 'plain' },
  { value: 'EXPIRED', label: '已过期', tagType: 'info', effect: 'plain' },
];

export const PAY_ORDER_REFUND_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayOrderRefundStatus>> = [
  { value: 'NONE', label: '未退款', tagType: 'info', effect: 'plain' },
  { value: 'PARTIAL', label: '部分退款', tagType: 'warning', effect: 'light' },
  { value: 'FULL', label: '全额退款', tagType: 'danger', effect: 'plain' },
];

export const PAY_REFUND_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayRefundStatus>> = [
  { value: 'PENDING', label: '退款中', tagType: 'warning', effect: 'light' },
  { value: 'SUCCESS', label: '退款成功', tagType: 'success', effect: 'light' },
  { value: 'FAILED', label: '退款失败', tagType: 'danger', effect: 'light' },
];

export const NOTIFY_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PayNotifyEventType;
  label: string;
}> = [
  { value: 'PAYMENT', label: '支付结果' },
  { value: 'REFUND', label: '退款结果' },
  { value: 'ORDER_CLOSED', label: '订单关闭' },
  { value: 'UNKNOWN', label: '未知事件' },
];

export const NOTIFY_VERIFY_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayNotifyVerifyStatus>> = [
  { value: 'VERIFIED', label: '验签通过', tagType: 'success', effect: 'light' },
  { value: 'VERIFY_FAILED', label: '验签失败', tagType: 'danger', effect: 'light' },
  { value: 'REJECTED', label: '令牌拒收', tagType: 'warning', effect: 'plain' },
];

export const NOTIFY_PROCESS_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayNotifyProcessStatus>> = [
  { value: 'PROCESSED', label: '已处理', tagType: 'success', effect: 'light' },
  { value: 'IGNORED_DUPLICATE', label: '幂等忽略', tagType: 'info', effect: 'plain' },
  { value: 'FAILED', label: '处理失败', tagType: 'danger', effect: 'light' },
];

export const RECONCILE_BILL_TYPE_OPTIONS: ReadonlyArray<{
  value: PayReconcileBillType;
  label: string;
}> = [
  { value: 'ALL', label: '全部账单 (ALL)' },
  { value: 'SUCCESS', label: '支付成功单 (SUCCESS)' },
  { value: 'REFUND', label: '退款单 (REFUND)' },
];

export const RECONCILE_SOURCE_MODE_OPTIONS: ReadonlyArray<{
  value: PayReconcileSourceMode;
  label: string;
}> = [
  { value: 'CHANNEL_DOWNLOAD', label: '渠道下载' },
  { value: 'MOCK_GENERATE', label: '模拟生成' },
  { value: 'MANUAL_UPLOAD', label: '人工上传' },
];

export const RECONCILE_BATCH_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayReconcileBatchStatus>> =
  [
    { value: 'RUNNING', label: '执行中', tagType: 'primary', effect: 'plain' },
    { value: 'MATCHED', label: '账实相符', tagType: 'success', effect: 'light' },
    { value: 'HAS_DIFF', label: '存在差异', tagType: 'warning', effect: 'light' },
    { value: 'FAILED', label: '执行失败', tagType: 'danger', effect: 'light' },
  ];

export const RECONCILE_DIFF_TYPE_OPTIONS: ReadonlyArray<PayOptionMeta<PayReconcileDiffType>> = [
  { value: 'CHANNEL_ONLY', label: '渠道单边', tagType: 'warning', effect: 'light' },
  { value: 'LOCAL_ONLY', label: '本地单边', tagType: 'warning', effect: 'plain' },
  { value: 'AMOUNT_MISMATCH', label: '金额不符', tagType: 'danger', effect: 'light' },
  { value: 'STATUS_MISMATCH', label: '状态不符', tagType: 'primary', effect: 'light' },
  { value: 'REFUND_MISMATCH', label: '退款不符', tagType: 'danger', effect: 'plain' },
];

export const RECONCILE_HANDLE_STATUS_OPTIONS: ReadonlyArray<PayOptionMeta<PayReconcileHandleStatus>> =
  [
    { value: 'PENDING', label: '待处置', tagType: 'warning', effect: 'light' },
    { value: 'AUTO_FIXED', label: '已自动补账', tagType: 'success', effect: 'light' },
    { value: 'HANDLED', label: '已人工核销', tagType: 'primary', effect: 'plain' },
    { value: 'IGNORED', label: '已忽略', tagType: 'info', effect: 'plain' },
  ];

const CHANNEL_META_MAP = new Map<string, PayOptionMeta<PayChannelType>>(
  PAY_CHANNEL_OPTIONS.map(item => [item.value, item]),
);
const ORDER_STATUS_META_MAP = new Map<string, PayOptionMeta<PayOrderStatus>>(
  PAY_ORDER_STATUS_OPTIONS.map(item => [item.value, item]),
);
const ORDER_REFUND_META_MAP = new Map<string, PayOptionMeta<PayOrderRefundStatus>>(
  PAY_ORDER_REFUND_STATUS_OPTIONS.map(item => [item.value, item]),
);
const REFUND_STATUS_META_MAP = new Map<string, PayOptionMeta<PayRefundStatus>>(
  PAY_REFUND_STATUS_OPTIONS.map(item => [item.value, item]),
);
const VERIFY_STATUS_META_MAP = new Map<string, PayOptionMeta<PayNotifyVerifyStatus>>(
  NOTIFY_VERIFY_STATUS_OPTIONS.map(item => [item.value, item]),
);
const PROCESS_STATUS_META_MAP = new Map<string, PayOptionMeta<PayNotifyProcessStatus>>(
  NOTIFY_PROCESS_STATUS_OPTIONS.map(item => [item.value, item]),
);
const BATCH_STATUS_META_MAP = new Map<string, PayOptionMeta<PayReconcileBatchStatus>>(
  RECONCILE_BATCH_STATUS_OPTIONS.map(item => [item.value, item]),
);
const DIFF_TYPE_META_MAP = new Map<string, PayOptionMeta<PayReconcileDiffType>>(
  RECONCILE_DIFF_TYPE_OPTIONS.map(item => [item.value, item]),
);
const HANDLE_STATUS_META_MAP = new Map<string, PayOptionMeta<PayReconcileHandleStatus>>(
  RECONCILE_HANDLE_STATUS_OPTIONS.map(item => [item.value, item]),
);

function fallbackMeta<T extends string>(value: T): PayOptionMeta<T> {
  return { value, label: value || '--', tagType: 'info', effect: 'plain' };
}

export function resolvePayChannelMeta(channel: PayChannelType): PayOptionMeta<PayChannelType> {
  return CHANNEL_META_MAP.get(channel) ?? fallbackMeta(channel);
}

export function resolveTradeSceneLabel(scene: PayTradeScene | string): string {
  const matched = PAY_TRADE_SCENE_OPTIONS.find(item => item.value === scene);
  return matched?.label ?? (scene || '--');
}

export function resolveOrderStatusMeta(status: PayOrderStatus): PayOptionMeta<PayOrderStatus> {
  return ORDER_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveOrderRefundStatusMeta(
  status: PayOrderRefundStatus,
): PayOptionMeta<PayOrderRefundStatus> {
  return ORDER_REFUND_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveRefundStatusMeta(status: PayRefundStatus): PayOptionMeta<PayRefundStatus> {
  return REFUND_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveNotifyEventLabel(eventType: PayNotifyEventType | string): string {
  const matched = NOTIFY_EVENT_TYPE_OPTIONS.find(item => item.value === eventType);
  return matched?.label ?? (eventType || '--');
}

export function resolveVerifyStatusMeta(
  status: PayNotifyVerifyStatus,
): PayOptionMeta<PayNotifyVerifyStatus> {
  return VERIFY_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveProcessStatusMeta(
  status: PayNotifyProcessStatus,
): PayOptionMeta<PayNotifyProcessStatus> {
  return PROCESS_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveReconcileSourceLabel(sourceMode: PayReconcileSourceMode | string): string {
  const matched = RECONCILE_SOURCE_MODE_OPTIONS.find(item => item.value === sourceMode);
  return matched?.label ?? (sourceMode || '--');
}

export function resolveReconcileBatchStatusMeta(
  status: PayReconcileBatchStatus,
): PayOptionMeta<PayReconcileBatchStatus> {
  return BATCH_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveReconcileDiffTypeMeta(
  diffType: PayReconcileDiffType,
): PayOptionMeta<PayReconcileDiffType> {
  return DIFF_TYPE_META_MAP.get(diffType) ?? fallbackMeta(diffType);
}

export function resolveReconcileHandleStatusMeta(
  status: PayReconcileHandleStatus,
): PayOptionMeta<PayReconcileHandleStatus> {
  return HANDLE_STATUS_META_MAP.get(status) ?? fallbackMeta(status);
}

export function resolveVerifyModeLabel(channelType: PayChannelType, verifyMode?: string): string {
  if (channelType === 'WECHAT_PAY') {
    return verifyMode === 'AUTO_CERT' ? '自动平台证书' : '平台公钥';
  }
  if (channelType === 'ALIPAY') {
    return verifyMode === 'CERT' ? '公钥证书' : '普通公钥';
  }
  return 'HMAC 模拟';
}

/**
 * 将元单位金额文本或数字无误差转换为整数分；非法格式或超过两位小数返回 null。
 *
 * @param value 金额输入值
 * @returns 非负整数分或 null
 */
export function parseMoneyCents(value?: string | number | null): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const raw = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : value;
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const matched = MONEY_PATTERN.exec(trimmed);
  if (!matched) {
    return null;
  }
  const intPart = Number(matched[1] ?? '0');
  const fracRaw = matched[2] ?? '';
  const fracPart = Number(fracRaw.padEnd(2, '0'));
  if (!Number.isSafeInteger(intPart) || !Number.isSafeInteger(fracPart)) {
    return null;
  }
  const cents = intPart * 100 + fracPart;
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * 将整数分安全格式化为两位小数元字符串。
 *
 * @param cents 整数分
 * @returns 元单位字符串（如 `1.50`）
 */
export function formatCentsToYuan(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  const yuan = Math.floor(safe / 100);
  const remain = safe % 100;
  return `${yuan}.${String(remain).padStart(2, '0')}`;
}

/**
 * 格式化展示金额（等宽表格列使用）。
 *
 * @param value  金额文本或数值
 * @param prefix 货币符号，默认 `¥`
 * @returns 格式化展示串；为空返回 `--`
 */
export function formatMoney(value?: string | number | null, prefix = '¥'): string {
  if (value === null || value === undefined || value === '') {
    return '--';
  }
  const cents = parseMoneyCents(value);
  if (cents !== null) {
    return `${prefix}${formatCentsToYuan(cents)}`;
  }
  return `${prefix}${String(value).trim()}`;
}

/**
 * 计算订单剩余可退金额（整数分）。
 *
 * @param paidAmount     实付金额（元）
 * @param refundedAmount 已退金额（元）
 * @returns 剩余可退金额（分，最小为 0）
 */
export function computeRemainingRefundableCents(
  paidAmount?: string | number | null,
  refundedAmount?: string | number | null,
): number {
  const paidCents = parseMoneyCents(paidAmount) ?? 0;
  const refundedCents = parseMoneyCents(refundedAmount) ?? 0;
  return Math.max(0, paidCents - refundedCents);
}

/**
 * 校验沙箱试单金额（正数、最多两位小数，真实微信/支付宝通道上限 1.00 元）。
 *
 * @param channelType 所选商户支付渠道类型
 * @param amount      输入金额文本或数值
 * @returns 错误提示文案；校验通过返回空字符串
 */
export function validateSandboxAmount(
  channelType: PayChannelType | undefined,
  amount: string | number | null | undefined,
): string {
  const cents = parseMoneyCents(amount);
  if (cents === null || cents <= 0) {
    return '请输入大于 0 且最多 2 位小数的金额';
  }
  if (
    channelType &&
    channelType !== 'MOCK' &&
    cents > SANDBOX_REAL_CHANNEL_MAX_CENTS
  ) {
    return '真实微信/支付宝渠道沙箱试单单笔上限为 1.00 元';
  }
  return '';
}

/**
 * 校验发起原路退款金额（正数、最多两位小数，不得超过订单剩余可退余额）。
 *
 * @param refundAmount     申请退款金额
 * @param refundableAmount 订单剩余可退余额
 * @returns 错误提示文案；校验通过返回空字符串
 */
export function validateRefundAmount(
  refundAmount: string | number | null | undefined,
  refundableAmount: string | number | null | undefined,
): string {
  const refundCents = parseMoneyCents(refundAmount);
  if (refundCents === null || refundCents <= 0) {
    return '请输入大于 0 且最多 2 位小数的退款金额';
  }
  const maxCents = parseMoneyCents(refundableAmount) ?? 0;
  if (refundCents > maxCents) {
    return `退款金额不能超过剩余可退余额 ¥${formatCentsToYuan(maxCents)}`;
  }
  return '';
}

/**
 * 校验离线对账单上传文件格式与大小（仅限 .csv / .zip / .gz / .gzip 且不超过 20MB）。
 *
 * @param file 待上传文件对象
 * @returns 错误提示文案；校验通过返回空字符串
 */
export function validateReconcileUploadFile(
  file: Pick<File, 'name' | 'size'> | null | undefined,
): string {
  if (!file) {
    return '请先选择需要上传的对账单文件';
  }
  const lowerName = file.name.trim().toLowerCase();
  const matchedExt = RECONCILE_UPLOAD_ALLOWED_EXTS.some(ext => lowerName.endsWith(ext));
  if (!matchedExt) {
    return '仅支持上传 .csv、.zip、.gz 或 .gzip 格式的对账单文件';
  }
  if (file.size <= 0) {
    return '对账单文件内容为空，请重新选择';
  }
  if (file.size > RECONCILE_UPLOAD_MAX_BYTES) {
    return '对账单文件大小不能超过 20MB';
  }
  return '';
}

/**
 * 判断异步通知记录是否允许人工幂等重放（严格限定 VERIFIED + FAILED）。
 *
 * @param row 异步通知日志行
 * @returns 可重放返回 true
 */
export function canReplayNotifyLog(
  row: Pick<PayNotifyLogPageItemVO, 'verifyStatus' | 'processStatus'>,
): boolean {
  return row.verifyStatus === 'VERIFIED' && row.processStatus === 'FAILED';
}

/**
 * 判断对账差异记录是否支持「实时复核补账」。
 *
 * @param row 对账差异明细行
 * @returns 支持自动补账返回 true
 */
export function canSyncFixReconcileDiff(
  row: Pick<PayReconcileDiffVO, 'handleStatus' | 'diffType' | 'syncFixable'>,
): boolean {
  return (
    row.handleStatus === 'PENDING' &&
    (row.diffType === 'STATUS_MISMATCH' || Boolean(row.syncFixable))
  );
}

/**
 * 安全美化 JSON 字符串（非 JSON 文本原样返回）。
 *
 * @param raw 原始字符串
 * @returns 缩进后的 JSON 或原文本
 */
export function formatPrettyJson(raw?: string | null): string {
  if (!raw) {
    return '';
  }
  try {
    return JSON.stringify(JSON.parse(raw) as unknown, null, 2);
  } catch {
    return raw;
  }
}

/**
 * 格式化耗时毫秒数为可读短文案。
 *
 * @param durationMs 耗时毫秒数
 * @returns 可读耗时文本
 */
export function formatDurationMs(durationMs?: number | null): string {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return '--';
  }
  const safe = Math.max(0, durationMs);
  if (safe < 1000) {
    return `${Math.round(safe)} ms`;
  }
  return `${(safe / 1000).toFixed(2)} s`;
}

/**
 * 计算字符串的 UTF-8 字节长度（供微信 APIv3 密钥 32 字节实时校验展示）。
 *
 * @param text 原始字符串
 * @returns UTF-8 字节数
 */
export function countUtf8Bytes(text: string): number {
  if (!text) {
    return 0;
  }
  return new TextEncoder().encode(text).length;
}

/**
 * 生成默认 T-1 昨日账单日期字符串（yyyy-MM-dd）。
 *
 * @param now 可选基准时间
 * @returns 昨日日期文本
 */
export function getYesterdayDateString(now: Date = new Date()): string {
  const target = new Date(now.getTime());
  target.setDate(target.getDate() - 1);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 格式化文件字节数为易读体积文本。
 *
 * @param bytes 文件字节数
 * @returns 体积描述串
 */
export function formatFileSize(bytes?: number | string | null): string {
  if (bytes === undefined || bytes === null || bytes === '') {
    return '0 B';
  }
  const numeric = typeof bytes === 'number' ? bytes : Number(String(bytes).trim());
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return '0 B';
  }
  if (numeric < 1024) {
    return `${numeric} B`;
  }
  if (numeric < 1024 * 1024) {
    return `${(numeric / 1024).toFixed(1)} KB`;
  }
  return `${(numeric / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 复制文本至系统剪贴板（兼容无 Clipboard API 环境）。
 *
 * @param text 待复制文本
 * @returns 复制成功返回 true
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 剪贴板权限受限时返回 false 由调用方提示手动复制
  }
  return false;
}
