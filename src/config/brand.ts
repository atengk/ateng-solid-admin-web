/**
 * 管理后台实例品牌与浏览器存储命名空间单一真源（零 Vue/DOM 依赖，可供 Vite 构建阶段直接复用）。
 *
 * @author Ateng
 * @since 2026-11-29
 */

import { version as rawPackageVersion } from '../../package.json';

function resolveBrandVersion(rawVersion: string): string {
  const trimmed = rawVersion.trim();
  if (!trimmed) {
    return 'v1.1.0';
  }
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}

/**
 * 品牌图形主标渲染模式。
 */
export type BrandMarkMode = 'default' | 'monogram' | 'custom';

/**
 * 实例品牌静态配置结构（构建/部署期生效）。
 */
export interface BrandConfig {
  /** 侧栏、登录面板及组合标展示的短品牌名称 */
  shortName: string;
  /** 浏览器标题与工作台提示使用的应用全称 */
  appTitle: string;
  /** HTML meta description 摘要文案 */
  metaDescription: string;
  /** 登录页左侧品牌面板主标语 */
  slogan: string;
  /** 登录页左侧品牌面板副标语 */
  subSlogan: string;
  /** 登录页底部版权/产品控制台文案 */
  footerBrandText: string;
  /** 页脚展示的应用版本号 */
  version: string;
  /** 图形主标渲染模式：default（默认三阶几何）/ monogram（首字母徽标）/ custom（自定义图标） */
  markMode: BrandMarkMode;
  /** 自定义图形 URL（markMode 为 custom 时生效） */
  customLogoUrl: string;
  /** 是否在登录页左侧展示原厂结构线稿水印 */
  showLoginWatermark: boolean;
  /** localStorage / sessionStorage 键统一命名空间前缀 */
  storagePrefix: string;
}

/**
 * 全站实例品牌单一真源。
 */
export const BRAND_CONFIG: Readonly<BrandConfig> = {
  shortName: 'Ateng Solid',
  appTitle: 'Ateng Solid 管理后台',
  metaDescription:
    'Ateng Solid 企业级多租户通用管理后台：支持可开关 SaaS 多租户、RBAC 权限治理、组织架构、动态字典与审计追踪。',
  slogan: '稳固底座 · 精密治理',
  subSlogan: '企业级统一认证、多租户与系统运维工作台',
  footerBrandText: 'Ateng Solid 管理控制台',
  version: resolveBrandVersion(rawPackageVersion),
  markMode: 'default',
  customLogoUrl: '',
  showLoginWatermark: true,
  storagePrefix: 'solid',
};

/**
 * 基于统一存储前缀生成浏览器本地/会话存储键。
 *
 * @param suffix 业务存储键后缀
 * @returns 带实例命名空间前缀的完整键名
 */
export function brandStorageKey(suffix: string): string {
  return `${BRAND_CONFIG.storagePrefix}-${suffix}`;
}

/**
 * 从品牌短名提取用于首字母几何徽标的单字符标识。
 *
 * @param shortName 品牌短名
 * @returns 大写字母/数字或首个非空字符，空值兜底 'A'
 */
export function resolveBrandMonogram(shortName: string): string {
  const trimmed = shortName.trim();
  if (!trimmed) {
    return 'A';
  }
  const first = Array.from(trimmed)[0] ?? 'A';
  return /^[a-z]$/i.test(first) ? first.toUpperCase() : first;
}

/** 主题模式本地持久化键 */
export const THEME_MODE_STORAGE_KEY = brandStorageKey('theme-mode');

/** 侧边栏折叠状态本地持久化键 */
export const SIDEBAR_COLLAPSED_STORAGE_KEY = brandStorageKey('sidebar-collapsed');

/** 多标签页显隐偏好本地持久化键 */
export const SHOW_TABS_STORAGE_KEY = brandStorageKey('show-tabs');

/** 多租户模式启用状态本地持久化键 */
export const TENANT_ENABLED_STORAGE_KEY = brandStorageKey('tenant-enabled');

/** 密码修改提醒关闭标记会话存储前缀 */
export const PASSWORD_REMINDER_DISMISS_PREFIX = `${brandStorageKey('pwd-reminder-dismissed')}:`;

/** 侧边栏折叠分组列表本地持久化键 */
export const SIDEBAR_COLLAPSED_GROUPS_STORAGE_KEY = brandStorageKey('sidebar-collapsed-groups');

/** 管理端当前工作租户本地持久化键 */
export const TENANT_ID_STORAGE_KEY = brandStorageKey('tenant-id');

/** 登录页“记住登录账号”本地持久化键 */
export const LOGIN_REMEMBER_STORAGE_KEY = brandStorageKey('login-remember');

/** 管理端当前界面语言偏好本地持久化键 */
export const LOCALE_STORAGE_KEY = brandStorageKey('locale');
