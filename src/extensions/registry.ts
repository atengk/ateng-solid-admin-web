import { defineAsyncComponent, markRaw, shallowRef, type Component } from 'vue';
import type { RouteMeta, RouteRecordRaw } from 'vue-router';
import { normalizeExtensionId, normalizeExtensionIds } from '@/api/auth';
import {
  SOLID_SLOT_TARGETS,
  type ResolvedExtensionSlot,
  type SolidExtensionSlot,
  type SolidModuleDescriptor,
  type SolidSlotContext,
  type SolidSlotLoader,
  type SolidSlotTarget,
} from './types';

/**
 * 可插拔扩展模块描述符自动发现与三处核心壳位异步插槽注册表。
 * 严格遵循零核心静态导入原则，仅通过非业务硬编码 Glob 扫描 `src/modules/<ext>/index.ts`。
 *
 * @author Ateng
 * @since 2026-12-03
 */

const EXTENSION_MODULES = import.meta.glob<Record<string, unknown>>('../modules/*/index.ts', {
  eager: true,
});

const EXTENSION_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const DEFAULT_SLOT_ORDER = 100;
const VALID_SLOT_TARGET_SET = new Set<string>(SOLID_SLOT_TARGETS);

interface CachedAsyncComponent {
  loader: SolidSlotLoader;
  component: Component;
}

function isSolidSlotTarget(rawTarget: unknown): rawTarget is SolidSlotTarget {
  return typeof rawTarget === 'string' && VALID_SLOT_TARGET_SET.has(rawTarget);
}

function normalizeSlots(rawSlots: unknown): SolidExtensionSlot[] {
  if (!Array.isArray(rawSlots)) {
    return [];
  }
  const seen = new Set<string>();
  const normalized: SolidExtensionSlot[] = [];

  for (const candidate of rawSlots) {
    if (!candidate || typeof candidate !== 'object') {
      continue;
    }
    const slot = candidate as Partial<SolidExtensionSlot>;
    if (!isSolidSlotTarget(slot.target)) {
      continue;
    }
    const key = typeof slot.key === 'string' ? slot.key.trim() : '';
    if (!key || typeof slot.loader !== 'function') {
      continue;
    }
    const dedupeKey = `${slot.target}:${key}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    normalized.push({
      target: slot.target,
      key,
      label: typeof slot.label === 'string' && slot.label.trim() ? slot.label.trim() : key,
      order:
        typeof slot.order === 'number' && Number.isFinite(slot.order)
          ? slot.order
          : DEFAULT_SLOT_ORDER,
      loader: slot.loader,
      isAvailable: typeof slot.isAvailable === 'function' ? slot.isAvailable : undefined,
      allowZeroMenuAuth: slot.allowZeroMenuAuth === true ? true : undefined,
    });
  }

  return normalized;
}

function normalizeRoutePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return '/';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function attachRouteMeta(
  route: RouteRecordRaw,
  extraMeta: Partial<RouteMeta>,
  fallbackName: string,
  normalizeTopLevelPath: boolean,
): RouteRecordRaw {
  const nextMeta: RouteMeta = {
    ...(route.meta ?? {}),
    ...extraMeta,
  };
  const nextChildren = Array.isArray(route.children)
    ? route.children.map((child, idx) =>
        attachRouteMeta(child, extraMeta, `${fallbackName}_Child_${idx}`, false),
      )
    : undefined;

  return {
    ...route,
    path: normalizeTopLevelPath ? normalizeRoutePath(route.path) : route.path,
    name: route.name ?? fallbackName,
    meta: nextMeta,
    ...(nextChildren ? { children: nextChildren } : {}),
  } as RouteRecordRaw;
}

function normalizeDescriptor(raw: unknown): SolidModuleDescriptor | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Partial<SolidModuleDescriptor>;
  const id = normalizeExtensionId(candidate.id);
  if (!id || !EXTENSION_ID_PATTERN.test(id)) {
    return null;
  }
  return {
    id,
    name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim() : id,
    publicRoutes: Array.isArray(candidate.publicRoutes) ? [...candidate.publicRoutes] : [],
    protectedRoutes: Array.isArray(candidate.protectedRoutes) ? [...candidate.protectedRoutes] : [],
    slots: normalizeSlots(candidate.slots),
  };
}

function collectDiscoveredDescriptors(): SolidModuleDescriptor[] {
  const discovered: SolidModuleDescriptor[] = [];
  const seenIds = new Set<string>();

  for (const modExports of Object.values(EXTENSION_MODULES)) {
    const rawDescriptor = modExports?.default ?? modExports?.moduleDescriptor;
    const normalized = normalizeDescriptor(rawDescriptor);
    if (normalized && !seenIds.has(normalized.id)) {
      seenIds.add(normalized.id);
      discovered.push(normalized);
    }
  }

  return discovered;
}

function safeEvaluateAvailability(
  moduleId: string,
  slotKey: string,
  predicate: ((context: SolidSlotContext) => boolean) | undefined,
  context: SolidSlotContext,
): boolean {
  if (!predicate) {
    return true;
  }
  try {
    return Boolean(predicate(context));
  } catch (error) {
    console.warn(`[extension:${moduleId}] slot "${slotKey}" isAvailable 裁决异常，已安全降级隐藏`, error);
    return false;
  }
}

/**
 * 创建独立可插拔扩展插槽注册表实例（支持生产态自动扫描与单测隔离实例注入）。
 *
 * @param initialDescriptors 初始模块描述符列表
 * @returns 注册表管理、插槽解析与异步组件获取 API 对象
 */
export function createSolidSlotRegistry(initialDescriptors: readonly SolidModuleDescriptor[] = []) {
  const baselineDescriptors: SolidModuleDescriptor[] = [];
  const baselineIds = new Set<string>();
  for (const item of initialDescriptors) {
    const normalized = normalizeDescriptor(item);
    if (normalized && !baselineIds.has(normalized.id)) {
      baselineIds.add(normalized.id);
      baselineDescriptors.push(normalized);
    }
  }

  const modulesRef = shallowRef<SolidModuleDescriptor[]>([...baselineDescriptors]);
  const asyncComponentCache = new Map<string, CachedAsyncComponent>();

  function clearCachedComponentsForModule(moduleId: string): void {
    const prefix = `${moduleId}:`;
    for (const cacheKey of asyncComponentCache.keys()) {
      if (cacheKey.startsWith(prefix)) {
        asyncComponentCache.delete(cacheKey);
      }
    }
  }

  /**
   * 注册或替换指定扩展模块描述符（重复 ID 幂等替换）。
   *
   * @param descriptor 扩展模块描述符
   * @returns 校验通过并写入注册表时返回 true，非法描述符返回 false
   */
  function registerModule(descriptor: SolidModuleDescriptor): boolean {
    const normalized = normalizeDescriptor(descriptor);
    if (!normalized) {
      return false;
    }
    clearCachedComponentsForModule(normalized.id);
    const nextList = modulesRef.value.filter(item => item.id !== normalized.id);
    nextList.push(normalized);
    modulesRef.value = nextList;
    return true;
  }

  /**
   * 按目标壳位与当前能力上下文筛选、排序可挂载扩展插槽（后端未启用一律 Fail-Closed 过滤）。
   *
   * @param target 核心壳位标识
   * @param context 当前能力上下文
   * @returns 排序后的可执行插槽列表（空集合兜底）
   */
  function resolveSlots(
    target: SolidSlotTarget,
    context: SolidSlotContext,
  ): ResolvedExtensionSlot[] {
    if (!isSolidSlotTarget(target)) {
      return [];
    }
    const matched: ResolvedExtensionSlot[] = [];

    for (const mod of modulesRef.value) {
      if (!context.hasExtension(mod.id)) {
        continue;
      }
      for (const slot of mod.slots ?? []) {
        if (slot.target !== target) {
          continue;
        }
        if (
          context.zeroMenuRestricted &&
          !(target === 'profile-tab' && slot.allowZeroMenuAuth === true)
        ) {
          continue;
        }
        if (!safeEvaluateAvailability(mod.id, slot.key, slot.isAvailable, context)) {
          continue;
        }
        matched.push({
          moduleId: mod.id,
          target: slot.target,
          key: slot.key,
          label: slot.label ?? slot.key,
          order: slot.order ?? DEFAULT_SLOT_ORDER,
          loader: slot.loader,
          isAvailable: slot.isAvailable,
          allowZeroMenuAuth: slot.allowZeroMenuAuth,
        });
      }
    }

    return matched.sort((left, right) => left.order - right.order);
  }

  /**
   * 为已解析插槽返回缓存的 Vue 异步组件包装器（仅在真实渲染挂载时才触发 loader 下载）。
   *
   * @param slot 已解析插槽项
   * @returns markRaw 包装的异步组件定义
   */
  function getAsyncComponent(
    slot: Pick<ResolvedExtensionSlot, 'moduleId' | 'target' | 'key' | 'loader'>,
  ): Component {
    const cacheKey = `${slot.moduleId}:${slot.target}:${slot.key}`;
    const existing = asyncComponentCache.get(cacheKey);
    if (existing && existing.loader === slot.loader) {
      return existing.component;
    }
    const asyncComponent = markRaw(
      defineAsyncComponent({
        loader: async () => {
          const loaded = await slot.loader();
          if (loaded && typeof loaded === 'object' && 'default' in loaded) {
            return loaded.default;
          }
          return loaded;
        },
        suspensible: false,
      }),
    );
    asyncComponentCache.set(cacheKey, {
      loader: slot.loader,
      component: asyncComponent,
    });
    return asyncComponent;
  }

  /**
   * 收集已注册模块的免登录公开路由（自动补齐 `public: true` 与归属标记）。
   *
   * @returns 附带匿名放行元信息的路由配置数组
   */
  function getPublicRoutes(): RouteRecordRaw[] {
    const routes: RouteRecordRaw[] = [];
    for (const mod of modulesRef.value) {
      const publicRoutes = mod.publicRoutes ?? [];
      publicRoutes.forEach((route, index) => {
        routes.push(
          attachRouteMeta(
            route,
            { public: true, extensionPublic: true, extensionId: mod.id },
            `ExtPublic_${mod.id}_${index}`,
            true,
          ),
        );
      });
    }
    return routes;
  }

  /**
   * 仅针对后端已启用的扩展收集受保护静态扩展路由（自动补齐 `requiresAuth: true`）。
   *
   * @param enabledExtensions 后端返回的已启用扩展 ID 列表
   * @returns 仅包含已启用扩展的受保护静态路由配置数组
   */
  function getProtectedRoutes(enabledExtensions?: readonly string[]): RouteRecordRaw[] {
    const enabledSet = new Set(normalizeExtensionIds(enabledExtensions));
    if (enabledSet.size === 0) {
      return [];
    }
    const routes: RouteRecordRaw[] = [];
    for (const mod of modulesRef.value) {
      if (!enabledSet.has(mod.id)) {
        continue;
      }
      const protectedRoutes = mod.protectedRoutes ?? [];
      protectedRoutes.forEach((route, index) => {
        routes.push(
          attachRouteMeta(
            route,
            { requiresAuth: true, extensionId: mod.id },
            `ExtProtected_${mod.id}_${index}`,
            true,
          ),
        );
      });
    }
    return routes;
  }

  /**
   * 恢复至启动扫描基线描述符并清空异步组件缓存（供测试隔离钩子调用）。
   */
  function reset(): void {
    asyncComponentCache.clear();
    modulesRef.value = [...baselineDescriptors];
  }

  return {
    registerModule,
    resolveSlots,
    getAsyncComponent,
    getPublicRoutes,
    getProtectedRoutes,
    reset,
  };
}

/**
 * 全局共享的可插拔扩展插槽注册表单例。
 */
export const solidSlotRegistry = createSolidSlotRegistry(collectDiscoveredDescriptors());
