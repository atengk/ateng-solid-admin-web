import { describe, expect, it, vi } from 'vitest';
import { enUS, zhCN } from '@atengk/element-plus';
import { LOCALE_STORAGE_KEY } from '@/config/brand';
import {
  clearDynamicMessages,
  currentAtengLocale,
  currentElementLocale,
  currentLocale,
  DEFAULT_LOCALE,
  loadElementPlusLocale,
  normalizeLocaleCode,
  notifyLocaleContextChanged,
  registerDynamicMessages,
  registerLocaleContextRefreshListener,
  resetSolidLocaleStateForTest,
  resolveAtengLocale,
  setSolidLocale,
  useSolidI18n,
} from '@/utils/locale';

/**
 * 核心轻量国际化薄桥（`src/utils/locale.ts`）单元测试：
 * 覆盖 BCP-47 归一化、持久化偏好、Element Plus 懒加载与第三语种降级、
 * `@atengk/element-plus` 语言包切换、原型污染键过滤及上下文监听异常隔离。
 *
 * @author Ateng
 * @since 2026-12-17
 */
describe('core lightweight locale bridge (src/utils/locale.ts)', () => {
  it('normalizes BCP-47 locale codes and falls back to zh-CN', () => {
    expect(normalizeLocaleCode(undefined)).toBe(DEFAULT_LOCALE);
    expect(normalizeLocaleCode('   ')).toBe(DEFAULT_LOCALE);
    expect(normalizeLocaleCode('zh_cn')).toBe('zh-CN');
    expect(normalizeLocaleCode('en-us')).toBe('en-US');
    expect(normalizeLocaleCode('ja_jp')).toBe('ja-JP');
    expect(normalizeLocaleCode('zh-hans-cn')).toBe('zh-Hans-CN');
  });

  it('persists locale preference, updates <html lang>, and maps AtengLocale & Element Plus locales with 3rd-lang fallback', async () => {
    expect(currentLocale.value).toBe('zh-CN');
    expect(currentAtengLocale.value).toEqual(zhCN);

    await setSolidLocale('en-US');
    expect(currentLocale.value).toBe('en-US');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en-US');
    expect(document.documentElement.lang).toBe('en-US');
    expect(currentAtengLocale.value).toEqual(enUS);
    expect(currentElementLocale.value.name).toBe('en');

    // 内置第三语种 ja-JP / ko-KR / zh-TW 按需加载，未内置语种 fr-FR 平滑降级至 en
    const jaLocale = await loadElementPlusLocale('ja-JP');
    expect(jaLocale.name).toBe('ja');
    const koLocale = await loadElementPlusLocale('ko-KR');
    expect(koLocale.name).toBe('ko');
    const twLocale = await loadElementPlusLocale('zh-TW');
    expect(twLocale.name).toBe('zh-tw');
    const frLocale = await loadElementPlusLocale('fr-FR');
    expect(frLocale.name).toBe('en');

    expect(resolveAtengLocale('zh-TW')).toEqual(zhCN);
    expect(resolveAtengLocale('ja-JP')).toEqual(enUS);

    resetSolidLocaleStateForTest();
    expect(currentLocale.value).toBe('zh-CN');
    expect(document.documentElement.lang).toBe('zh-CN');
  });

  it('registers dynamic UI messages with prototype-pollution guard and placeholder interpolation', async () => {
    await setSolidLocale('en-US');
    const maliciousPayload = JSON.parse(
      '{"ui.login.title":"Sign In","ui.i18n.greeting":"Hello, {name}!","__proto__.polluted":"bad","constructor.x":"bad","ui.prototype.bad":"bad"}',
    ) as Record<string, string>;
    registerDynamicMessages('en-US', maliciousPayload);

    const { t } = useSolidI18n();
    expect(t('ui.login.title', '登录管理后台')).toBe('Sign In');
    expect(t('ui.i18n.greeting', '你好', { name: 'Ateng' })).toBe('Hello, Ateng!');
    expect(t('ui.missing.key', '中文兜底')).toBe('中文兜底');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    clearDynamicMessages('en-US');
    expect(t('ui.login.title', '登录管理后台')).toBe('登录管理后台');
  });

  it('isolates exceptions across context refresh listeners', async () => {
    const okSpy = vi.fn();
    const unregFail = registerLocaleContextRefreshListener(() => {
      throw new Error('listener boom');
    });
    const unregOk = registerLocaleContextRefreshListener(okSpy);

    await expect(notifyLocaleContextChanged('tenant-switch')).resolves.toBeUndefined();
    expect(okSpy).toHaveBeenCalledWith('tenant-switch');

    unregFail();
    unregOk();
  });
});
