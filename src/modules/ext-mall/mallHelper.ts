import { BusinessException, formatMaskPhone } from '@atengk/core';
import type {
  MallAfterSaleStatus,
  MallAfterSaleType,
  MallBannerLinkType,
  MallBinaryFlag,
  MallBinaryStatus,
  MallCategoryTreeVO,
  MallOrderAfterSaleStatus,
  MallOrderStatus,
  MallSaleStatus,
  MallSpecGroupDTO,
  MallSpecMode,
  MallSpecValueDTO,
  MallStockAdjustMode,
} from './api/mall';

/**
 * 精简示范精品商城权限常量、枚举标签映射、业务错误码、SKU 笛卡尔生成与安全校验纯函数工具。
 *
 * @author Ateng
 * @since 2026-12-25
 */

/** Element Plus 标签语义类型（禁止使用 'default' 非法值）。 */
export type MallTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** 标签展示元数据。 */
export interface MallTagMeta {
  label: string;
  tagType: MallTagType;
  effect: 'light' | 'plain' | 'dark';
}

/** 商城管理 19 项细粒度权限编码（1:1 对齐双库菜单种子 67100 ~ 67504）。 */
export const MALL_PERMS = {
  BANNER_LIST: 'ext:mall:banner:list',
  BANNER_CREATE: 'ext:mall:banner:create',
  BANNER_UPDATE: 'ext:mall:banner:update',
  BANNER_DELETE: 'ext:mall:banner:delete',
  CATEGORY_LIST: 'ext:mall:category:list',
  CATEGORY_CREATE: 'ext:mall:category:create',
  CATEGORY_UPDATE: 'ext:mall:category:update',
  CATEGORY_DELETE: 'ext:mall:category:delete',
  PRODUCT_LIST: 'ext:mall:product:list',
  PRODUCT_CREATE: 'ext:mall:product:create',
  PRODUCT_UPDATE: 'ext:mall:product:update',
  PRODUCT_DELETE: 'ext:mall:product:delete',
  PRODUCT_STATUS: 'ext:mall:product:status',
  PRODUCT_STOCK: 'ext:mall:product:stock',
  ORDER_LIST: 'ext:mall:order:list',
  ORDER_QUERY: 'ext:mall:order:query',
  ORDER_SHIP: 'ext:mall:order:ship',
  ORDER_REMARK: 'ext:mall:order:remark',
  AFTER_SALE_LIST: 'ext:mall:after-sale:list',
  AFTER_SALE_QUERY: 'ext:mall:after-sale:query',
  AFTER_SALE_AUDIT: 'ext:mall:after-sale:audit',
  AFTER_SALE_CONFIRM_RECEIVE: 'ext:mall:after-sale:confirm-receive',
  AFTER_SALE_SYNC_REFUND: 'ext:mall:after-sale:sync-refund',
} as const;

/** 商城关键业务错误码（独占号段 128000 ~ 128999）。 */
export const MALL_ERROR_CODES = {
  BANNER_TARGET_INVALID: 128003,
  CATEGORY_LEVEL_EXCEEDED: 128005,
  CATEGORY_NAME_DUPLICATE: 128006,
  CATEGORY_HAS_CHILDREN_OR_PRODUCTS: 128007,
  PRODUCT_CODE_DUPLICATE: 128009,
  PRODUCT_DELETE_FORBIDDEN: 128011,
  PRODUCT_ON_SALE_INVALID: 128012,
  SKU_CODE_DUPLICATE: 128014,
  STOCK_INSUFFICIENT: 128015,
  ORDER_HAS_ACTIVE_AFTER_SALE: 128026,
  AFTER_SALE_STATE_NOT_ALLOWED: 128033,
} as const;

/** 一级分类父节点 ID 字符串真源。 */
export const MALL_ROOT_CATEGORY_ID = '0';

/** 单张运营图片上传字节上限（默认 5MB，对齐后端 SolidExtMallProperties）。 */
export const MALL_MEDIA_MAX_BYTES = 5 * 1024 * 1024;

/** 商城图片扩展名白名单。 */
export const MALL_MEDIA_ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp'] as const;

/** 订单收货手机号精确检索占位文案。 */
export const MALL_EXACT_PHONE_PLACEHOLDER = '输入完整 11 位收货手机号精确查询';

/** 订单收货手机号精确检索持久提示文案。 */
export const MALL_EXACT_PHONE_HINT =
  '收货手机号采用确定性加密存储，请输入完整 11 位收货手机号精确查询';

/** 分类存在子分类或商品禁删引导文案（128007）。 */
export const CATEGORY_DELETE_BLOCKED_ALERT =
  '该分类下存在子分类或商品，禁止删除。如需停止展示，请改用「停用」状态开关。';

/** 商品上架中或存在在途订单/售后禁删引导文案（128011）。 */
export const PRODUCT_DELETE_BLOCKED_ALERT =
  '该商品当前处于上架中或仍存在在途订单/售后单，禁止删除。请先下架并待相关订单终态后再尝试删除。';

/** 商品上架校验未通过引导文案（128012）。 */
export const PRODUCT_ON_SALE_INVALID_ALERT =
  '上架商品至少需要一个处于启用状态且售价大于 0 的规格（SKU），请进入商品编辑补全后再上架。';

/** 常用物流公司快捷选项。 */
export const MALL_SHIP_COMPANY_OPTIONS: ReadonlyArray<string> = [
  '顺丰速运',
  '京东物流',
  '中通快递',
  '圆通速递',
  '韵达速递',
  '申通快递',
  '邮政EMS',
  '极兔速递',
];

/** 通用启停状态筛选选项。 */
export const MALL_BINARY_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: MallBinaryStatus }> = [
  { label: '启用', value: 0 },
  { label: '停用', value: 1 },
];

/** 首页轮播跳转类型选项。 */
export const MALL_BANNER_LINK_TYPE_OPTIONS: ReadonlyArray<{
  label: string;
  value: MallBannerLinkType;
}> = [
  { label: '无跳转', value: 'NONE' },
  { label: '商品详情', value: 'PRODUCT' },
  { label: '商品分类', value: 'CATEGORY' },
];

/** 商品上架状态选项。 */
export const MALL_SALE_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: MallSaleStatus }> = [
  { label: '草稿', value: 'DRAFT' },
  { label: '上架中', value: 'ON_SALE' },
  { label: '已下架', value: 'OFF_SALE' },
];

/** 商品规格模式选项。 */
export const MALL_SPEC_MODE_OPTIONS: ReadonlyArray<{ label: string; value: MallSpecMode }> = [
  { label: '单规格', value: 'SINGLE' },
  { label: '多规格组合', value: 'MULTI' },
];

/** 首页推荐筛选项。 */
export const MALL_RECOMMEND_OPTIONS: ReadonlyArray<{ label: string; value: MallBinaryFlag }> = [
  { label: '首页推荐', value: 1 },
  { label: '常规商品', value: 0 },
];

/** SKU 快捷调库存模式选项。 */
export const MALL_STOCK_ADJUST_MODE_OPTIONS: ReadonlyArray<{
  label: string;
  value: MallStockAdjustMode;
  hint: string;
}> = [
  { label: '覆盖设置', value: 'SET', hint: '直接将可用库存更新为目标值（允许设为 0）' },
  { label: '原子增加', value: 'INCREASE', hint: '在当前库存基础上增加指定数量' },
  { label: '条件扣减', value: 'DECREASE', hint: '从当前库存扣减指定数量（不可扣成负数）' },
];

/** 订单主状态选项。 */
export const MALL_ORDER_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: MallOrderStatus }> = [
  { label: '待付款', value: 'PENDING_PAY' },
  { label: '待发货', value: 'PENDING_SHIP' },
  { label: '已发货', value: 'SHIPPED' },
  { label: '已完成', value: 'COMPLETED' },
  { label: '已关闭', value: 'CLOSED' },
];

/** 订单正交售后状态选项。 */
export const MALL_ORDER_AFTER_SALE_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: MallOrderAfterSaleStatus;
}> = [
  { label: '无售后', value: 'NONE' },
  { label: '售后处理中', value: 'IN_PROGRESS' },
  { label: '已整单退款', value: 'REFUNDED' },
];

/** 迟到支付异常筛选项。 */
export const MALL_PAY_ANOMALY_OPTIONS: ReadonlyArray<{ label: string; value: MallBinaryFlag }> = [
  { label: '迟到支付异常', value: 1 },
  { label: '支付正常', value: 0 },
];

/** 售后类型选项。 */
export const MALL_AFTER_SALE_TYPE_OPTIONS: ReadonlyArray<{
  label: string;
  value: MallAfterSaleType;
}> = [
  { label: '仅退款', value: 'REFUND_ONLY' },
  { label: '退货退款', value: 'RETURN_REFUND' },
];

/** 售后状态选项。 */
export const MALL_AFTER_SALE_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: MallAfterSaleStatus;
}> = [
  { label: '待审核', value: 'APPLIED' },
  { label: '待退货收货', value: 'APPROVED' },
  { label: '已驳回', value: 'REJECTED' },
  { label: '退款处理中', value: 'REFUNDING' },
  { label: '已退款', value: 'REFUNDED' },
  { label: '已撤销', value: 'CANCELED' },
];

const BANNER_LINK_META: Readonly<Record<string, MallTagMeta>> = {
  NONE: { label: '无跳转', tagType: 'info', effect: 'plain' },
  PRODUCT: { label: '商品详情', tagType: 'primary', effect: 'light' },
  CATEGORY: { label: '商品分类', tagType: 'success', effect: 'light' },
};

const SALE_STATUS_META: Readonly<Record<string, MallTagMeta>> = {
  DRAFT: { label: '草稿', tagType: 'info', effect: 'plain' },
  ON_SALE: { label: '上架中', tagType: 'success', effect: 'light' },
  OFF_SALE: { label: '已下架', tagType: 'warning', effect: 'plain' },
};

const ORDER_STATUS_META: Readonly<Record<string, MallTagMeta>> = {
  PENDING_PAY: { label: '待付款', tagType: 'warning', effect: 'light' },
  PENDING_SHIP: { label: '待发货', tagType: 'primary', effect: 'light' },
  SHIPPED: { label: '已发货', tagType: 'info', effect: 'light' },
  COMPLETED: { label: '已完成', tagType: 'success', effect: 'light' },
  CLOSED: { label: '已关闭', tagType: 'info', effect: 'plain' },
};

const ORDER_AFTER_SALE_META: Readonly<Record<string, MallTagMeta>> = {
  NONE: { label: '无售后', tagType: 'info', effect: 'plain' },
  IN_PROGRESS: { label: '售后中', tagType: 'warning', effect: 'light' },
  REFUNDED: { label: '已退款', tagType: 'danger', effect: 'plain' },
};

const AFTER_SALE_TYPE_META: Readonly<Record<string, MallTagMeta>> = {
  REFUND_ONLY: { label: '仅退款', tagType: 'warning', effect: 'light' },
  RETURN_REFUND: { label: '退货退款', tagType: 'primary', effect: 'light' },
};

const AFTER_SALE_STATUS_META: Readonly<Record<string, MallTagMeta>> = {
  APPLIED: { label: '待审核', tagType: 'warning', effect: 'light' },
  APPROVED: { label: '待退货收货', tagType: 'primary', effect: 'light' },
  REJECTED: { label: '已驳回', tagType: 'danger', effect: 'plain' },
  REFUNDING: { label: '退款处理中', tagType: 'primary', effect: 'plain' },
  REFUNDED: { label: '已退款', tagType: 'success', effect: 'light' },
  CANCELED: { label: '已撤销', tagType: 'info', effect: 'plain' },
};

const PAY_CHANNEL_LABELS: Readonly<Record<string, string>> = {
  WECHAT_PAY: '微信支付',
  ALIPAY: '支付宝',
  MOCK: '模拟支付',
};

const HTML_TAG_REGEX = /<\s*[a-zA-Z/!?][^>]*>/;
const JS_PROTOCOL_REGEX = /javascript\s*:/i;

function resolveMeta(
  map: Readonly<Record<string, MallTagMeta>>,
  raw?: string | null,
  fallbackLabel = '未知',
): MallTagMeta {
  const key = raw?.trim().toUpperCase() ?? '';
  return map[key] ?? { label: key || fallbackLabel, tagType: 'info', effect: 'plain' };
}

export function resolveBannerLinkMeta(linkType?: string | null): MallTagMeta {
  return resolveMeta(BANNER_LINK_META, linkType, '无跳转');
}

export function resolveSaleStatusMeta(status?: string | null): MallTagMeta {
  return resolveMeta(SALE_STATUS_META, status, '草稿');
}

export function resolveOrderStatusMeta(status?: string | null): MallTagMeta {
  return resolveMeta(ORDER_STATUS_META, status, '未知状态');
}

export function resolveOrderAfterSaleMeta(status?: string | null): MallTagMeta {
  return resolveMeta(ORDER_AFTER_SALE_META, status, '无售后');
}

export function resolveAfterSaleTypeMeta(type?: string | null): MallTagMeta {
  return resolveMeta(AFTER_SALE_TYPE_META, type, '未知类型');
}

export function resolveAfterSaleStatusMeta(status?: string | null): MallTagMeta {
  return resolveMeta(AFTER_SALE_STATUS_META, status, '未知状态');
}

export function resolvePayChannelLabel(channel?: string | null): string {
  const key = channel?.trim().toUpperCase() ?? '';
  return PAY_CHANNEL_LABELS[key] ?? (key || '--');
}

/** 提取异常中的数字业务错误码（兼容 BusinessException 与普通对象）。 */
export function isMallErrorCode(error: unknown, code: number): boolean {
  if (error instanceof BusinessException) {
    return error.code === code;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    return Number((error as { code?: unknown }).code) === code;
  }
  return false;
}

export function isCategoryDeleteBlockedError(error: unknown): boolean {
  return isMallErrorCode(error, MALL_ERROR_CODES.CATEGORY_HAS_CHILDREN_OR_PRODUCTS);
}

export function isProductDeleteBlockedError(error: unknown): boolean {
  return isMallErrorCode(error, MALL_ERROR_CODES.PRODUCT_DELETE_FORBIDDEN);
}

export function isProductOnSaleInvalidError(error: unknown): boolean {
  return isMallErrorCode(error, MALL_ERROR_CODES.PRODUCT_ON_SALE_INVALID);
}

/** 格式化人民币金额（两位小数，千分位）。 */
export function formatMallAmount(amount?: number | string | null): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) {
    return '¥0.00';
  }
  return `¥${num.toFixed(2)}`;
}

/** 格式化商品价格区间文案。 */
export function formatMallPriceRange(minPrice?: number | null, maxPrice?: number | null): string {
  const min = Number.isFinite(Number(minPrice)) ? Number(minPrice) : 0;
  const max = Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : min;
  if (Math.abs(max - min) < 0.001) {
    return formatMallAmount(min);
  }
  return `${formatMallAmount(min)} ~ ${formatMallAmount(max)}`;
}

/** 格式化列表侧收货手机号展示（已脱敏直通，未脱敏调用核心掩码工具）。 */
export function formatMallReceiverPhoneDisplay(phone?: string | null): string {
  const trimmed = phone?.trim() ?? '';
  if (!trimmed) {
    return '--';
  }
  if (trimmed.includes('*')) {
    return trimmed;
  }
  return formatMaskPhone(trimmed);
}

/** 检测纯文本是否混入禁止的 HTML 标签或 javascript: 协议。 */
export function containsForbiddenHtml(text?: string | null): boolean {
  const raw = text ?? '';
  if (!raw) {
    return false;
  }
  return HTML_TAG_REGEX.test(raw) || JS_PROTOCOL_REGEX.test(raw);
}

/** 校验待上传商城运营图片（仅放行 jpg/jpeg/png/webp 且 <= 5MB）。 */
export function validateMallImageFile(file: Pick<File, 'name' | 'size'>): string {
  const name = file.name?.trim() ?? '';
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : '';
  if (!ext || !(MALL_MEDIA_ALLOWED_EXTS as readonly string[]).includes(ext)) {
    return '仅支持 jpg、jpeg、png、webp 格式图片';
  }
  if (file.size <= 0) {
    return '图片文件不能为空';
  }
  if (file.size > MALL_MEDIA_MAX_BYTES) {
    return '单张图片大小不能超过 5MB';
  }
  return '';
}

/** 拍平两级分类树为下拉选项列表。 */
export interface MallFlatCategoryOption {
  id: string;
  parentId: string;
  label: string;
  categoryName: string;
  level: 1 | 2;
  status: MallBinaryStatus;
}

export function flattenCategoryOptions(
  tree: ReadonlyArray<MallCategoryTreeVO>,
): MallFlatCategoryOption[] {
  const options: MallFlatCategoryOption[] = [];
  for (const root of tree) {
    options.push({
      id: root.id,
      parentId: MALL_ROOT_CATEGORY_ID,
      label: root.categoryName,
      categoryName: root.categoryName,
      level: 1,
      status: root.status,
    });
    for (const child of root.children ?? []) {
      options.push({
        id: child.id,
        parentId: root.id,
        label: `${root.categoryName} / ${child.categoryName}`,
        categoryName: child.categoryName,
        level: 2,
        status: child.status,
      });
    }
  }
  return options;
}

/** 商品表单中可编辑 SKU 行模型（保留只读历史 id、库存与销量）。 */
export interface EditableMallSkuRow {
  rowKey: string;
  id?: string;
  skuCode: string;
  specLabel: string;
  specValues: MallSpecValueDTO[];
  price: number;
  marketPrice: number | null;
  stock: number;
  soldCount: number;
  imageKey: string;
  imageUrl: string;
  status: MallBinaryStatus;
}

/** 生成与后端 MallProductJsonCodec 完全一致的规格组合指纹。 */
export function buildSkuSpecFingerprint(specValues: ReadonlyArray<MallSpecValueDTO>): string {
  return specValues
    .map(item => `${item.name.trim()}=${item.value.trim()}`)
    .sort()
    .join('|');
}

/**
 * 基于多规格维度定义生成笛卡尔积 SKU 行，并按指纹精准保留既有 SKU 的 id、编码、售价、库存、销量与图片。
 */
export function generateCartesianSkus(
  specGroups: ReadonlyArray<MallSpecGroupDTO>,
  existingSkus: ReadonlyArray<EditableMallSkuRow>,
): EditableMallSkuRow[] {
  const validGroups = specGroups
    .map(group => ({
      name: group.name.trim(),
      values: Array.from(
        new Set(group.values.map(val => val.trim()).filter(val => val.length > 0)),
      ),
    }))
    .filter(group => group.name.length > 0 && group.values.length > 0);

  if (validGroups.length === 0) {
    return [];
  }

  const existingByFingerprint = new Map<string, EditableMallSkuRow>();
  for (const sku of existingSkus) {
    if (sku.specValues.length > 0) {
      existingByFingerprint.set(buildSkuSpecFingerprint(sku.specValues), sku);
    }
  }

  let combinations: MallSpecValueDTO[][] = [[]];
  for (const group of validGroups) {
    const next: MallSpecValueDTO[][] = [];
    for (const combo of combinations) {
      for (const value of group.values) {
        next.push([...combo, { name: group.name, value }]);
      }
    }
    combinations = next;
  }

  return combinations.map(specValues => {
    const fingerprint = buildSkuSpecFingerprint(specValues);
    const matched = existingByFingerprint.get(fingerprint);
    const specLabel = specValues.map(item => item.value).join(' / ');
    if (matched) {
      return {
        ...matched,
        rowKey: matched.id ? `sku-${matched.id}` : `fp-${fingerprint}`,
        specLabel,
        specValues,
      };
    }
    return {
      rowKey: `fp-${fingerprint}`,
      skuCode: '',
      specLabel,
      specValues,
      price: 0,
      marketPrice: null,
      stock: 0,
      soldCount: 0,
      imageKey: '',
      imageUrl: '',
      status: 0,
    };
  });
}

/** 不可变上移/下移数组元素。 */
export function moveArrayItem<T>(
  list: ReadonlyArray<T>,
  index: number,
  direction: 'up' | 'down',
): T[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= list.length || targetIndex < 0 || targetIndex >= list.length) {
    return [...list];
  }
  const cloned = [...list];
  const current = cloned[index];
  const target = cloned[targetIndex];
  if (current === undefined || target === undefined) {
    return cloned;
  }
  cloned[index] = target;
  cloned[targetIndex] = current;
  return cloned;
}

/** 安全写入系统剪贴板。 */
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
