import { BusinessException } from '@atengk/core';
import type {
  PortalBlockI18nVO,
  PortalBlockStatus,
  PortalBlockType,
  PortalCategoryVO,
  PortalEntryStatus,
  PortalGeneralEntryType,
  PortalLeadActionType,
  PortalLeadStatus,
  PortalLeadType,
  PortalNavLinkType,
  PortalNavPosition,
  PortalPreviewTokenVO,
} from './api/portal';

/**
 * 企业官网与多租户 CMS 内容门户管理端（ext-portal）权限码、业务错误码、受控词典、
 * 文件/URL/区块结构前端前置校验与格式化辅助工具集合。
 *
 * @author Ateng
 * @since 2026-12-31
 */

// ==================== 1. 三段式细粒度权限码（对齐 70000 ~ 70605） ====================

export const PORTAL_PERMS = {
  SITE_VIEW: 'ext:portal:site:view',
  SITE_UPDATE: 'ext:portal:site:update',
  DOMAIN_MANAGE: 'ext:portal:domain:manage',
  NAV_MANAGE: 'ext:portal:nav:manage',

  BLOCK_LIST: 'ext:portal:block:list',
  BLOCK_CREATE: 'ext:portal:block:create',
  BLOCK_UPDATE: 'ext:portal:block:update',
  BLOCK_PUBLISH: 'ext:portal:block:publish',
  BLOCK_DELETE: 'ext:portal:block:delete',
  PREVIEW_CREATE: 'ext:portal:preview:create',

  ENTRY_LIST: 'ext:portal:entry:list',
  ENTRY_CREATE: 'ext:portal:entry:create',
  ENTRY_UPDATE: 'ext:portal:entry:update',
  ENTRY_PUBLISH: 'ext:portal:entry:publish',
  ENTRY_DELETE: 'ext:portal:entry:delete',
  CATEGORY_MANAGE: 'ext:portal:category:manage',

  DOC_LIST: 'ext:portal:doc:list',
  DOC_CREATE: 'ext:portal:doc:create',
  DOC_UPDATE: 'ext:portal:doc:update',
  DOC_PUBLISH: 'ext:portal:doc:publish',
  DOC_DELETE: 'ext:portal:doc:delete',

  DOWNLOAD_LIST: 'ext:portal:download:list',
  DOWNLOAD_CREATE: 'ext:portal:download:create',
  DOWNLOAD_UPDATE: 'ext:portal:download:update',
  DOWNLOAD_DELETE: 'ext:portal:download:delete',

  LEAD_LIST: 'ext:portal:lead:list',
  LEAD_DETAIL: 'ext:portal:lead:detail',
  LEAD_FOLLOW: 'ext:portal:lead:follow',
  LEAD_DELETE: 'ext:portal:lead:delete',
  LEAD_EXPORT: 'ext:portal:lead:export',
} as const;

// ==================== 2. 后端独占错误码与友好提示 ====================

export const PORTAL_ERROR_CODES = {
  DOMAIN_INVALID_OR_OCCUPIED: 131005,
  PRIMARY_DOMAIN_DELETE_FORBIDDEN: 131006,
  BLOCK_SCHEMA_INVALID: 131007,
  CATEGORY_IN_USE: 131008,
  ENTRY_SLUG_DUPLICATE: 131009,
  MEDIA_TYPE_NOT_ALLOWED: 131020,
  MEDIA_SIZE_EXCEEDED: 131021,
  URL_POLICY_VIOLATED: 131022,
  NAV_CONSTRAINT_VIOLATED: 131023,
} as const;

export const PRIMARY_DOMAIN_DELETE_FORBIDDEN_TIP =
  '站点存在其他已绑域名时禁止直接删除主域名，请先将其他域名设为主域名后再解绑。';

export const CATEGORY_IN_USE_DELETE_TIP =
  '该分类下仍存在子分类或关联内容/公开资料，请先清理或迁移后再删除。';

export function isPortalBusinessError(error: unknown, targetCode: number): boolean {
  return error instanceof BusinessException && error.code === targetCode;
}

export function isPrimaryDomainDeleteForbiddenError(error: unknown): boolean {
  return isPortalBusinessError(error, PORTAL_ERROR_CODES.PRIMARY_DOMAIN_DELETE_FORBIDDEN);
}

export function isCategoryInUseError(error: unknown): boolean {
  return isPortalBusinessError(error, PORTAL_ERROR_CODES.CATEGORY_IN_USE);
}

// ==================== 3. 媒体与资料上传前置校验 ====================

/** 门户公开图片单张上限（5MB）。 */
export const PORTAL_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** 门户公开资料单文件上限（50MB）。 */
export const PORTAL_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024;

/** 允许上传的门户公开栅格图片扩展名（永久封禁 .svg）。 */
export const PORTAL_IMAGE_ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'ico'] as const;

/** 允许流式直传的门户公开资料扩展名白名单。 */
export const PORTAL_DOWNLOAD_ALLOWED_EXTS = ['pdf', 'docx', 'xlsx', 'pptx', 'zip'] as const;

function extractFileExt(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx < 0 || idx === fileName.length - 1) {
    return '';
  }
  return fileName.slice(idx + 1).trim().toLowerCase();
}

/**
 * 前端前置校验门户公开图片（拦截 .svg / image/svg+xml、非白名单扩展名及超过 5MB 的文件）。
 *
 * @param file 待上传文件对象
 * @returns 校验失败时返回中文提示文案，通过时返回 null
 */
export function validatePortalImageFile(file: File): string | null {
  const name = file.name?.trim() ?? '';
  const ext = extractFileExt(name);
  const mime = (file.type || '').trim().toLowerCase();

  if (ext === 'svg' || mime === 'image/svg+xml' || mime.includes('svg')) {
    return '出于安全策略，门户公开图片禁止上传 SVG 矢量文件，请改用 PNG/WEBP/JPG 格式';
  }
  if (!ext || !(PORTAL_IMAGE_ALLOWED_EXTS as readonly string[]).includes(ext)) {
    return `仅支持 ${PORTAL_IMAGE_ALLOWED_EXTS.join('/')} 格式图片`;
  }
  if (file.size <= 0) {
    return '上传图片不能为空文件';
  }
  if (file.size > PORTAL_IMAGE_MAX_BYTES) {
    return '单张图片大小不能超过 5MB';
  }
  return null;
}

/**
 * 前端前置校验 50MB 公开资料原始流直传文件。
 *
 * @param file 待上传资料文件对象
 * @returns 校验失败时返回中文提示文案，通过时返回 null
 */
export function validatePortalDownloadFile(file: File): string | null {
  const name = file.name?.trim() ?? '';
  const ext = extractFileExt(name);
  if (!ext || !(PORTAL_DOWNLOAD_ALLOWED_EXTS as readonly string[]).includes(ext)) {
    return `仅支持 ${PORTAL_DOWNLOAD_ALLOWED_EXTS.join('/')} 格式公开资料`;
  }
  if (file.size <= 0) {
    return '上传资料不能为空文件';
  }
  if (file.size > PORTAL_DOWNLOAD_MAX_BYTES) {
    return '单份公开资料体积不能超过 50MB';
  }
  return null;
}

/**
 * 校验门户链接 URL 安全性（严禁 javascript:/data:/vbscript:/协议相对 //）。
 *
 * @param rawUrl        待校验 URL
 * @param allowRelative 是否允许站内相对路径（如 /products）
 * @returns 校验失败时返回提示文案，通过返回 null
 */
export function validateSafePortalUrl(rawUrl: string, allowRelative = true): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    trimmed.startsWith('//')
  ) {
    return '链接地址命中不安全协议策略，仅允许 https://、http:// 或站内相对路径';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  if (allowRelative && (trimmed.startsWith('/') || trimmed.startsWith('#'))) {
    return null;
  }
  return allowRelative
    ? '请输入以 https://、http:// 或 / 开头的合法链接地址'
    : '请输入以 https:// 或 http:// 开头的完整外部链接';
}

// ==================== 4. 语义标签与受控词典 ====================

export type PortalTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

export interface PortalOptionMeta<T extends string = string> {
  value: T;
  label: string;
  tagType: PortalTagType;
  description?: string;
}

export interface PortalBlockTypeMeta extends PortalOptionMeta<PortalBlockType> {
  isShowcase: boolean;
  maxItems?: number;
  showcaseEntryType?: PortalGeneralEntryType;
}

/** 10 类受控首页结构化区块完整元数据表。 */
export const PORTAL_BLOCK_TYPE_OPTIONS: readonly PortalBlockTypeMeta[] = [
  {
    value: 'hero',
    label: '首屏主视觉',
    tagType: 'primary',
    description: '承载大标题、副标题、背景配图与主/次行动转化按钮',
    isShowcase: false,
  },
  {
    value: 'stats',
    label: '核心数字指标',
    tagType: 'success',
    description: '最多 6 组关键量化业绩指标（label + value）',
    isShowcase: false,
    maxItems: 6,
  },
  {
    value: 'features',
    label: '核心能力特性',
    tagType: 'primary',
    description: '最多 12 项产品能力特性卡片',
    isShowcase: false,
    maxItems: 12,
  },
  {
    value: 'products_showcase',
    label: '产品方案橱窗',
    tagType: 'primary',
    description: '支持按最新/精选自动拉取或手选指定产品方案（最多 24 项）',
    isShowcase: true,
    maxItems: 24,
    showcaseEntryType: 'PRODUCT',
  },
  {
    value: 'cases_showcase',
    label: '客户案例橱窗',
    tagType: 'success',
    description: '支持自动拉取或手选精选客户案例（最多 24 项）',
    isShowcase: true,
    maxItems: 24,
    showcaseEntryType: 'CASE',
  },
  {
    value: 'logo_wall',
    label: '客户 Logo 墙',
    tagType: 'info',
    description: '最多 36 家合作客户名称与 Logo 展示',
    isShowcase: false,
    maxItems: 36,
  },
  {
    value: 'testimonials',
    label: '客户证言',
    tagType: 'warning',
    description: '最多 12 条客户证言引语、作者与头衔',
    isShowcase: false,
    maxItems: 12,
  },
  {
    value: 'news_showcase',
    label: '新闻动态橱窗',
    tagType: 'info',
    description: '支持自动拉取或手选最新企业新闻动态（最多 24 项）',
    isShowcase: true,
    maxItems: 24,
    showcaseEntryType: 'NEWS',
  },
  {
    value: 'faq',
    label: '常见问题',
    tagType: 'warning',
    description: '最多 30 组折叠式问答条目（question + answer）',
    isShowcase: false,
    maxItems: 30,
  },
  {
    value: 'cta_banner',
    label: '行动转化横幅',
    tagType: 'danger',
    description: '页底强转化横幅，必须配置主 CTA 按钮（label + href）',
    isShowcase: false,
  },
];

export const PORTAL_ENTRY_TYPE_OPTIONS: readonly PortalOptionMeta<PortalGeneralEntryType>[] = [
  { value: 'PRODUCT', label: '产品方案', tagType: 'primary' },
  { value: 'CASE', label: '客户案例', tagType: 'success' },
  { value: 'NEWS', label: '新闻资讯', tagType: 'info' },
  { value: 'NOTICE', label: '企业公告', tagType: 'warning' },
  { value: 'PAGE', label: '品牌单页', tagType: 'info' },
];

export const PORTAL_ENTRY_STATUS_OPTIONS: readonly PortalOptionMeta<PortalEntryStatus>[] = [
  { value: 'DRAFT', label: '草稿', tagType: 'info' },
  { value: 'SCHEDULED', label: '定时发布', tagType: 'warning' },
  { value: 'PUBLISHED', label: '已发布', tagType: 'success' },
  { value: 'OFFLINE', label: '已下线', tagType: 'danger' },
];

export const PORTAL_BLOCK_STATUS_OPTIONS: readonly PortalOptionMeta<PortalBlockStatus>[] = [
  { value: 'DRAFT', label: '草稿', tagType: 'info' },
  { value: 'PUBLISHED', label: '已发布', tagType: 'success' },
];

export const PORTAL_NAV_POSITION_OPTIONS: readonly { value: PortalNavPosition; label: string }[] = [
  { value: 'HEADER', label: '页头主导航' },
  { value: 'FOOTER', label: '页脚链接列' },
];

export const PORTAL_NAV_LINK_TYPE_OPTIONS: readonly { value: PortalNavLinkType; label: string }[] =
  [
    { value: 'INTERNAL', label: '站内路由' },
    { value: 'EXTERNAL', label: '外部链接' },
    { value: 'GROUP', label: '分组目录（无链接）' },
  ];

export const PORTAL_LEAD_TYPE_OPTIONS: readonly PortalOptionMeta<PortalLeadType>[] = [
  { value: 'DEMO', label: '预约演示', tagType: 'primary' },
  { value: 'LICENSE', label: '商业授权', tagType: 'success' },
  { value: 'CUSTOM', label: '定制开发', tagType: 'warning' },
  { value: 'OTHER', label: '其他咨询', tagType: 'info' },
];

export const PORTAL_LEAD_STATUS_OPTIONS: readonly PortalOptionMeta<PortalLeadStatus>[] = [
  { value: 'NEW', label: '待跟进', tagType: 'danger' },
  { value: 'FOLLOWING', label: '跟进中', tagType: 'warning' },
  { value: 'CONVERTED', label: '已转化', tagType: 'success' },
  { value: 'INVALID', label: '无效线索', tagType: 'info' },
];

export const PORTAL_LEAD_ACTION_META: Record<PortalLeadActionType, PortalOptionMeta<PortalLeadActionType>> = {
  CREATE: { value: 'CREATE', label: '访客提交', tagType: 'primary' },
  STATUS_CHANGE: { value: 'STATUS_CHANGE', label: '状态流转', tagType: 'warning' },
  ASSIGN: { value: 'ASSIGN', label: '指派跟进人', tagType: 'info' },
  FOLLOW_NOTE: { value: 'FOLLOW_NOTE', label: '跟进记录', tagType: 'success' },
};

export const PORTAL_LOCALE_OPTIONS: readonly { code: string; label: string }[] = [
  { code: 'zh-CN', label: '简体中文 (zh-CN)' },
  { code: 'en-US', label: 'English (en-US)' },
  { code: 'zh-TW', label: '繁體中文 (zh-TW)' },
  { code: 'ja-JP', label: '日本語 (ja-JP)' },
  { code: 'ko-KR', label: '한국어 (ko-KR)' },
];

export function resolveBlockTypeMeta(blockType: string): PortalBlockTypeMeta {
  return (
    PORTAL_BLOCK_TYPE_OPTIONS.find(item => item.value === blockType) ?? {
      value: 'hero',
      label: blockType || '未知区块',
      tagType: 'info',
      isShowcase: false,
    }
  );
}

export function resolveEntryTypeMeta(entryType: string): PortalOptionMeta {
  if (entryType === 'DOC') {
    return { value: 'DOC', label: '帮助文档', tagType: 'primary' };
  }
  return (
    PORTAL_ENTRY_TYPE_OPTIONS.find(item => item.value === entryType) ?? {
      value: entryType,
      label: entryType,
      tagType: 'info',
    }
  );
}

export function resolveEntryStatusMeta(status: string): PortalOptionMeta {
  return (
    PORTAL_ENTRY_STATUS_OPTIONS.find(item => item.value === status) ?? {
      value: status,
      label: status,
      tagType: 'info',
    }
  );
}

export function resolveBlockStatusMeta(status: string): PortalOptionMeta {
  return (
    PORTAL_BLOCK_STATUS_OPTIONS.find(item => item.value === status) ?? {
      value: status,
      label: status,
      tagType: 'info',
    }
  );
}

export function resolveLeadTypeMeta(leadType: string): PortalOptionMeta {
  return (
    PORTAL_LEAD_TYPE_OPTIONS.find(item => item.value === leadType) ?? {
      value: leadType,
      label: leadType,
      tagType: 'info',
    }
  );
}

export function resolveLeadStatusMeta(status: string): PortalOptionMeta {
  return (
    PORTAL_LEAD_STATUS_OPTIONS.find(item => item.value === status) ?? {
      value: status,
      label: status,
      tagType: 'info',
    }
  );
}

export function resolveLeadActionMeta(actionType: string): PortalOptionMeta {
  return (
    PORTAL_LEAD_ACTION_META[actionType as PortalLeadActionType] ?? {
      value: actionType,
      label: actionType,
      tagType: 'info',
    }
  );
}

// ==================== 5. 10 类受控区块前端强校验（对齐 PortalBlockSchemaValidator） ====================

function validateCtaRecord(cta: unknown, label: string, required: boolean): string | null {
  if (!cta) {
    return required ? `${label} 为必填项` : null;
  }
  if (typeof cta !== 'object' || Array.isArray(cta)) {
    return `${label} 格式非法`;
  }
  const record = cta as Record<string, unknown>;
  const text = String(record.label ?? '').trim();
  const href = String(record.href ?? '').trim();
  if (!text && !href && !required) {
    return null;
  }
  if (!text || !href) {
    return `${label} 必须同时填写按钮文案与跳转链接`;
  }
  return validateSafePortalUrl(href, true);
}

/**
 * 校验 10 类受控首页区块保存载荷（提前拦截缺失必填项、数组越界与不安全链接）。
 *
 * @param blockType    区块类型
 * @param config       语种无关配置
 * @param translations 多语种译文列表
 * @returns 校验失败时返回中文错误提示，通过返回 null
 */
export function validatePortalBlockPayload(
  blockType: PortalBlockType,
  config: Record<string, unknown>,
  translations: PortalBlockI18nVO[],
): string | null {
  const meta = resolveBlockTypeMeta(blockType);

  if (meta.isShowcase) {
    const limit = Number(config.limit ?? 6);
    if (!Number.isFinite(limit) || limit < 1 || limit > 24) {
      return '橱窗展示数量必须在 1 ~ 24 之间';
    }
    if (Array.isArray(config.itemIds) && config.itemIds.length > 24) {
      return '橱窗手选条目最多允许 24 项';
    }
  }

  if (!translations.length) {
    return '请至少配置一种语种的区块内容';
  }

  for (const tr of translations) {
    const localeLabel = tr.localeCode || '默认语种';
    const content = tr.content ?? {};

    if (blockType === 'hero') {
      const err1 = validateCtaRecord(content.primaryCta, `[${localeLabel}] 主按钮`, false);
      if (err1) return err1;
      const err2 = validateCtaRecord(content.secondaryCta, `[${localeLabel}] 次按钮`, false);
      if (err2) return err2;
    } else if (blockType === 'cta_banner') {
      const err1 = validateCtaRecord(content.primaryCta, `[${localeLabel}] 主转化按钮`, true);
      if (err1) return err1;
      const err2 = validateCtaRecord(content.secondaryCta, `[${localeLabel}] 次转化按钮`, false);
      if (err2) return err2;
    } else if (meta.isShowcase) {
      const errMore = validateCtaRecord(content.moreCta, `[${localeLabel}] 更多按钮`, false);
      if (errMore) return errMore;
    } else {
      const items = Array.isArray(content.items) ? content.items : [];
      if (items.length === 0) {
        return `[${localeLabel}] ${meta.label}区块至少需要添加 1 条数据项`;
      }
      if (meta.maxItems && items.length > meta.maxItems) {
        return `[${localeLabel}] ${meta.label}最多允许 ${meta.maxItems} 项`;
      }
      for (let idx = 0; idx < items.length; idx += 1) {
        const row = items[idx] as Record<string, unknown> | undefined;
        if (!row || typeof row !== 'object') {
          return `[${localeLabel}] 第 ${idx + 1} 项数据无效`;
        }
        if (blockType === 'stats') {
          if (!String(row.label ?? '').trim() || !String(row.value ?? '').trim()) {
            return `[${localeLabel}] 第 ${idx + 1} 项指标必须填写名称与数值`;
          }
        } else if (blockType === 'features') {
          if (!String(row.title ?? '').trim()) {
            return `[${localeLabel}] 第 ${idx + 1} 项特性必须填写标题`;
          }
        } else if (blockType === 'logo_wall') {
          if (!String(row.name ?? '').trim() && !String(row.logoKey ?? '').trim()) {
            return `[${localeLabel}] 第 ${idx + 1} 项客户 Logo 至少填写客户名称或上传 Logo`;
          }
        } else if (blockType === 'testimonials') {
          if (!String(row.quote ?? '').trim() || !String(row.author ?? '').trim()) {
            return `[${localeLabel}] 第 ${idx + 1} 项客户证言必须填写证言内容与署名作者`;
          }
        } else if (blockType === 'faq') {
          if (!String(row.question ?? '').trim() || !String(row.answer ?? '').trim()) {
            return `[${localeLabel}] 第 ${idx + 1} 项常见问题必须填写问题与解答`;
          }
        }
        const href = String(row.href ?? row.url ?? '').trim();
        if (href) {
          const urlErr = validateSafePortalUrl(href, true);
          if (urlErr) {
            return `[${localeLabel}] 第 ${idx + 1} 项${urlErr}`;
          }
        }
      }
    }
  }

  return null;
}

// ==================== 6. 树拍平、体积与剪贴板辅助 ====================

export interface FlattenedCategoryOption {
  id: string;
  label: string;
  depth: number;
  code: string;
}

/** 将分类树拍平为带缩进前缀的下拉选项列表。 */
export function flattenCategoryTree(
  nodes: PortalCategoryVO[],
  defaultLocale = 'zh-CN',
  depth = 0,
): FlattenedCategoryOption[] {
  const result: FlattenedCategoryOption[] = [];
  for (const node of nodes) {
    const title =
      node.name?.trim() ||
      node.nameI18n[defaultLocale]?.trim() ||
      Object.values(node.nameI18n)[0] ||
      node.code;
    const prefix = depth > 0 ? `${'─ '.repeat(depth)}` : '';
    result.push({
      id: node.id,
      label: `${prefix}${title}`,
      depth,
      code: node.code,
    });
    if (Array.isArray(node.children) && node.children.length > 0) {
      result.push(...flattenCategoryTree(node.children, defaultLocale, depth + 1));
    }
  }
  return result;
}

/** 格式化文件字节大小为可读文本（如 2.45 MB）。 */
export function formatFileSize(bytes?: number | null): string {
  const size = Number(bytes ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = size;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${idx === 0 ? Math.round(value) : value.toFixed(2)} ${units[idx]}`;
}

/** 格式化多语字典默认展示文本。 */
export function resolveLocalizedText(
  map?: Record<string, string> | null,
  preferredLocale = 'zh-CN',
  fallback = '-',
): string {
  if (!map) {
    return fallback;
  }
  const direct = map[preferredLocale]?.trim();
  if (direct) {
    return direct;
  }
  for (const value of Object.values(map)) {
    if (value?.trim()) {
      return value.trim();
    }
  }
  return fallback;
}

/** 组装草稿预览展示路径。 */
export function buildPreviewDisplayText(vo: PortalPreviewTokenVO): string {
  if (vo.suggestedPath?.trim()) {
    return vo.suggestedPath.trim();
  }
  return `/?previewToken=${encodeURIComponent(vo.previewToken)}`;
}

/** 拷贝文本到系统剪贴板（兼容无 Clipboard API 环境）。 */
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
    // 忽略受限环境异常并回退
  }
  return false;
}
