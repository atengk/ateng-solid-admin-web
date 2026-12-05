import { defineComponent } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager, type DictItem } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import * as fileApi from '@/modules/ext-file/api/file';
import type { ExtFileVO, FileAccessUrlVO, FileTextPreviewVO } from '@/modules/ext-file/api/file';
import ExtFilePreviewDialog from '@/modules/ext-file/components/ExtFilePreviewDialog.vue';
import { formatFileSize } from '@/modules/ext-file/fileHelper';
import ExtFileView from '@/modules/ext-file/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-file 自研端页面权限门控、50 条批量删防呆、安全纯文本预览与链接复制差异化单元测试（#139）。
 *
 * @author Ateng
 * @since 2026-12-04
 */

const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

function createExtFileRouter(): Router {
  const EmptyView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: EmptyView },
      { path: '/dashboard', name: 'Dashboard', component: EmptyView },
      { path: '/ext/file', name: 'ExtFile', component: ExtFileView },
    ],
  });
}

function createProfile(
  permissions: string[] = ['*:*:*'],
  roles: string[] = ['super_admin'],
): AdminProfileVO {
  return {
    userId: '1859201948101000001',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles,
    permissions,
    passwordNeedsChange: false,
    loginIp: '10.20.30.40',
    loginDate: '2026-12-04 12:00:00',
  };
}

function createDictMap(): Record<string, DictItem[]> {
  return {
    fileAccessLevel: [
      { label: '私有', value: 'PRIVATE', tagType: 'info' },
      { label: '公开', value: 'PUBLIC', tagType: 'success' },
    ],
    fileCategory: [
      { label: '图片', value: 'IMAGE', tagType: 'primary' },
      { label: '文档', value: 'DOCUMENT', tagType: 'warning' },
      { label: '纯文本', value: 'TEXT', tagType: 'info' },
      { label: '压缩包', value: 'ARCHIVE', tagType: '' },
      { label: '其他', value: 'OTHER', tagType: '' },
    ],
  };
}

function createSampleFile(overrides: Partial<ExtFileVO> = {}): ExtFileVO {
  return {
    id: '1001',
    tenantId: '0',
    originalName: 'notes.txt',
    objectKey: 'private/0/20261204/notes.txt',
    storageType: 's3',
    fileExt: 'txt',
    fileCategory: 'TEXT',
    contentType: 'text/plain',
    fileSize: 128,
    accessLevel: 'PRIVATE',
    etag: '"etag-1001"',
    uploadUserId: '1',
    uploadUserName: 'superadmin',
    bizType: 'notice',
    remark: '测试附件',
    createTime: '2026-12-04 12:00:00',
    ...overrides,
  };
}

describe('ext-file dynamic view, permissions, safety preview and URL copy feedback', () => {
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
    const dictMap = createDictMap();
    DictManager.setProvider(async code => dictMap[code] ?? []);
    DictManager.setBatchProvider(async codes =>
      Object.fromEntries(codes.map(code => [code, dictMap[code] ?? []])),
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

  it('resolves ext/file/index dynamically via viewResolver without core static imports', async () => {
    const loader = resolveDynamicViewComponent('ext/file/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtFile');
  });

  it('enforces ext:file:* permissions, disables unsupported preview, and blocks batch delete above 50 items', async () => {
    const records: ExtFileVO[] = [
      createSampleFile({
        id: '1',
        originalName: 'readme.txt',
        fileExt: 'txt',
        fileCategory: 'TEXT',
        fileSize: 256,
      }),
      createSampleFile({
        id: '2',
        originalName: 'archive.zip',
        fileExt: 'zip',
        fileCategory: 'ARCHIVE',
        contentType: 'application/zip',
        fileSize: 4096,
      }),
      createSampleFile({
        id: '3',
        originalName: 'huge.txt',
        fileExt: 'txt',
        fileCategory: 'TEXT',
        fileSize: 3 * 1024 * 1024,
      }),
    ];

    vi.spyOn(fileApi, 'getExtFilePage').mockResolvedValue(createPageResult(records, records.length));
    const deleteSpy = vi.spyOn(fileApi, 'deleteExtFiles').mockResolvedValue();
    const warningSpy = vi.spyOn(ElMessage, 'warning').mockImplementation(() => ({}) as never);
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never);

    // 仅赋予列表查询与删除权限（无上传与下载权限；需使用非超管角色以激活按钮权限裁剪）
    const authInfoSpy = vi
      .spyOn(authApi, 'getAuthInfo')
      .mockResolvedValue(createProfile(['ext:file:list', 'ext:file:delete'], ['ext_viewer']));
    await useAuthStore().fetchUserInfo();

    const router = createExtFileRouter();
    await router.push('/ext/file');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtFileView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    // 上传、预览、下载、复制按钮隐藏；删除保留
    expect(wrapper.find('[data-testid="ext-file-upload-btn"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="ext-file-preview-btn-1"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="ext-file-download-btn-1"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="ext-file-copy-btn-1"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="ext-file-delete-btn-1"]').exists()).toBe(true);

    // 切换为拥有下载权限后，检查 archive.zip 与 >2MB huge.txt 禁用预览按钮，txt(256B) 可点击
    wrapper.unmount();
    authInfoSpy.mockResolvedValue(
      createProfile(['ext:file:list', 'ext:file:upload', 'ext:file:download', 'ext:file:delete']),
    );
    await useAuthStore().fetchUserInfo();

    const fullWrapper = trackWrapper(
      mount(ExtFileView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    expect(fullWrapper.find('[data-testid="ext-file-upload-btn"]').exists()).toBe(true);
    const txtPreviewBtn = fullWrapper.find('[data-testid="ext-file-preview-btn-1"]');
    const zipPreviewBtn = fullWrapper.find('[data-testid="ext-file-preview-btn-2"]');
    const hugePreviewBtn = fullWrapper.find('[data-testid="ext-file-preview-btn-3"]');
    expect(txtPreviewBtn.attributes('disabled')).toBeUndefined();
    expect(zipPreviewBtn.attributes('disabled')).toBeDefined();
    expect(hugePreviewBtn.attributes('disabled')).toBeDefined();

    // 勾选超过 50 条前置阻断删除确认与请求
    const vm = fullWrapper.vm as unknown as {
      selectedRows: ExtFileVO[];
      handleBatchDelete: () => void;
    };
    vm.selectedRows = Array.from({ length: 51 }, (_, i) =>
      createSampleFile({ id: String(100 + i), originalName: `f-${i}.txt` }),
    );
    vm.handleBatchDelete();
    await flushPromises();

    expect(warningSpy).toHaveBeenCalledWith(expect.stringContaining('最多支持 50 个文件'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('escapes text preview strictly without v-html and distinguishes PUBLIC_DIRECT vs PRESIGNED clipboard toast', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    const successSpy = vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(fileApi, 'getExtFileTextPreview').mockResolvedValue({
      id: '10',
      originalName: 'xss.md',
      fileExt: 'md',
      contentType: 'text/markdown',
      fileSize: 64,
      charset: 'UTF-8',
      content: '<script>alert("xss")</script>\n# safe text',
    } satisfies FileTextPreviewVO);

    const router = createExtFileRouter();
    await router.push('/ext/file');
    await router.isReady();

    const file = createSampleFile({
      id: '10',
      originalName: 'xss.md',
      fileExt: 'md',
      fileCategory: 'TEXT',
      fileSize: 64,
    });

    const previewWrapper = trackWrapper(
      mount(ExtFilePreviewDialog, {
        props: { modelValue: true, file },
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: true },
        },
      }),
    );
    await flushPromises();

    const pre = previewWrapper.find('[data-testid="ext-file-text-preview"]');
    expect(pre.exists()).toBe(true);
    expect(pre.text()).toContain('<script>alert("xss")</script>');
    expect(pre.element.querySelector('script')).toBeNull();

    // 区分 PUBLIC_DIRECT 与 PRESIGNED 提示
    vi.spyOn(fileApi, 'getExtFileAccessUrl')
      .mockResolvedValueOnce({
        id: '11',
        url: 'https://cdn.example.com/public/0/demo.png',
        urlType: 'PUBLIC_DIRECT',
        disposition: 'inline',
        expireAt: null,
      } satisfies FileAccessUrlVO)
      .mockResolvedValueOnce({
        id: '12',
        url: 'https://s3.example.com/private/0/doc.pdf?X-Amz-Signature=1',
        urlType: 'PRESIGNED',
        disposition: 'inline',
        expireAt: '2026-12-04 12:15:00',
      } satisfies FileAccessUrlVO);

    vi.spyOn(fileApi, 'getExtFilePage').mockResolvedValue(
      createPageResult(
        [
          createSampleFile({ id: '11', accessLevel: 'PUBLIC' }),
          createSampleFile({ id: '12', accessLevel: 'PRIVATE' }),
        ],
        2,
      ),
    );
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile(['ext:file:list', 'ext:file:download']),
    );
    await useAuthStore().fetchUserInfo();

    const listWrapper = trackWrapper(
      mount(ExtFileView, {
        global: { plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue] },
      }),
    );
    await flushPromises();

    await listWrapper.find('[data-testid="ext-file-copy-btn-11"]').trigger('click');
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledWith('https://cdn.example.com/public/0/demo.png');
    expect(successSpy).toHaveBeenCalledWith('已复制公开直链（永久有效）');

    await listWrapper.find('[data-testid="ext-file-copy-btn-12"]').trigger('click');
    await flushPromises();
    expect(successSpy).toHaveBeenCalledWith('已复制临时访问链接（有效截止至 2026-12-04 12:15:00）');
  });

  it('formats numeric and Jackson stringified Long fileSize values without falling back to --', () => {
    expect(formatFileSize(1024)).toBe('1.00 KB');
    expect(formatFileSize('11162')).toBe('10.9 KB');
    expect(formatFileSize('0')).toBe('0 B');
    expect(formatFileSize('')).toBe('--');
    expect(formatFileSize('-1')).toBe('--');
    expect(formatFileSize(null)).toBe('--');
  });
});
