import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import { BusinessException, createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extMemberDescriptor from '@/modules/ext-member';
import type {
  MemberAdminDetailVO,
  MemberAdminPageItemVO,
  MemberAppVersionVO,
  MemberClientProbeVO,
  MemberClientVO,
} from '@/modules/ext-member/api/member';
import MemberAppVersionFormDialog from '@/modules/ext-member/components/MemberAppVersionFormDialog.vue';
import MemberClientFormDrawer from '@/modules/ext-member/components/MemberClientFormDrawer.vue';
import MemberClientQrCodeDialog from '@/modules/ext-member/components/MemberClientQrCodeDialog.vue';
import MemberUserDetailDrawer from '@/modules/ext-member/components/MemberUserDetailDrawer.vue';
import {
  APP_VERSION_PUBLISHED_DELETE_TIP,
  CLIENT_DELETE_BOUND_ALERT,
  EXACT_PHONE_HINT,
  EXACT_PHONE_PLACEHOLDER,
  MEMBER_CLIENT_CHANNEL_OPTIONS,
  MEMBER_DISABLE_CONFIRM_TIP,
  MEMBER_ERROR_CODES,
  MEMBER_PERMS,
  MEMBER_REGISTER_CHANNEL_OPTIONS,
  buildQrCodeFilename,
  formatMemberPhoneDisplay,
  isAppleClientChannel,
  isClientHasIdentitiesError,
  isMobileAppClientChannel,
  isPlatformTenantWorkspace,
  isVersionPublishedDeleteError,
  isWechatMpClientChannel,
  isWechatSecretClientChannel,
  resolveAppPlatformMeta,
  resolveAppVersionStatusMeta,
  resolveClientChannelMeta,
  resolveGenderLabel,
  resolveRegisterChannelMeta,
  validateAppDownloadUrl,
  validateAppVersionCodes,
  validateAppleCredentialGroup,
  validateOptionalPublicConfigJson,
  validateQrCodeScene,
} from '@/modules/ext-member/memberHelper';
import ExtMemberClientsView from '@/modules/ext-member/views/clients/index.vue';
import ExtMemberUsersView from '@/modules/ext-member/views/users/index.vue';
import ExtMemberVersionsView from '@/modules/ext-member/views/versions/index.vue';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-member 自研管理端 66000 会员中心双页面（会员管理、终端应用配置）与架构边界单元测试（#323）。
 *
 * @author Ateng
 * @since 2026-12-24
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-member');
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

function createExtMemberRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/member/users', name: 'ExtMemberUsers', component: ExtMemberUsersView },
      { path: '/ext/member/clients', name: 'ExtMemberClients', component: ExtMemberClientsView },
      { path: '/ext/member/versions', name: 'ExtMemberVersions', component: ExtMemberVersionsView },
    ],
  });
}

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '1',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['member'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-24 09:00:00',
    ...overrides,
  };
}

function createSampleMemberRow(
  overrides: Partial<MemberAdminPageItemVO> = {},
): MemberAdminPageItemVO {
  return {
    id: '90071992547410001',
    tenantId: '0',
    memberNo: 'M90071992547410001',
    nickname: '微信用户_1024',
    avatarUrl: null,
    phone: '138****5678',
    gender: 1,
    status: 0,
    registerChannel: 'WECHAT_MP',
    lastLoginTime: '2026-12-24 08:30:00',
    lastLoginIp: '10.20.30.40',
    remark: '高活跃测试会员',
    createTime: '2026-12-20 10:00:00',
    ...overrides,
  };
}

function createSampleMemberDetail(
  overrides: Partial<MemberAdminDetailVO> = {},
): MemberAdminDetailVO {
  return {
    ...createSampleMemberRow({ phone: '13812345678' }),
    updateTime: '2026-12-24 08:35:00',
    identities: [
      {
        id: '90071992547420001',
        tenantId: '0',
        memberId: '90071992547410001',
        channelType: 'WECHAT_MP',
        appId: 'wx_demo_app_001',
        openId: 'openid_demo_001',
        unionId: 'unionid_demo_001',
        boundTime: '2026-12-20 10:00:00',
        lastLoginTime: '2026-12-24 08:30:00',
      },
    ],
    ...overrides,
  };
}

function createSampleClientRow(overrides: Partial<MemberClientVO> = {}): MemberClientVO {
  return {
    id: '90071992547430001',
    tenantId: '0',
    channelType: 'WECHAT_MP',
    clientName: '官方商城小程序',
    appId: 'wx_demo_app_001',
    publicConfigJson: '{}',
    appleTeamId: null,
    appleKeyId: null,
    secretMasked: 'ab12****ef89',
    platformShared: 0,
    isDefault: 0,
    status: 0,
    remark: '演示门店端',
    createTime: '2026-12-20 09:00:00',
    updateTime: '2026-12-24 08:00:00',
    ...overrides,
  };
}

function createSampleVersionRow(
  overrides: Partial<MemberAppVersionVO> = {},
): MemberAppVersionVO {
  return {
    id: '90071992547440001',
    tenantId: '0',
    platform: 'ANDROID',
    versionName: '1.2.0',
    versionCode: 120,
    minSupportedCode: 100,
    updateLog: '优化首页加载速度并修复已知问题',
    downloadUrl: 'https://apps.example.com/solid/android-1.2.0.apk',
    status: 0,
    publishTime: '2026-12-28 10:00:00',
    remark: '正式版',
    createTime: '2026-12-28 09:30:00',
    updateTime: '2026-12-28 10:00:00',
    ...overrides,
  };
}

describe('ext-member 66000 dual views, write-only masked drawer & Blob QR preview (#323)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;

  beforeEach(() => {
    localStorage.clear();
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
    });
    DictManager.setProvider(async () => []);
    DictManager.setBatchProvider(async codes =>
      Object.fromEntries(codes.map(code => [code, []])),
    );
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('registers descriptor, resolves ext/member views, enforces architecture guards, 1440px column budgets & helper boundaries', async () => {
    expect(extMemberDescriptor.id).toBe('member');

    const usersLoader = resolveDynamicViewComponent('ext/member/users/index');
    const usersMod = (await usersLoader()) as { default?: { name?: string } };
    expect(usersMod.default?.name).toBe('ExtMemberUsers');

    const clientsLoader = resolveDynamicViewComponent('ext/member/clients/index');
    const clientsMod = (await clientsLoader()) as { default?: { name?: string } };
    expect(clientsMod.default?.name).toBe('ExtMemberClients');

    const versionsLoader = resolveDynamicViewComponent('ext/member/versions/index');
    const versionsMod = (await versionsLoader()) as { default?: { name?: string } };
    expect(versionsMod.default?.name).toBe('ExtMemberVersions');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThanOrEqual(10);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-member/);
      expect(content).not.toMatch(/@atengk\/barcode-vue/);
      expect(content).not.toMatch(/['"`]vue-i18n['"`]/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    const tableBudgetSpecs = [
      { file: 'views/users/index.vue', hidden: ['id', 'createTime', 'remark'] },
      { file: 'views/clients/index.vue', hidden: ['id', 'remark'] },
      { file: 'views/versions/index.vue', hidden: ['id', 'updateLog', 'remark'] },
    ];
    for (const spec of tableBudgetSpecs) {
      const source = readFileSync(resolve(MODULE_ROOT, spec.file), 'utf8');
      const tableMatch = source.match(/<AtengTable\b[\s\S]*?<\/AtengTable>/);
      expect(tableMatch).not.toBeNull();
      const hiddenSet = new Set(spec.hidden);
      const colRegex = /<el-table-column\b([^>]*)>/g;
      let widthSum = 0;
      let match: RegExpExecArray | null;
      while ((match = colRegex.exec(tableMatch?.[0] ?? '')) !== null) {
        const attrs = match[1] ?? '';
        const prop = attrs.match(/\bprop="([^"]+)"/)?.[1];
        const key = prop ?? attrs.match(/\blabel="([^"]+)"/)?.[1] ?? '';
        const width = Number(
          attrs.match(/(?:^|\s)width="(\d+)"/)?.[1] ??
            attrs.match(/\bmin-width="(\d+)"/)?.[1] ??
            0,
        );
        if (!hiddenSet.has(key)) {
          widthSum += width;
        }
      }
      expect(widthSum, `${spec.file} 可见列宽超出 1146px 预算`).toBeLessThanOrEqual(1146);
    }

    expect(isPlatformTenantWorkspace('0')).toBe(true);
    expect(isPlatformTenantWorkspace('1001')).toBe(false);
    expect(
      isClientHasIdentitiesError(
        new BusinessException(MEMBER_ERROR_CODES.CLIENT_HAS_IDENTITIES, '已绑定'),
      ),
    ).toBe(true);
    expect(isClientHasIdentitiesError(new BusinessException(127005, '不存在'))).toBe(false);
    expect(validateQrCodeScene('')).toContain('scene');
    expect(validateQrCodeScene('a'.repeat(33))).toContain('32');
    expect(validateQrCodeScene('t=1001')).toBe('');
    expect(validateOptionalPublicConfigJson('')).toBe('');
    expect(validateOptionalPublicConfigJson('[1,2]')).toContain('对象');
    expect(validateOptionalPublicConfigJson('{"k":1}')).toBe('');
    expect(buildQrCodeFilename('wx123', 't=1&s=2')).toBe('wxacode-wx123-t_1_s_2.png');
    expect(formatMemberPhoneDisplay(null)).toBe('未绑定');
    expect(formatMemberPhoneDisplay('138****5678')).toBe('138****5678');
    expect(formatMemberPhoneDisplay('13812345678')).toBe('138****5678');
    expect(resolveGenderLabel(0)).toBe('男');
    expect(resolveGenderLabel(1)).toBe('女');
    expect(resolveGenderLabel(2)).toBe('未知');
    expect(resolveRegisterChannelMeta('SMS').label).toBe('短信验证码');
    expect(resolveRegisterChannelMeta('WECHAT_APP').label).toBe('微信 App');
    expect(resolveRegisterChannelMeta('APPLE').label).toBe('Apple 登录');
    expect(resolveClientChannelMeta('WECHAT_APP').label).toBe('微信 App');
    expect(resolveClientChannelMeta('APPLE').label).toBe('Apple 登录');
    expect(resolveClientChannelMeta('MOBILE_APP').label).toBe('原生 App 壳');
    expect(MEMBER_REGISTER_CHANNEL_OPTIONS.map(item => item.value)).toEqual([
      'WECHAT_MP',
      'WECHAT_APP',
      'APPLE',
      'SMS',
      'MOCK',
    ]);
    expect(MEMBER_CLIENT_CHANNEL_OPTIONS.map(item => item.value)).toEqual([
      'WECHAT_MP',
      'WECHAT_APP',
      'APPLE',
      'MOBILE_APP',
    ]);
    expect(isWechatMpClientChannel('WECHAT_MP')).toBe(true);
    expect(isWechatMpClientChannel('WECHAT_APP')).toBe(false);
    expect(isWechatSecretClientChannel('WECHAT_APP')).toBe(true);
    expect(isWechatSecretClientChannel('MOBILE_APP')).toBe(false);
    expect(isAppleClientChannel('APPLE')).toBe(true);
    expect(isMobileAppClientChannel('MOBILE_APP')).toBe(true);
    expect(validateAppleCredentialGroup({})).toBe('');
    expect(
      validateAppleCredentialGroup({
        appleTeamId: 'TEAM123456',
        appleKeyId: '',
        applePrivateKeyPem: '',
      }),
    ).toContain('全空或三项全填');
    expect(
      validateAppleCredentialGroup({
        appleTeamId: 'TEAM123456',
        appleKeyId: 'KEY1234567',
        applePrivateKeyPem: '',
        hasExistingPrivateKey: true,
      }),
    ).toBe('');
    expect(resolveAppPlatformMeta('ANDROID').label).toBe('Android');
    expect(resolveAppPlatformMeta('IOS').label).toBe('iOS');
    expect(resolveAppVersionStatusMeta(0).label).toBe('已发布');
    expect(resolveAppVersionStatusMeta(1).label).toBe('草稿/下线');
    expect(validateAppVersionCodes(120, 100)).toBe('');
    expect(validateAppVersionCodes(100, 120)).toContain('不能大于');
    expect(validateAppVersionCodes(0, 1)).toContain('正整数');
    expect(validateAppDownloadUrl('https://apps.example.com/app.apk')).toBe('');
    expect(validateAppDownloadUrl('itms-apps://apps.apple.com/app/id123456')).toBe('');
    expect(validateAppDownloadUrl('market://details?id=com.example.solid')).toBe('');
    expect(validateAppDownloadUrl('http://insecure.example.com/app.apk')).toContain('白名单协议');
    expect(validateAppDownloadUrl('javascript:alert(1)')).toContain('白名单协议');
    expect(
      isVersionPublishedDeleteError(
        new BusinessException(MEMBER_ERROR_CODES.VERSION_PUBLISHED_CANNOT_DELETE, '已发布禁删'),
      ),
    ).toBe(true);
    expect(isVersionPublishedDeleteError(new BusinessException(127028, '不存在'))).toBe(false);
  });

  it('renders zero DOM and issues zero requests when member extension is disabled or ungranted', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockResolvedValue(null as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ enabledExtensions: [] }),
    );
    await useAuthStore().fetchUserInfo();

    const router = createExtMemberRouter();
    await router.push('/ext/member/users');
    await router.isReady();

    const usersWrapper = trackWrapper(
      mount(ExtMemberUsersView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(usersWrapper.find('[data-testid="ext-member-users-page"]').exists()).toBe(false);

    const clientsWrapper = trackWrapper(
      mount(ExtMemberClientsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(clientsWrapper.find('[data-testid="ext-member-clients-page"]').exists()).toBe(false);

    const versionsWrapper = trackWrapper(
      mount(ExtMemberVersionsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(versionsWrapper.find('[data-testid="ext-member-versions-page"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('supports 66100 member exact phone hint, masked list, disable confirm, kickout, plaintext detail, 4-channel labels & permission gating', async () => {
    const sampleRow = createSampleMemberRow();
    const wxAppRow = createSampleMemberRow({
      id: '90071992547410002',
      memberNo: 'M90071992547410002',
      nickname: '微信App会员',
      registerChannel: 'WECHAT_APP',
    });
    const appleRow = createSampleMemberRow({
      id: '90071992547410003',
      memberNo: 'M90071992547410003',
      nickname: 'Apple会员',
      registerChannel: 'APPLE',
    });
    const sampleDetail = createSampleMemberDetail({
      identities: [
        {
          id: '90071992547420001',
          tenantId: '0',
          memberId: '90071992547410001',
          channelType: 'WECHAT_MP',
          appId: 'wx_demo_app_001',
          openId: 'openid_demo_001',
          unionId: 'unionid_demo_001',
          boundTime: '2026-12-20 10:00:00',
          lastLoginTime: '2026-12-24 08:30:00',
        },
        {
          id: '90071992547420002',
          tenantId: '0',
          memberId: '90071992547410001',
          channelType: 'WECHAT_APP',
          appId: 'wx_open_app_001',
          openId: 'openid_app_001',
          unionId: 'unionid_demo_001',
          boundTime: '2026-12-26 11:00:00',
          lastLoginTime: '2026-12-28 08:00:00',
        },
        {
          id: '90071992547420003',
          tenantId: '0',
          memberId: '90071992547410001',
          channelType: 'APPLE',
          appId: 'com.example.solid.app',
          openId: 'apple_sub_001',
          unionId: null,
          boundTime: '2026-12-27 12:00:00',
          lastLoginTime: '2026-12-28 08:30:00',
        },
      ],
    });

    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/users/page') {
        return createPageResult([sampleRow, wxAppRow, appleRow], 3);
      }
      if (url === `/admin/ext/member/users/${sampleRow.id}`) {
        return sampleDetail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(sampleDetail as unknown as never);
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue(undefined as never);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockRejectedValueOnce('cancel')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtMemberRouter();
    await router.push('/ext/member/users');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtMemberUsersView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 精确 11 位手机号占位提示、脱敏列表且无手工新增/删除按钮
    expect(wrapper.find('[data-testid="member-users-query-phone"]').attributes('placeholder')).toBe(
      EXACT_PHONE_PLACEHOLDER,
    );
    expect(wrapper.find('[data-testid="member-users-phone-hint"]').text()).toContain(
      EXACT_PHONE_HINT,
    );
    expect(wrapper.text()).toContain('138****5678');
    expect(wrapper.text()).not.toContain('13812345678');
    expect(wrapper.text()).toContain('微信 App');
    expect(wrapper.text()).toContain('Apple 登录');
    const buttonTexts = wrapper.findAll('button').map(btn => btn.text().trim());
    expect(buttonTexts.some(text => text.includes('新增') || text.includes('删除'))).toBe(false);

    // 停用会员开关二次确认（取消不请求，确认后调用 /status）
    const vm = wrapper.vm as unknown as {
      handleToggleStatus: (row: MemberAdminPageItemVO, enabled: boolean) => Promise<void>;
    };
    await vm.handleToggleStatus(sampleRow, false);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(String(confirmSpy.mock.calls[0]?.[0] ?? '')).toContain(MEMBER_DISABLE_CONFIRM_TIP);
    expect(putSpy).not.toHaveBeenCalled();

    await vm.handleToggleStatus(sampleRow, false);
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/member/users/${sampleRow.id}/status`, {
      status: 1,
    });

    // 强退离线确认
    await wrapper.find(`[data-testid="member-user-kickout-btn-${sampleRow.id}"]`).trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/member/users/${sampleRow.id}/kickout`);
    expect(getSpy).toHaveBeenCalledWith('/admin/ext/member/users/page', expect.anything());

    // 详情抽屉：明文手机号、只读渠道身份子表与编辑昵称/备注保存
    const detailWrapper = trackWrapper(
      mount(MemberUserDetailDrawer, {
        props: {
          modelValue: true,
          memberId: sampleRow.id,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(detailWrapper.find('[data-testid="member-detail-phone"]').text()).toBe('13812345678');
    const identitiesText = detailWrapper.find('[data-testid="member-identities-table"]').text();
    expect(identitiesText).toContain('openid_demo_001');
    expect(identitiesText).toContain('微信 App');
    expect(identitiesText).toContain('Apple 登录');
    await detailWrapper.find('[data-testid="member-detail-nickname-input"]').setValue('新会员昵称');
    await detailWrapper.find('[data-testid="member-detail-remark-input"]').setValue('已电话回访');
    await detailWrapper.find('[data-testid="member-detail-save-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/member/users/${sampleRow.id}`, {
      nickname: '新会员昵称',
      remark: '已电话回访',
    });

    // 细粒度权限门控：仅 user:list 时隐藏详情/强退按钮
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['member_viewer'],
        permissions: [MEMBER_PERMS.USER_LIST],
      }),
    );
    await useAuthStore().fetchUserInfo();
    await nextTick();
    expect(wrapper.find(`[data-testid="member-user-detail-btn-${sampleRow.id}"]`).exists()).toBe(
      false,
    );
    expect(wrapper.find(`[data-testid="member-user-kickout-btn-${sampleRow.id}"]`).exists()).toBe(
      false,
    );
  });

  it('supports 66200 client 4-channel dynamic form, Apple triad guard, WECHAT_MP-only probe/qrcode, write-only masked drawer, 127010 delete alert & Blob QR preview', async () => {
    const clientRow = createSampleClientRow();
    const wxAppClient = createSampleClientRow({
      id: '90071992547430002',
      channelType: 'WECHAT_APP',
      clientName: '官方移动应用微信登录',
      appId: 'wx_open_app_001',
    });
    const appleClient = createSampleClientRow({
      id: '90071992547430003',
      channelType: 'APPLE',
      clientName: '官方 iOS Apple 登录',
      appId: 'com.example.solid.app',
      appleTeamId: 'TEAM123456',
      appleKeyId: 'KEY1234567',
      secretMasked: 'P8****已配置',
    });
    const mobileShellClient = createSampleClientRow({
      id: '90071992547430004',
      channelType: 'MOBILE_APP',
      clientName: '官方品牌原生外壳',
      appId: 'solid-mobile-main',
      secretMasked: null,
    });
    const probeRes: MemberClientProbeVO = {
      success: true,
      latencyMs: 88,
      message: '连通性探活成功',
    };

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/clients/page') {
        return createPageResult([clientRow, wxAppClient, appleClient, mobileShellClient], 4);
      }
      if (url === `/admin/ext/member/clients/${clientRow.id}`) {
        return clientRow;
      }
      if (url === `/admin/ext/member/clients/${appleClient.id}`) {
        return appleClient;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue({ ...clientRow, isDefault: 1 } as unknown as never);
    const deleteSpy = vi
      .spyOn(adminHttpClient, 'delete')
      .mockRejectedValue(
        new BusinessException(MEMBER_ERROR_CODES.CLIENT_HAS_IDENTITIES, '已绑定会员身份'),
      );
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    const alertSpy = vi
      .spyOn(ElMessageBox, 'alert')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.alert>>);
    const successSpy = vi
      .spyOn(ElMessage, 'success')
      .mockImplementation(() => ({ close: () => undefined }));

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/clients') {
        return clientRow;
      }
      if (url === `/admin/ext/member/clients/${clientRow.id}/probe`) {
        return probeRes;
      }
      if (url === `/admin/ext/member/clients/${clientRow.id}/qrcode`) {
        return new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
      }
      return null;
    }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtMemberRouter();
    await router.push('/ext/member/clients');
    await router.isReady();

    const viewWrapper = trackWrapper(
      mount(ExtMemberClientsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 探活与小程序码按钮仅对 WECHAT_MP 行展示
    expect(viewWrapper.find(`[data-testid="member-client-probe-btn-${clientRow.id}"]`).exists()).toBe(true);
    expect(viewWrapper.find(`[data-testid="member-client-qrcode-btn-${clientRow.id}"]`).exists()).toBe(true);
    for (const nonMp of [wxAppClient, appleClient, mobileShellClient]) {
      expect(viewWrapper.find(`[data-testid="member-client-probe-btn-${nonMp.id}"]`).exists()).toBe(false);
      expect(viewWrapper.find(`[data-testid="member-client-qrcode-btn-${nonMp.id}"]`).exists()).toBe(false);
    }

    // 设为默认
    await viewWrapper.find(`[data-testid="member-client-default-btn-${clientRow.id}"]`).trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/member/clients/${clientRow.id}/default`);

    // 探活反馈含延迟毫秒
    await viewWrapper.find(`[data-testid="member-client-probe-btn-${clientRow.id}"]`).trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/member/clients/${clientRow.id}/probe`);
    expect(successSpy).toHaveBeenCalledWith(expect.stringContaining('88ms'));

    // 删除遇 127010 弹窗引导改用停用
    await viewWrapper.find(`[data-testid="member-client-delete-btn-${clientRow.id}"]`).trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalled();
    expect(deleteSpy).toHaveBeenCalledWith(`/admin/ext/member/clients/${clientRow.id}`);
    expect(alertSpy).toHaveBeenCalledWith(
      CLIENT_DELETE_BOUND_ALERT,
      '禁止删除终端应用',
      expect.objectContaining({ type: 'warning' }),
    );

    // 编辑抽屉：平台租户 '0' 可见 platformShared，锁定 channelType/appId，留空不传 appSecret
    const editDrawer = trackWrapper(
      mount(MemberClientFormDrawer, {
        props: {
          modelValue: true,
          mode: 'edit',
          clientId: clientRow.id,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(
      editDrawer.find('[data-testid="member-client-platform-shared-item"]').exists(),
    ).toBe(true);
    expect(editDrawer.find('[data-testid="member-client-secret-masked"]').text()).toContain(
      'ab12****ef89',
    );
    const appIdEl = editDrawer.find('[data-testid="member-client-appid-input"]').element as
      | HTMLInputElement
      | HTMLElement;
    expect(
      appIdEl instanceof HTMLInputElement
        ? appIdEl.disabled
        : editDrawer.find('[data-testid="member-client-appid-input"] input').attributes('disabled'),
    ).toBeTruthy();

    putSpy.mockClear();
    await editDrawer.find('[data-testid="member-client-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledTimes(1);
    const editPayload = putSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(editPayload.appSecret).toBeUndefined();
    expect('appSecret' in editPayload).toBe(false);
    expect('channelType' in editPayload).toBe(false);
    expect('appId' in editPayload).toBe(false);
    editDrawer.unmount();

    // 非平台租户 '1001' 下严禁渲染 platformShared 开关
    adminTenantManager.setTenantId('1001');
    useTenantStore().recordLoginTenant('1001', '商家门店租户');
    const tenantCreateDrawer = trackWrapper(
      mount(MemberClientFormDrawer, {
        props: {
          modelValue: true,
          mode: 'create',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(
      tenantCreateDrawer.find('[data-testid="member-client-platform-shared-item"]').exists(),
    ).toBe(false);

    // 新增抽屉四渠道动态显隐、Apple 半成品拦截与 MOBILE_APP 零密钥提交
    const createVm = tenantCreateDrawer.vm as unknown as {
      form: {
        channelType: 'WECHAT_MP' | 'WECHAT_APP' | 'APPLE' | 'MOBILE_APP';
        clientName: string;
        appId: string;
        appSecret: string;
        appleTeamId: string;
        appleKeyId: string;
        applePrivateKeyPem: string;
      };
    };
    createVm.form.channelType = 'APPLE';
    createVm.form.clientName = 'iOS 登录应用';
    createVm.form.appId = 'com.example.solid.ios';
    createVm.form.appleTeamId = 'TEAM123456';
    await nextTick();
    expect(tenantCreateDrawer.find('[data-testid="member-client-secret-input"]').exists()).toBe(false);
    expect(tenantCreateDrawer.find('[data-testid="member-client-apple-hint"]').text()).toContain(
      '无法向 Apple 吊销授权令牌',
    );
    expect(tenantCreateDrawer.find('[data-testid="member-client-apple-team-id-input"]').exists()).toBe(true);
    expect(tenantCreateDrawer.find('[data-testid="member-client-apple-key-id-input"]').exists()).toBe(true);
    expect(tenantCreateDrawer.find('[data-testid="member-client-apple-pem-input"]').exists()).toBe(true);

    // 半成品 Apple 三件套被拦截不发请求
    postSpy.mockClear();
    await tenantCreateDrawer.find('[data-testid="member-client-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    // 切换为 MOBILE_APP 隐藏全部密钥项并以零密钥载荷创建
    createVm.form.channelType = 'MOBILE_APP';
    createVm.form.clientName = '品牌原生外壳';
    createVm.form.appId = 'solid-brand-shell';
    createVm.form.appleTeamId = '';
    createVm.form.appleKeyId = '';
    createVm.form.applePrivateKeyPem = '';
    await nextTick();
    expect(tenantCreateDrawer.find('[data-testid="member-client-secret-input"]').exists()).toBe(false);
    expect(tenantCreateDrawer.find('[data-testid="member-client-apple-pem-input"]').exists()).toBe(false);
    expect(tenantCreateDrawer.find('[data-testid="member-client-mobile-app-hint"]').exists()).toBe(true);

    await tenantCreateDrawer.find('[data-testid="member-client-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/member/clients',
      expect.objectContaining({
        channelType: 'MOBILE_APP',
        appId: 'solid-brand-shell',
      }),
    );
    const mobilePayload = postSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect('appSecret' in mobilePayload).toBe(false);
    expect('applePrivateKeyPem' in mobilePayload).toBe(false);
    tenantCreateDrawer.unmount();

    // Apple 编辑态回显 Team/Key、展示私钥掩码且留空 PEM 提交不覆盖原私钥
    const appleEditDrawer = trackWrapper(
      mount(MemberClientFormDrawer, {
        props: {
          modelValue: true,
          mode: 'edit',
          clientId: appleClient.id,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(appleEditDrawer.find('[data-testid="member-client-apple-pem-masked"]').text()).toContain(
      'P8****已配置',
    );
    putSpy.mockClear();
    await appleEditDrawer.find('[data-testid="member-client-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      `/admin/ext/member/clients/${appleClient.id}`,
      expect.objectContaining({
        appleTeamId: 'TEAM123456',
        appleKeyId: 'KEY1234567',
      }),
    );
    const appleEditPayload = putSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect('applePrivateKeyPem' in appleEditPayload).toBe(false);
    expect('appSecret' in appleEditPayload).toBe(false);
    appleEditDrawer.unmount();

    // 小程序码弹窗：成功预览 PNG Blob + 关闭释放 ObjectURL；JSON 业务错 Blob 双态嗅探不渲染图片
    const createUrlMock = vi.fn(() => 'blob:mock-qrcode-preview');
    const revokeUrlMock = vi.fn();
    URL.createObjectURL = createUrlMock;
    URL.revokeObjectURL = revokeUrlMock;

    const qrWrapper = trackWrapper(
      mount(MemberClientQrCodeDialog, {
        props: {
          modelValue: true,
          client: clientRow,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    await qrWrapper.find('[data-testid="member-qrcode-scene-input"]').setValue('t=0&s=home');
    await qrWrapper.find('[data-testid="member-qrcode-generate-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      `/admin/ext/member/clients/${clientRow.id}/qrcode`,
      expect.objectContaining({ scene: 't=0&s=home', envVersion: 'release' }),
      { responseType: 'blob' },
    );
    expect(createUrlMock).toHaveBeenCalledTimes(1);
    expect(qrWrapper.find('[data-testid="member-qrcode-preview-img"]').attributes('src')).toBe(
      'blob:mock-qrcode-preview',
    );
    expect(qrWrapper.find('[data-testid="member-qrcode-download-btn"]').exists()).toBe(true);

    // 模拟服务端以 application/json Blob 返回业务错误
    postSpy.mockResolvedValueOnce(
      new Blob([JSON.stringify({ code: 127016, msg: '微信二维码配额已用尽' })], {
        type: 'application/json',
      }) as unknown as never,
    );
    const errorSpy = vi
      .spyOn(ElMessage, 'error')
      .mockImplementation(() => ({ close: () => undefined }));

    await qrWrapper.find('[data-testid="member-qrcode-generate-btn"]').trigger('click');
    await flushPromises();
    expect(revokeUrlMock).toHaveBeenCalledWith('blob:mock-qrcode-preview');
    expect(qrWrapper.find('[data-testid="member-qrcode-preview-img"]').exists()).toBe(false);
    expect(qrWrapper.find('[data-testid="member-qrcode-error"]').text()).toContain(
      '微信二维码配额已用尽',
    );
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('微信二维码配额已用尽'));
  });

  it('supports 66300 app version CRUD, publish/offline toggle, published delete guard & form validation', async () => {
    const publishedVersion = createSampleVersionRow();
    const draftVersion = createSampleVersionRow({
      id: '90071992547440002',
      platform: 'IOS',
      versionName: '1.3.0',
      versionCode: 130,
      minSupportedCode: 110,
      downloadUrl: 'itms-apps://apps.apple.com/app/id123456',
      status: 1,
      publishTime: null,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/versions/page') {
        return createPageResult([publishedVersion, draftVersion], 2);
      }
      if (url === `/admin/ext/member/versions/${draftVersion.id}`) {
        return draftVersion;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(draftVersion as unknown as never);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue({ ...draftVersion, status: 0 } as unknown as never);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtMemberRouter();
    await router.push('/ext/member/versions');
    await router.isReady();

    const viewWrapper = trackWrapper(
      mount(ExtMemberVersionsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 已发布行禁用删除按钮，草稿/下线行允许删除
    const publishedDeleteBtn = viewWrapper.find(
      `[data-testid="member-version-delete-btn-${publishedVersion.id}"]`,
    );
    const draftDeleteBtn = viewWrapper.find(
      `[data-testid="member-version-delete-btn-${draftVersion.id}"]`,
    );
    expect(publishedDeleteBtn.attributes('disabled')).toBeDefined();
    expect(draftDeleteBtn.attributes('disabled')).toBeUndefined();
    expect(APP_VERSION_PUBLISHED_DELETE_TIP).toContain('请先下线');

    // 发布草稿版本
    await viewWrapper
      .find(`[data-testid="member-version-publish-btn-${draftVersion.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalled();
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/member/versions/${draftVersion.id}/status`, {
      status: 0,
    });

    // 删除草稿/下线版本
    await viewWrapper
      .find(`[data-testid="member-version-delete-btn-${draftVersion.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith(`/admin/ext/member/versions/${draftVersion.id}`);

    // 新增弹窗校验：minSupportedCode > versionCode 与非法协议被阻断，合法载荷正常提交
    const dialogWrapper = trackWrapper(
      mount(MemberAppVersionFormDialog, {
        props: {
          modelValue: true,
          mode: 'create',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    const dialogVm = dialogWrapper.vm as unknown as {
      form: {
        platform: 'ANDROID' | 'IOS';
        versionName: string;
        versionCode: number;
        minSupportedCode: number;
        downloadUrl: string;
        status: 0 | 1;
      };
    };
    dialogVm.form.platform = 'ANDROID';
    dialogVm.form.versionName = '2.0.0';
    dialogVm.form.versionCode = 200;
    dialogVm.form.minSupportedCode = 250;
    dialogVm.form.downloadUrl = 'https://apps.example.com/solid-2.0.0.apk';
    await nextTick();
    await dialogWrapper.find('[data-testid="member-version-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    dialogVm.form.minSupportedCode = 180;
    dialogVm.form.downloadUrl = 'http://apps.example.com/solid-2.0.0.apk';
    await nextTick();
    await dialogWrapper.find('[data-testid="member-version-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    dialogVm.form.downloadUrl = 'market://details?id=com.example.solid';
    dialogVm.form.status = 1;
    await nextTick();
    await dialogWrapper.find('[data-testid="member-version-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/member/versions',
      expect.objectContaining({
        platform: 'ANDROID',
        versionName: '2.0.0',
        versionCode: 200,
        minSupportedCode: 180,
        downloadUrl: 'market://details?id=com.example.solid',
        status: 1,
      }),
    );
  });
});
