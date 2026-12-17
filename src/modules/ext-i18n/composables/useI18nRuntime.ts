import { readonly, ref } from 'vue';
import type { Router } from 'vue-router';
import { ElMessage } from 'element-plus';
import { CacheStorage } from '@atengk/core';
import { brandStorageKey, LOCALE_STORAGE_KEY } from '@/config/brand';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { reloadActiveDictCache } from '@/utils/dict';
import { DEFAULT_TENANT_ID } from '@/utils/http';
import {
  bumpLocaleRevision,
  clearDynamicMessages,
  currentLocale,
  DEFAULT_LOCALE,
  normalizeLocaleCode,
  registerDynamicMessages,
  registerLocaleContextRefreshListener,
  setSolidLocale,
  translateSolidMessage,
  type LocaleContextRefreshReason,
} from '@/utils/locale';
import {
  fetchPublicI18nBundle,
  getPublicI18nLanguages,
  type I18nBundleVO,
  type I18nLanguageVO,
} from '../api/i18n';

/**
 * 企业动态多语言扩展前端运行时编排（缓存快照、ETag/304 复用、5 步原地热切换与会话/租户上下文联动）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

const BUNDLE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PUBLIC_LANGUAGES_PATH = '/public/ext/i18n/languages';
const DEFAULT_PUBLIC_BUNDLE_PATH = '/public/ext/i18n/bundle';

interface CachedBundleSnapshot {
  locale: string;
  defaultLocale: string;
  tenantId: string;
  etag: string;
  messages: Record<string, string>;
}

const enabledLanguages = ref<I18nLanguageVO[]>([]);
const defaultLocale = ref<string>(DEFAULT_LOCALE);
const bootstrapped = ref<boolean>(false);
const loading = ref<boolean>(false);
const switching = ref<boolean>(false);

let languagesPath = DEFAULT_PUBLIC_LANGUAGES_PATH;
let bundlePath = DEFAULT_PUBLIC_BUNDLE_PATH;
let bundleStorage: CacheStorage | null = null;
let inflightBootstrap: Promise<void> | null = null;
let unregisterContextListener: (() => void) | null = null;
let activeScopeKey = '';

function getBundleStorage(): CacheStorage {
  if (!bundleStorage) {
    bundleStorage = new CacheStorage({
      namespace: `${brandStorageKey('i18n-bundle')}:`,
      defaultTtlMs: BUNDLE_CACHE_TTL_MS,
    });
  }
  return bundleStorage;
}

function hasStoredUserLocalePreference(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }
  try {
    return Boolean(localStorage.getItem(LOCALE_STORAGE_KEY)?.trim());
  } catch {
    return false;
  }
}

function resolveEffectiveTenantScope(): string {
  const authStore = useAuthStore();
  if (!authStore.isAuthenticated) {
    return DEFAULT_TENANT_ID;
  }
  const tenantStore = useTenantStore();
  return tenantStore.activeTenantId?.trim() || DEFAULT_TENANT_ID;
}

function buildSnapshotCacheKey(tenantId: string, localeCode: string): string {
  return `${tenantId || DEFAULT_TENANT_ID}:${normalizeLocaleCode(localeCode)}`;
}

function readCachedBundle(tenantId: string, localeCode: string): CachedBundleSnapshot | null {
  const snapshot = getBundleStorage().get<CachedBundleSnapshot>(
    buildSnapshotCacheKey(tenantId, localeCode),
  );
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.messages) {
    return null;
  }
  return snapshot;
}

function writeCachedBundle(tenantId: string, requestedLocale: string, bundle: I18nBundleVO): void {
  const storage = getBundleStorage();
  const payload: CachedBundleSnapshot = {
    locale: normalizeLocaleCode(bundle.locale || requestedLocale),
    defaultLocale: normalizeLocaleCode(bundle.defaultLocale || DEFAULT_LOCALE),
    tenantId: bundle.tenantId || tenantId || DEFAULT_TENANT_ID,
    etag: bundle.etag ?? '',
    messages: bundle.messages ?? {},
  };
  storage.set(buildSnapshotCacheKey(tenantId, payload.locale), payload);
  const normalizedReq = normalizeLocaleCode(requestedLocale);
  if (normalizedReq !== payload.locale) {
    storage.set(buildSnapshotCacheKey(tenantId, normalizedReq), payload);
  }
}

function applyMetadataEndpoints(metadata?: Readonly<Record<string, unknown>>): void {
  if (!metadata) {
    return;
  }
  if (typeof metadata.languagesPath === 'string' && metadata.languagesPath.trim()) {
    languagesPath = metadata.languagesPath.trim();
  }
  if (typeof metadata.bundlePath === 'string' && metadata.bundlePath.trim()) {
    bundlePath = metadata.bundlePath.trim();
  }
  if (
    typeof metadata.defaultLocale === 'string' &&
    metadata.defaultLocale.trim() &&
    !hasStoredUserLocalePreference()
  ) {
    defaultLocale.value = normalizeLocaleCode(metadata.defaultLocale);
  }
}

function ensureContextListenerRegistered(): void {
  if (unregisterContextListener) {
    return;
  }
  unregisterContextListener = registerLocaleContextRefreshListener(
    async (reason: LocaleContextRefreshReason) => {
      const authStore = useAuthStore();
      if (reason === 'logout') {
        clearDynamicMessages();
        activeScopeKey = '';
        if (authStore.hasLoginExtension('i18n')) {
          await fetchAndApplyBundle(currentLocale.value, DEFAULT_TENANT_ID, { silent: true });
        } else {
          const cachedPlatform = readCachedBundle(DEFAULT_TENANT_ID, currentLocale.value);
          if (cachedPlatform) {
            registerDynamicMessages(currentLocale.value, cachedPlatform.messages);
          }
        }
        return;
      }

      if (!authStore.hasExtension('i18n')) {
        return;
      }
      const nextTenantId = resolveEffectiveTenantScope();
      await fetchAndApplyBundle(currentLocale.value, nextTenantId, { silent: true });
    },
  );
}

/**
 * 携带本地缓存 `ETag` 请求公开 `UI` 语言包，命中 `304` 复用快照，否则刷新存储并写入核心薄桥。
 */
export async function fetchAndApplyBundle(
  targetLocale: string,
  tenantId: string,
  options?: { force?: boolean; silent?: boolean },
): Promise<boolean> {
  const normalizedTarget = normalizeLocaleCode(targetLocale);
  const cached = options?.force ? null : readCachedBundle(tenantId, normalizedTarget);

  try {
    const result = await fetchPublicI18nBundle({
      lang: normalizedTarget,
      ifNoneMatch: cached?.etag || undefined,
      endpointPath: bundlePath,
    });

    if (result.status === 'not-modified') {
      if (cached) {
        registerDynamicMessages(normalizedTarget, cached.messages);
        if (cached.locale && cached.locale !== normalizedTarget) {
          registerDynamicMessages(cached.locale, cached.messages);
        }
        activeScopeKey = buildSnapshotCacheKey(tenantId, normalizedTarget);
        return true;
      }
      // 极少数未命中本地缓存却收到 304 时，剥离条件头强制补拉一次
      const retry = await fetchPublicI18nBundle({
        lang: normalizedTarget,
        endpointPath: bundlePath,
      });
      if (retry.status === 'ok') {
        writeCachedBundle(tenantId, normalizedTarget, retry.bundle);
        registerDynamicMessages(normalizedTarget, retry.bundle.messages);
        activeScopeKey = buildSnapshotCacheKey(tenantId, normalizedTarget);
        return true;
      }
      return false;
    }

    writeCachedBundle(tenantId, normalizedTarget, result.bundle);
    defaultLocale.value = normalizeLocaleCode(result.bundle.defaultLocale || defaultLocale.value);
    registerDynamicMessages(normalizedTarget, result.bundle.messages);
    if (result.bundle.locale && normalizeLocaleCode(result.bundle.locale) !== normalizedTarget) {
      registerDynamicMessages(result.bundle.locale, result.bundle.messages);
    }
    activeScopeKey = buildSnapshotCacheKey(tenantId, normalizedTarget);
    return true;
  } catch {
    if (cached) {
      registerDynamicMessages(normalizedTarget, cached.messages);
      activeScopeKey = buildSnapshotCacheKey(tenantId, normalizedTarget);
    }
    if (!options?.silent) {
      ElMessage.warning(
        translateSolidMessage(
          'ui.i18n.switcher.loadFailed',
          '语言包加载失败，已使用本地回退文案',
        ),
      );
    }
    return false;
  }
}

/**
 * 刷新公开启用语种列表（供切换器初始化及后台新增/启停语种后即时同步）。
 */
export async function refreshPublicLanguages(): Promise<I18nLanguageVO[]> {
  try {
    const res = await getPublicI18nLanguages({ lang: currentLocale.value }, languagesPath);
    enabledLanguages.value = res.languages ?? [];
    defaultLocale.value = normalizeLocaleCode(res.defaultLocale || DEFAULT_LOCALE);
    return enabledLanguages.value;
  } catch {
    return enabledLanguages.value;
  }
}

/**
 * 按需初始化动态多语言运行时（仅由扩展插槽或管理页挂载触发；未启用扩展时绝不发起网络请求）。
 *
 * @param metadata 登录前 `loginExtensions` 下发的静态运行元数据（可选）
 */
export async function bootstrapI18nRuntime(
  metadata?: Readonly<Record<string, unknown>>,
): Promise<void> {
  applyMetadataEndpoints(metadata);
  ensureContextListenerRegistered();

  const tenantId = resolveEffectiveTenantScope();
  const scopeKey = buildSnapshotCacheKey(tenantId, currentLocale.value);
  if (bootstrapped.value && activeScopeKey === scopeKey && enabledLanguages.value.length > 0) {
    return;
  }
  if (inflightBootstrap) {
    return inflightBootstrap;
  }

  loading.value = true;
  inflightBootstrap = (async () => {
    try {
      const hasUserPref = hasStoredUserLocalePreference();
      const langData = await getPublicI18nLanguages(
        hasUserPref ? { lang: currentLocale.value } : undefined,
        languagesPath,
      );
      enabledLanguages.value = langData.languages ?? [];
      defaultLocale.value = normalizeLocaleCode(langData.defaultLocale || DEFAULT_LOCALE);

      const resolved = normalizeLocaleCode(langData.resolvedLocale || currentLocale.value);
      const activeTarget = hasUserPref ? currentLocale.value : resolved;
      if (activeTarget !== currentLocale.value) {
        await setSolidLocale(activeTarget, { persist: false });
      }
      await fetchAndApplyBundle(activeTarget, tenantId, { silent: true });
      bootstrapped.value = true;
    } catch {
      // 初始化容错回退：若本地存在语言包快照仍尽量恢复 UI 文案
      const fallbackSnap = readCachedBundle(tenantId, currentLocale.value);
      if (fallbackSnap) {
        registerDynamicMessages(currentLocale.value, fallbackSnap.messages);
      }
    } finally {
      loading.value = false;
      inflightBootstrap = null;
    }
  })();

  return inflightBootstrap;
}

/**
 * 严格执行 5 步原地无刷新热切换界面语言（严禁浏览器整页刷新）：
 * 1. 更新本地持久化语种偏好与响应式 `locale`、`html[lang]`；
 * 2. 携带 `If-None-Match` 请求 `/public/ext/i18n/bundle`（命中 `304` 直接复用快照）；
 * 3. 同步更新 Element Plus 与 `@atengk/element-plus` 组件库 Locale；
 * 4. 清空并触发活跃字典/枚举缓存重拉；
 * 5. 已登录态原地重建动态路由与页签，刷新侧栏/面包屑/当前工作区视图并保持当前路由不重载页面。
 *
 * @param targetLocale 目标语种标签
 * @param router 可选 Vue Router 实例
 * @returns 是否成功切换
 */
export async function switchLocale(targetLocale: string, router?: Router): Promise<boolean> {
  const normalizedTarget = normalizeLocaleCode(targetLocale);
  if (switching.value) {
    return false;
  }
  const tenantId = resolveEffectiveTenantScope();
  const isSameLocale = normalizedTarget === currentLocale.value;
  if (isSameLocale && activeScopeKey === buildSnapshotCacheKey(tenantId, normalizedTarget)) {
    return false;
  }

  switching.value = true;
  try {
    // 1 & 3. 同步更新持久化偏好、响应式语种、html[lang] 及 Element Plus / @atengk/element-plus 组件库 Locale
    await setSolidLocale(normalizedTarget);

    // 2. 携带 If-None-Match 拉取目标语言包（304 复用快照，200 更新快照并写入薄桥）
    await fetchAndApplyBundle(normalizedTarget, tenantId);

    // 4. 清空并重拉活跃字典与枚举缓存
    await reloadActiveDictCache();

    // 5. 已登录且已初始化态原地重建动态路由、页签标题并递增视图修订版本
    const authStore = useAuthStore();
    if (authStore.isAuthenticated && authStore.isInitialized) {
      const permissionStore = usePermissionStore();
      await permissionStore.buildRoutes(router);
      permissionStore.syncExtensionProtectedRoutes(router, authStore.enabledExtensions);
      bumpLocaleRevision();
    }

    ElMessage.success(translateSolidMessage('ui.i18n.switcher.switched', '语言已切换'));
    return true;
  } finally {
    switching.value = false;
  }
}

/**
 * 在管理台修改词条/覆写/还原/刷新缓存后，按需使本地语言包缓存失效并即时重拉当前激活语种包。
 *
 * @param affectedLocale 受影响的语种（省略或为空时固定重载当前语种）
 */
export async function reloadActiveBundleAfterMutation(affectedLocale?: string): Promise<void> {
  const tenantId = resolveEffectiveTenantScope();
  const active = currentLocale.value;
  if (!affectedLocale || normalizeLocaleCode(affectedLocale) === active) {
    getBundleStorage().remove(buildSnapshotCacheKey(tenantId, active));
    await fetchAndApplyBundle(active, tenantId, { force: true, silent: true });
  }
}

/**
 * 提供多语言切换器及管理视图共享的只读响应式运行时句柄。
 */
export function useI18nRuntime() {
  return {
    currentLocale: readonly(currentLocale),
    defaultLocale: readonly(defaultLocale),
    enabledLanguages: readonly(enabledLanguages),
    bootstrapped: readonly(bootstrapped),
    loading: readonly(loading),
    switching: readonly(switching),
    bootstrapI18nRuntime,
    refreshPublicLanguages,
    switchLocale,
    reloadActiveBundleAfterMutation,
  };
}

/**
 * 清空 `ext-i18n` 运行时模块缓存与内存态（专供 Vitest 测试隔离使用）。
 */
export function resetI18nRuntimeForTest(): void {
  if (unregisterContextListener) {
    unregisterContextListener();
    unregisterContextListener = null;
  }
  bundleStorage?.clear();
  bundleStorage = null;
  enabledLanguages.value = [];
  defaultLocale.value = DEFAULT_LOCALE;
  bootstrapped.value = false;
  loading.value = false;
  switching.value = false;
  languagesPath = DEFAULT_PUBLIC_LANGUAGES_PATH;
  bundlePath = DEFAULT_PUBLIC_BUNDLE_PATH;
  inflightBootstrap = null;
  activeScopeKey = '';
}
