import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import SolidSlotOutlet from '@/extensions/SolidSlotOutlet.vue';
import { solidSlotRegistry } from '@/extensions/registry';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import * as i18nApi from '@/modules/ext-i18n/api/i18n';
import type {
  I18nBundleVO,
  I18nLanguageVO,
  I18nMessageMergedVO,
} from '@/modules/ext-i18n/api/i18n';
import I18nExcelImportDialog from '@/modules/ext-i18n/components/I18nExcelImportDialog.vue';
import I18nLocaleSwitcherSlot from '@/modules/ext-i18n/components/I18nLocaleSwitcherSlot.vue';
import {
  resetI18nRuntimeForTest,
  useI18nRuntime,
} from '@/modules/ext-i18n/composables/useI18nRuntime';
import extI18nDescriptor from '@/modules/ext-i18n';
import ExtI18nView from '@/modules/ext-i18n/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';
import { currentLocale, localeRevision } from '@/utils/locale';

/**
 * ext-i18n 自研端第 7 核心壳位、5 步原地无刷新热切换（ETag/304 复用与第三语种平滑降级）、
 * 登录/登出/切租户语言包重拉与 `64000 多语言管理` 双 Tab 完整契约单元测试（#304）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-i18n');
const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function collectModuleFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectModuleFiles(full));
    } else if (/\.(ts|vue)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function createTestRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/i18n', name: 'ExtI18n', component: ExtI18nView },
    ],
  });
}

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '100',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['i18n'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-17 10:00:00',
    ...overrides,
  };
}

function createLanguages(): I18nLanguageVO[] {
  return [
    {
      id: '64101',
      localeCode: 'zh-CN',
      displayName: '简体中文',
      englishName: 'Chinese (Simplified)',
      isDefault: true,
      sort: 1,
      status: 0,
      remark: '系统默认基准语种',
    },
    {
      id: '64102',
      localeCode: 'en-US',
      displayName: 'English',
      englishName: 'English (US)',
      isDefault: false,
      sort: 2,
      status: 0,
      remark: '系统内置英文',
    },
    {
      id: '64103',
      localeCode: 'ja-JP',
      displayName: '日本語',
      englishName: 'Japanese',
      isDefault: false,
      sort: 3,
      status: 0,
      remark: '第三语种',
    },
  ];
}

function createBundle(locale: string, etag: string, messages: Record<string, string>): I18nBundleVO {
  return {
    locale,
    defaultLocale: 'zh-CN',
    tenantId: '0',
    etag,
    messages,
  };
}

function createMergedMessage(overrides: Partial<I18nMessageMergedVO> = {}): I18nMessageMergedVO {
  return {
    id: '64500',
    tenantId: '0',
    platformMessageId: '64500',
    overrideMessageId: null,
    localeCode: 'en-US',
    baseLocale: 'zh-CN',
    category: 'UI',
    messageKey: 'ui.login.title',
    source: 'PLATFORM',
    baselineValue: '登录管理后台',
    platformValue: 'Sign In',
    overrideValue: null,
    effectiveValue: 'Sign In',
    missing: false,
    status: 0,
    remark: null,
    canEdit: true,
    canRestoreBaseline: false,
    updateTime: '2026-12-17 10:00:00',
    ...overrides,
  };
}

describe('ext-i18n module, 7th slot, in-place hot-switch & 64000 dual-tab (#304)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    resetI18nRuntimeForTest();
    pinia = createPinia();
    setActivePinia(pinia);
    adminAuthManager.setToken('valid-token');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('0');
    atengVue = createAtengVue({
      httpClient: adminHttpClient,
      authManager: adminAuthManager,
      tenantManager: adminTenantManager,
      superAdminRoles: ['super_admin'],
      defaultSize: 10,
      locale: currentLocale,
    });
    DictManager.setProvider(async () => []);
    DictManager.setBatchProvider(async codes =>
      Object.fromEntries(codes.map(code => [code, [] as DictItem[]])),
    );
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    resetI18nRuntimeForTest();
    vi.restoreAllMocks();
  });

  it('registers descriptor on login-header-right and header-right (order: 20), maps ext/i18n/index, and keeps clean module boundaries', () => {
    expect(extI18nDescriptor.id).toBe('i18n');
    expect(extI18nDescriptor.slots?.map(s => `${s.target}:${s.order}`)).toEqual([
      'login-header-right:10',
      'header-right:20',
    ]);
    expect(resolveDynamicViewComponent('ext/i18n/index')).toBeDefined();

    const files = collectModuleFiles(MODULE_ROOT);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/['"`]vue-i18n['"`]/);
      expect(content).not.toMatch(/location\.reload/);
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
    }
  });

  it('renders zero DOM and issues zero HTTP requests when i18n extension is disabled', async () => {
    const router = createTestRouter();
    await router.push('/login');
    await router.isReady();

    const publicLangSpy = vi.spyOn(i18nApi, 'getPublicI18nLanguages');
    const publicBundleSpy = vi.spyOn(i18nApi, 'fetchPublicI18nBundle');

    const authStore = useAuthStore();
    authStore.loginConfig = {
      tenantEnabled: false,
      captchaEnabled: false,
      enabledGrantTypes: ['password'],
      loginExtensions: [],
    };
    authStore.isInitialized = false;

    const outletWrapper = trackWrapper(
      mount(SolidSlotOutlet, {
        props: { target: 'login-header-right' },
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(outletWrapper.find('[data-testid="extension-slot-login-header-right"]').exists()).toBe(false);
    expect(outletWrapper.find('[data-testid="i18n-locale-switcher"]').exists()).toBe(false);
    expect(publicLangSpy).not.toHaveBeenCalled();
    expect(publicBundleSpy).not.toHaveBeenCalled();
  });

  it('executes 5-step in-place hot-switch, reuses 304 ETag snapshot, supports 3rd locale, and refreshes bundle on tenant switch', async () => {
    const router = createTestRouter();
    await router.push('/ext/i18n');
    await router.isReady();

    const authStore = useAuthStore();
    const permissionStore = usePermissionStore();
    const tenantStore = useTenantStore();

    vi.spyOn(authApi, 'getAuthInfo').mockImplementation(async () =>
      createProfile({ tenantId: adminTenantManager.getTenantId() || '0' }),
    );
    const routesSpy = vi.spyOn(authApi, 'getAuthRoutes').mockImplementation(async () => {
      const en = currentLocale.value === 'en-US';
      const menu: RouteMenuVO = {
        id: '64000',
        parentId: '2000',
        menuType: 'C',
        title: en ? 'Multilingual' : '多语言管理',
        name: 'ExtI18n',
        path: '/ext/i18n',
        component: 'ext/i18n/index',
        sort: 8,
        visible: 0,
        keepAlive: true,
        children: [],
      };
      return [menu];
    });

    await authStore.fetchUserInfo();
    await permissionStore.buildRoutes(router);

    const langSpy = vi.spyOn(i18nApi, 'getPublicI18nLanguages').mockResolvedValue({
      defaultLocale: 'zh-CN',
      resolvedLocale: 'zh-CN',
      languages: createLanguages(),
    });
    const bundleSpy = vi
      .spyOn(i18nApi, 'fetchPublicI18nBundle')
      .mockImplementation(async options => {
        if (options?.lang === 'en-US' && options.ifNoneMatch === '"v1-en-etag"') {
          return { status: 'not-modified' };
        }
        if (options?.lang === 'en-US') {
          return {
            status: 'ok',
            bundle: createBundle('en-US', '"v1-en-etag"', {
              'ui.login.title': 'Sign In',
              'ui.i18n.switcher.switched': 'Language switched',
            }),
          };
        }
        if (options?.lang === 'ja-JP') {
          return {
            status: 'ok',
            bundle: createBundle('ja-JP', '"v1-ja-etag"', {
              'ui.login.title': 'ログイン',
            }),
          };
        }
        return {
          status: 'ok',
          bundle: createBundle('zh-CN', '"v1-zh-etag"', {
            'ui.login.title': '登录管理后台',
          }),
        };
      });

    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: vi.fn() }) as never);
    DictManager.setProvider(async () => [{ label: '正常', value: '0' }]);
    await DictManager.loadDict('sys_yes_no');
    const clearCacheSpy = vi.spyOn(DictManager, 'clearCache');

    const slotCtx = {
      enabledExtensions: ['i18n'],
      loginExtensionMetadata: {},
      enabledGrantTypes: ['password'],
      tenantEnabled: true,
      roles: ['super_admin'],
      permissions: ['*:*:*'],
      hasExtension: (id: string) => id === 'i18n',
      hasRole: () => true,
      hasPermission: () => true,
    };

    const switcherWrapper = trackWrapper(
      mount(I18nLocaleSwitcherSlot, {
        props: { context: slotCtx },
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(langSpy).toHaveBeenCalledTimes(1);
    expect(switcherWrapper.find('[data-testid="i18n-locale-switcher"]').exists()).toBe(true);
    expect(switcherWrapper.find('[data-testid="i18n-locale-option-en-US"]').exists()).toBe(true);

    const revBefore = localeRevision.value;
    await switcherWrapper.find('[data-testid="i18n-locale-option-en-US"]').trigger('click');
    await vi.waitFor(() => {
      expect(useI18nRuntime().switching.value).toBe(false);
      expect(bundleSpy).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-US' }));
    });
    await flushPromises();

    expect(currentLocale.value).toBe('en-US');
    expect(document.documentElement.lang).toBe('en-US');
    expect(clearCacheSpy).toHaveBeenCalled();
    expect(routesSpy).toHaveBeenCalled();
    expect(permissionStore.routeMetaByPath.get('/ext/i18n')?.title).toBe('Multilingual');
    expect(localeRevision.value).toBe(revBefore + 1);

    // 切到第三语种 ja-JP（验证平滑降级不报错）再切回 en-US 验证 ETag If-None-Match 304 复用
    await switcherWrapper.find('[data-testid="i18n-locale-option-ja-JP"]').trigger('click');
    await vi.waitFor(() => {
      expect(useI18nRuntime().switching.value).toBe(false);
      expect(bundleSpy).toHaveBeenCalledWith(expect.objectContaining({ lang: 'ja-JP' }));
    });
    await flushPromises();
    expect(currentLocale.value).toBe('ja-JP');

    await switcherWrapper.find('[data-testid="i18n-locale-option-en-US"]').trigger('click');
    await vi.waitFor(() => {
      expect(useI18nRuntime().switching.value).toBe(false);
      expect(bundleSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ lang: 'en-US', ifNoneMatch: '"v1-en-etag"' }),
      );
    });
    await flushPromises();

    // 验证切租户触发当前语种语言包重拉
    const callsBeforeSwitch = bundleSpy.mock.calls.length;
    await tenantStore.switchTenant('2001', router);
    await flushPromises();
    expect(bundleSpy.mock.calls.length).toBeGreaterThan(callsBeforeSwitch);
    expect(solidSlotRegistry).toBeDefined();
  });

  it('renders 64000 dual-tab view with platform/tenant gating, inline save, override, restore baseline, and Excel feedback', async () => {
    const router = createTestRouter();
    await router.push('/ext/i18n');
    await router.isReady();

    const authStore = useAuthStore();
    const tenantStore = useTenantStore();

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue([]);
    await authStore.fetchUserInfo();
    await usePermissionStore().buildRoutes(router);

    vi.spyOn(i18nApi, 'listI18nLanguages').mockResolvedValue(createLanguages());
    vi.spyOn(i18nApi, 'getI18nMissingSummary').mockResolvedValue({
      targetLocale: 'en-US',
      baseLocale: 'zh-CN',
      totalMissing: 1,
      byCategory: { UI: 1 },
    });

    const missingRow = createMergedMessage({
      id: null,
      platformMessageId: null,
      messageKey: 'ui.login.submit',
      baselineValue: '登录',
      platformValue: null,
      effectiveValue: null,
      missing: true,
    });
    const overrideableRow = createMergedMessage({
      id: '64501',
      platformMessageId: '64501',
      messageKey: 'ui.login.subtitle',
      baselineValue: '企业多租户后台',
      platformValue: 'Enterprise Admin Console',
      effectiveValue: 'Enterprise Admin Console',
      source: 'PLATFORM',
      canEdit: false,
      canRestoreBaseline: false,
    });
    const overriddenRow = createMergedMessage({
      id: '9001',
      tenantId: '2001',
      platformMessageId: '64502',
      overrideMessageId: '9001',
      messageKey: 'ui.login.title',
      source: 'OVERRIDE',
      platformValue: 'Sign In',
      overrideValue: 'Tenant Portal Sign In',
      effectiveValue: 'Tenant Portal Sign In',
      canEdit: true,
      canRestoreBaseline: true,
    });

    vi.spyOn(i18nApi, 'getI18nMessagePage').mockResolvedValue(
      createPageResult([missingRow, overrideableRow, overriddenRow], 3, {
        current: 1,
        size: 20,
        pages: 1,
      }),
    );
    const upsertSpy = vi.spyOn(i18nApi, 'upsertI18nMessage').mockResolvedValue('65001');
    const deleteSpy = vi.spyOn(i18nApi, 'deleteI18nMessages').mockResolvedValue(undefined);
    const refreshCacheSpy = vi.spyOn(i18nApi, 'refreshI18nCache').mockResolvedValue({
      refreshedLanguages: 3,
      refreshedTenants: 1,
      refreshedBuckets: 3,
      l2Writable: true,
    });
    const exportExcelSpy = vi.spyOn(i18nApi, 'exportI18nExcel').mockResolvedValue(true);
    vi.spyOn(i18nApi, 'importI18nExcel').mockResolvedValue({
      totalCount: 2,
      successCount: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      failCount: 2,
      errors: [
        {
          rowNum: 2,
          columnName: '词条键名',
          errorMessage: '词条键名包含非法原型污染段',
          rawValue: '__proto__.bad',
        },
      ],
      feedbackToken: 'fb-tok-123',
    });
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: vi.fn() }) as never);
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );

    const wrapper = trackWrapper(
      mount(ExtI18nView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 验证主容器、Tab 1 与刷新缓存按钮均存在，且平台视角下显示新增语种按钮
    expect(wrapper.find('[data-testid="i18n-page"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-tab-languages"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-tab-messages"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-cache-refresh-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-lang-create-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-lang-status-switch-en-US"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-lang-default-btn-en-US"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-lang-delete-btn-en-US"]').exists()).toBe(true);

    // 模拟超管切换观察租户 -> 语种管理自动退回只读并隐藏写按钮
    adminTenantManager.setTenantId('2001');
    tenantStore.recordLoginTenant('0', '平台默认租户');
    tenantStore.syncExternalTenantId('2001');
    await flushPromises();
    expect(wrapper.find('[data-testid="i18n-lang-readonly-banner"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-lang-create-btn"]').exists()).toBe(false);

    // 触发刷新缓存
    await wrapper.find('[data-testid="i18n-cache-refresh-btn"]').trigger('click');
    await flushPromises();
    expect(refreshCacheSpy).toHaveBeenCalledTimes(1);

    // 切至词条管理 Tab 校验对称 data-testid、行内保存、租户覆写、还原基线与缺失导出
    await wrapper.find('#tab-messages').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="i18n-target-locale-select"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-base-locale-select"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-missing-only-switch"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-msg-create-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-import-json-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-export-json-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-import-excel-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-export-excel-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="i18n-export-missing-btn"]').exists()).toBe(true);

    // 行内补译保存 ui.login.submit
    const inlineInputWrapper = wrapper.find('[data-testid="i18n-inline-input-ui.login.submit"]');
    const inlineInput =
      inlineInputWrapper.element.tagName.toLowerCase() === 'input'
        ? inlineInputWrapper
        : inlineInputWrapper.find('input');
    await inlineInput.setValue('Sign In Now');
    await wrapper.find('[data-testid="i18n-inline-save-ui.login.submit"]').trigger('click');
    await flushPromises();
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        localeCode: 'en-US',
        category: 'UI',
        messageKey: 'ui.login.submit',
        messageValue: 'Sign In Now',
      }),
    );

    // 验证租户覆写按钮与还原基线按钮
    expect(wrapper.find('[data-testid="i18n-override-btn-ui.login.subtitle"]').exists()).toBe(true);
    await wrapper.find('[data-testid="i18n-restore-baseline-btn-ui.login.title"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('9001');

    // 导出缺失模板按钮
    await wrapper.find('[data-testid="i18n-export-missing-btn"]').trigger('click');
    await flushPromises();
    expect(exportExcelSpy).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'MISSING_TEMPLATE' }),
    );
  });

  it('opens AtengExcelFeedback and downloads annotated workbook on Excel import validation failure', async () => {
    const router = createTestRouter();
    await router.push('/ext/i18n');
    await router.isReady();

    vi.spyOn(i18nApi, 'importI18nExcel').mockResolvedValue({
      totalCount: 2,
      successCount: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      failCount: 1,
      errors: [
        {
          rowNum: 2,
          columnName: '词条键名',
          errorMessage: '词条键名包含非法原型污染段',
          rawValue: '__proto__.bad',
        },
      ],
      feedbackToken: 'fb-tok-999',
    });
    const feedbackSpy = vi
      .spyOn(i18nApi, 'downloadI18nImportFeedback')
      .mockResolvedValue(new Blob(['xlsx']));

    const dialogWrapper = trackWrapper(
      mount(I18nExcelImportDialog, {
        props: {
          modelValue: true,
          languages: createLanguages(),
          defaultLocaleCode: 'en-US',
          baseLocaleCode: 'zh-CN',
        },
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    const uploadComp = dialogWrapper.findComponent({ name: 'AtengUpload' });
    const httpReq = uploadComp.props('httpRequest') as (opts: { file: File }) => Promise<unknown>;
    await httpReq({ file: new File(['demo'], 'messages.xlsx') });
    await flushPromises();

    const feedbackComp = dialogWrapper.findComponent({ name: 'AtengExcelFeedback' });
    expect(feedbackComp.props('modelValue')).toBe(true);
    const downloadAction = feedbackComp.props('downloadAction') as () => Promise<Blob>;
    await downloadAction();
    expect(feedbackSpy).toHaveBeenCalledWith('fb-tok-999');
  });
});
