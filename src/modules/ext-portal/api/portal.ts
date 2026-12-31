import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 企业官网与多租户 CMS 内容门户管理端 HTTP API 与强类型契约
 * （1:1 对齐服务端 /admin/ext/portal/** 全量端点，全部 64 位雪花主外键统一为 string）。
 *
 * @author Ateng
 * @since 2026-12-31
 */

// ==================== 1. 基础枚举与联合类型 ====================

/** 门户站点在线状态（1 正常在线 / 0 维护下线）。 */
export type PortalSiteStatus = 0 | 1;

/** 门户默认色模策略。 */
export type PortalColorMode = 'system' | 'light' | 'dark';

/** 门户公开图片目录白名单。 */
export type PortalMediaFolder = 'site' | 'block' | 'entry' | 'doc' | 'download';

/** 门户导航挂载位置。 */
export type PortalNavPosition = 'HEADER' | 'FOOTER';

/** 门户导航链接类型。 */
export type PortalNavLinkType = 'INTERNAL' | 'EXTERNAL' | 'GROUP';

/** 10 类受控首页结构化区块类型白名单。 */
export type PortalBlockType =
  | 'hero'
  | 'stats'
  | 'features'
  | 'products_showcase'
  | 'cases_showcase'
  | 'logo_wall'
  | 'testimonials'
  | 'news_showcase'
  | 'faq'
  | 'cta_banner';

/** 首页区块发布状态。 */
export type PortalBlockStatus = 'DRAFT' | 'PUBLISHED';

/** 门户分类归属域类型（6 类）。 */
export type PortalCategoryType = 'PRODUCT' | 'CASE' | 'NEWS' | 'NOTICE' | 'DOC' | 'DOWNLOAD';

/** 门户常规内容条目类型（不含帮助文档 DOC）。 */
export type PortalGeneralEntryType = 'PRODUCT' | 'CASE' | 'NEWS' | 'NOTICE' | 'PAGE';

/** 门户全部内容条目类型（含 DOC）。 */
export type PortalEntryType = PortalGeneralEntryType | 'DOC';

/** 门户内容条目发布生命周期状态。 */
export type PortalEntryStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'OFFLINE';

/** 门户草稿预览目标类型。 */
export type PortalPreviewTargetType = 'HOME' | 'ENTRY';

/** 门户留资线索业务类型。 */
export type PortalLeadType = 'DEMO' | 'LICENSE' | 'CUSTOM' | 'OTHER';

/** 门户留资线索跟进状态。 */
export type PortalLeadStatus = 'NEW' | 'FOLLOWING' | 'CONVERTED' | 'INVALID';

/** 门户留资跟进时间线动作类型。 */
export type PortalLeadActionType = 'CREATE' | 'STATUS_CHANGE' | 'ASSIGN' | 'FOLLOW_NOTE';

// ==================== 2. 站点配置、域名与导航树契约 ====================

/** 站点社媒链接项。 */
export interface PortalSocialLinkItem {
  label: string;
  icon?: string | null;
  url: string;
}

/** 站点多语种文案项。 */
export interface PortalSiteI18nVO {
  localeCode: string;
  siteName: string;
  siteTagline?: string | null;
  slogan?: string | null;
  seoTitleSuffix?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string | null;
  contactAddress?: string | null;
  copyrightText?: string | null;
  footerSummary?: string | null;
}

/** 门户站点管理端详情视图对象。 */
export interface PortalSiteAdminVO {
  id: string;
  tenantId: string;
  siteCode: string;
  primaryDomain?: string | null;
  status: PortalSiteStatus;
  defaultLocale: string;
  enabledLocales: string[];
  themePrimaryColor?: string | null;
  defaultColorMode: PortalColorMode | string;
  logoKey?: string | null;
  logoUrl?: string | null;
  darkLogoKey?: string | null;
  darkLogoUrl?: string | null;
  faviconKey?: string | null;
  faviconUrl?: string | null;
  icpNumber?: string | null;
  icpUrl?: string | null;
  policeNumber?: string | null;
  policeUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  socialLinks: PortalSocialLinkItem[];
  leadNotifyUserIds: string[];
  leadMessageTemplateCode?: string | null;
  leadMessageReceivers: string[];
  siteVersion: number;
  translations: PortalSiteI18nVO[];
  updateTime?: string | null;
}

/** 门户站点配置更新请求体。 */
export interface PortalSiteUpdateRequest {
  siteCode?: string;
  status?: PortalSiteStatus;
  defaultLocale?: string;
  enabledLocales?: string[];
  themePrimaryColor?: string | null;
  defaultColorMode?: PortalColorMode | string;
  logoKey?: string | null;
  darkLogoKey?: string | null;
  faviconKey?: string | null;
  icpNumber?: string | null;
  icpUrl?: string | null;
  policeNumber?: string | null;
  policeUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  socialLinks?: PortalSocialLinkItem[];
  leadNotifyUserIds?: string[];
  leadMessageTemplateCode?: string | null;
  leadMessageReceivers?: string[];
  translations?: PortalSiteI18nVO[];
}

/** 站点独立域名视图对象。 */
export interface PortalDomainVO {
  id: string;
  siteId: string;
  domain: string;
  primary: boolean;
  status: 0 | 1;
  remark?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 绑定站点独立域名请求体。 */
export interface PortalDomainCreateRequest {
  domain: string;
  primary?: boolean;
  remark?: string | null;
}

/** 页头/页脚两级导航树节点视图对象。 */
export interface PortalNavVO {
  id: string;
  parentId: string;
  position: PortalNavPosition | string;
  title?: string | null;
  titleI18n: Record<string, string>;
  linkType: PortalNavLinkType | string;
  linkUrl?: string | null;
  openNewTab: boolean;
  sort: number;
  visible: boolean;
  children: PortalNavVO[];
}

/** 新增/编辑导航节点请求体。 */
export interface PortalNavSaveRequest {
  position: PortalNavPosition;
  parentId?: string;
  titleI18n: Record<string, string>;
  linkType: PortalNavLinkType;
  linkUrl?: string | null;
  openNewTab?: boolean;
  sort?: number;
  visible?: boolean;
}

/** 批量排序通用项。 */
export interface PortalSortItem {
  id: string;
  sort: number;
}

// ==================== 3. 媒体与原始流上传契约 ====================

/** 门户公开图片上传成功响应视图。 */
export interface PortalMediaUploadVO {
  objectKey: string;
  previewUrl: string;
  fileSize: number;
  mimeType: string;
}

/** 门户公开资料原始二进制流上传成功响应视图。 */
export interface PortalDownloadUploadVO {
  objectKey: string;
  fileName: string;
  fileExt: string;
  fileSize: number;
  previewUrl: string;
}

// ==================== 4. 首页受控区块与草稿预览契约 ====================

/** 区块多语种译文对象。 */
export interface PortalBlockI18nVO {
  localeCode: string;
  title?: string | null;
  subtitle?: string | null;
  content: Record<string, unknown>;
}

/** 首页结构化区块管理端视图对象。 */
export interface PortalBlockAdminVO {
  id: string;
  siteId: string;
  pageKey: string;
  blockType: PortalBlockType | string;
  blockCode: string;
  status: PortalBlockStatus | string;
  enabled: 0 | 1;
  sort: number;
  config: Record<string, unknown>;
  translations: PortalBlockI18nVO[];
  createTime?: string | null;
  updateTime?: string | null;
}

/** 首页区块保存请求体。 */
export interface PortalBlockSaveRequest {
  pageKey?: string;
  blockType: PortalBlockType;
  blockCode: string;
  enabled?: 0 | 1;
  sort?: number;
  config?: Record<string, unknown>;
  translations: PortalBlockI18nVO[];
}

/** 签发草稿预览令牌请求体。 */
export interface PortalPreviewTokenCreateRequest {
  targetType: PortalPreviewTargetType;
  targetId?: string | null;
  locale?: string | null;
}

/** 草稿预览令牌响应视图。 */
export interface PortalPreviewTokenVO {
  previewToken: string;
  targetType: PortalPreviewTargetType | string;
  targetId?: string | null;
  expireAt?: string | null;
  suggestedPath: string;
}

// ==================== 5. 分类、统一内容与帮助文档契约 ====================

/** 门户分类/帮助文档目录视图对象。 */
export interface PortalCategoryVO {
  id: string;
  entryType: PortalCategoryType | string;
  parentId: string;
  code: string;
  name?: string | null;
  nameI18n: Record<string, string>;
  descI18n: Record<string, string>;
  sort: number;
  status: 0 | 1;
  children: PortalCategoryVO[];
  updateTime?: string | null;
}

/** 分类保存请求体。 */
export interface PortalCategorySaveRequest {
  entryType: PortalCategoryType;
  parentId?: string;
  code: string;
  nameI18n: Record<string, string>;
  descI18n?: Record<string, string>;
  sort?: number;
  status?: 0 | 1;
}

/** 内容条目多语种译文对象。 */
export interface PortalEntryI18nVO {
  localeCode: string;
  title: string;
  summary?: string | null;
  contentMd?: string | null;
  extraI18n?: Record<string, unknown> | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string | null;
}

/** 门户统一内容管理端视图对象。 */
export interface PortalEntryAdminVO {
  id: string;
  entryType: PortalEntryType | string;
  categoryId?: string | null;
  categoryName?: string | null;
  slug: string;
  coverKey?: string | null;
  coverUrl?: string | null;
  status: PortalEntryStatus | string;
  publishTime?: string | null;
  isPinned: 0 | 1;
  isFeatured: 0 | 1;
  sort: number;
  viewCount: number;
  defaultTitle?: string | null;
  availableLocales: string[];
  extra?: Record<string, unknown> | null;
  translations: PortalEntryI18nVO[];
  createTime?: string | null;
  updateTime?: string | null;
}

/** 内容列表分页查询参数。 */
export interface PortalEntryPageQuery extends PageQuery {
  entryType?: PortalGeneralEntryType | string;
  categoryId?: string;
  status?: PortalEntryStatus | string;
  featured?: 0 | 1;
  pinned?: 0 | 1;
  keyword?: string;
}

/** 新增/更新内容或帮助文档请求体。 */
export interface PortalEntrySaveRequest {
  entryType?: PortalEntryType;
  categoryId?: string | null;
  slug: string;
  coverKey?: string | null;
  isPinned?: 0 | 1;
  isFeatured?: 0 | 1;
  sort?: number;
  extra?: Record<string, unknown> | null;
  translations: PortalEntryI18nVO[];
}

/** 帮助文档树中单篇文档摘要节点。 */
export interface PortalDocTreeDocItem {
  id: string;
  categoryId?: string | null;
  slug: string;
  title: string;
  status: PortalEntryStatus | string;
  sort: number;
  availableLocales: string[];
}

/** 帮助文档多级目录树节点视图对象。 */
export interface PortalDocTreeNodeVO {
  categoryId: string;
  parentId: string;
  code: string;
  name: string;
  nameI18n: Record<string, string>;
  sort: number;
  status: 0 | 1;
  children: PortalDocTreeNodeVO[];
  docs: PortalDocTreeDocItem[];
}

// ==================== 6. 公开资料下载台账契约 ====================

/** 门户公开资料管理端视图对象。 */
export interface PortalDownloadAdminVO {
  id: string;
  categoryId?: string | null;
  categoryName?: string | null;
  defaultTitle?: string | null;
  titleI18n: Record<string, string>;
  summaryI18n: Record<string, string>;
  coverKey?: string | null;
  coverUrl?: string | null;
  fileKey: string;
  fileName: string;
  fileExt: string;
  fileSize: number;
  versionLabel?: string | null;
  status: 0 | 1;
  sort: number;
  downloadCount: number;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 公开资料分页查询参数。 */
export interface PortalDownloadPageQuery extends PageQuery {
  categoryId?: string;
  status?: 0 | 1;
  keyword?: string;
}

/** 公开资料保存请求体。 */
export interface PortalDownloadSaveRequest {
  categoryId?: string | null;
  titleI18n: Record<string, string>;
  summaryI18n?: Record<string, string>;
  coverKey?: string | null;
  fileKey: string;
  fileName: string;
  fileExt: string;
  fileSize: number;
  versionLabel?: string | null;
  status?: 0 | 1;
  sort?: number;
}

// ==================== 7. 商机留资线索与在职选人契约 ====================

/** 商机留资列表行视图对象（phone/email 经服务端 @FieldSensitive 脱敏）。 */
export interface PortalLeadPageItemVO {
  id: string;
  leadType: PortalLeadType | string;
  productEntryId?: string | null;
  productSlug?: string | null;
  contactName: string;
  companyName?: string | null;
  phone?: string | null;
  email?: string | null;
  sourcePage?: string | null;
  sourceLocale?: string | null;
  status: PortalLeadStatus | string;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  lastFollowTime?: string | null;
  createTime?: string | null;
}

/** 商机留资只追加跟进时间线节点。 */
export interface PortalLeadLogVO {
  id: string;
  actionType: PortalLeadActionType | string;
  fromStatus?: string | null;
  toStatus?: string | null;
  operatorUserId?: string | null;
  operatorName?: string | null;
  content?: string | null;
  createTime?: string | null;
}

/** 商机留资详情视图对象（按 ADR-0007 返回明文手机/邮箱与完整时间线）。 */
export interface PortalLeadDetailVO {
  id: string;
  leadType: PortalLeadType | string;
  productEntryId?: string | null;
  productSlug?: string | null;
  contactName: string;
  companyName?: string | null;
  phone?: string | null;
  email?: string | null;
  requirement?: string | null;
  sourcePage?: string | null;
  sourceLocale?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  clientIp?: string | null;
  status: PortalLeadStatus | string;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  lastFollowTime?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
  logs: PortalLeadLogVO[];
}

/** 商机留资分页与导出查询参数。 */
export interface PortalLeadPageQuery extends PageQuery {
  status?: PortalLeadStatus | string;
  leadType?: PortalLeadType | string;
  assigneeUserId?: string;
  keyword?: string;
  phone?: string;
  email?: string;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/** 跟进流转与指派在职跟进人请求体。 */
export interface PortalLeadFollowRequest {
  status?: PortalLeadStatus | null;
  assigneeUserId?: string | null;
  content?: string | null;
}

/** 本租户在职正常员工精简选项。 */
export interface PortalRecipientOptionVO {
  userId: string;
  username: string;
  nickname?: string | null;
  deptId?: string | null;
  deptName?: string | null;
}

// ==================== 8. 内部归一化与防截断辅助 ====================

const ADMIN_PORTAL_BASE = '/admin/ext/portal';
const MEDIA_UPLOAD_TIMEOUT_MS = 60_000;
const DOWNLOAD_STREAM_TIMEOUT_MS = 120_000;

function toStringId(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function toOptionalStringId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return String(value);
}

function encodeSegment(id: string): string {
  return encodeURIComponent(id.trim());
}

function toBinaryFlag(value: unknown, fallback: 0 | 1 = 0): 0 | 1 {
  if (value === true || Number(value) === 1) {
    return 1;
  }
  if (value === false || Number(value) === 0) {
    return 0;
  }
  return fallback;
}

function normalizeStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v !== null && v !== undefined) {
      result[k] = String(v);
    }
  }
  return result;
}

function normalizePlainRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return { ...(raw as Record<string, unknown>) };
}

function normalizeSiteAdmin(raw: PortalSiteAdminVO): PortalSiteAdminVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    tenantId: toStringId(raw.tenantId),
    siteCode: raw.siteCode ?? '',
    primaryDomain: raw.primaryDomain ?? null,
    status: toBinaryFlag(raw.status, 1),
    defaultLocale: raw.defaultLocale || 'zh-CN',
    enabledLocales:
      Array.isArray(raw.enabledLocales) && raw.enabledLocales.length > 0
        ? raw.enabledLocales.map(String)
        : ['zh-CN'],
    themePrimaryColor: raw.themePrimaryColor ?? null,
    defaultColorMode: raw.defaultColorMode || 'system',
    logoKey: raw.logoKey ?? null,
    logoUrl: raw.logoUrl ?? null,
    darkLogoKey: raw.darkLogoKey ?? null,
    darkLogoUrl: raw.darkLogoUrl ?? null,
    faviconKey: raw.faviconKey ?? null,
    faviconUrl: raw.faviconUrl ?? null,
    icpNumber: raw.icpNumber ?? null,
    icpUrl: raw.icpUrl ?? null,
    policeNumber: raw.policeNumber ?? null,
    policeUrl: raw.policeUrl ?? null,
    contactEmail: raw.contactEmail ?? null,
    contactPhone: raw.contactPhone ?? null,
    socialLinks: Array.isArray(raw.socialLinks)
      ? raw.socialLinks.map(item => ({
          label: String(item.label ?? ''),
          icon: item.icon ? String(item.icon) : null,
          url: String(item.url ?? ''),
        }))
      : [],
    leadNotifyUserIds: Array.isArray(raw.leadNotifyUserIds)
      ? raw.leadNotifyUserIds.map(toStringId).filter(Boolean)
      : [],
    leadMessageTemplateCode: raw.leadMessageTemplateCode ?? null,
    leadMessageReceivers: Array.isArray(raw.leadMessageReceivers)
      ? raw.leadMessageReceivers.map(String).filter(Boolean)
      : [],
    siteVersion: Number(raw.siteVersion ?? 1),
    translations: Array.isArray(raw.translations) ? raw.translations : [],
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeDomain(raw: PortalDomainVO): PortalDomainVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    siteId: toStringId(raw.siteId),
    domain: raw.domain ?? '',
    primary: Boolean(raw.primary),
    status: toBinaryFlag(raw.status, 1),
    remark: raw.remark ?? null,
    createTime: raw.createTime ?? null,
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeNav(raw: PortalNavVO): PortalNavVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    parentId: toStringId(raw.parentId) || '0',
    position: raw.position || 'HEADER',
    title: raw.title ?? null,
    titleI18n: normalizeStringRecord(raw.titleI18n),
    linkType: raw.linkType || 'INTERNAL',
    linkUrl: raw.linkUrl ?? null,
    openNewTab: Boolean(raw.openNewTab),
    sort: Number(raw.sort ?? 0),
    visible: raw.visible !== false,
    children: Array.isArray(raw.children) ? raw.children.map(normalizeNav) : [],
  };
}

function normalizeBlock(raw: PortalBlockAdminVO): PortalBlockAdminVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    siteId: toStringId(raw.siteId),
    pageKey: raw.pageKey || 'HOME',
    blockType: raw.blockType || 'hero',
    blockCode: raw.blockCode || '',
    status: raw.status || 'DRAFT',
    enabled: toBinaryFlag(raw.enabled, 1),
    sort: Number(raw.sort ?? 0),
    config: normalizePlainRecord(raw.config),
    translations: Array.isArray(raw.translations)
      ? raw.translations.map(tr => ({
          localeCode: tr.localeCode || 'zh-CN',
          title: tr.title ?? null,
          subtitle: tr.subtitle ?? null,
          content: normalizePlainRecord(tr.content),
        }))
      : [],
    createTime: raw.createTime ?? null,
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeCategory(raw: PortalCategoryVO): PortalCategoryVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    entryType: raw.entryType || 'PRODUCT',
    parentId: toStringId(raw.parentId) || '0',
    code: raw.code ?? '',
    name: raw.name ?? null,
    nameI18n: normalizeStringRecord(raw.nameI18n),
    descI18n: normalizeStringRecord(raw.descI18n),
    sort: Number(raw.sort ?? 0),
    status: toBinaryFlag(raw.status, 1),
    children: Array.isArray(raw.children) ? raw.children.map(normalizeCategory) : [],
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeEntry(raw: PortalEntryAdminVO): PortalEntryAdminVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    entryType: raw.entryType || 'PRODUCT',
    categoryId: toOptionalStringId(raw.categoryId),
    categoryName: raw.categoryName ?? null,
    slug: raw.slug ?? '',
    coverKey: raw.coverKey ?? null,
    coverUrl: raw.coverUrl ?? null,
    status: raw.status || 'DRAFT',
    publishTime: raw.publishTime ?? null,
    isPinned: toBinaryFlag(raw.isPinned, 0),
    isFeatured: toBinaryFlag(raw.isFeatured, 0),
    sort: Number(raw.sort ?? 0),
    viewCount: Number(raw.viewCount ?? 0),
    defaultTitle: raw.defaultTitle ?? null,
    availableLocales: Array.isArray(raw.availableLocales) ? raw.availableLocales.map(String) : [],
    extra: raw.extra ? normalizePlainRecord(raw.extra) : {},
    translations: Array.isArray(raw.translations)
      ? raw.translations.map(tr => ({
          localeCode: tr.localeCode || 'zh-CN',
          title: tr.title ?? '',
          summary: tr.summary ?? null,
          contentMd: tr.contentMd ?? '',
          extraI18n: tr.extraI18n ? normalizePlainRecord(tr.extraI18n) : {},
          seoTitle: tr.seoTitle ?? null,
          seoDescription: tr.seoDescription ?? null,
          seoKeywords: tr.seoKeywords ?? null,
        }))
      : [],
    createTime: raw.createTime ?? null,
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeDocTreeNode(raw: PortalDocTreeNodeVO): PortalDocTreeNodeVO {
  return {
    ...raw,
    categoryId: toStringId(raw.categoryId),
    parentId: toStringId(raw.parentId) || '0',
    code: raw.code ?? '',
    name: raw.name ?? '',
    nameI18n: normalizeStringRecord(raw.nameI18n),
    sort: Number(raw.sort ?? 0),
    status: toBinaryFlag(raw.status, 1),
    children: Array.isArray(raw.children) ? raw.children.map(normalizeDocTreeNode) : [],
    docs: Array.isArray(raw.docs)
      ? raw.docs.map(doc => ({
          ...doc,
          id: toStringId(doc.id),
          categoryId: toOptionalStringId(doc.categoryId),
          slug: doc.slug ?? '',
          title: doc.title ?? '',
          status: doc.status || 'DRAFT',
          sort: Number(doc.sort ?? 0),
          availableLocales: Array.isArray(doc.availableLocales)
            ? doc.availableLocales.map(String)
            : [],
        }))
      : [],
  };
}

function normalizeDownload(raw: PortalDownloadAdminVO): PortalDownloadAdminVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    categoryId: toOptionalStringId(raw.categoryId),
    categoryName: raw.categoryName ?? null,
    defaultTitle: raw.defaultTitle ?? null,
    titleI18n: normalizeStringRecord(raw.titleI18n),
    summaryI18n: normalizeStringRecord(raw.summaryI18n),
    coverKey: raw.coverKey ?? null,
    coverUrl: raw.coverUrl ?? null,
    fileKey: raw.fileKey ?? '',
    fileName: raw.fileName ?? '',
    fileExt: raw.fileExt ?? '',
    fileSize: Number(raw.fileSize ?? 0),
    versionLabel: raw.versionLabel ?? null,
    status: toBinaryFlag(raw.status, 1),
    sort: Number(raw.sort ?? 0),
    downloadCount: Number(raw.downloadCount ?? 0),
    createTime: raw.createTime ?? null,
    updateTime: raw.updateTime ?? null,
  };
}

function normalizeLeadPageItem(raw: PortalLeadPageItemVO): PortalLeadPageItemVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    leadType: raw.leadType || 'DEMO',
    productEntryId: toOptionalStringId(raw.productEntryId),
    productSlug: raw.productSlug ?? null,
    contactName: raw.contactName ?? '',
    companyName: raw.companyName ?? null,
    phone: raw.phone ?? null,
    email: raw.email ?? null,
    sourcePage: raw.sourcePage ?? null,
    sourceLocale: raw.sourceLocale ?? null,
    status: raw.status || 'NEW',
    assigneeUserId: toOptionalStringId(raw.assigneeUserId),
    assigneeName: raw.assigneeName ?? null,
    lastFollowTime: raw.lastFollowTime ?? null,
    createTime: raw.createTime ?? null,
  };
}

function normalizeLeadDetail(raw: PortalLeadDetailVO): PortalLeadDetailVO {
  return {
    ...raw,
    id: toStringId(raw.id),
    leadType: raw.leadType || 'DEMO',
    productEntryId: toOptionalStringId(raw.productEntryId),
    productSlug: raw.productSlug ?? null,
    contactName: raw.contactName ?? '',
    companyName: raw.companyName ?? null,
    phone: raw.phone ?? null,
    email: raw.email ?? null,
    requirement: raw.requirement ?? null,
    sourcePage: raw.sourcePage ?? null,
    sourceLocale: raw.sourceLocale ?? null,
    utmSource: raw.utmSource ?? null,
    utmMedium: raw.utmMedium ?? null,
    utmCampaign: raw.utmCampaign ?? null,
    clientIp: raw.clientIp ?? null,
    status: raw.status || 'NEW',
    assigneeUserId: toOptionalStringId(raw.assigneeUserId),
    assigneeName: raw.assigneeName ?? null,
    lastFollowTime: raw.lastFollowTime ?? null,
    createTime: raw.createTime ?? null,
    updateTime: raw.updateTime ?? null,
    logs: Array.isArray(raw.logs)
      ? raw.logs.map(log => ({
          ...log,
          id: toStringId(log.id),
          actionType: log.actionType || 'FOLLOW_NOTE',
          fromStatus: log.fromStatus ?? null,
          toStatus: log.toStatus ?? null,
          operatorUserId: toOptionalStringId(log.operatorUserId),
          operatorName: log.operatorName ?? null,
          content: log.content ?? null,
          createTime: log.createTime ?? null,
        }))
      : [],
  };
}

function normalizeRecipient(raw: PortalRecipientOptionVO): PortalRecipientOptionVO {
  return {
    userId: toStringId(raw.userId),
    username: raw.username ?? '',
    nickname: raw.nickname ?? null,
    deptId: toOptionalStringId(raw.deptId),
    deptName: raw.deptName ?? null,
  };
}

// ==================== 9. 站点、域名与导航接口 ====================

/** 获取当前租户站点配置（首次自动幂等懒初始化）。 */
export async function getPortalSite(): Promise<PortalSiteAdminVO> {
  const site = await adminHttpClient.get<PortalSiteAdminVO>(`${ADMIN_PORTAL_BASE}/site`);
  return normalizeSiteAdmin(site);
}

/** 更新当前租户站点配置。 */
export async function updatePortalSite(data: PortalSiteUpdateRequest): Promise<PortalSiteAdminVO> {
  const updated = await adminHttpClient.put<PortalSiteAdminVO, PortalSiteUpdateRequest>(
    `${ADMIN_PORTAL_BASE}/site`,
    data,
  );
  return normalizeSiteAdmin(updated);
}

/** 查询当前站点已绑定的独立域名列表。 */
export async function listPortalDomains(): Promise<PortalDomainVO[]> {
  const list = await adminHttpClient.get<PortalDomainVO[]>(`${ADMIN_PORTAL_BASE}/domains`);
  return Array.isArray(list) ? list.map(normalizeDomain) : [];
}

/** 绑定新的独立域名。 */
export async function bindPortalDomain(data: PortalDomainCreateRequest): Promise<PortalDomainVO> {
  const created = await adminHttpClient.post<PortalDomainVO, PortalDomainCreateRequest>(
    `${ADMIN_PORTAL_BASE}/domains`,
    data,
  );
  return normalizeDomain(created);
}

/** 原子切换指定域名为权威主域名。 */
export async function setPortalPrimaryDomain(id: string): Promise<PortalDomainVO> {
  const updated = await adminHttpClient.put<PortalDomainVO>(
    `${ADMIN_PORTAL_BASE}/domains/${encodeSegment(id)}/primary`,
  );
  return normalizeDomain(updated);
}

/** 切换独立域名启用/禁用状态。 */
export async function updatePortalDomainStatus(id: string, status: 0 | 1): Promise<PortalDomainVO> {
  const updated = await adminHttpClient.put<PortalDomainVO, { status: 0 | 1 }>(
    `${ADMIN_PORTAL_BASE}/domains/${encodeSegment(id)}/status`,
    { status },
  );
  return normalizeDomain(updated);
}

/** 解绑删除独立域名（站点存在其他已绑域名时禁止直删主域名）。 */
export async function deletePortalDomain(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/domains/${encodeSegment(id)}`);
}

/** 查询页头或页脚两级导航树。 */
export async function listPortalNavs(position?: PortalNavPosition): Promise<PortalNavVO[]> {
  const list = await adminHttpClient.get<PortalNavVO[]>(`${ADMIN_PORTAL_BASE}/navs`, {
    params: position ? { position } : undefined,
  });
  return Array.isArray(list) ? list.map(normalizeNav) : [];
}

/** 新增导航节点。 */
export async function createPortalNav(data: PortalNavSaveRequest): Promise<PortalNavVO> {
  const created = await adminHttpClient.post<PortalNavVO, PortalNavSaveRequest>(
    `${ADMIN_PORTAL_BASE}/navs`,
    data,
  );
  return normalizeNav(created);
}

/** 更新导航节点。 */
export async function updatePortalNav(
  id: string,
  data: PortalNavSaveRequest,
): Promise<PortalNavVO> {
  const updated = await adminHttpClient.put<PortalNavVO, PortalNavSaveRequest>(
    `${ADMIN_PORTAL_BASE}/navs/${encodeSegment(id)}`,
    data,
  );
  return normalizeNav(updated);
}

/** 批量调整导航排序。 */
export async function reorderPortalNavs(items: PortalSortItem[]): Promise<void> {
  await adminHttpClient.put<void, { items: PortalSortItem[] }>(`${ADMIN_PORTAL_BASE}/navs/reorder`, {
    items,
  });
}

/** 删除导航节点。 */
export async function deletePortalNav(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/navs/${encodeSegment(id)}`);
}

// ==================== 10. 媒体与 50MB 原始流直传接口 ====================

/** 上传门户公开栅格图片（<= 5MB，永久禁裸 SVG）。 */
export async function uploadPortalMedia(
  file: File,
  folder: PortalMediaFolder = 'entry',
): Promise<PortalMediaUploadVO> {
  const formData = new FormData();
  formData.append('file', file);
  return adminHttpClient.post<PortalMediaUploadVO, FormData>(
    `${ADMIN_PORTAL_BASE}/media/upload`,
    formData,
    {
      params: { folder },
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: MEDIA_UPLOAD_TIMEOUT_MS,
    },
  );
}

/** 50MB 公开资料原始二进制流直传（PUT application/octet-stream，规避 5MB Multipart 限制）。 */
export async function uploadPortalDownloadStream(
  file: File,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (percent: number, loaded: number, total: number) => void;
  },
): Promise<PortalDownloadUploadVO> {
  return adminHttpClient.put<PortalDownloadUploadVO, File>(
    `${ADMIN_PORTAL_BASE}/downloads/upload`,
    file,
    {
      params: { fileName: file.name },
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: DOWNLOAD_STREAM_TIMEOUT_MS,
      signal: options?.signal,
      onUploadProgress: options?.onUploadProgress
        ? event => {
            const total = event.total ?? file.size;
            const percent = total > 0 ? Math.min(100, Math.round((event.loaded / total) * 100)) : 0;
            options.onUploadProgress?.(percent, event.loaded, total);
          }
        : undefined,
    },
  );
}

// ==================== 11. 首页结构化区块与预览令牌接口 ====================

/** 查询首页区块列表。 */
export async function listPortalBlocks(params?: {
  pageKey?: string;
  status?: PortalBlockStatus | string;
  blockType?: PortalBlockType | string;
}): Promise<PortalBlockAdminVO[]> {
  const list = await adminHttpClient.get<PortalBlockAdminVO[]>(`${ADMIN_PORTAL_BASE}/blocks`, {
    params,
  });
  return Array.isArray(list) ? list.map(normalizeBlock) : [];
}

/** 查询单条首页区块完整详情。 */
export async function getPortalBlockDetail(id: string): Promise<PortalBlockAdminVO> {
  const detail = await adminHttpClient.get<PortalBlockAdminVO>(
    `${ADMIN_PORTAL_BASE}/blocks/${encodeSegment(id)}`,
  );
  return normalizeBlock(detail);
}

/** 新增首页受控结构化区块。 */
export async function createPortalBlock(
  data: PortalBlockSaveRequest,
): Promise<PortalBlockAdminVO> {
  const created = await adminHttpClient.post<PortalBlockAdminVO, PortalBlockSaveRequest>(
    `${ADMIN_PORTAL_BASE}/blocks`,
    data,
  );
  return normalizeBlock(created);
}

/** 更新首页受控结构化区块。 */
export async function updatePortalBlock(
  id: string,
  data: PortalBlockSaveRequest,
): Promise<PortalBlockAdminVO> {
  const updated = await adminHttpClient.put<PortalBlockAdminVO, PortalBlockSaveRequest>(
    `${ADMIN_PORTAL_BASE}/blocks/${encodeSegment(id)}`,
    data,
  );
  return normalizeBlock(updated);
}

/** 发布或撤回首页区块（默认 PUBLISHED）。 */
export async function publishPortalBlock(
  id: string,
  status: PortalBlockStatus = 'PUBLISHED',
): Promise<PortalBlockAdminVO> {
  const updated = await adminHttpClient.put<PortalBlockAdminVO, { status: PortalBlockStatus }>(
    `${ADMIN_PORTAL_BASE}/blocks/${encodeSegment(id)}/publish`,
    { status },
  );
  return normalizeBlock(updated);
}

/** 切换首页区块显隐状态。 */
export async function updatePortalBlockEnabled(
  id: string,
  enabled: 0 | 1,
): Promise<PortalBlockAdminVO> {
  const updated = await adminHttpClient.put<PortalBlockAdminVO, { enabled: 0 | 1 }>(
    `${ADMIN_PORTAL_BASE}/blocks/${encodeSegment(id)}/enabled`,
    { enabled },
  );
  return normalizeBlock(updated);
}

/** 批量调整首页区块排序。 */
export async function reorderPortalBlocks(items: PortalSortItem[]): Promise<void> {
  await adminHttpClient.put<void, { items: PortalSortItem[] }>(
    `${ADMIN_PORTAL_BASE}/blocks/reorder`,
    { items },
  );
}

/** 物理删除首页区块。 */
export async function deletePortalBlock(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/blocks/${encodeSegment(id)}`);
}

/** 签发 10 分钟可重复刷新只读草稿预览令牌（ptk_）。 */
export async function createPortalPreviewToken(
  data: PortalPreviewTokenCreateRequest,
): Promise<PortalPreviewTokenVO> {
  const vo = await adminHttpClient.post<PortalPreviewTokenVO, PortalPreviewTokenCreateRequest>(
    `${ADMIN_PORTAL_BASE}/preview-token`,
    data,
  );
  return {
    previewToken: vo.previewToken ?? '',
    targetType: vo.targetType || data.targetType,
    targetId: toOptionalStringId(vo.targetId),
    expireAt: vo.expireAt ?? null,
    suggestedPath: vo.suggestedPath ?? '',
  };
}

// ==================== 12. 分类、统一内容与帮助文档接口 ====================

/** 查询分类列表或递归目录树。 */
export async function listPortalCategories(
  entryType?: PortalCategoryType,
  tree = true,
): Promise<PortalCategoryVO[]> {
  const list = await adminHttpClient.get<PortalCategoryVO[]>(`${ADMIN_PORTAL_BASE}/categories`, {
    params: { entryType, tree },
  });
  return Array.isArray(list) ? list.map(normalizeCategory) : [];
}

/** 新增分类或帮助文档目录节点。 */
export async function createPortalCategory(
  data: PortalCategorySaveRequest,
): Promise<PortalCategoryVO> {
  const created = await adminHttpClient.post<PortalCategoryVO, PortalCategorySaveRequest>(
    `${ADMIN_PORTAL_BASE}/categories`,
    data,
  );
  return normalizeCategory(created);
}

/** 更新分类或帮助文档目录节点。 */
export async function updatePortalCategory(
  id: string,
  data: PortalCategorySaveRequest,
): Promise<PortalCategoryVO> {
  const updated = await adminHttpClient.put<PortalCategoryVO, PortalCategorySaveRequest>(
    `${ADMIN_PORTAL_BASE}/categories/${encodeSegment(id)}`,
    data,
  );
  return normalizeCategory(updated);
}

/** 删除分类（在用时返回 131008 拦截）。 */
export async function deletePortalCategory(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/categories/${encodeSegment(id)}`);
}

/** 分页查询统一门户内容列表（不含 DOC）。 */
export async function getPortalEntryPage(
  params?: PortalEntryPageQuery,
): Promise<PageResult<PortalEntryAdminVO>> {
  const page = await adminHttpClient.get<PageResult<PortalEntryAdminVO>>(
    `${ADMIN_PORTAL_BASE}/entries/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeEntry) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询单条内容完整详情。 */
export async function getPortalEntryDetail(id: string): Promise<PortalEntryAdminVO> {
  const detail = await adminHttpClient.get<PortalEntryAdminVO>(
    `${ADMIN_PORTAL_BASE}/entries/${encodeSegment(id)}`,
  );
  return normalizeEntry(detail);
}

/** 新增内容条目。 */
export async function createPortalEntry(
  data: PortalEntrySaveRequest,
): Promise<PortalEntryAdminVO> {
  const created = await adminHttpClient.post<PortalEntryAdminVO, PortalEntrySaveRequest>(
    `${ADMIN_PORTAL_BASE}/entries`,
    data,
  );
  return normalizeEntry(created);
}

/** 更新内容条目。 */
export async function updatePortalEntry(
  id: string,
  data: PortalEntrySaveRequest,
): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO, PortalEntrySaveRequest>(
    `${ADMIN_PORTAL_BASE}/entries/${encodeSegment(id)}`,
    data,
  );
  return normalizeEntry(updated);
}

/** 立即发布或定时发布内容条目。 */
export async function publishPortalEntry(
  id: string,
  publishTime?: string | null,
): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO, { publishTime?: string | null }>(
    `${ADMIN_PORTAL_BASE}/entries/${encodeSegment(id)}/publish`,
    publishTime ? { publishTime } : {},
  );
  return normalizeEntry(updated);
}

/** 下线内容条目。 */
export async function offlinePortalEntry(id: string): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO>(
    `${ADMIN_PORTAL_BASE}/entries/${encodeSegment(id)}/offline`,
  );
  return normalizeEntry(updated);
}

/** 批量删除内容条目。 */
export async function deletePortalEntries(ids: string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/entries/${pathIds}`);
}

/** 查询多级帮助文档目录树与各目录下文档列表（独立 ext:portal:doc:list 权限）。 */
export async function getPortalDocTree(): Promise<PortalDocTreeNodeVO[]> {
  const list = await adminHttpClient.get<PortalDocTreeNodeVO[]>(`${ADMIN_PORTAL_BASE}/docs/tree`);
  return Array.isArray(list) ? list.map(normalizeDocTreeNode) : [];
}

/** 查询单篇帮助文档详情。 */
export async function getPortalDocDetail(id: string): Promise<PortalEntryAdminVO> {
  const detail = await adminHttpClient.get<PortalEntryAdminVO>(
    `${ADMIN_PORTAL_BASE}/docs/${encodeSegment(id)}`,
  );
  return normalizeEntry(detail);
}

/** 新增帮助文档。 */
export async function createPortalDoc(data: PortalEntrySaveRequest): Promise<PortalEntryAdminVO> {
  const created = await adminHttpClient.post<PortalEntryAdminVO, PortalEntrySaveRequest>(
    `${ADMIN_PORTAL_BASE}/docs`,
    { ...data, entryType: 'DOC' },
  );
  return normalizeEntry(created);
}

/** 更新帮助文档。 */
export async function updatePortalDoc(
  id: string,
  data: PortalEntrySaveRequest,
): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO, PortalEntrySaveRequest>(
    `${ADMIN_PORTAL_BASE}/docs/${encodeSegment(id)}`,
    { ...data, entryType: 'DOC' },
  );
  return normalizeEntry(updated);
}

/** 立即发布或定时发布帮助文档。 */
export async function publishPortalDoc(
  id: string,
  publishTime?: string | null,
): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO, { publishTime?: string | null }>(
    `${ADMIN_PORTAL_BASE}/docs/${encodeSegment(id)}/publish`,
    publishTime ? { publishTime } : {},
  );
  return normalizeEntry(updated);
}

/** 下线帮助文档。 */
export async function offlinePortalDoc(id: string): Promise<PortalEntryAdminVO> {
  const updated = await adminHttpClient.put<PortalEntryAdminVO>(
    `${ADMIN_PORTAL_BASE}/docs/${encodeSegment(id)}/offline`,
  );
  return normalizeEntry(updated);
}

/** 删除帮助文档。 */
export async function deletePortalDoc(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/docs/${encodeSegment(id)}`);
}

// ==================== 13. 公开资料下载台账接口 ====================

/** 分页查询门户公开资料台账。 */
export async function getPortalDownloadPage(
  params?: PortalDownloadPageQuery,
): Promise<PageResult<PortalDownloadAdminVO>> {
  const page = await adminHttpClient.get<PageResult<PortalDownloadAdminVO>>(
    `${ADMIN_PORTAL_BASE}/downloads/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeDownload) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询单条公开资料台账详情。 */
export async function getPortalDownloadDetail(id: string): Promise<PortalDownloadAdminVO> {
  const detail = await adminHttpClient.get<PortalDownloadAdminVO>(
    `${ADMIN_PORTAL_BASE}/downloads/${encodeSegment(id)}`,
  );
  return normalizeDownload(detail);
}

/** 新增公开资料台账。 */
export async function createPortalDownload(
  data: PortalDownloadSaveRequest,
): Promise<PortalDownloadAdminVO> {
  const created = await adminHttpClient.post<PortalDownloadAdminVO, PortalDownloadSaveRequest>(
    `${ADMIN_PORTAL_BASE}/downloads`,
    data,
  );
  return normalizeDownload(created);
}

/** 更新公开资料台账。 */
export async function updatePortalDownload(
  id: string,
  data: PortalDownloadSaveRequest,
): Promise<PortalDownloadAdminVO> {
  const updated = await adminHttpClient.put<PortalDownloadAdminVO, PortalDownloadSaveRequest>(
    `${ADMIN_PORTAL_BASE}/downloads/${encodeSegment(id)}`,
    data,
  );
  return normalizeDownload(updated);
}

/** 切换公开资料上下线状态。 */
export async function updatePortalDownloadStatus(
  id: string,
  status: 0 | 1,
): Promise<PortalDownloadAdminVO> {
  const updated = await adminHttpClient.put<PortalDownloadAdminVO, { status: 0 | 1 }>(
    `${ADMIN_PORTAL_BASE}/downloads/${encodeSegment(id)}/status`,
    { status },
  );
  return normalizeDownload(updated);
}

/** 批量删除公开资料台账。 */
export async function deletePortalDownloads(ids: string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/downloads/${pathIds}`);
}

// ==================== 14. 商机留资线索与在职选人接口 ====================

/** 分页查询商机留资台账（列表联系字段脱敏，支持完整手机/邮箱精确查询）。 */
export async function getPortalLeadPage(
  params?: PortalLeadPageQuery,
): Promise<PageResult<PortalLeadPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<PortalLeadPageItemVO>>(
    `${ADMIN_PORTAL_BASE}/leads/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeLeadPageItem) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询商机留资详情（返回明文联系信息与完整只追加跟进时间线）。 */
export async function getPortalLeadDetail(id: string): Promise<PortalLeadDetailVO> {
  const detail = await adminHttpClient.get<PortalLeadDetailVO>(
    `${ADMIN_PORTAL_BASE}/leads/${encodeSegment(id)}`,
  );
  return normalizeLeadDetail(detail);
}

/** 跟进状态流转、指派跟进人并追加跟进日志。 */
export async function followPortalLead(
  id: string,
  data: PortalLeadFollowRequest,
): Promise<PortalLeadDetailVO> {
  const updated = await adminHttpClient.post<PortalLeadDetailVO, PortalLeadFollowRequest>(
    `${ADMIN_PORTAL_BASE}/leads/${encodeSegment(id)}/follow`,
    data,
  );
  return normalizeLeadDetail(updated);
}

/** 批量逻辑删除商机留资线索。 */
export async function deletePortalLeads(ids: string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`${ADMIN_PORTAL_BASE}/leads/${pathIds}`);
}

/** 流式导出 Fesod 脱敏商机留资 Excel（自动触发 Blob 双态异常嗅探与 Content-Disposition 文件名解析）。 */
export async function exportPortalLeadsExcel(params?: PortalLeadPageQuery): Promise<boolean> {
  const queryParams = params ? { ...params } : undefined;
  return adminHttpClient.download(`${ADMIN_PORTAL_BASE}/leads/export`, '门户留资线索.xlsx', {
    params: queryParams,
  });
}

/** 查询当前租户在职正常员工精简下拉选项（供站内信接收人与线索跟进人选择）。 */
export async function listPortalRecipients(
  keyword?: string,
  limit = 50,
): Promise<PortalRecipientOptionVO[]> {
  const list = await adminHttpClient.get<PortalRecipientOptionVO[]>(
    `${ADMIN_PORTAL_BASE}/recipients`,
    {
      params: {
        keyword: keyword?.trim() || undefined,
        limit,
      },
    },
  );
  return Array.isArray(list) ? list.map(normalizeRecipient) : [];
}
