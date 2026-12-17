import { computed, type ComputedRef } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { solidSlotRegistry } from './registry';
import type { ResolvedExtensionSlot, SolidSlotContext, SolidSlotTarget } from './types';

/**
 * 核心壳位插槽上下文与响应式插槽解析组合式函数。
 * 统一绑定认证、租户切换与权限 Store 真源，在未就绪、切换租户窗口与零菜单账号态严格 Fail-Closed。
 *
 * @author Ateng
 * @since 2026-12-03
 */

/**
 * 构造面向扩展插槽组件的只读能力上下文（按登录前/登录后模式自动隔离数据来源）。
 *
 * @param mode 上下文模式（'login' 消费 login-config，'authenticated' 消费 info 与权限状态）
 * @returns 响应式只读能力上下文计算属性
 */
export function useExtensionSlotContext(
  mode: 'login' | 'authenticated',
): ComputedRef<SolidSlotContext> {
  const authStore = useAuthStore();
  const permissionStore = usePermissionStore();
  const tenantStore = useTenantStore();

  return computed<SolidSlotContext>(() => {
    if (mode === 'login') {
      const metadataMap: Record<string, Readonly<Record<string, unknown>>> = {};
      const ids: string[] = [];
      for (const ext of authStore.loginExtensions) {
        ids.push(ext.id);
        metadataMap[ext.id] = ext.metadata;
      }
      return {
        enabledExtensions: ids,
        loginExtensionMetadata: metadataMap,
        enabledGrantTypes: authStore.enabledGrantTypes,
        tenantEnabled: authStore.tenantEnabled,
        roles: [],
        permissions: [],
        hasExtension: extensionId => authStore.hasLoginExtension(extensionId),
        hasRole: () => false,
        hasPermission: () => false,
      };
    }

    const hydrationPending =
      !authStore.isAuthenticated ||
      !authStore.isInitialized ||
      tenantStore.switching ||
      !permissionStore.routesLoaded;

    if (hydrationPending) {
      return {
        enabledExtensions: [],
        loginExtensionMetadata: {},
        enabledGrantTypes: authStore.enabledGrantTypes,
        tenantEnabled: authStore.tenantEnabled,
        roles: [],
        permissions: [],
        zeroMenuRestricted: true,
        hasExtension: () => false,
        hasRole: () => false,
        hasPermission: () => false,
      };
    }

    if (!permissionStore.hasAccessibleMenus) {
      return {
        enabledExtensions: authStore.enabledExtensions,
        loginExtensionMetadata: {},
        enabledGrantTypes: authStore.enabledGrantTypes,
        tenantEnabled: authStore.tenantEnabled,
        roles: [],
        permissions: [],
        zeroMenuRestricted: true,
        hasExtension: extensionId => authStore.hasExtension(extensionId),
        hasRole: () => false,
        hasPermission: () => false,
      };
    }

    return {
      enabledExtensions: authStore.enabledExtensions,
      loginExtensionMetadata: {},
      enabledGrantTypes: authStore.enabledGrantTypes,
      tenantEnabled: authStore.tenantEnabled,
      roles: authStore.roles,
      permissions: authStore.permissions,
      zeroMenuRestricted: false,
      hasExtension: extensionId => authStore.hasExtension(extensionId),
      hasRole: (role, matchMode) => authStore.hasRole(role, matchMode),
      hasPermission: (code, matchMode) => authStore.hasPermission(code, matchMode),
    };
  });
}

/**
 * 解析指定核心壳位下按当前能力上下文生效且已排序的异步扩展插槽列表。
 *
 * @param target 核心壳位标识或返回壳位标识的 getter
 * @returns 插槽上下文、解析后插槽集合与异步组件获取器
 */
export function useResolvedExtensionSlots(
  target: SolidSlotTarget | (() => SolidSlotTarget),
) {
  const resolveTarget = typeof target === 'function' ? target : () => target;
  const resolvedTarget = resolveTarget();
  const effectiveMode: 'login' | 'authenticated' =
    resolvedTarget === 'login-header-right' ||
    resolvedTarget === 'login-tab' ||
    resolvedTarget === 'login-extra' ||
    resolvedTarget === 'login-challenge'
      ? 'login'
      : 'authenticated';
  const slotContext = useExtensionSlotContext(effectiveMode);

  const resolvedSlots = computed<ResolvedExtensionSlot[]>(() =>
    solidSlotRegistry.resolveSlots(resolveTarget(), slotContext.value),
  );

  return {
    slotContext,
    resolvedSlots,
    getSlotComponent: solidSlotRegistry.getAsyncComponent,
  };
}
