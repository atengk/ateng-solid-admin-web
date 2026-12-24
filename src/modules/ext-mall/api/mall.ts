import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 精简示范精品商城管理台 HTTP API 与强类型契约（1:1 对齐服务端 /admin/ext/mall/** 全量 28 个运营端点）。
 * 全部雪花主外键 ID 与 tenantId 统一声明为 string 并在出参归一化层防截断。
 *
 * @author Ateng
 * @since 2026-12-25
 */

/** 通用二进制开关标记（0 否 / 1 是）。 */
export type MallBinaryFlag = 0 | 1;

/** 通用启停状态（0 启用 / 1 停用）。 */
export type MallBinaryStatus = 0 | 1;

/** 公开运营素材目录白名单。 */
export type MallMediaFolder = 'banner' | 'category' | 'product' | 'sku';

/** 轮播图站内白名单跳转类型。 */
export type MallBannerLinkType = 'PRODUCT' | 'CATEGORY' | 'NONE';

/** 商品上架状态枚举。 */
export type MallSaleStatus = 'DRAFT' | 'ON_SALE' | 'OFF_SALE';

/** 商品规格模式枚举。 */
export type MallSpecMode = 'SINGLE' | 'MULTI';

/** SKU 快捷调整库存模式。 */
export type MallStockAdjustMode = 'SET' | 'INCREASE' | 'DECREASE';

/** 纯结构化商品详情块类型（严禁 HTML）。 */
export type MallDetailBlockType = 'TEXT' | 'IMAGE';

/** 商城订单五项主状态。 */
export type MallOrderStatus =
  | 'PENDING_PAY'
  | 'PENDING_SHIP'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'CLOSED';

/** 商城订单正交售后聚合状态。 */
export type MallOrderAfterSaleStatus = 'NONE' | 'IN_PROGRESS' | 'REFUNDED';

/** 整单售后类型。 */
export type MallAfterSaleType = 'REFUND_ONLY' | 'RETURN_REFUND';

/** 售后单生命周期状态。 */
export type MallAfterSaleStatus =
  | 'APPLIED'
  | 'APPROVED'
  | 'REJECTED'
  | 'REFUNDING'
  | 'REFUNDED'
  | 'CANCELED';

/** 公开素材上传响应视图（objectKey 为入库唯一真源，url 仅供前端预览）。 */
export interface MallMediaUploadVO {
  objectKey: string;
  url: string;
}

/** 通用启停状态更新请求参数。 */
export interface MallStatusUpdateRequest {
  status: MallBinaryStatus;
}

/** 后台首页轮播分页查询参数。 */
export interface MallBannerPageQuery extends PageQuery {
  title?: string;
  linkType?: MallBannerLinkType;
  status?: MallBinaryStatus;
}

/** 后台首页轮播视图对象（imageKey 为持久化对象键，imageUrl 为当前可预览地址）。 */
export interface MallBannerVO {
  id: string;
  title: string;
  imageKey: string;
  imageUrl: string;
  linkType: MallBannerLinkType | string;
  linkTarget?: string | null;
  sort: number;
  status: MallBinaryStatus;
  createTime: string;
  updateTime: string;
}

/** 后台首页轮播新增/编辑请求参数（imageUrl 传持久化对象键或 HTTPS 外链）。 */
export interface MallBannerSaveRequest {
  title: string;
  imageUrl: string;
  linkType: MallBannerLinkType;
  linkTarget?: string | null;
  sort?: number;
  status?: MallBinaryStatus;
}

/** 后台两级商品分类树节点视图对象。 */
export interface MallCategoryTreeVO {
  id: string;
  parentId: string;
  categoryName: string;
  iconKey?: string | null;
  iconUrl?: string | null;
  sort: number;
  status: MallBinaryStatus;
  children: MallCategoryTreeVO[];
}

/** 后台两级商品分类新增/编辑请求参数（iconUrl 传持久化对象键或 HTTPS 外链）。 */
export interface MallCategorySaveRequest {
  parentId?: string | null;
  categoryName: string;
  iconUrl?: string | null;
  sort?: number;
  status?: MallBinaryStatus;
}

/** 商品多规格维度定义 DTO。 */
export interface MallSpecGroupDTO {
  name: string;
  values: string[];
}

/** 商品 SKU 单个规格键值项 DTO。 */
export interface MallSpecValueDTO {
  name: string;
  value: string;
}

/** 纯结构化商品详情块保存入参（IMAGE 块 imageUrl 传持久化对象键或 HTTPS 外链）。 */
export interface MallDetailBlockDTO {
  type: MallDetailBlockType;
  content?: string | null;
  imageUrl?: string | null;
  caption?: string | null;
}

/** 纯结构化商品详情块查询视图（IMAGE 块同时返回 imageKey 与可预览 imageUrl）。 */
export interface MallDetailBlockVO {
  type: MallDetailBlockType | string;
  content?: string | null;
  imageKey?: string | null;
  imageUrl?: string | null;
  caption?: string | null;
}

/** 后台商品规格 SKU 视图对象。 */
export interface MallSkuVO {
  id: string;
  spuId: string;
  skuCode: string;
  specLabel: string;
  specValues: MallSpecValueDTO[];
  price: number;
  marketPrice?: number | null;
  stock: number;
  soldCount: number;
  imageKey?: string | null;
  imageUrl?: string | null;
  status: MallBinaryStatus;
}

/** 后台商品聚合提交单个 SKU 保存项 DTO（编辑传入 id 时服务端严格保留历史库存与销量）。 */
export interface MallSkuSaveItemDTO {
  id?: string;
  skuCode?: string | null;
  specLabel?: string | null;
  specValues?: MallSpecValueDTO[];
  price: number;
  marketPrice?: number | null;
  stock?: number;
  imageUrl?: string | null;
  status?: MallBinaryStatus;
}

/** 后台商品分页查询参数。 */
export interface MallProductPageQuery extends PageQuery {
  keyword?: string;
  categoryId?: string;
  saleStatus?: MallSaleStatus;
  isRecommended?: MallBinaryFlag;
}

/** 后台商品分页列表行视图对象。 */
export interface MallProductPageItemVO {
  id: string;
  spuCode: string;
  spuName: string;
  subtitle?: string | null;
  categoryId: string;
  categoryName: string;
  specMode: MallSpecMode | string;
  coverKey: string;
  coverUrl: string;
  minPrice: number;
  maxPrice: number;
  totalStock: number;
  salesCount: number;
  isRecommended: MallBinaryFlag;
  saleStatus: MallSaleStatus | string;
  sort: number;
  createTime: string;
  updateTime: string;
}

/** 后台商品 SPU 与全量 SKU 聚合详情视图对象。 */
export interface MallProductDetailVO {
  id: string;
  spuCode: string;
  spuName: string;
  subtitle?: string | null;
  categoryId: string;
  categoryName: string;
  specMode: MallSpecMode | string;
  specSchema: MallSpecGroupDTO[];
  coverKey: string;
  coverUrl: string;
  sliderImageKeys: string[];
  sliderImages: string[];
  detailBlocks: MallDetailBlockVO[];
  minPrice: number;
  maxPrice: number;
  salesCount: number;
  isRecommended: MallBinaryFlag;
  saleStatus: MallSaleStatus | string;
  sort: number;
  skus: MallSkuVO[];
  createTime: string;
  updateTime: string;
}

/** 后台商品 SPU 与 SKU 单事务聚合保存请求参数。 */
export interface MallProductSaveRequest {
  spuCode?: string | null;
  spuName: string;
  subtitle?: string | null;
  categoryId: string;
  specMode: MallSpecMode;
  specSchema?: MallSpecGroupDTO[];
  coverUrl: string;
  sliderImages?: string[];
  detailBlocks?: MallDetailBlockDTO[];
  isRecommended?: MallBinaryFlag;
  saleStatus?: MallSaleStatus;
  sort?: number;
  skus: MallSkuSaveItemDTO[];
}

/** 后台商品上下架状态切换请求参数。 */
export interface MallProductStatusRequest {
  saleStatus: MallSaleStatus;
}

/** 后台 SKU 快捷调库存请求参数。 */
export interface MallSkuStockAdjustRequest {
  mode: MallStockAdjustMode;
  quantity: number;
}

/** 商城后台详情内嵌的会员只读摘要（对齐 MemberSummaryDTO）。 */
export interface MallMemberSummaryVO {
  memberId: string;
  tenantId: string;
  memberNo: string;
  nickname: string;
  avatarUrl?: string | null;
  phone?: string | null;
  gender?: number | null;
  status?: number | null;
  registerChannel?: string | null;
  lastLoginTime?: string | null;
}

/** 商城订单明细不可变快照视图对象。 */
export interface MallOrderItemVO {
  id: string;
  spuId: string;
  skuId: string;
  spuName: string;
  specLabel: string;
  imageKey: string;
  imageUrl: string;
  unitPrice: number;
  qty: number;
  subtotal: number;
}

/** 订单详情内嵌的关联售后记录摘要视图对象。 */
export interface MallOrderAfterSaleSummaryVO {
  id: string;
  afterSaleNo: string;
  afterSaleType: MallAfterSaleType | string;
  status: MallAfterSaleStatus | string;
  refundAmount: number;
  createTime: string;
}

/** 后台商城订单分页查询参数（receiverPhone 仅支持完整 11 位精确匹配）。 */
export interface MallOrderAdminPageQuery extends PageQuery {
  orderNo?: string;
  status?: MallOrderStatus;
  afterSaleStatus?: MallOrderAfterSaleStatus;
  payAnomaly?: MallBinaryFlag;
  receiverPhone?: string;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/** 后台商城订单分页列表行视图对象（receiverPhone 由服务端经 @FieldSensitive 动态脱敏）。 */
export interface MallOrderAdminPageItemVO {
  id: string;
  orderNo: string;
  memberId: string;
  memberNo?: string | null;
  memberNickname?: string | null;
  status: MallOrderStatus | string;
  afterSaleStatus: MallOrderAfterSaleStatus | string;
  goodsAmount: number;
  freightAmount: number;
  payAmount: number;
  receiverName: string;
  receiverPhone?: string | null;
  payOrderNo?: string | null;
  payChannel?: string | null;
  payTime?: string | null;
  payAnomaly: MallBinaryFlag;
  expireTime?: string | null;
  shipCompany?: string | null;
  shipNo?: string | null;
  shipTime?: string | null;
  receiveTime?: string | null;
  closeTime?: string | null;
  closeReason?: string | null;
  merchantRemark?: string | null;
  itemCount: number;
  firstItemName?: string | null;
  firstItemImageUrl?: string | null;
  createTime: string;
}

/** 后台商城订单详情视图对象（遵循 ADR-0007 返回明文 receiverPhone 与不可变明细快照）。 */
export interface MallOrderAdminDetailVO {
  id: string;
  orderNo: string;
  memberId: string;
  member?: MallMemberSummaryVO | null;
  status: MallOrderStatus | string;
  afterSaleStatus: MallOrderAfterSaleStatus | string;
  goodsAmount: number;
  freightAmount: number;
  payAmount: number;
  receiverName: string;
  receiverPhone?: string | null;
  receiverRegion: string;
  receiverAddress: string;
  buyerRemark?: string | null;
  merchantRemark?: string | null;
  payOrderNo?: string | null;
  payChannel?: string | null;
  payTime?: string | null;
  payAnomaly: MallBinaryFlag;
  expireTime?: string | null;
  shipCompany?: string | null;
  shipNo?: string | null;
  shipTime?: string | null;
  receiveTime?: string | null;
  closeTime?: string | null;
  closeReason?: string | null;
  items: MallOrderItemVO[];
  afterSales: MallOrderAfterSaleSummaryVO[];
  createTime: string;
  updateTime?: string | null;
}

/** 后台订单发货与已发货态修正物流请求参数。 */
export interface MallOrderShipRequest {
  shipCompany: string;
  shipNo: string;
}

/** 后台更新订单商家备注请求参数。 */
export interface MallOrderRemarkRequest {
  merchantRemark?: string | null;
}

/** 后台售后退款台账分页查询参数。 */
export interface MallAfterSaleAdminPageQuery extends PageQuery {
  afterSaleNo?: string;
  orderNo?: string;
  afterSaleType?: MallAfterSaleType;
  status?: MallAfterSaleStatus;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/** 后台售后退款分页列表行视图对象。 */
export interface MallAfterSaleAdminPageItemVO {
  id: string;
  afterSaleNo: string;
  orderId: string;
  orderNo: string;
  memberId: string;
  memberNo?: string | null;
  memberNickname?: string | null;
  afterSaleType: MallAfterSaleType | string;
  status: MallAfterSaleStatus | string;
  refundAmount: number;
  reason: string;
  returnCompany?: string | null;
  returnNo?: string | null;
  payRefundNo?: string | null;
  retrySeq: number;
  refundFailReason?: string | null;
  auditTime?: string | null;
  refundTime?: string | null;
  createTime: string;
}

/** 后台售后退款详情视图对象（含 2 小时 inline 预签名私有凭证与订单明文快照）。 */
export interface MallAfterSaleAdminDetailVO {
  id: string;
  afterSaleNo: string;
  orderId: string;
  orderNo: string;
  memberId: string;
  member?: MallMemberSummaryVO | null;
  afterSaleType: MallAfterSaleType | string;
  status: MallAfterSaleStatus | string;
  refundAmount: number;
  reason: string;
  description?: string | null;
  evidenceKeys: string[];
  evidenceUrls: string[];
  returnInstructions?: string | null;
  returnCompany?: string | null;
  returnNo?: string | null;
  auditRemark?: string | null;
  auditTime?: string | null;
  payRefundNo?: string | null;
  outRefundBizNo?: string | null;
  retrySeq: number;
  refundFailReason?: string | null;
  refundTime?: string | null;
  orderStatus?: MallOrderStatus | string | null;
  receiverName?: string | null;
  receiverPhone?: string | null;
  receiverRegion?: string | null;
  receiverAddress?: string | null;
  payOrderNo?: string | null;
  payChannel?: string | null;
  payTime?: string | null;
  shipCompany?: string | null;
  shipNo?: string | null;
  shipTime?: string | null;
  receiveTime?: string | null;
  items: MallOrderItemVO[];
  createTime: string;
  updateTime?: string | null;
}

/** 后台售后申请审核请求参数。 */
export interface MallAfterSaleAuditRequest {
  approved: boolean;
  auditRemark?: string | null;
  returnInstructions?: string | null;
}

const ADMIN_MALL_BASE = '/admin/ext/mall';
const MEDIA_BASE = `${ADMIN_MALL_BASE}/media`;
const BANNERS_BASE = `${ADMIN_MALL_BASE}/banners`;
const CATEGORIES_BASE = `${ADMIN_MALL_BASE}/categories`;
const PRODUCTS_BASE = `${ADMIN_MALL_BASE}/products`;
const ORDERS_BASE = `${ADMIN_MALL_BASE}/orders`;
const AFTER_SALES_BASE = `${ADMIN_MALL_BASE}/after-sales`;

function toStringId(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function toNumberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toBinaryFlag(value: unknown): MallBinaryFlag {
  return Number(value) === 1 ? 1 : 0;
}

function toBinaryStatus(value: unknown): MallBinaryStatus {
  return Number(value) === 1 ? 1 : 0;
}

function encodeIdSegment(id: string): string {
  return encodeURIComponent(id.trim());
}

function normalizeBanner(item: MallBannerVO): MallBannerVO {
  return {
    ...item,
    id: toStringId(item.id),
    title: item.title ?? '',
    imageKey: item.imageKey ?? '',
    imageUrl: item.imageUrl ?? '',
    linkType: item.linkType ?? 'NONE',
    linkTarget: item.linkTarget !== null && item.linkTarget !== undefined ? toStringId(item.linkTarget) : null,
    sort: toNumberValue(item.sort, 0),
    status: toBinaryStatus(item.status),
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeCategoryNode(node: MallCategoryTreeVO): MallCategoryTreeVO {
  return {
    ...node,
    id: toStringId(node.id),
    parentId: toStringId(node.parentId || '0') || '0',
    categoryName: node.categoryName ?? '',
    iconKey: node.iconKey ?? null,
    iconUrl: node.iconUrl ?? null,
    sort: toNumberValue(node.sort, 0),
    status: toBinaryStatus(node.status),
    children: Array.isArray(node.children) ? node.children.map(normalizeCategoryNode) : [],
  };
}

function normalizeDetailBlock(block: MallDetailBlockVO): MallDetailBlockVO {
  return {
    type: block.type ?? 'TEXT',
    content: block.content ?? null,
    imageKey: block.imageKey ?? null,
    imageUrl: block.imageUrl ?? null,
    caption: block.caption ?? null,
  };
}

function normalizeSku(sku: MallSkuVO): MallSkuVO {
  return {
    ...sku,
    id: toStringId(sku.id),
    spuId: toStringId(sku.spuId),
    skuCode: sku.skuCode ?? '',
    specLabel: sku.specLabel ?? '默认规格',
    specValues: Array.isArray(sku.specValues)
      ? sku.specValues.map(item => ({ name: item.name ?? '', value: item.value ?? '' }))
      : [],
    price: toNumberValue(sku.price, 0),
    marketPrice: toNullableNumber(sku.marketPrice),
    stock: toNumberValue(sku.stock, 0),
    soldCount: toNumberValue(sku.soldCount, 0),
    imageKey: sku.imageKey ?? null,
    imageUrl: sku.imageUrl ?? null,
    status: toBinaryStatus(sku.status),
  };
}

function normalizeProductPageItem(item: MallProductPageItemVO): MallProductPageItemVO {
  return {
    ...item,
    id: toStringId(item.id),
    spuCode: item.spuCode ?? '',
    spuName: item.spuName ?? '',
    subtitle: item.subtitle ?? null,
    categoryId: toStringId(item.categoryId),
    categoryName: item.categoryName ?? '',
    specMode: item.specMode ?? 'SINGLE',
    coverKey: item.coverKey ?? '',
    coverUrl: item.coverUrl ?? '',
    minPrice: toNumberValue(item.minPrice, 0),
    maxPrice: toNumberValue(item.maxPrice, 0),
    totalStock: toNumberValue(item.totalStock, 0),
    salesCount: toNumberValue(item.salesCount, 0),
    isRecommended: toBinaryFlag(item.isRecommended),
    saleStatus: item.saleStatus ?? 'DRAFT',
    sort: toNumberValue(item.sort, 0),
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeProductDetail(item: MallProductDetailVO): MallProductDetailVO {
  return {
    ...item,
    id: toStringId(item.id),
    spuCode: item.spuCode ?? '',
    spuName: item.spuName ?? '',
    subtitle: item.subtitle ?? null,
    categoryId: toStringId(item.categoryId),
    categoryName: item.categoryName ?? '',
    specMode: item.specMode ?? 'SINGLE',
    specSchema: Array.isArray(item.specSchema)
      ? item.specSchema.map(group => ({
          name: group.name ?? '',
          values: Array.isArray(group.values) ? group.values.map(val => String(val ?? '')) : [],
        }))
      : [],
    coverKey: item.coverKey ?? '',
    coverUrl: item.coverUrl ?? '',
    sliderImageKeys: Array.isArray(item.sliderImageKeys) ? item.sliderImageKeys.filter(Boolean) : [],
    sliderImages: Array.isArray(item.sliderImages) ? item.sliderImages.filter(Boolean) : [],
    detailBlocks: Array.isArray(item.detailBlocks) ? item.detailBlocks.map(normalizeDetailBlock) : [],
    minPrice: toNumberValue(item.minPrice, 0),
    maxPrice: toNumberValue(item.maxPrice, 0),
    salesCount: toNumberValue(item.salesCount, 0),
    isRecommended: toBinaryFlag(item.isRecommended),
    saleStatus: item.saleStatus ?? 'DRAFT',
    sort: toNumberValue(item.sort, 0),
    skus: Array.isArray(item.skus) ? item.skus.map(normalizeSku) : [],
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeMemberSummary(member?: MallMemberSummaryVO | null): MallMemberSummaryVO | null {
  if (!member) {
    return null;
  }
  return {
    ...member,
    memberId: toStringId(member.memberId),
    tenantId: toStringId(member.tenantId),
    memberNo: member.memberNo ?? '',
    nickname: member.nickname ?? '',
    avatarUrl: member.avatarUrl ?? null,
    phone: member.phone ?? null,
    registerChannel: member.registerChannel ?? null,
    lastLoginTime: member.lastLoginTime ?? null,
  };
}

function normalizeOrderItem(item: MallOrderItemVO): MallOrderItemVO {
  return {
    ...item,
    id: toStringId(item.id),
    spuId: toStringId(item.spuId),
    skuId: toStringId(item.skuId),
    spuName: item.spuName ?? '',
    specLabel: item.specLabel ?? '',
    imageKey: item.imageKey ?? '',
    imageUrl: item.imageUrl ?? '',
    unitPrice: toNumberValue(item.unitPrice, 0),
    qty: toNumberValue(item.qty, 0),
    subtotal: toNumberValue(item.subtotal, 0),
  };
}

function normalizeOrderAfterSaleSummary(
  item: MallOrderAfterSaleSummaryVO,
): MallOrderAfterSaleSummaryVO {
  return {
    ...item,
    id: toStringId(item.id),
    afterSaleNo: item.afterSaleNo ?? '',
    afterSaleType: item.afterSaleType ?? 'REFUND_ONLY',
    status: item.status ?? 'APPLIED',
    refundAmount: toNumberValue(item.refundAmount, 0),
    createTime: item.createTime ?? '',
  };
}

function normalizeOrderPageItem(item: MallOrderAdminPageItemVO): MallOrderAdminPageItemVO {
  return {
    ...item,
    id: toStringId(item.id),
    orderNo: item.orderNo ?? '',
    memberId: toStringId(item.memberId),
    memberNo: item.memberNo ?? null,
    memberNickname: item.memberNickname ?? null,
    status: item.status ?? 'PENDING_PAY',
    afterSaleStatus: item.afterSaleStatus ?? 'NONE',
    goodsAmount: toNumberValue(item.goodsAmount, 0),
    freightAmount: toNumberValue(item.freightAmount, 0),
    payAmount: toNumberValue(item.payAmount, 0),
    receiverName: item.receiverName ?? '',
    receiverPhone: item.receiverPhone ?? null,
    payOrderNo: item.payOrderNo ?? null,
    payChannel: item.payChannel ?? null,
    payTime: item.payTime ?? null,
    payAnomaly: toBinaryFlag(item.payAnomaly),
    expireTime: item.expireTime ?? null,
    shipCompany: item.shipCompany ?? null,
    shipNo: item.shipNo ?? null,
    shipTime: item.shipTime ?? null,
    receiveTime: item.receiveTime ?? null,
    closeTime: item.closeTime ?? null,
    closeReason: item.closeReason ?? null,
    merchantRemark: item.merchantRemark ?? null,
    itemCount: toNumberValue(item.itemCount, 0),
    firstItemName: item.firstItemName ?? null,
    firstItemImageUrl: item.firstItemImageUrl ?? null,
    createTime: item.createTime ?? '',
  };
}

function normalizeOrderDetail(item: MallOrderAdminDetailVO): MallOrderAdminDetailVO {
  return {
    ...item,
    id: toStringId(item.id),
    orderNo: item.orderNo ?? '',
    memberId: toStringId(item.memberId),
    member: normalizeMemberSummary(item.member),
    status: item.status ?? 'PENDING_PAY',
    afterSaleStatus: item.afterSaleStatus ?? 'NONE',
    goodsAmount: toNumberValue(item.goodsAmount, 0),
    freightAmount: toNumberValue(item.freightAmount, 0),
    payAmount: toNumberValue(item.payAmount, 0),
    receiverName: item.receiverName ?? '',
    receiverPhone: item.receiverPhone ?? null,
    receiverRegion: item.receiverRegion ?? '',
    receiverAddress: item.receiverAddress ?? '',
    buyerRemark: item.buyerRemark ?? null,
    merchantRemark: item.merchantRemark ?? null,
    payOrderNo: item.payOrderNo ?? null,
    payChannel: item.payChannel ?? null,
    payTime: item.payTime ?? null,
    payAnomaly: toBinaryFlag(item.payAnomaly),
    expireTime: item.expireTime ?? null,
    shipCompany: item.shipCompany ?? null,
    shipNo: item.shipNo ?? null,
    shipTime: item.shipTime ?? null,
    receiveTime: item.receiveTime ?? null,
    closeTime: item.closeTime ?? null,
    closeReason: item.closeReason ?? null,
    items: Array.isArray(item.items) ? item.items.map(normalizeOrderItem) : [],
    afterSales: Array.isArray(item.afterSales)
      ? item.afterSales.map(normalizeOrderAfterSaleSummary)
      : [],
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? null,
  };
}

function normalizeAfterSalePageItem(
  item: MallAfterSaleAdminPageItemVO,
): MallAfterSaleAdminPageItemVO {
  return {
    ...item,
    id: toStringId(item.id),
    afterSaleNo: item.afterSaleNo ?? '',
    orderId: toStringId(item.orderId),
    orderNo: item.orderNo ?? '',
    memberId: toStringId(item.memberId),
    memberNo: item.memberNo ?? null,
    memberNickname: item.memberNickname ?? null,
    afterSaleType: item.afterSaleType ?? 'REFUND_ONLY',
    status: item.status ?? 'APPLIED',
    refundAmount: toNumberValue(item.refundAmount, 0),
    reason: item.reason ?? '',
    returnCompany: item.returnCompany ?? null,
    returnNo: item.returnNo ?? null,
    payRefundNo: item.payRefundNo ?? null,
    retrySeq: toNumberValue(item.retrySeq, 0),
    refundFailReason: item.refundFailReason ?? null,
    auditTime: item.auditTime ?? null,
    refundTime: item.refundTime ?? null,
    createTime: item.createTime ?? '',
  };
}

function normalizeAfterSaleDetail(item: MallAfterSaleAdminDetailVO): MallAfterSaleAdminDetailVO {
  return {
    ...item,
    id: toStringId(item.id),
    afterSaleNo: item.afterSaleNo ?? '',
    orderId: toStringId(item.orderId),
    orderNo: item.orderNo ?? '',
    memberId: toStringId(item.memberId),
    member: normalizeMemberSummary(item.member),
    afterSaleType: item.afterSaleType ?? 'REFUND_ONLY',
    status: item.status ?? 'APPLIED',
    refundAmount: toNumberValue(item.refundAmount, 0),
    reason: item.reason ?? '',
    description: item.description ?? null,
    evidenceKeys: Array.isArray(item.evidenceKeys) ? item.evidenceKeys.filter(Boolean) : [],
    evidenceUrls: Array.isArray(item.evidenceUrls) ? item.evidenceUrls.filter(Boolean) : [],
    returnInstructions: item.returnInstructions ?? null,
    returnCompany: item.returnCompany ?? null,
    returnNo: item.returnNo ?? null,
    auditRemark: item.auditRemark ?? null,
    auditTime: item.auditTime ?? null,
    payRefundNo: item.payRefundNo ?? null,
    outRefundBizNo: item.outRefundBizNo ?? null,
    retrySeq: toNumberValue(item.retrySeq, 0),
    refundFailReason: item.refundFailReason ?? null,
    refundTime: item.refundTime ?? null,
    orderStatus: item.orderStatus ?? null,
    receiverName: item.receiverName ?? null,
    receiverPhone: item.receiverPhone ?? null,
    receiverRegion: item.receiverRegion ?? null,
    receiverAddress: item.receiverAddress ?? null,
    payOrderNo: item.payOrderNo ?? null,
    payChannel: item.payChannel ?? null,
    payTime: item.payTime ?? null,
    shipCompany: item.shipCompany ?? null,
    shipNo: item.shipNo ?? null,
    shipTime: item.shipTime ?? null,
    receiveTime: item.receiveTime ?? null,
    items: Array.isArray(item.items) ? item.items.map(normalizeOrderItem) : [],
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? null,
  };
}

/** 1. 上传商城公开运营素材（独立于 ext-file，folder 仅支持 banner/category/product/sku）。 */
export async function uploadMallMedia(
  file: File,
  folder: MallMediaFolder,
): Promise<MallMediaUploadVO> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);
  const res = await adminHttpClient.post<MallMediaUploadVO, FormData>(
    `${MEDIA_BASE}/upload`,
    formData,
  );
  return {
    objectKey: res?.objectKey ?? '',
    url: res?.url ?? '',
  };
}

/** 2. 分页查询首页轮播配置。 */
export async function getMallBannerPage(
  params?: MallBannerPageQuery,
): Promise<PageResult<MallBannerVO>> {
  const page = await adminHttpClient.get<PageResult<MallBannerVO>>(`${BANNERS_BASE}/page`, {
    params,
  });
  const records = Array.isArray(page?.records) ? page.records.map(normalizeBanner) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 3. 新增首页轮播配置。 */
export async function createMallBanner(data: MallBannerSaveRequest): Promise<MallBannerVO> {
  const created = await adminHttpClient.post<MallBannerVO, MallBannerSaveRequest>(
    BANNERS_BASE,
    data,
  );
  return normalizeBanner(created);
}

/** 4. 编辑首页轮播配置。 */
export async function updateMallBanner(
  id: string,
  data: MallBannerSaveRequest,
): Promise<MallBannerVO> {
  const updated = await adminHttpClient.put<MallBannerVO, MallBannerSaveRequest>(
    `${BANNERS_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeBanner(updated);
}

/** 5. 切换首页轮播启停状态。 */
export async function updateMallBannerStatus(
  id: string,
  status: MallBinaryStatus,
): Promise<MallBannerVO> {
  const updated = await adminHttpClient.put<MallBannerVO, MallStatusUpdateRequest>(
    `${BANNERS_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeBanner(updated);
}

/** 6. 删除首页轮播配置。 */
export async function deleteMallBanner(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${BANNERS_BASE}/${encodeIdSegment(id)}`);
}

/** 7. 查询两级商品分类树。 */
export async function getMallCategoryTree(
  status?: MallBinaryStatus,
): Promise<MallCategoryTreeVO[]> {
  const list = await adminHttpClient.get<MallCategoryTreeVO[]>(`${CATEGORIES_BASE}/tree`, {
    params: status === undefined ? undefined : { status },
  });
  return Array.isArray(list) ? list.map(normalizeCategoryNode) : [];
}

/** 8. 新增商品分类。 */
export async function createMallCategory(
  data: MallCategorySaveRequest,
): Promise<MallCategoryTreeVO> {
  const created = await adminHttpClient.post<MallCategoryTreeVO, MallCategorySaveRequest>(
    CATEGORIES_BASE,
    data,
  );
  return normalizeCategoryNode(created);
}

/** 9. 编辑商品分类。 */
export async function updateMallCategory(
  id: string,
  data: MallCategorySaveRequest,
): Promise<MallCategoryTreeVO> {
  const updated = await adminHttpClient.put<MallCategoryTreeVO, MallCategorySaveRequest>(
    `${CATEGORIES_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeCategoryNode(updated);
}

/** 10. 切换商品分类启停状态。 */
export async function updateMallCategoryStatus(
  id: string,
  status: MallBinaryStatus,
): Promise<MallCategoryTreeVO> {
  const updated = await adminHttpClient.put<MallCategoryTreeVO, MallStatusUpdateRequest>(
    `${CATEGORIES_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeCategoryNode(updated);
}

/** 11. 删除商品分类（存在子分类或商品时服务端返回 128007）。 */
export async function deleteMallCategory(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${CATEGORIES_BASE}/${encodeIdSegment(id)}`);
}

/** 12. 分页查询后台商品列表。 */
export async function getMallProductPage(
  params?: MallProductPageQuery,
): Promise<PageResult<MallProductPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MallProductPageItemVO>>(
    `${PRODUCTS_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeProductPageItem) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 13. 查询商品完整聚合详情（含全量 SKU 与纯结构化图文块）。 */
export async function getMallProductDetail(id: string): Promise<MallProductDetailVO> {
  const detail = await adminHttpClient.get<MallProductDetailVO>(
    `${PRODUCTS_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeProductDetail(detail);
}

/** 14. 单事务聚合新增商品 SPU 与 SKU。 */
export async function createMallProduct(
  data: MallProductSaveRequest,
): Promise<MallProductDetailVO> {
  const created = await adminHttpClient.post<MallProductDetailVO, MallProductSaveRequest>(
    PRODUCTS_BASE,
    data,
  );
  return normalizeProductDetail(created);
}

/** 15. 单事务差量编辑商品 SPU 与 SKU（保留既有 SKU 历史库存与销量）。 */
export async function updateMallProduct(
  id: string,
  data: MallProductSaveRequest,
): Promise<MallProductDetailVO> {
  const updated = await adminHttpClient.put<MallProductDetailVO, MallProductSaveRequest>(
    `${PRODUCTS_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeProductDetail(updated);
}

/** 16. 快捷切换商品上下架状态（无有效启用 SKU 时服务端返回 128012）。 */
export async function updateMallProductStatus(
  id: string,
  saleStatus: MallSaleStatus,
): Promise<MallProductDetailVO> {
  const updated = await adminHttpClient.put<MallProductDetailVO, MallProductStatusRequest>(
    `${PRODUCTS_BASE}/${encodeIdSegment(id)}/status`,
    { saleStatus },
  );
  return normalizeProductDetail(updated);
}

/** 17. 快捷调整指定 SKU 库存。 */
export async function adjustMallSkuStock(
  productId: string,
  skuId: string,
  data: MallSkuStockAdjustRequest,
): Promise<MallSkuVO> {
  const updated = await adminHttpClient.put<MallSkuVO, MallSkuStockAdjustRequest>(
    `${PRODUCTS_BASE}/${encodeIdSegment(productId)}/skus/${encodeIdSegment(skuId)}/stock`,
    data,
  );
  return normalizeSku(updated);
}

/** 18. 逻辑删除商品（上架中或存在在途订单/售后时服务端返回 128011）。 */
export async function deleteMallProduct(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${PRODUCTS_BASE}/${encodeIdSegment(id)}`);
}

/** 19. 分页查询后台商城订单列表（支持精确 11 位收货手机号筛选，出参手机号动态脱敏）。 */
export async function getMallOrderPage(
  params?: MallOrderAdminPageQuery,
): Promise<PageResult<MallOrderAdminPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MallOrderAdminPageItemVO>>(
    `${ORDERS_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeOrderPageItem) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 20. 查询商城订单详情（遵循 ADR-0007 返回明文收货手机号与不可变明细）。 */
export async function getMallOrderDetail(id: string): Promise<MallOrderAdminDetailVO> {
  const detail = await adminHttpClient.get<MallOrderAdminDetailVO>(
    `${ORDERS_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeOrderDetail(detail);
}

/** 21. 后台订单发货（仅 PENDING_SHIP 且无在途售后允许）。 */
export async function shipMallOrder(
  id: string,
  data: MallOrderShipRequest,
): Promise<MallOrderAdminDetailVO> {
  const updated = await adminHttpClient.post<MallOrderAdminDetailVO, MallOrderShipRequest>(
    `${ORDERS_BASE}/${encodeIdSegment(id)}/ship`,
    data,
  );
  return normalizeOrderDetail(updated);
}

/** 22. 修正已发货订单的物流信息（确认收货前允许）。 */
export async function updateMallOrderLogistics(
  id: string,
  data: MallOrderShipRequest,
): Promise<MallOrderAdminDetailVO> {
  const updated = await adminHttpClient.put<MallOrderAdminDetailVO, MallOrderShipRequest>(
    `${ORDERS_BASE}/${encodeIdSegment(id)}/logistics`,
    data,
  );
  return normalizeOrderDetail(updated);
}

/** 23. 更新订单商家内部备注。 */
export async function updateMallOrderRemark(
  id: string,
  data: MallOrderRemarkRequest,
): Promise<MallOrderAdminDetailVO> {
  const updated = await adminHttpClient.put<MallOrderAdminDetailVO, MallOrderRemarkRequest>(
    `${ORDERS_BASE}/${encodeIdSegment(id)}/remark`,
    data,
  );
  return normalizeOrderDetail(updated);
}

/** 24. 分页查询后台售后退款台账。 */
export async function getMallAfterSalePage(
  params?: MallAfterSaleAdminPageQuery,
): Promise<PageResult<MallAfterSaleAdminPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MallAfterSaleAdminPageItemVO>>(
    `${AFTER_SALES_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeAfterSalePageItem) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 25. 查询售后详情（含 2 小时 inline 预签名私有凭证与订单明文快照）。 */
export async function getMallAfterSaleDetail(id: string): Promise<MallAfterSaleAdminDetailVO> {
  const detail = await adminHttpClient.get<MallAfterSaleAdminDetailVO>(
    `${AFTER_SALES_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeAfterSaleDetail(detail);
}

/** 26. 审核售后申请（REFUND_ONLY 同意直退；RETURN_REFUND 同意待退货收货；驳回复位主单 NONE）。 */
export async function auditMallAfterSale(
  id: string,
  data: MallAfterSaleAuditRequest,
): Promise<MallAfterSaleAdminDetailVO> {
  const updated = await adminHttpClient.post<MallAfterSaleAdminDetailVO, MallAfterSaleAuditRequest>(
    `${AFTER_SALES_BASE}/${encodeIdSegment(id)}/audit`,
    data,
  );
  return normalizeAfterSaleDetail(updated);
}

/** 27. 确认收到退货并触发原路退款（退款成功后不自动回补库存）。 */
export async function confirmMallAfterSaleReceive(
  id: string,
): Promise<MallAfterSaleAdminDetailVO> {
  const updated = await adminHttpClient.post<MallAfterSaleAdminDetailVO>(
    `${AFTER_SALES_BASE}/${encodeIdSegment(id)}/confirm-receive`,
  );
  return normalizeAfterSaleDetail(updated);
}

/** 28. 手动主动同步 REFUNDING 退款状态。 */
export async function syncMallAfterSaleRefund(id: string): Promise<MallAfterSaleAdminDetailVO> {
  const updated = await adminHttpClient.post<MallAfterSaleAdminDetailVO>(
    `${AFTER_SALES_BASE}/${encodeIdSegment(id)}/sync-refund`,
  );
  return normalizeAfterSaleDetail(updated);
}
