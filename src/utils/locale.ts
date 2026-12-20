import { computed, reactive, readonly, ref, shallowRef } from 'vue';
import type { Language } from 'element-plus/es/locale';
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs';
import { enUS, zhCN, type AtengLocale } from '@atengk/element-plus';
import { LOCALE_STORAGE_KEY } from '@/config/brand';

/**
 * 核心轻量国际化薄桥（零第三方 i18n 运行时与零扩展静态依赖，保证物理裁剪 `ext-i18n` 后核心独立编译运行）：
 * 统一托管响应式的当前语种、`<html lang>` 声明、Element Plus 懒加载语言包、`@atengk/element-plus` `AtengLocale` 映射、
 * 动态 UI 词条登记以及扩展无关的会话/租户上下文变更通知。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 系统缺省兜底语种标识。
 */
export const DEFAULT_LOCALE = 'zh-CN';

/**
 * 触发扩展语言包重新同步的上下文事件类型。
 */
export type LocaleContextRefreshReason = 'login' | 'logout' | 'tenant-switch';

/**
 * 扩展语言包上下文变更监听函数签名。
 */
export type LocaleContextRefreshListener = (
  reason: LocaleContextRefreshReason,
) => void | Promise<void>;

const FORBIDDEN_PROTO_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

type ElementLocaleLoader = () => Promise<{ default: Language }>;

const loadEnLocale: ElementLocaleLoader = () => import('element-plus/es/locale/lang/en.mjs');
const loadZhTwLocale: ElementLocaleLoader = () => import('element-plus/es/locale/lang/zh-tw.mjs');
const loadJaLocale: ElementLocaleLoader = () => import('element-plus/es/locale/lang/ja.mjs');
const loadKoLocale: ElementLocaleLoader = () => import('element-plus/es/locale/lang/ko.mjs');

const ELEMENT_LOCALE_LOADERS: Readonly<Record<string, ElementLocaleLoader>> = {
  'en-us': loadEnLocale,
  en: loadEnLocale,
  'zh-tw': loadZhTwLocale,
  'zh-hk': loadZhTwLocale,
  'zh-mo': loadZhTwLocale,
  'zh-hant': loadZhTwLocale,
  'ja-jp': loadJaLocale,
  ja: loadJaLocale,
  'ko-kr': loadKoLocale,
  ko: loadKoLocale,
};

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function isSafeSegmentKey(rawKey: string): boolean {
  const trimmed = rawKey.trim();
  if (!trimmed || FORBIDDEN_PROTO_SEGMENTS.has(trimmed.toLowerCase())) {
    return false;
  }
  const segments = trimmed.split('.');
  return segments.every(segment => !FORBIDDEN_PROTO_SEGMENTS.has(segment.toLowerCase()));
}

/**
 * 将原始语种标识归一化为标准 BCP-47 格式（如 `zh_cn` -> `zh-CN`、`en-us` -> `en-US`）。
 *
 * @param raw 原始语种字符串
 * @returns 归一化后的 BCP-47 语种标签；为空或空白时返回 `DEFAULT_LOCALE`
 */
export function normalizeLocaleCode(raw?: string | null): string {
  if (typeof raw !== 'string') {
    return DEFAULT_LOCALE;
  }
  const cleaned = raw.trim().replace(/_/g, '-');
  if (!cleaned) {
    return DEFAULT_LOCALE;
  }
  const parts = cleaned.split('-').filter(Boolean);
  if (parts.length === 0) {
    return DEFAULT_LOCALE;
  }
  const normalizedParts = parts.map((segment, index) => {
    if (index === 0) {
      return segment.toLowerCase();
    }
    if (/^[a-zA-Z]{4}$/.test(segment)) {
      return segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase();
    }
    if (/^[a-zA-Z]{2}$/.test(segment)) {
      return segment.toUpperCase();
    }
    if (/^\d{3}$/.test(segment)) {
      return segment;
    }
    return segment.toLowerCase();
  });
  return normalizedParts.join('-');
}

function readStoredLocale(): string {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_LOCALE;
  }
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    return raw && raw.trim() ? normalizeLocaleCode(raw) : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

function writeStoredLocale(localeCode: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, localeCode);
  } catch {
    // 浏览器存储受限时静默忽略
  }
}

function syncDocumentLang(localeCode: string): void {
  if (typeof document === 'undefined' || !document.documentElement) {
    return;
  }
  document.documentElement.lang = localeCode;
}

/**
 * 将运行期语种映射为 `@atengk/element-plus` 组件套件语言包（`zh* -> zhCN`，其余 `-> enUS`）。
 *
 * @param localeCode 目标语种标签
 * @returns 匹配的 `@atengk/element-plus` 语言包对象
 */
export function resolveAtengLocale(localeCode?: string | null): AtengLocale {
  const normalized = normalizeLocaleCode(localeCode).toLowerCase();
  return normalized === 'zh' || normalized.startsWith('zh-') ? zhCN : enUS;
}

/**
 * 按需懒加载 Element Plus 组件库语言包，对未内置第三语种平滑降级至英文或中文兜底包。
 *
 * @param localeCode 目标语种标签
 * @returns 对应的 Element Plus `Language` 对象
 */
export async function loadElementPlusLocale(localeCode?: string | null): Promise<Language> {
  const normalized = normalizeLocaleCode(localeCode);
  const lower = normalized.toLowerCase();
  if (lower === 'zh-cn' || lower === 'zh' || lower === 'zh-hans' || lower === 'zh-sg') {
    return zhCn;
  }

  const directLoader = ELEMENT_LOCALE_LOADERS[lower];
  const primaryLang = lower.split('-')[0] ?? 'en';
  const primaryLoader = primaryLang === 'zh' ? undefined : ELEMENT_LOCALE_LOADERS[primaryLang];

  try {
    if (directLoader) {
      const mod = await directLoader();
      return mod.default;
    }
    if (primaryLang === 'zh') {
      return zhCn;
    }
    if (primaryLoader) {
      const mod = await primaryLoader();
      return mod.default;
    }
    const fallbackEn = await loadEnLocale();
    return fallbackEn.default;
  } catch {
    return zhCn;
  }
}

/**
 * 当前生效界面语种响应式标识（默认 `'zh-CN'`）。
 */
export const currentLocale = ref<string>(readStoredLocale());

/**
 * 当前生效的 Element Plus 组件库语言包（默认静态 `zhCn`，非中文语种按需异步切换）。
 */
export const currentElementLocale = shallowRef<Language>(zhCn);

/**
 * 当前生效的 `@atengk/element-plus` 语言包计算属性。
 */
export const currentAtengLocale = computed<AtengLocale>(() =>
  resolveAtengLocale(currentLocale.value),
);

/**
 * 切语热刷新版本计数器，供主布局外壳在重建路由与字典后原地触发当前视图重水合。
 */
export const localeRevision = ref<number>(0);

const dynamicMessagesVersion = ref<number>(0);
const dynamicMessagesByLocale = reactive<Record<string, Record<string, string>>>(
  Object.create(null) as Record<string, Record<string, string>>,
);
const contextRefreshListeners = new Set<LocaleContextRefreshListener>();
let localeLoadSequence = 0;

function sanitizeMessageEntries(rawMessages: Record<string, string>): Record<string, string> {
  const cleanMap = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(rawMessages)) {
    if (typeof value !== 'string' || !isSafeSegmentKey(key)) {
      continue;
    }
    cleanMap[key.trim()] = value;
  }
  return cleanMap;
}

/**
 * 获取当前界面语种标识（供 `@atengk/core` HTTP 客户端 `getLocale` 钩子同步读取）。
 *
 * @returns 当前归一化 BCP-47 语种标签
 */
export function getSolidLocale(): string {
  return currentLocale.value;
}

/**
 * 初始化核心语种环境：同步 `<html lang>` 并为已持久化非中文语种按需加载 Element Plus 语言包。
 */
export async function initSolidLocale(): Promise<void> {
  const active = normalizeLocaleCode(currentLocale.value);
  currentLocale.value = active;
  syncDocumentLang(active);
  const seq = ++localeLoadSequence;
  const loaded = await loadElementPlusLocale(active);
  if (seq === localeLoadSequence) {
    currentElementLocale.value = loaded;
  }
}

/**
 * 切换当前界面语种：同步归一化状态、持久化偏好、`<html lang>` 与 Element Plus 语言包。
 *
 * @param locale 目标语种标签
 * @param options 可选配置（`persist` 默认 `true`）
 * @returns 实际生效的归一化语种标签
 */
export async function setSolidLocale(
  locale: string,
  options?: { persist?: boolean },
): Promise<string> {
  const normalized = normalizeLocaleCode(locale);
  currentLocale.value = normalized;
  if (options?.persist !== false) {
    writeStoredLocale(normalized);
  }
  syncDocumentLang(normalized);
  const seq = ++localeLoadSequence;
  const loaded = await loadElementPlusLocale(normalized);
  if (seq === localeLoadSequence) {
    currentElementLocale.value = loaded;
  }
  return normalized;
}

/**
 * 向薄桥登记或替换指定语种的动态 UI 词条映射（自动过滤原型污染键名与非文本值）。
 *
 * @param localeCode 目标语种标签
 * @param messages 扁平词条键值映射
 * @param options `merge=true` 时在已有映射基础上增量合并，默认整包替换
 */
export function registerDynamicMessages(
  localeCode: string,
  messages: Record<string, string>,
  options?: { merge?: boolean },
): void {
  const normalizedLocale = normalizeLocaleCode(localeCode);
  if (!isSafeSegmentKey(normalizedLocale)) {
    return;
  }
  const cleanEntries = sanitizeMessageEntries(messages);
  if (options?.merge && hasOwn(dynamicMessagesByLocale, normalizedLocale)) {
    const existing = dynamicMessagesByLocale[normalizedLocale];
    const merged = Object.create(null) as Record<string, string>;
    if (existing) {
      for (const [key, val] of Object.entries(existing)) {
        merged[key] = val;
      }
    }
    for (const [key, val] of Object.entries(cleanEntries)) {
      merged[key] = val;
    }
    dynamicMessagesByLocale[normalizedLocale] = merged;
    dynamicMessagesVersion.value += 1;
    return;
  }
  dynamicMessagesByLocale[normalizedLocale] = cleanEntries;
  dynamicMessagesVersion.value += 1;
}

/**
 * 清理指定语种或全部语种已登记的动态 UI 词条快照。
 *
 * @param localeCode 可选语种标签；不传时清空全部语种
 */
export function clearDynamicMessages(localeCode?: string): void {
  if (localeCode) {
    const normalized = normalizeLocaleCode(localeCode);
    if (hasOwn(dynamicMessagesByLocale, normalized)) {
      delete dynamicMessagesByLocale[normalized];
      dynamicMessagesVersion.value += 1;
    }
    return;
  }
  for (const key of Object.keys(dynamicMessagesByLocale)) {
    delete dynamicMessagesByLocale[key];
  }
  dynamicMessagesVersion.value += 1;
}

/**
 * 递增语种切换版本号，触发主工作区已挂载视图在不整页刷新的前提下原地重建水合。
 */
export function bumpLocaleRevision(): void {
  localeRevision.value += 1;
}

function formatMessageTemplate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (rawMatch, paramKey: string) => {
    if (!hasOwn(params, paramKey)) {
      return rawMatch;
    }
    const replacement = params[paramKey];
    return replacement === undefined || replacement === null ? rawMatch : String(replacement);
  });
}

/**
 * 解析当前生效语种下的动态 UI 词条；未命中时返回传入兜底文案或原键名，支持 `{param}` 占位插值。
 *
 * @param key 词条键名
 * @param fallback 未命中动态词条包时的默认展示文案
 * @param params 可选占位符参数映射
 * @returns 最终展示文案
 */
export function translateSolidMessage(
  key: string,
  fallback?: string,
  params?: Record<string, string | number>,
): string {
  // 显式依赖动态词条版本，避免 hasOwn 绕过 Vue reactive Proxy 对新增语种键的追踪
  void dynamicMessagesVersion.value;
  const safeKey = typeof key === 'string' ? key.trim() : '';
  const activeLocale = currentLocale.value;
  const bucket =
    hasOwn(dynamicMessagesByLocale, activeLocale) ? dynamicMessagesByLocale[activeLocale] : undefined;
  let resolved = fallback ?? safeKey;
  if (safeKey && bucket && hasOwn(bucket, safeKey)) {
    const dynamicValue = bucket[safeKey];
    if (typeof dynamicValue === 'string' && dynamicValue.length > 0) {
      resolved = dynamicValue;
    }
  }
  return formatMessageTemplate(resolved, params);
}

/**
 * 核心轻量国际化组合式函数（零第三方 i18n 运行时与零扩展依赖）。
 *
 * @returns 只读当前语种、`t(key, fallback?, params?)` 翻译器与 `setLocale` 动作
 */
export function useSolidI18n() {
  return {
    locale: readonly(currentLocale),
    t: translateSolidMessage,
    setLocale: setSolidLocale,
  };
}

/**
 * 注册登录、注销或超管切工作租户后的语言包上下文刷新监听（供可选扩展在运行时注入）。
 *
 * @param listener 上下文变更回调
 * @returns 对称注销函数
 */
export function registerLocaleContextRefreshListener(
  listener: LocaleContextRefreshListener,
): () => void {
  contextRefreshListeners.add(listener);
  return () => {
    contextRefreshListeners.delete(listener);
  };
}

/**
 * 由认证与多租户核心 Store 在身份或租户作用域变化后派发通知（隔离各监听异常，未安装扩展时为空操作）。
 *
 * @param reason 触发上下文变化的来源动作
 */
export async function notifyLocaleContextChanged(
  reason: LocaleContextRefreshReason,
): Promise<void> {
  if (contextRefreshListeners.size === 0) {
    return;
  }
  const snapshot = Array.from(contextRefreshListeners);
  await Promise.allSettled(
    snapshot.map(listener => Promise.resolve().then(() => listener(reason))),
  );
}

/**
 * 重置核心语种薄桥全部内存状态至初始中文基线（专供 Vitest 测试隔离钩子调用）。
 */
export function resetSolidLocaleStateForTest(): void {
  localeLoadSequence += 1;
  currentLocale.value = DEFAULT_LOCALE;
  currentElementLocale.value = zhCn;
  localeRevision.value = 0;
  clearDynamicMessages();
  dynamicMessagesVersion.value = 0;
  contextRefreshListeners.clear();
  syncDocumentLang(DEFAULT_LOCALE);
}
