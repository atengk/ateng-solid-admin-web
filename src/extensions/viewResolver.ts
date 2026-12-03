import type { RouteComponent } from 'vue-router';
import type { AsyncRouteView } from './types';

/**
 * 动态路由视图扫描与扩展模块路径归一化解析器。
 * 同时扫描核心 `src/views/**` 与可插拔扩展 `src/modules/<ext>/views/**`，并将扩展视图统一映射为 `ext/<id>/<page>/index`。
 *
 * @author Ateng
 * @since 2026-12-03
 */

const CORE_VIEW_MODULES = import.meta.glob<RouteComponent>('../views/**/*.vue') as Record<
  string,
  AsyncRouteView
>;
const EXTENSION_VIEW_MODULES = import.meta.glob<RouteComponent>(
  '../modules/*/views/**/*.vue',
) as Record<string, AsyncRouteView>;

const FALLBACK_NOT_FOUND_VIEW: AsyncRouteView = () => import('@/views/error/404.vue');
const CORE_VIEW_GLOB_PATTERN = /^\.\.\/views\/(.+)\.vue$/i;
const EXTENSION_VIEW_GLOB_PATTERN = /^\.\.\/modules\/ext-([a-z0-9][a-z0-9-]*)\/views\/(.+)\.vue$/i;
const EXTENSION_COMPONENT_PREFIX_PATTERN = /^ext\/([^/]+)(.*)$/i;

const extraExtensionViewModules: Record<string, AsyncRouteView> = {};

function toPosixPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/');
}

/**
 * 归一化后端菜单下发的视图组件短路径（去除前导斜杠与 `.vue` 后缀）。
 *
 * @param rawComponent 后端 `sys_menu.component` 原始值
 * @returns 归一化短路径；为空时返回 undefined
 */
export function normalizeViewKey(rawComponent?: string | null): string | undefined {
  if (!rawComponent) {
    return undefined;
  }
  const trimmed = toPosixPath(rawComponent)
    .trim()
    .replace(/^\/+/, '')
    .replace(/\.vue$/i, '')
    .replace(/\/+$/, '');
  return trimmed || undefined;
}

/**
 * 将扩展模块 Vite Glob 路径（如 `src/modules/ext-<id>/views/index.vue`）归一化为统一短路径（`ext/<id>/<page>`）。
 *
 * @param globPath `import.meta.glob` 生成的相对模块键名
 * @returns 归一化短路径（`ext/<id>/<page>`）；不匹配扩展视图目录约定时返回 undefined
 */
export function normalizeExtensionModuleViewKey(globPath: string): string | undefined {
  const normalized = toPosixPath(globPath).trim();
  const matched = EXTENSION_VIEW_GLOB_PATTERN.exec(normalized);
  if (!matched) {
    return undefined;
  }
  const extensionId = matched[1]?.toLowerCase();
  const relativeViewPath = matched[2]?.replace(/^\/+|\/+$/g, '');
  if (!extensionId || !relativeViewPath) {
    return undefined;
  }
  return `ext/${extensionId}/${relativeViewPath}`;
}

/**
 * 构建核心视图与扩展模块视图的合并查找表（核心视图优先级高于扩展视图，防止同键覆盖）。
 *
 * @param coreModules 核心视图 Glob 映射表
 * @param extensionModules 扩展模块视图 Glob 映射表
 * @returns 规范化短路径到异步组件加载器的只读映射
 */
export function buildDynamicViewLookup(
  coreModules: Record<string, AsyncRouteView>,
  extensionModules: Record<string, AsyncRouteView>,
): Map<string, AsyncRouteView> {
  const lookup = new Map<string, AsyncRouteView>();

  for (const [globPath, loader] of Object.entries(coreModules)) {
    const matched = CORE_VIEW_GLOB_PATTERN.exec(toPosixPath(globPath).trim());
    const coreKey = matched?.[1]?.replace(/^\/+|\/+$/g, '');
    if (coreKey && typeof loader === 'function') {
      lookup.set(coreKey, loader);
    }
  }

  for (const [globPath, loader] of Object.entries(extensionModules)) {
    const extKey = normalizeExtensionModuleViewKey(globPath);
    if (extKey && typeof loader === 'function' && !lookup.has(extKey)) {
      lookup.set(extKey, loader);
    }
  }

  return lookup;
}

let activeViewLookup: Map<string, AsyncRouteView> = buildDynamicViewLookup(
  CORE_VIEW_MODULES,
  EXTENSION_VIEW_MODULES,
);

function rebuildActiveViewLookup(): void {
  activeViewLookup = buildDynamicViewLookup(CORE_VIEW_MODULES, {
    ...EXTENSION_VIEW_MODULES,
    ...extraExtensionViewModules,
  });
}

function findInLookup(
  lookup: ReadonlyMap<string, AsyncRouteView>,
  candidateKey: string,
): AsyncRouteView | undefined {
  return lookup.get(candidateKey) ?? lookup.get(`${candidateKey}/index`);
}

/**
 * 解析动态菜单对应的异步视图组件；支持核心短路径与 `ext/<id>/<page>/index`，未命中安全降级至 404 兜底页。
 *
 * @param rawComponent 后端 `sys_menu.component` 字段值
 * @param lookup 可选自定义查找表（缺省使用全局扫描映射）
 * @returns 动态路由组件异步加载函数
 */
export function resolveDynamicViewComponent(
  rawComponent?: string | null,
  lookup: ReadonlyMap<string, AsyncRouteView> = activeViewLookup,
): AsyncRouteView {
  const normalized = normalizeViewKey(rawComponent);
  if (!normalized) {
    return FALLBACK_NOT_FOUND_VIEW;
  }

  const directMatched = findInLookup(lookup, normalized);
  if (directMatched) {
    return directMatched;
  }

  // 对 ext/<id>/... 的前两段域标识做小写归一兜底匹配
  const prefixMatched = EXTENSION_COMPONENT_PREFIX_PATTERN.exec(normalized);
  if (prefixMatched) {
    const lowered = `ext/${prefixMatched[1]?.toLowerCase()}${prefixMatched[2] ?? ''}`;
    if (lowered !== normalized) {
      const normalizedMatched = findInLookup(lookup, lowered);
      if (normalizedMatched) {
        return normalizedMatched;
      }
    }
  }

  return FALLBACK_NOT_FOUND_VIEW;
}

/**
 * 注册额外的合成扩展视图模块映射（仅供离线单元测试模拟扩展目录使用）。
 *
 * @param modules 相对 `src/` 的扩展 Glob 路径与异步组件映射（`../modules/...`）
 */
export function registerExtraViewModules(modules: Record<string, AsyncRouteView>): void {
  for (const [globPath, loader] of Object.entries(modules)) {
    const normalizedPath = toPosixPath(globPath).trim();
    if (normalizedPath.startsWith('../modules/')) {
      extraExtensionViewModules[normalizedPath] = loader;
    }
  }
  rebuildActiveViewLookup();
}

/**
 * 清理全部测试注入的额外视图模块，还原至编译期扫描基线。
 */
export function resetExtraViewModules(): void {
  for (const key of Object.keys(extraExtensionViewModules)) {
    delete extraExtensionViewModules[key];
  }
  rebuildActiveViewLookup();
}
