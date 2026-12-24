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
  MemberClientProbeVO,
  MemberClientVO,
} from '@/modules/ext-member/api/member';
import MemberClientFormDrawer from '@/modules/ext-member/components/MemberClientFormDrawer.vue';
import MemberClientQrCodeDialog from '@/modules/ext-member/components/MemberClientQrCodeDialog.vue';
import MemberUserDetailDrawer from '@/modules/ext-member/components/MemberUserDetailDrawer.vue';
import {
  CLIENT_DELETE_BOUND_ALERT,
  EXACT_PHONE_HINT,
  EXACT_PHONE_PLACEHOLDER,
  MEMBER_DISABLE_CONFIRM_TIP,
  MEMBER_ERROR_CODES,
  MEMBER_PERMS,
  buildQrCodeFilename,
  formatMemberPhoneDisplay,
  isClientHasIdentitiesError,
  isPlatformTenantWorkspace,
  resolveGenderLabel,
  resolveRegisterChannelMeta,
  validateOptionalPublicConfigJson,
  validateQrCodeScene,
} from '@/modules/ext-member/memberHelper';
import ExtMemberClientsView from '@/modules/ext-member/views/clients/index.vue';
import ExtMemberUsersView from '@/modules/ext-member/views/users/index.vue';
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

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThanOrEqual(8);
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
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('supports 66100 member exact phone hint, masked list, disable confirm, kickout, plaintext detail & permission gating', async () => {
    const sampleRow = createSampleMemberRow();
    const sampleDetail = createSampleMemberDetail();

    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/users/page') {
        return createPageResult([sampleRow], 1);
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
    expect(detailWrapper.find('[data-testid="member-identities-table"]').text()).toContain(
      'openid_demo_001',
    );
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

  it('supports 66200 client write-only masked drawer, platformShared tenant gating, set default, 127010 delete alert, probe & Blob QR preview', async () => {
    const clientRow = createSampleClientRow();
    const probeRes: MemberClientProbeVO = {
      success: true,
      latencyMs: 88,
      message: '连通性探活成功',
    };

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/member/clients/page') {
        return createPageResult([clientRow], 1);
      }
      if (url === `/admin/ext/member/clients/${clientRow.id}`) {
        return clientRow;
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
    tenantCreateDrawer.unmount();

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
});
