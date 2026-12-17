import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';

/**
 * 企业动态多语言治理扩展（ext-i18n）前端权限码、分类选项、错误码映射及客户端预校验助手。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 词条业务分类正交枚举。
 */
export type I18nMessageCategory = 'UI' | 'ERROR' | 'MENU' | 'DICT' | 'ENUM';

/**
 * 词条双视角合并来源标识。
 */
export type I18nMessageSource = 'PLATFORM' | 'OVERRIDE' | 'TENANT_ONLY';

/**
 * 批量导入冲突处理策略。
 */
export type I18nImportConflictStrategy = 'OVERWRITE' | 'SKIP';

/**
 * JSON 语言包导出展开结构格式。
 */
export type I18nJsonExportFormat = 'FLAT' | 'NESTED';

/**
 * 语言包导出范围。
 */
export type I18nExportScope = 'EFFECTIVE' | 'OVERRIDE_ONLY';

/**
 * Excel 导出模式。
 */
export type I18nExcelExportMode = 'ALL' | 'MISSING_TEMPLATE';

/**
 * `ext-i18n` 三段式 RBAC 权限编码常量（与 `sys_menu` 64001~64009 严格对齐）。
 */
export const I18N_PERMS = {
  LANG_LIST: 'ext:i18n:lang-list',
  LANG_MANAGE: 'ext:i18n:lang-manage',
  MESSAGE_LIST: 'ext:i18n:message-list',
  MESSAGE_CREATE: 'ext:i18n:message-create',
  MESSAGE_UPDATE: 'ext:i18n:message-update',
  MESSAGE_DELETE: 'ext:i18n:message-delete',
  MESSAGE_IMPORT: 'ext:i18n:message-import',
  MESSAGE_EXPORT: 'ext:i18n:message-export',
  CACHE_REFRESH: 'ext:i18n:cache-refresh',
} as const;

export const MAX_JSON_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_EXCEL_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
export const MAX_MESSAGE_KEY_LENGTH = 191;
export const MAX_MESSAGE_VALUE_LENGTH = 4000;

const BCP47_LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/;
const MESSAGE_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,190}$/;
const FORBIDDEN_PROTO_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const RESERVED_BACKEND_PREFIXES = ['error.', 'menu.', 'dict.', 'enum.'] as const;

export const I18N_CATEGORY_OPTIONS: ReadonlyArray<{
  label: string;
  value: I18nMessageCategory;
  tagType: 'primary' | 'danger' | 'success' | 'warning' | 'info';
  prefixHint: string;
}> = [
  { label: '界面文案 (UI)', value: 'UI', tagType: 'primary', prefixHint: '禁止以 error./menu./dict./enum. 开头' },
  { label: '业务错码 (ERROR)', value: 'ERROR', tagType: 'danger', prefixHint: '须以 error. 开头' },
  { label: '动态菜单 (MENU)', value: 'MENU', tagType: 'success', prefixHint: '须以 menu. 开头' },
  { label: '数据字典 (DICT)', value: 'DICT', tagType: 'warning', prefixHint: '须以 dict. 开头' },
  { label: '静态枚举 (ENUM)', value: 'ENUM', tagType: 'info', prefixHint: '须以 enum. 开头' },
];

export const I18N_SOURCE_OPTIONS: ReadonlyArray<{
  label: string;
  value: I18nMessageSource;
  tagType: 'info' | 'warning' | 'success';
}> = [
  { label: '平台基线', value: 'PLATFORM', tagType: 'info' },
  { label: '租户覆写', value: 'OVERRIDE', tagType: 'warning' },
  { label: '租户专属', value: 'TENANT_ONLY', tagType: 'success' },
];

export const I18N_CONFLICT_STRATEGY_OPTIONS: ReadonlyArray<{
  label: string;
  value: I18nImportConflictStrategy;
  description: string;
}> = [
  { label: '覆盖已有词条 (OVERWRITE)', value: 'OVERWRITE', description: '同键名译文将更新为本次导入值' },
  { label: '跳过已有词条 (SKIP)', value: 'SKIP', description: '仅新增当前缺失键，保留已有译文' },
];

export const I18N_RESULT_CODE_MESSAGES: Readonly<Record<number, string>> = {
  125001: '目标语种不存在，请刷新列表后重试',
  125002: '语种标签格式不合法，须符合 BCP-47 规范（如 zh-CN、en-US、ja-JP）',
  125003: '该语种标签已存在，请勿重复创建',
  125004: '系统默认语种受保护，禁止停用或删除',
  125005: '已停用语种不可设为默认语种，请先启用该语种',
  125006: '该语种下仍关联词条记录，禁止物理删除（可先停用或清理词条）',
  125007: '仅平台默认租户（非观察态）可维护全局语种配置',
  125008: '目标词条不存在，可能已被他人删除',
  125009: '词条键名格式不合法或包含禁止的原型污染段（如 __proto__）',
  125010: '词条键名前缀与所属分类不匹配，请核对命名规范',
  125011: '当前语种与作用域下已存在相同词条键名',
  125012: '普通租户或跨租户观察态禁止修改或删除平台基线词条',
  125013: '目标语种处于停用状态，无法执行导入或更新操作',
  125014: '导入文件体积、嵌套深度或条数超出安全上限，请分批导入',
  125015: '导入载荷格式非法、包含非文本值或存在校验错误',
  125016: '系统至少须保留一个启用态语种',
};

/**
 * 解析多语言治理接口异常对应的友好提示文本（优先匹配 125001~125016 专属错误码）。
 *
 * @param error 捕获到的异常
 * @param fallback 默认兜底文案
 * @returns 可直接展示的错误提示
 */
export function resolveI18nErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = Number((error as { code?: unknown }).code);
    if (Number.isInteger(code) && I18N_RESULT_CODE_MESSAGES[code]) {
      return resolveContextualErrorMessage(error, I18N_RESULT_CODE_MESSAGES[code]);
    }
  }
  return resolveContextualErrorMessage(error, fallback);
}

/**
 * 若异常尚未被全局 HTTP 拦截器统一提示，返回友好错误信息；否则返回 `null` 避免重复弹窗。
 */
export function resolveUnhandledI18nErrorMessage(error: unknown, fallback: string): string | null {
  if (isGlobalHandledHttpError(error)) {
    return null;
  }
  return resolveI18nErrorMessage(error, fallback);
}

/**
 * 客户端预校验语种编码是否满足精简 BCP-47 规范。
 *
 * @param raw 语种标签输入
 * @returns 格式合法返回 `true`
 */
export function isValidBcp47LocaleCode(raw: string): boolean {
  const normalized = raw.trim().replace(/_/g, '-');
  return normalized.length <= 32 && BCP47_LOCALE_PATTERN.test(normalized);
}

/**
 * 严格校验词条键名格式、原型污染片段及 5 类正交命名空间前缀规则。
 *
 * @param rawKey 词条键名
 * @param category 目标分类
 * @returns 校验失败原因；通过返回 `null`
 */
export function validateMessageKeyAndPrefix(
  rawKey: string,
  category: I18nMessageCategory,
): string | null {
  const key = rawKey.trim();
  if (!key) {
    return '词条键名不能为空';
  }
  if (key.length > MAX_MESSAGE_KEY_LENGTH) {
    return `词条键名长度不能超过 ${MAX_MESSAGE_KEY_LENGTH} 个字符`;
  }
  if (key.startsWith('.') || key.endsWith('.') || key.includes('..') || !MESSAGE_KEY_PATTERN.test(key)) {
    return '词条键名仅允许字母、数字及 ._-，且不得以 . 开头/结尾或含连续 ..';
  }
  const segments = key.split('.');
  if (segments.some(seg => FORBIDDEN_PROTO_SEGMENTS.has(seg.toLowerCase()))) {
    return '词条键名包含禁止的原型污染标识段（__proto__/constructor/prototype）';
  }
  if (category === 'UI') {
    if (RESERVED_BACKEND_PREFIXES.some(prefix => key.startsWith(prefix))) {
      return 'UI 分类禁止占用 error./menu./dict./enum. 内部前缀';
    }
    return null;
  }
  const requiredPrefix = `${category.toLowerCase()}.`;
  if (!key.startsWith(requiredPrefix)) {
    return `${category} 分类词条键名必须以 ${requiredPrefix} 开头`;
  }
  return null;
}

/**
 * 解析词条分类标签文案与 Tag 色彩。
 */
export function resolveCategoryMeta(category: string): {
  label: string;
  tagType: 'primary' | 'danger' | 'success' | 'warning' | 'info';
} {
  const matched = I18N_CATEGORY_OPTIONS.find(item => item.value === category);
  return matched
    ? { label: matched.label, tagType: matched.tagType }
    : { label: category, tagType: 'info' };
}
