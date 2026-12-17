import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Router } from 'vue-router';
import { DictManager } from '@atengk/element-plus';
import { useAuth, type PermissionMatchMode } from '@atengk/vue';
import {
  getAuthInfo,
  getLoginConfig,
  login as loginApi,
  logout as logoutApi,
  normalizeExtensionId,
  normalizeExtensionIds,
  type AdminLoginRequest,
  type AdminLoginVO,
  type AdminProfileVO,
  type LoginConfigVO,
  type LoginExtensionVO,
} from '@/api/auth';
import { adminAuthManager, DEFAULT_TENANT_ID, resetSessionExpiredCooldown } from '@/utils/http';
import { clearTrackedDictCodes } from '@/utils/dict';
import { notifyLocaleContextChanged } from '@/utils/locale';
import { useAppStore } from '@/stores/app';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';

import { PASSWORD_REMINDER_DISMISS_PREFIX, TENANT_ENABLED_STORAGE_KEY } from '@/config/brand';

export { PASSWORD_REMINDER_DISMISS_PREFIX, TENANT_ENABLED_STORAGE_KEY };
const SUPER_ADMIN_ROLES = ['super_admin'];

function clearPasswordReminderDismissals(): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  try {
    const keysToRemove: string[] = [];
    for (let idx = 0; idx < sessionStorage.length; idx += 1) {
      const key = sessionStorage.key(idx);
      if (key && key.startsWith(PASSWORD_REMINDER_DISMISS_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(key => sessionStorage.removeItem(key));
  } catch {
    // 会话存储受限时静默忽略
  }
}

function readStoredTenantEnabledState(): { value: boolean; known: boolean } {
  if (typeof localStorage === 'undefined') {
    return { value: false, known: false };
  }
  try {
    const raw = localStorage.getItem(TENANT_ENABLED_STORAGE_KEY);
    if (raw === 'true' || raw === 'false') {
      return { value: raw === 'true', known: true };
    }
    return { value: false, known: false };
  } catch {
    return { value: false, known: false };
  }
}

function writeStoredTenantEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(TENANT_ENABLED_STORAGE_KEY, String(enabled));
  } catch {
    // 存储空间受限或无权限时静默忽略
  }
}

/**
 * 认证与权限 Pinia Setup Store。
 * 直接代理 @atengk/vue useAuth 底层 WeakMap 响应式状态，保证与 v-permission / v-role 指令单源零漂移。
 *
 * @author Ateng
 * @since 2026-11-25
 */
export const useAuthStore = defineStore('auth', () => {
  const auth = useAuth<AdminProfileVO>({
    authManager: adminAuthManager,
    superAdminRoles: SUPER_ADMIN_ROLES,
  });

  const storedTenantState = readStoredTenantEnabledState();
  const isInitialized = ref<boolean>(false);
  const tenantEnabled = ref<boolean>(storedTenantState.value);
  const tenantEnabledKnown = ref<boolean>(storedTenantState.known);
  const loginConfig = ref<LoginConfigVO | null>(null);
  const enabledGrantTypes = computed<string[]>(() => loginConfig.value?.enabledGrantTypes ?? []);
  const loginExtensions = computed<LoginExtensionVO[]>(
    () => loginConfig.value?.loginExtensions ?? [],
  );
  const enabledExtensions = computed<string[]>(() =>
    normalizeExtensionIds(auth.user.value?.enabledExtensions),
  );

  /**
   * 同步更新多租户功能开关状态（来源于 /admin/auth/login-config、/admin/auth/captcha、/admin/auth/info 真源或运行期兜底推断）。
   *
   * @param enabled 是否开启 SaaS 多租户
   */
  function setTenantEnabled(enabled: boolean): void {
    tenantEnabled.value = enabled;
    tenantEnabledKnown.value = true;
    writeStoredTenantEnabled(enabled);
  }

  /**
   * 拉取匿名登录前置最小能力配置并同步更新多租户开关状态与登录前扩展元数据。
   *
   * @returns 归一化后的登录前置能力配置
   */
  async function fetchLoginConfig(): Promise<LoginConfigVO> {
    const config = await getLoginConfig();
    loginConfig.value = config;
    setTenantEnabled(config.tenantEnabled);
    return config;
  }

  /**
   * 读取指定登录前扩展在 login-config 下发的公开元数据条目。
   *
   * @param extensionId 扩展唯一标识
   */
  function getLoginExtension(extensionId: string): LoginExtensionVO | undefined {
    const normalized = normalizeExtensionId(extensionId);
    if (!normalized) {
      return undefined;
    }
    return loginExtensions.value.find(item => item.id === normalized);
  }

  /**
   * 判断登录前是否声明启用了指定扩展。
   *
   * @param extensionId 扩展唯一标识
   */
  function hasLoginExtension(extensionId: string): boolean {
    return getLoginExtension(extensionId) !== undefined;
  }

  /**
   * 判断当前已登录账号在归属租户套餐与运行态下是否启用了指定扩展。
   *
   * @param extensionId 扩展唯一标识
   */
  function hasExtension(extensionId: string): boolean {
    const normalized = normalizeExtensionId(extensionId);
    return Boolean(normalized) && enabledExtensions.value.includes(normalized);
  }

  function inferTenantEnabledFromId(tenantId?: string | null): void {
    if (tenantId && tenantId !== DEFAULT_TENANT_ID && !tenantEnabled.value) {
      setTenantEnabled(true);
    }
  }

  /**
   * 执行管理端登录并将返回令牌与租户 ID 写入三单例上下文；
   * 若响应命中二阶段认证挑战（mfaRequired=true）则原样透传且严禁写入任何本地会话态。
   *
   * @param dto 登录表单载荷
   * @returns 服务端签发令牌与生效租户摘要或二阶段挑战载荷
   */
  async function login(dto: AdminLoginRequest): Promise<AdminLoginVO> {
    const result = await loginApi(dto);
    if (result.mfaRequired) {
      return result;
    }
    const tokenValue = result.tokenValue?.trim();
    if (!tokenValue) {
      throw new Error('服务端未返回有效的管理端访问令牌');
    }

    resetSessionExpiredCooldown();
    const effectiveTenantId = result.tenantId?.trim() || DEFAULT_TENANT_ID;
    inferTenantEnabledFromId(effectiveTenantId);

    useTenantStore().recordLoginTenant(effectiveTenantId, result.tenantName);
    clearPasswordReminderDismissals();
    auth.login({ token: tokenValue });
    isInitialized.value = false;
    return result;
  }

  /**
   * 从 /admin/auth/info 拉取当前用户摘要、角色与扁平权限集合，并同步更新租户上下文。
   *
   * @returns 最新认证身份摘要
   */
  async function fetchUserInfo(): Promise<AdminProfileVO> {
    const profile = await getAuthInfo();
    const roles = profile.roles ?? [];
    const permissions = profile.permissions ?? [];
    const normalizedExtensions = normalizeExtensionIds(profile.enabledExtensions);

    if (typeof profile.tenantEnabled === 'boolean') {
      setTenantEnabled(profile.tenantEnabled);
    } else {
      inferTenantEnabledFromId(profile.tenantId);
    }

    auth.setUser({
      ...profile,
      roles,
      permissions,
      enabledExtensions: normalizedExtensions,
    });
    auth.setRoles(roles);
    auth.setPermissions(permissions);
    useTenantStore().initForUser(profile);
    isInitialized.value = true;
    if (!useTenantStore().switching) {
      void notifyLocaleContextChanged('login');
    }
    return profile;
  }

  /**
   * 清理登录前置最小能力配置（用于注销会话或配置拉取失败防残留）。
   */
  function clearLoginConfig(): void {
    loginConfig.value = null;
  }

  /**
   * 同步执行全端本地会话清理：清除认证态、租户复位 '0'、清空字典缓存并卸载动态路由与页签。
   *
   * @param router 可选 Vue Router 实例（传入时逐一移除动态路由）
   */
  function clearLocalSession(router?: Router): void {
    auth.logout();
    isInitialized.value = false;
    clearLoginConfig();
    clearPasswordReminderDismissals();
    useTenantStore().resetLocalTenant();
    DictManager.clearCache();
    clearTrackedDictCodes();
    useAppStore().resetNonAffixTabs();
    usePermissionStore().resetRoutes(router);
    void notifyLocaleContextChanged('logout');
  }

  /**
   * 注销登录态并在传入路由实例时重定向至 /login（可选携带 redirect 目标）。
   *
   * @param opts 注销参数（remote=false 时跳过服务端注销请求；支持指定 router 与 redirect）
   */
  async function logout(opts?: {
    remote?: boolean;
    redirect?: string;
    router?: Router;
  }): Promise<void> {
    const hasToken = Boolean(auth.token.value || adminAuthManager.getToken());
    if (opts?.remote !== false && hasToken) {
      try {
        await logoutApi();
      } catch {
        // 会话若已过期或网络故障，仍须继续执行本地彻底清理
      }
    }

    clearLocalSession(opts?.router);

    if (opts?.router) {
      const redirect = opts.redirect?.trim();
      await opts.router.replace({
        path: '/login',
        query: redirect && redirect !== '/login' ? { redirect } : undefined,
      });
    }
  }

  /**
   * 校验细粒度权限编码（支持通配符匹配，super_admin 全局放行）。
   *
   * @param code 单个权限标识或权限标识集合
   * @param mode 数组匹配模式（默认 'some'）
   * @returns 是否校验通过
   */
  function hasPermission(code: string | string[], mode?: PermissionMatchMode): boolean {
    return auth.hasPermission(code, mode);
  }

  /**
   * 严格校验用户真实拥有角色编码（super_admin 角色亦按真实数组匹配，不触发免检）。
   *
   * @param role 单个角色编码或角色编码集合
   * @param mode 数组匹配模式（默认 'some'）
   * @returns 是否持有对应角色
   */
  function hasRole(role: string | string[], mode?: PermissionMatchMode): boolean {
    return auth.hasRole(role, mode);
  }

  /**
   * 局部更新当前内存登录用户的展示摘要字段（如昵称、头像 URL 或改密提醒标记），保持顶栏与工作台单源同步。
   *
   * @param patch 待更新的局部摘要字段
   */
  function updateUserSummary(patch: Partial<AdminProfileVO>): void {
    if (!auth.user.value) {
      return;
    }
    const nextExtensions = normalizeExtensionIds(
      patch.enabledExtensions ?? auth.user.value.enabledExtensions,
    );
    auth.setUser({
      ...auth.user.value,
      roles: [...auth.user.value.roles],
      permissions: [...auth.user.value.permissions],
      ...patch,
      enabledExtensions: nextExtensions,
    });
  }

  /**
   * 直接向底层 authManager 同步刷新令牌（供测试或外部初始化补齐 Token 状态）。
   */
  function syncTokenFromManager(): void {
    const persisted = adminAuthManager.getToken();
    if (persisted && auth.token.value !== persisted) {
      auth.login({
        token: persisted,
        roles: [...auth.roles.value],
        permissions: [...auth.permissions.value],
        user: auth.user.value as AdminProfileVO | undefined,
      });
    }
  }

  return {
    token: auth.token,
    isAuthenticated: auth.isAuthenticated,
    user: auth.user,
    roles: auth.roles,
    permissions: auth.permissions,
    isInitialized,
    tenantEnabled,
    tenantEnabledKnown,
    loginConfig,
    enabledGrantTypes,
    loginExtensions,
    enabledExtensions,
    setTenantEnabled,
    fetchLoginConfig,
    clearLoginConfig,
    getLoginExtension,
    hasLoginExtension,
    hasExtension,
    login,
    fetchUserInfo,
    logout,
    clearLocalSession,
    hasPermission,
    hasRole,
    updateUserSummary,
    syncTokenFromManager,
  };
});
