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
import extDesktopDescriptor from '@/modules/ext-desktop';
import type { DesktopDeviceVO, DesktopReleaseVO } from '@/modules/ext-desktop/api/desktop';
import DesktopDeviceActionDialog from '@/modules/ext-desktop/components/DesktopDeviceActionDialog.vue';
import DesktopDeviceDetailDrawer from '@/modules/ext-desktop/components/DesktopDeviceDetailDrawer.vue';
import DesktopReleaseFormDialog from '@/modules/ext-desktop/components/DesktopReleaseFormDialog.vue';
import {
  DESKTOP_DEVICE_TRUST_CONFIRM_TIP,
  DESKTOP_ERROR_CODES,
  DESKTOP_PERMS,
  DESKTOP_RELEASE_PUBLISHED_DELETE_TIP,
  canRevokeDeviceStatus,
  canTrustDeviceStatus,
  canWipeDeviceStatus,
  compareParsedSemVer,
  formatDeviceOsSummary,
  formatReleasePlatformArch,
  isDesktopReleasePublishedDeleteError,
  parseSemVer,
  resolveDesktopChannelMeta,
  resolveDesktopOsMeta,
  resolveDesktopReleaseStatusMeta,
  resolveDesktopTrustStatusMeta,
  validateDesktopDownloadUrl,
  validateDeviceActionReason,
  validateEd25519Signature,
  validateMinSupportedVersion,
  validateSemVer,
} from '@/modules/ext-desktop/desktopHelper';
import ExtDesktopDevicesView from '@/modules/ext-desktop/views/devices/index.vue';
import ExtDesktopReleasesView from '@/modules/ext-desktop/views/releases/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-desktop 自研管理端 68000 桌面工作台双页面（版本发布 68100、终端治理 68200）与架构边界单元测试（#418）。
 *
 * @author Ateng
 * @since 2026-12-30
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-desktop');
const VALID_BASE64_SIGNATURE = 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIGVuY3J5cHRlZCBzZWNyZXQga2V5';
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

function createExtDesktopRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/desktop/releases', name: 'ExtDesktopReleases', component: ExtDesktopReleasesView },
      { path: '/ext/desktop/devices', name: 'ExtDesktopDevices', component: ExtDesktopDevicesView },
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
    enabledExtensions: ['desktop'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-30 09:00:00',
    ...overrides,
  };
}

function createSampleReleaseRow(overrides: Partial<DesktopReleaseVO> = {}): DesktopReleaseVO {
  return {
    id: '90071992547468101',
    channel: 'stable',
    target: 'windows',
    arch: 'x86_64',
    version: '1.2.0',
    minSupportedVersion: '1.0.0',
    downloadUrl: 'https://releases.example.com/desktop/1.2.0/solid-desktop-x64.msi.zip',
    signature: VALID_BASE64_SIGNATURE,
    releaseNotes: '优化离线同步并加固远程擦除能力',
    status: 0,
    publishTime: '2026-12-30 10:00:00',
    remark: 'Windows 正式版',
    createBy: 'superadmin',
    createTime: '2026-12-30 09:30:00',
    updateBy: 'superadmin',
    updateTime: '2026-12-30 10:00:00',
    ...overrides,
  };
}

function createSampleDeviceRow(overrides: Partial<DesktopDeviceVO> = {}): DesktopDeviceVO {
  return {
    id: '90071992547468201',
    userId: '90071992547400088',
    username: 'zhangsan',
    deviceId: 'desktop-win-fp-9a8b7c6d5e4f3a2b1c',
    deviceName: 'ZHANGSAN-WORKSTATION',
    osType: 'WINDOWS',
    osVersion: 'Windows 11 24H2',
    arch: 'x86_64',
    appVersion: '1.2.0',
    channel: 'stable',
    trustStatus: 'ACTIVE',
    lastIp: '10.20.30.40',
    lastHeartbeatTime: '2026-12-30 11:20:00',
    revokeReason: null,
    revokedBy: null,
    revokedTime: null,
    wipeRequestedBy: null,
    wipeRequestedTime: null,
    wipedAt: null,
    currentDevice: false,
    createTime: '2026-12-01 09:00:00',
    updateTime: '2026-12-30 11:20:00',
    ...overrides,
  };
}

describe('ext-desktop 68000 dual views, SemVer/HTTPS/Ed25519 validation & device audit governance (#418)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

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
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('registers desktop descriptor, resolves dynamic views, enforces architecture/column budgets & validates helpers', async () => {
    expect(extDesktopDescriptor.id).toBe('desktop');

    const releasesLoader = resolveDynamicViewComponent('ext/desktop/releases/index');
    const releasesMod = (await releasesLoader()) as { default?: { name?: string } };
    expect(releasesMod.default?.name).toBe('ExtDesktopReleases');

    const devicesLoader = resolveDynamicViewComponent('ext/desktop/devices/index');
    const devicesMod = (await devicesLoader()) as { default?: { name?: string } };
    expect(devicesMod.default?.name).toBe('ExtDesktopDevices');

    // 模块目录内严格满足反模式、零硬编码色值、零脱壳残留与零静态跨模块引用约束
    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThanOrEqual(8);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-desktop/);
      expect(content).not.toMatch(/['"`]vue-i18n['"`]/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    // 1440px 单栏可见列宽预算校验（<= 1146px）
    const tableBudgetSpecs = [
      { file: 'views/releases/index.vue', hidden: ['id', 'releaseNotes', 'remark'] },
      {
        file: 'views/devices/index.vue',
        hidden: ['id', 'userId', 'osVersion', 'revokeReason', 'wipedAt'],
      },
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

    // SemVer 2.0 解析、排序与最低兼容版本校验
    const v120 = parseSemVer('1.2.0');
    const v1100 = parseSemVer('1.10.0');
    const v120Beta1 = parseSemVer('1.2.0-beta.1');
    const v120Beta2 = parseSemVer('1.2.0-beta.2');
    expect(v120).not.toBeNull();
    expect(v1100).not.toBeNull();
    expect(v120Beta1).not.toBeNull();
    expect(v120Beta2).not.toBeNull();
    expect(compareParsedSemVer(v1100!, v120!)).toBeGreaterThan(0);
    expect(compareParsedSemVer(v120!, v120Beta2!)).toBeGreaterThan(0);
    expect(compareParsedSemVer(v120Beta2!, v120Beta1!)).toBeGreaterThan(0);
    expect(validateSemVer('v1.2.0')).toContain('SemVer');
    expect(validateSemVer('01.2.0')).toContain('SemVer');
    expect(validateSemVer('1.2.0-01')).toContain('SemVer');
    expect(validateMinSupportedVersion('', '1.2.0')).toBe('');
    expect(validateMinSupportedVersion('1.1.0', '1.2.0')).toBe('');
    expect(validateMinSupportedVersion('1.3.0', '1.2.0')).toContain('不能大于');

    // HTTPS 下载地址与 Ed25519 Base64 签名校验
    expect(validateDesktopDownloadUrl('https://releases.example.com/app.dmg')).toBe('');
    expect(validateDesktopDownloadUrl('http://releases.example.com/app.dmg')).toContain('https://');
    expect(validateDesktopDownloadUrl('javascript:alert(1)')).toContain('https://');
    expect(validateEd25519Signature(VALID_BASE64_SIGNATURE)).toBe('');
    expect(validateEd25519Signature('not-valid-base64!!!')).toContain('Base64');
    expect(validateDeviceActionReason('设备遗失')).toBe('');
    expect(validateDeviceActionReason('a'.repeat(256))).toContain('255');

    // 标签映射与 4 态流转判定
    expect(resolveDesktopChannelMeta('stable').tagType).toBe('primary');
    expect(resolveDesktopChannelMeta('beta').tagType).toBe('warning');
    expect(resolveDesktopReleaseStatusMeta(0).label).toBe('已发布');
    expect(resolveDesktopReleaseStatusMeta(1).label).toBe('草稿/下线');
    expect(formatReleasePlatformArch('darwin', 'aarch64')).toBe('macOS / aarch64');
    expect(resolveDesktopOsMeta('MACOS').label).toBe('macOS');
    expect(formatDeviceOsSummary('WINDOWS', 'Windows 11', 'x86_64')).toBe(
      'Windows · Windows 11 · x86_64',
    );
    expect(resolveDesktopTrustStatusMeta('ACTIVE').tagType).toBe('success');
    expect(resolveDesktopTrustStatusMeta('REVOKED').tagType).toBe('warning');
    expect(resolveDesktopTrustStatusMeta('WIPE_PENDING').tagType).toBe('danger');
    expect(resolveDesktopTrustStatusMeta('WIPED').tagType).toBe('info');

    expect(canRevokeDeviceStatus('ACTIVE')).toBe(true);
    expect(canRevokeDeviceStatus('REVOKED')).toBe(false);
    expect(canWipeDeviceStatus('ACTIVE')).toBe(true);
    expect(canWipeDeviceStatus('REVOKED')).toBe(true);
    expect(canWipeDeviceStatus('WIPE_PENDING')).toBe(false);
    expect(canWipeDeviceStatus('WIPED')).toBe(false);
    expect(canTrustDeviceStatus('ACTIVE')).toBe(false);
    expect(canTrustDeviceStatus('REVOKED')).toBe(true);
    expect(canTrustDeviceStatus('WIPE_PENDING')).toBe(false);
    expect(canTrustDeviceStatus('WIPED')).toBe(true);

    expect(
      isDesktopReleasePublishedDeleteError(
        new BusinessException(DESKTOP_ERROR_CODES.RELEASE_PUBLISHED_CANNOT_DELETE, '已发布禁删'),
      ),
    ).toBe(true);
    expect(isDesktopReleasePublishedDeleteError(new BusinessException(129001, '不存在'))).toBe(
      false,
    );
  });

  it('renders zero DOM and issues zero requests when desktop extension is disabled or ungranted', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockResolvedValue(null as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ enabledExtensions: [] }),
    );
    await useAuthStore().fetchUserInfo();

    const router = createExtDesktopRouter();
    await router.push('/ext/desktop/releases');
    await router.isReady();

    const releasesWrapper = trackWrapper(
      mount(ExtDesktopReleasesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(releasesWrapper.find('[data-testid="ext-desktop-releases-page"]').exists()).toBe(false);

    const devicesWrapper = trackWrapper(
      mount(ExtDesktopDevicesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(devicesWrapper.find('[data-testid="ext-desktop-devices-page"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('supports 68100 releases CRUD, SemVer/HTTPS/Base64 form validation, publish toggle, published delete guard & permission gating', async () => {
    const publishedRelease = createSampleReleaseRow();
    const draftRelease = createSampleReleaseRow({
      id: '90071992547468102',
      channel: 'beta',
      target: 'darwin',
      arch: 'aarch64',
      version: '1.3.0-beta.1',
      minSupportedVersion: '1.1.0',
      downloadUrl: 'https://releases.example.com/desktop/1.3.0-beta.1/solid-darwin-arm64.app.tar.gz',
      status: 1,
      publishTime: null,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/desktop/releases/page') {
        return createPageResult([publishedRelease, draftRelease], 2);
      }
      if (url === `/admin/ext/desktop/releases/${draftRelease.id}`) {
        return draftRelease;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(draftRelease as unknown as never);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue({ ...draftRelease, status: 0 } as unknown as never);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtDesktopRouter();
    await router.push('/ext/desktop/releases');
    await router.isReady();

    const viewWrapper = trackWrapper(
      mount(ExtDesktopReleasesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 列表展示版本号、通道、平台架构、最低兼容与发布状态；已发布行禁删、草稿行可删
    expect(viewWrapper.text()).toContain('1.2.0');
    expect(viewWrapper.text()).toContain('Windows / x86_64');
    expect(viewWrapper.text()).toContain('macOS / aarch64');
    const publishedDeleteBtn = viewWrapper.find(
      `[data-testid="desktop-release-delete-btn-${publishedRelease.id}"]`,
    );
    const draftDeleteBtn = viewWrapper.find(
      `[data-testid="desktop-release-delete-btn-${draftRelease.id}"]`,
    );
    expect(publishedDeleteBtn.attributes('disabled')).toBeDefined();
    expect(draftDeleteBtn.attributes('disabled')).toBeUndefined();
    expect(DESKTOP_RELEASE_PUBLISHED_DELETE_TIP).toContain('请先下线');

    // 发布草稿版本
    await viewWrapper
      .find(`[data-testid="desktop-release-publish-btn-${draftRelease.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalled();
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/desktop/releases/${draftRelease.id}/status`, {
      status: 0,
    });

    // 删除草稿/下线版本
    await viewWrapper
      .find(`[data-testid="desktop-release-delete-btn-${draftRelease.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith(`/admin/ext/desktop/releases/${draftRelease.id}`);

    // 新增弹窗校验：阻断非法 SemVer、min > version、http:// 与非法 Base64 签名，合法载荷正常提交
    const createDialog = trackWrapper(
      mount(DesktopReleaseFormDialog, {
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

    const dialogVm = createDialog.vm as unknown as {
      form: {
        channel: 'stable' | 'beta';
        target: 'windows' | 'darwin' | 'linux';
        arch: 'x86_64' | 'aarch64';
        version: string;
        minSupportedVersion: string;
        downloadUrl: string;
        signature: string;
        releaseNotes: string;
        status: 0 | 1;
        remark: string;
      };
    };

    dialogVm.form.channel = 'stable';
    dialogVm.form.target = 'linux';
    dialogVm.form.arch = 'x86_64';
    dialogVm.form.version = '1.4.0';
    dialogVm.form.minSupportedVersion = '1.5.0';
    dialogVm.form.downloadUrl = 'https://releases.example.com/desktop/1.4.0/app.AppImage.tar.gz';
    dialogVm.form.signature = VALID_BASE64_SIGNATURE;
    await nextTick();
    await createDialog.find('[data-testid="desktop-release-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    dialogVm.form.minSupportedVersion = '1.2.0';
    dialogVm.form.downloadUrl = 'http://releases.example.com/insecure.tar.gz';
    await nextTick();
    await createDialog.find('[data-testid="desktop-release-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    dialogVm.form.downloadUrl = 'https://releases.example.com/desktop/1.4.0/app.AppImage.tar.gz';
    dialogVm.form.signature = 'invalid-sig!!!';
    await nextTick();
    await createDialog.find('[data-testid="desktop-release-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();

    dialogVm.form.signature = VALID_BASE64_SIGNATURE;
    dialogVm.form.releaseNotes = '新增 Linux 桌面安装包';
    dialogVm.form.status = 1;
    await nextTick();
    await createDialog.find('[data-testid="desktop-release-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/desktop/releases',
      expect.objectContaining({
        channel: 'stable',
        target: 'linux',
        arch: 'x86_64',
        version: '1.4.0',
        minSupportedVersion: '1.2.0',
        downloadUrl: 'https://releases.example.com/desktop/1.4.0/app.AppImage.tar.gz',
        signature: VALID_BASE64_SIGNATURE,
        releaseNotes: '新增 Linux 桌面安装包',
        status: 1,
      }),
    );

    // 细粒度权限门控：仅有 release:list 时隐藏新增与全部行写操作按钮
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['desktop_viewer'],
        permissions: [DESKTOP_PERMS.RELEASE_LIST],
      }),
    );
    await useAuthStore().fetchUserInfo();
    await nextTick();
    expect(viewWrapper.find('[data-testid="desktop-release-add-btn"]').exists()).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-release-edit-btn-${publishedRelease.id}"]`).exists(),
    ).toBe(false);
    expect(
      viewWrapper
        .find(`[data-testid="desktop-release-publish-btn-${publishedRelease.id}"]`)
        .exists(),
    ).toBe(false);
    expect(
      viewWrapper
        .find(`[data-testid="desktop-release-delete-btn-${publishedRelease.id}"]`)
        .exists(),
    ).toBe(false);
  });

  it('supports 68200 devices 4-state badges, deviceId copy, dynamic actions, revoke/wipe dialogs, trust confirm & audit drawer', async () => {
    const activeDevice = createSampleDeviceRow();
    const revokedDevice = createSampleDeviceRow({
      id: '90071992547468202',
      username: 'lisi',
      deviceId: 'desktop-mac-fp-2222333344445555',
      deviceName: 'LISI-MACBOOK-PRO',
      osType: 'MACOS',
      osVersion: 'macOS 15.2',
      arch: 'aarch64',
      trustStatus: 'REVOKED',
      revokeReason: '账号异地登录临时冻结',
      revokedBy: 'superadmin',
      revokedTime: '2026-12-30 10:15:00',
    });
    const wipePendingDevice = createSampleDeviceRow({
      id: '90071992547468203',
      username: 'wangwu',
      deviceId: 'desktop-linux-fp-6666777788889999',
      deviceName: 'WANGWU-UBUNTU',
      osType: 'LINUX',
      osVersion: 'Ubuntu 24.04',
      arch: 'x86_64',
      trustStatus: 'WIPE_PENDING',
      revokeReason: '员工设备遗失',
      wipeRequestedBy: 'superadmin',
      wipeRequestedTime: '2026-12-30 10:30:00',
    });
    const wipedDevice = createSampleDeviceRow({
      id: '90071992547468204',
      username: 'zhaoliu',
      deviceId: 'desktop-win-fp-aaaabbbbccccdddd',
      deviceName: 'ZHAOLIU-THINKPAD',
      trustStatus: 'WIPED',
      revokeReason: '离职安全清库',
      revokedBy: 'superadmin',
      revokedTime: '2026-12-29 18:00:00',
      wipeRequestedBy: 'superadmin',
      wipeRequestedTime: '2026-12-29 18:05:00',
      wipedAt: '2026-12-29 18:06:12',
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/desktop/devices/page') {
        return createPageResult(
          [activeDevice, revokedDevice, wipePendingDevice, wipedDevice],
          4,
        );
      }
      if (url === `/admin/ext/desktop/devices/${wipedDevice.id}`) {
        return wipedDevice;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(revokedDevice as unknown as never);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue({ ...revokedDevice, trustStatus: 'ACTIVE' } as unknown as never);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtDesktopRouter();
    await router.push('/ext/desktop/devices');
    await router.isReady();

    const viewWrapper = trackWrapper(
      mount(ExtDesktopDevicesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 4 态标签展示准确
    expect(
      viewWrapper.find(`[data-testid="desktop-device-status-tag-${activeDevice.id}"]`).text(),
    ).toBe('正常受信任');
    expect(
      viewWrapper.find(`[data-testid="desktop-device-status-tag-${revokedDevice.id}"]`).text(),
    ).toBe('已吊销');
    expect(
      viewWrapper.find(`[data-testid="desktop-device-status-tag-${wipePendingDevice.id}"]`).text(),
    ).toBe('待远程擦除');
    expect(
      viewWrapper.find(`[data-testid="desktop-device-status-tag-${wipedDevice.id}"]`).text(),
    ).toBe('已擦除');

    // 行操作按 4 态动态显隐
    expect(
      viewWrapper.find(`[data-testid="desktop-device-revoke-btn-${activeDevice.id}"]`).exists(),
    ).toBe(true);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-wipe-btn-${activeDevice.id}"]`).exists(),
    ).toBe(true);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-trust-btn-${activeDevice.id}"]`).exists(),
    ).toBe(false);

    expect(
      viewWrapper.find(`[data-testid="desktop-device-revoke-btn-${revokedDevice.id}"]`).exists(),
    ).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-wipe-btn-${revokedDevice.id}"]`).exists(),
    ).toBe(true);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-trust-btn-${revokedDevice.id}"]`).exists(),
    ).toBe(true);

    expect(
      viewWrapper
        .find(`[data-testid="desktop-device-revoke-btn-${wipePendingDevice.id}"]`)
        .exists(),
    ).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-wipe-btn-${wipePendingDevice.id}"]`).exists(),
    ).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-trust-btn-${wipePendingDevice.id}"]`).exists(),
    ).toBe(false);

    expect(
      viewWrapper.find(`[data-testid="desktop-device-trust-btn-${wipedDevice.id}"]`).exists(),
    ).toBe(true);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-wipe-btn-${wipedDevice.id}"]`).exists(),
    ).toBe(false);

    // 一键复制 deviceId
    await viewWrapper
      .find(`[data-testid="desktop-device-copy-btn-${activeDevice.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledWith(activeDevice.deviceId);

    // 恢复信任二次确认含密钥强制轮换提示并调用 PUT /trust
    await viewWrapper
      .find(`[data-testid="desktop-device-trust-btn-${revokedDevice.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining(DESKTOP_DEVICE_TRUST_CONFIRM_TIP),
      '恢复终端信任确认',
      expect.objectContaining({ type: 'warning' }),
    );
    expect(putSpy).toHaveBeenCalledWith(`/admin/ext/desktop/devices/${revokedDevice.id}/trust`);

    // 仅吊销弹窗提交原因调用 POST /revoke
    const revokeDialog = trackWrapper(
      mount(DesktopDeviceActionDialog, {
        props: {
          modelValue: true,
          mode: 'revoke',
          device: activeDevice,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(revokeDialog.find('[data-testid="desktop-device-revoke-alert"]').exists()).toBe(true);
    await revokeDialog
      .find('[data-testid="desktop-device-action-reason-input"]')
      .setValue('异常 IP 临时吊销');
    await revokeDialog.find('[data-testid="desktop-device-action-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/desktop/devices/${activeDevice.id}/revoke`, {
      reason: '异常 IP 临时吊销',
    });

    // 高危远程擦除二次确认弹窗提交原因调用 POST /wipe
    postSpy.mockClear();
    const wipeDialog = trackWrapper(
      mount(DesktopDeviceActionDialog, {
        props: {
          modelValue: true,
          mode: 'wipe',
          device: revokedDevice,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(wipeDialog.find('[data-testid="desktop-device-wipe-alert"]').exists()).toBe(true);
    await wipeDialog
      .find('[data-testid="desktop-device-action-reason-input"]')
      .setValue('设备丢失确认清库');
    await wipeDialog.find('[data-testid="desktop-device-action-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/desktop/devices/${revokedDevice.id}/wipe`, {
      reason: '设备丢失确认清库',
    });

    // 详情抽屉完整呈现审计轨迹与 wipedAt 回执时间
    const detailDrawer = trackWrapper(
      mount(DesktopDeviceDetailDrawer, {
        props: {
          modelValue: true,
          deviceId: wipedDevice.id,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(detailDrawer.find('[data-testid="desktop-device-detail-fingerprint"]').text()).toBe(
      wipedDevice.deviceId,
    );
    expect(detailDrawer.find('[data-testid="desktop-device-detail-wiped-at"]').text()).toBe(
      '2026-12-29 18:06:12',
    );
    expect(detailDrawer.find('[data-testid="desktop-device-detail-reason"]').text()).toBe(
      '离职安全清库',
    );
    expect(detailDrawer.find('[data-testid="desktop-device-audit-descriptions"]').text()).toContain(
      '2026-12-29 18:05:00',
    );

    // 权限门控：仅 device:list 时保留详情，隐藏吊销/擦除/恢复信任
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['desktop_auditor'],
        permissions: [DESKTOP_PERMS.DEVICE_LIST],
      }),
    );
    await useAuthStore().fetchUserInfo();
    await nextTick();
    expect(
      viewWrapper.find(`[data-testid="desktop-device-detail-btn-${activeDevice.id}"]`).exists(),
    ).toBe(true);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-revoke-btn-${activeDevice.id}"]`).exists(),
    ).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-wipe-btn-${activeDevice.id}"]`).exists(),
    ).toBe(false);
    expect(
      viewWrapper.find(`[data-testid="desktop-device-trust-btn-${revokedDevice.id}"]`).exists(),
    ).toBe(false);
  });
});
