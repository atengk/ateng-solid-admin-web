import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extDocumentDescriptor from '@/modules/ext-document';
import type {
  DocCapabilitiesVO,
  DocRecordDetailVO,
  DocRecordPageItemVO,
  DocSealOptionVO,
  DocSealPageItemVO,
  DocTemplateDetailVO,
  DocTemplatePageItemVO,
} from '@/modules/ext-document/api/document';
import DocGovernDecryptDialog from '@/modules/ext-document/components/DocGovernDecryptDialog.vue';
import DocRecordDetailDrawer from '@/modules/ext-document/components/DocRecordDetailDrawer.vue';
import DocTemplateBatchDialog from '@/modules/ext-document/components/DocTemplateBatchDialog.vue';
import DocTemplateFormDrawer from '@/modules/ext-document/components/DocTemplateFormDrawer.vue';
import {
  DEFAULT_DOC_CAPABILITIES,
  DOC_PERMS,
  DOC_RESULT_CODE_MESSAGES,
  computePdfPagePtDimensions,
  convertCanvasPointToPdfCoord,
  convertCanvasRectToPdfRedactArea,
  formatDocFileSize,
  formatDocPrintPresetSummary,
  normalizeDocPrintPreset,
  parsePageNumbersInput,
  resolvePreviewFileType,
  validateBatchDataFile,
  validatePdfUploadFile,
  validateSealUploadFile,
  validateTemplateUploadFile,
} from '@/modules/ext-document/documentHelper';
import {
  fetchRecordPageImageBlob,
  getDocCapabilities,
} from '@/modules/ext-document/api/document';
import ExtDocumentView from '@/modules/ext-document/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-document 自研管理端 63000 文档中心四页签、底图坐标拾取、权限门控、
 * 异步批量禁口令、独立去密、@atengk/file-viewer-vue 与轻量打印及资产闭环单元测试（#294）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

vi.mock('@atengk/file-viewer-vue', () => ({
  AtengFileViewer: defineComponent({
    name: 'AtengFileViewer',
    props: {
      url: { type: String, default: '' },
      fileName: { type: String, default: '' },
      fileType: { type: String, default: '' },
      auth: { type: [Boolean, String], default: 'auto' },
      maxSize: { type: [Number, String], default: 0 },
      assetBaseUrl: { type: String, default: '' },
      watermark: { type: [String, Object, Boolean], default: '' },
    },
    template: '<div data-testid="mock-ateng-file-viewer">{{ fileName }}</div>',
  }),
}));
vi.mock('@atengk/file-viewer-vue/style.css', () => ({}));
vi.mock('@atengk/print-vue', () => ({
  BrowserIframeDriver: class MockBrowserIframeDriver {
    async print(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-document');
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

function createExtDocumentRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/document', name: 'ExtDocument', component: ExtDocumentView },
    ],
  });
}

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '100',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'docadmin',
    nickname: '文档管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['document'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-17 09:00:00',
    ...overrides,
  };
}

function createCapabilities(overrides: Partial<DocCapabilitiesVO> = {}): DocCapabilitiesVO {
  return {
    ...DEFAULT_DOC_CAPABILITIES,
    ...overrides,
  };
}

function createTemplateItem(overrides: Partial<DocTemplatePageItemVO> = {}): DocTemplatePageItemVO {
  return {
    id: '90071992547410001',
    tenantId: '0',
    templateCode: 'contract_demo',
    templateName: '销售合同标准模板',
    templateType: 'WORD_DOCX',
    category: '合同',
    description: '标准销售协议',
    originalFilename: 'contract.docx',
    fileSize: 20480,
    fileSha256: 'abc123def456',
    templateRevision: 2,
    defaultRetentionPolicy: 'STANDARD',
    platformShared: true,
    isShared: true,
    canManage: true,
    status: 0,
    enabled: true,
    version: 1,
    createTime: '2026-12-17 08:00:00',
    updateTime: '2026-12-17 09:00:00',
    ...overrides,
  };
}

function createTemplateDetail(overrides: Partial<DocTemplateDetailVO> = {}): DocTemplateDetailVO {
  return {
    ...createTemplateItem(),
    fieldSchema: [
      { name: 'customerName', label: '客户名称', renderKind: 'TEXT', required: true },
      { name: 'seal', label: '公司公章', renderKind: 'FLOATING_SEAL', required: false },
    ],
    ...overrides,
  };
}

function createSealItem(overrides: Partial<DocSealPageItemVO> = {}): DocSealPageItemVO {
  return {
    id: '90071992547410101',
    tenantId: '0',
    sealCode: 'official_seal',
    sealName: '企业公章',
    sealScope: 'TENANT_PUBLIC',
    ownerUserId: '0',
    contentType: 'image/png',
    fileSize: 4096,
    imageWidth: 300,
    imageHeight: 300,
    fileSha256: 'sealsha256',
    defaultWidthPt: 119,
    defaultHeightPt: 119,
    status: 0,
    enabled: true,
    remark: '测试公章',
    canManage: true,
    imageUrl: '/admin/ext/document/seals/90071992547410101/image',
    visualSealDisclaimer: DEFAULT_DOC_CAPABILITIES.visualSealDisclaimer,
    version: 0,
    ...overrides,
  };
}

function createSealOption(): DocSealOptionVO {
  return {
    id: '90071992547410101',
    sealCode: 'official_seal',
    sealName: '企业公章',
    sealScope: 'TENANT_PUBLIC',
    contentType: 'image/png',
    imageWidth: 300,
    imageHeight: 300,
    defaultWidthPt: 119,
    defaultHeightPt: 119,
    imageUrl: '/admin/ext/document/seals/90071992547410101/image',
  };
}

function createRecordItem(overrides: Partial<DocRecordPageItemVO> = {}): DocRecordPageItemVO {
  return {
    id: '90071992547410201',
    recordNo: 'DOC202612170001',
    operationType: 'PDF_GOVERN',
    operatorUserId: '100',
    operatorUsername: 'docadmin',
    artifactFilename: 'governed.pdf',
    artifactContentType: 'application/pdf',
    artifactFileSize: 102400,
    artifactSha256: '11223344556677889900',
    pageCount: 3,
    retentionPolicy: 'STANDARD',
    artifactExpireTime: '2026-12-24 09:00:00',
    artifactCleaned: false,
    printCount: 3,
    lastPrintedAt: '2026-12-30 09:30:00',
    lastPrintedBy: 'docadmin',
    status: 'SUCCESS',
    durationMs: 320,
    traceId: 'trace-001',
    createTime: '2026-12-17 09:00:00',
    canPreview: true,
    canDownload: true,
    canRegovern: true,
    ...overrides,
  };
}

describe('ext-document 63000 document center, security guards & asset closure (#294)', () => {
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

  it('registers descriptor, enforces static architecture/security/build-asset guards & 1440px table column budgets', async () => {
    expect(extDocumentDescriptor.id).toBe('document');
    const loader = resolveDynamicViewComponent('ext/document/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtDocument');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-document/);
      expect(content).not.toMatch(/@atengk\/print-vue\/(?:pdf|lodop)/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    const apiContent = readFileSync(resolve(MODULE_ROOT, 'api/document.ts'), 'utf8');
    expect(apiContent).toContain('DOC_HEAVY_REQUEST_TIMEOUT_MS = 60_000');
    expect(apiContent).toContain("'X-Pdf-Password'");
    expect(apiContent).not.toMatch(/params:[^}]*sourcePassword/);

    const previewContent = readFileSync(
      resolve(MODULE_ROOT, 'components/DocRecordPreviewDialog.vue'),
      'utf8',
    );
    expect(previewContent).toContain('auth="auto"');
    expect(previewContent).toContain('asset-base-url="/file-viewer/"');
    expect(previewContent).toContain(':max-size="effectiveMaxBytes"');

    // 校验构建、忽略与容器 Nginx 围栏配置闭环
    const pkgJson = JSON.parse(readFileSync(resolve(ADMIN_WEB_ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    expect(pkgJson.scripts?.predev).toContain('@atengk/file-viewer-vue/scripts/sync-assets.mjs');
    expect(pkgJson.scripts?.prebuild).toContain('@atengk/file-viewer-vue/scripts/sync-assets.mjs');

    const gitignore = readFileSync(resolve(ADMIN_WEB_ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('public/file-viewer/');

    const viteConfig = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toContain('EXT:DOCUMENT_CHUNK:START');
    expect(viteConfig).toContain('EXT:DOCUMENT_CHUNK:END');
    expect(viteConfig).toContain('@atengk/file-viewer-vue');
    expect(viteConfig).toContain('@atengk/print-vue');

    const nginxTpl = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'),
      'utf8',
    );
    expect(nginxTpl).toContain('EXT:DOCUMENT_NGINX:START');
    expect(nginxTpl).toContain('location ^~ /file-viewer/');
    expect(nginxTpl).toContain('try_files $uri =404;');

    // 校验 3 张列表表默认可见列宽总预算 <= 1146px
    const tableBudgets = [
      {
        file: 'components/DocTemplateTab.vue',
        hidden: ['id', 'originalFilename', 'category', 'updateTime'],
      },
      {
        file: 'components/DocSealTab.vue',
        hidden: ['id', 'fileSize', 'remark', 'updateTime'],
      },
      {
        file: 'components/DocRecordTab.vue',
        hidden: [
          'id',
          'templateCode',
          'retentionPolicy',
          'artifactFileSize',
          'pageCount',
          'durationMs',
          'traceId',
        ],
      },
    ];
    for (const spec of tableBudgets) {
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
      expect(widthSum, `${spec.file} 默认可见列宽超出 1146px`).toBeLessThanOrEqual(1146);
    }
  });

  it('validates documentHelper error codes, upload guards, page ranges & PDF coordinate conversions', () => {
    expect(Object.keys(DOC_RESULT_CODE_MESSAGES)).toHaveLength(25);
    expect(DOC_RESULT_CODE_MESSAGES[124001]).toBeDefined();
    expect(DOC_RESULT_CODE_MESSAGES[124022]).toBeDefined();
    expect(DOC_RESULT_CODE_MESSAGES[124023]).toBeDefined();
    expect(DOC_RESULT_CODE_MESSAGES[124024]).toBeDefined();
    expect(DOC_RESULT_CODE_MESSAGES[124025]).toBeDefined();
    expect(
      normalizeDocPrintPreset({
        paperSize: 'THERMAL_80MM',
        orientation: 'LANDSCAPE',
        marginTopMm: 5,
        defaultCopies: 2,
        maxPrintCount: 10,
      }),
    ).toEqual({
      paperSize: 'THERMAL_80MM',
      orientation: 'LANDSCAPE',
      marginTopMm: 5,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      defaultCopies: 2,
      maxPrintCount: 10,
    });
    expect(
      formatDocPrintPresetSummary({
        paperSize: 'A5',
        orientation: 'LANDSCAPE',
        marginTopMm: 8,
        marginRightMm: 8,
        marginBottomMm: 8,
        marginLeftMm: 8,
        defaultCopies: 2,
        maxPrintCount: 5,
      }),
    ).toBe('A5 · 横向 · 默认 2 份 · 上限 5 次');
    expect(formatDocFileSize(1536)).toBe('1.5 KB');
    expect(formatDocFileSize('2603')).toBe('2.5 KB');
    expect(formatDocFileSize('')).toBe('--');
    expect(validateTemplateUploadFile({ name: 'a.docx', size: 100 })).toBe('');
    expect(validateTemplateUploadFile({ name: 'a.txt', size: 100 })).toContain('.docx');
    expect(validateSealUploadFile({ name: 'seal.svg', size: 100 })).toContain('SVG');
    expect(validateSealUploadFile({ name: 'seal.png', size: 100 })).toBe('');
    expect(validatePdfUploadFile({ name: 'doc.pdf', size: 100 })).toBe('');
    expect(validateBatchDataFile({ name: 'rows.csv', size: 100 })).toBe('');
    expect(resolvePreviewFileType('a.pdf', 'application/pdf')).toBe('pdf');
    expect(parsePageNumbersInput('1, 3-5, 3, 99', 10)).toEqual([1, 3, 4, 5]);

    const dims = computePdfPagePtDimensions(1240, 1754, 150);
    expect(dims.widthPt).toBeCloseTo(595.2, 1);
    expect(dims.heightPt).toBeCloseTo(841.92, 1);

    const pt = convertCanvasPointToPdfCoord({
      offsetX: 500,
      offsetY: 400,
      displayWidth: 1000,
      displayHeight: 800,
      pageWidthPt: 600,
      pageHeightPt: 800,
      stampWidthPt: 100,
      stampHeightPt: 100,
    });
    expect(pt).toEqual({ x: 250, y: 350 });

    const area = convertCanvasRectToPdfRedactArea({
      pageNo: 2,
      left: 100,
      top: 100,
      width: 200,
      height: 100,
      displayWidth: 1000,
      displayHeight: 800,
      pageWidthPt: 500,
      pageHeightPt: 400,
    });
    expect(area).toEqual({ pageNo: 2, x: 50, y: 300, width: 100, height: 50 });
  });

  it('normalizes stringified Long fields in capabilities and returns Blob directly for page images', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get');
    getSpy.mockResolvedValueOnce({
      ...DEFAULT_DOC_CAPABILITIES,
      maxPdfInputBytes: '20971520' as unknown as number,
      maxTemplateBytes: '5242880' as unknown as number,
    });
    const caps = await getDocCapabilities();
    expect(typeof caps.maxPdfInputBytes).toBe('number');
    expect(caps.maxPdfInputBytes).toBe(20971520);
    expect(caps.maxTemplateBytes).toBe(5242880);

    const pngBlob = new Blob(['png'], { type: 'image/png' });
    getSpy.mockResolvedValueOnce(pngBlob);
    const result = await fetchRecordPageImageBlob('9001', 1);
    expect(result).toBe(pngBlob);
  });

  it('renders 4-tab console lazily, exposes symmetric data-testid markers & gates decrypt/gotenberg controls', async () => {
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/document/capabilities') {
        return createCapabilities({ pdfConvertAvailable: false, asyncBatchAvailable: false });
      }
      if (url === '/admin/ext/document/templates/page') {
        return createPageResult([createTemplateItem()], 1);
      }
      if (url === '/admin/ext/document/seals/page') {
        return createPageResult([createSealItem()], 1);
      }
      if (url === '/admin/ext/document/seals/available') {
        return [createSealOption()];
      }
      if (url === '/admin/ext/document/records/page') {
        return createPageResult([createRecordItem()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtDocumentRouter();
    await router.push('/ext/document');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtDocumentView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(wrapper.find('[data-testid="ext-document-page"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-document-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-document-gotenberg-badge"]').text()).toContain(
      '未连接 Gotenberg',
    );
    expect(wrapper.find('[data-testid="doc-tpl-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-tpl-add-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-tpl-clone-btn-90071992547410001"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-tpl-overwrite-btn-90071992547410001"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="doc-tpl-render-btn-90071992547410001"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="doc-tpl-batch-btn-90071992547410001"]').exists()).toBe(true);

    // 切换至印章页签：常驻非法定电签警示横幅
    await wrapper.find('[data-testid="ext-document-tab-seals"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="doc-seal-disclaimer"]').text()).toContain(
      '不具备《电子签名法》',
    );
    expect(wrapper.find('[data-testid="doc-seal-scope-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-seal-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-seal-add-btn"]').exists()).toBe(true);

    // 切换至 PDF 治理工作台
    await wrapper.find('[data-testid="ext-document-tab-govern"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="doc-govern-workbench"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-govern-source-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-govern-upload-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-govern-page-canvas"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-govern-execute-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="doc-govern-open-decrypt-btn"]').exists()).toBe(true);

    // 切换至台账页签（校验打印次数与末次打印时间展示）
    await wrapper.find('[data-testid="ext-document-tab-records"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="doc-record-table"]').exists()).toBe(true);
    expect(
      wrapper.find('[data-testid="doc-record-print-count-90071992547410201"]').text(),
    ).toContain('3 次');
    expect(
      wrapper.find('[data-testid="doc-record-last-printed-at-90071992547410201"]').text(),
    ).toContain('2026-12-30 09:30:00');
    expect(wrapper.find('[data-testid="doc-record-preview-btn-90071992547410201"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="doc-record-download-btn-90071992547410201"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="doc-record-regovern-btn-90071992547410201"]').exists()).toBe(
      true,
    );
    wrapper.unmount();

    // 仅 govern:execute（无 govern:decrypt）时隐藏高危去密入口
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['doc_operator'],
        permissions: [DOC_PERMS.GOVERN_EXECUTE],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const limitedWrapper = trackWrapper(
      mount(ExtDocumentView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(limitedWrapper.find('[data-testid="doc-govern-open-decrypt-btn"]').exists()).toBe(false);
  });

  it('disables password inputs in async batch mode and enforces decrypt confirmation', async () => {
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/document/templates/90071992547410001') {
        return createTemplateDetail({ templateType: 'PDF_FORM' });
      }
      if (url === '/admin/ext/document/seals/available') {
        return [createSealOption()];
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const batchWrapper = trackWrapper(
      mount(DocTemplateBatchDialog, {
        props: {
          modelValue: true,
          templateItem: createTemplateItem({ templateType: 'PDF_FORM' }),
          capabilities: createCapabilities({
            pdfConvertAvailable: true,
            asyncBatchAvailable: true,
          }),
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(batchWrapper.find('[data-testid="doc-batch-dialog"]').exists()).toBe(true);
    const asyncSwitch = batchWrapper.find('[data-testid="doc-batch-async-switch"]');
    expect(asyncSwitch.exists()).toBe(true);
    const batchVm = batchWrapper.vm as unknown as {
      asyncEnabled: boolean;
      ownerPassword: string;
    };
    batchVm.ownerPassword = 'secret';
    batchVm.asyncEnabled = true;
    await nextTick();
    expect(batchVm.ownerPassword).toBe('');
    expect(batchWrapper.find('[data-testid="doc-batch-dialog"]').text()).toContain(
      '异步模式已强制禁用口令输入',
    );

    const decryptWrapper = trackWrapper(
      mount(DocGovernDecryptDialog, {
        props: {
          modelValue: true,
          sourceRecordId: '90071992547410201',
          sourceLabel: 'locked.pdf',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(decryptWrapper.find('[data-testid="doc-govern-decrypt-dialog"]').exists()).toBe(true);
    expect(decryptWrapper.find('[data-testid="doc-govern-decrypt-dialog"]').text()).toContain(
      '不可篡改台账',
    );
  });

  it('keeps printPreset collapsed by default in DocTemplateFormDrawer, aligns create/edit contracts, and shows print stats in DocRecordDetailDrawer', async () => {
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    // 1. 新建模式：默认折叠，展开启用并提交 printPresetJson
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue(
      createTemplateDetail({
        printPreset: {
          paperSize: 'THERMAL_80MM',
          orientation: 'LANDSCAPE',
          marginTopMm: 4,
          marginRightMm: 4,
          marginBottomMm: 4,
          marginLeftMm: 4,
          defaultCopies: 2,
          maxPrintCount: 6,
        },
      }),
    );

    const createWrapper = trackWrapper(
      mount(DocTemplateFormDrawer, {
        props: {
          modelValue: true,
          mode: 'create',
          capabilities: createCapabilities(),
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    const createPresetSection = createWrapper.find('[data-testid="doc-tpl-print-preset-section"]');
    expect(createPresetSection.exists()).toBe(true);
    expect(createPresetSection.attributes('open')).toBeUndefined();

    await createWrapper.find('[data-testid="doc-tpl-print-preset-toggle"]').trigger('click');
    await nextTick();
    expect(createPresetSection.attributes('open')).toBeDefined();

    const createVm = createWrapper.vm as unknown as {
      form: {
        templateCode: string;
        templateName: string;
        printPresetEnabled: boolean;
        printPreset: {
          paperSize: 'A4' | 'A5' | 'LETTER' | 'THERMAL_80MM';
          orientation: 'PORTRAIT' | 'LANDSCAPE';
          marginTopMm: number;
          marginRightMm: number;
          marginBottomMm: number;
          marginLeftMm: number;
          defaultCopies: number;
          maxPrintCount: number | null;
        };
      };
      selectedFile: File | null;
      handleSubmit: () => Promise<void>;
    };
    createVm.form.templateCode = 'receipt_80mm';
    createVm.form.templateName = '热敏收据模板';
    createVm.selectedFile = new File(['docx-bytes'], 'receipt.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    createVm.form.printPresetEnabled = true;
    createVm.form.printPreset = {
      paperSize: 'THERMAL_80MM',
      orientation: 'LANDSCAPE',
      marginTopMm: 4,
      marginRightMm: 4,
      marginBottomMm: 4,
      marginLeftMm: 4,
      defaultCopies: 2,
      maxPrintCount: 6,
    };
    await createVm.handleSubmit();
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/document/templates',
      expect.any(FormData),
      expect.any(Object),
    );
    const submittedFormData = postSpy.mock.calls[0]?.[1] as FormData;
    expect(JSON.parse(String(submittedFormData.get('printPresetJson')))).toEqual({
      paperSize: 'THERMAL_80MM',
      orientation: 'LANDSCAPE',
      marginTopMm: 4,
      marginRightMm: 4,
      marginBottomMm: 4,
      marginLeftMm: 4,
      defaultCopies: 2,
      maxPrintCount: 6,
    });
    createWrapper.unmount();

    // 2. 编辑模式：回显 printPreset 但默认折叠，提交强类型 printPreset
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/document/templates/90071992547410001') {
        return createTemplateDetail({
          printPreset: {
            paperSize: 'A5',
            orientation: 'LANDSCAPE',
            marginTopMm: 12,
            marginRightMm: 12,
            marginBottomMm: 12,
            marginLeftMm: 12,
            defaultCopies: 2,
            maxPrintCount: 10,
          },
        });
      }
      if (url === '/admin/ext/document/records/90071992547410201') {
        return {
          ...createRecordItem({
            printCount: 4,
            lastPrintedAt: '2026-12-30 10:15:00',
            lastPrintedBy: 'alice',
            printPreset: {
              paperSize: 'A4',
              orientation: 'PORTRAIT',
              marginTopMm: 10,
              marginRightMm: 10,
              marginBottomMm: 10,
              marginLeftMm: 10,
              defaultCopies: 1,
              maxPrintCount: 5,
            },
          }),
          paramsSnapshotJson: '{}',
        } satisfies DocRecordDetailVO;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue(
      createTemplateDetail({
        printPreset: {
          paperSize: 'LETTER',
          orientation: 'PORTRAIT',
          marginTopMm: 15,
          marginRightMm: 15,
          marginBottomMm: 15,
          marginLeftMm: 15,
          defaultCopies: 3,
          maxPrintCount: null,
        },
      }),
    );

    const editWrapper = trackWrapper(
      mount(DocTemplateFormDrawer, {
        props: {
          modelValue: true,
          mode: 'edit',
          templateId: '90071992547410001',
          capabilities: createCapabilities(),
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    const editPresetSection = editWrapper.find('[data-testid="doc-tpl-print-preset-section"]');
    expect(editPresetSection.attributes('open')).toBeUndefined();
    expect(editWrapper.find('[data-testid="doc-tpl-print-preset-badge"]').text()).toContain(
      'A5 · 横向 · 默认 2 份 · 上限 10 次',
    );

    const editVm = editWrapper.vm as unknown as {
      form: {
        printPresetEnabled: boolean;
        printPreset: {
          paperSize: 'A4' | 'A5' | 'LETTER' | 'THERMAL_80MM';
          orientation: 'PORTRAIT' | 'LANDSCAPE';
          marginTopMm: number;
          marginRightMm: number;
          marginBottomMm: number;
          marginLeftMm: number;
          defaultCopies: number;
          maxPrintCount: number | null;
        };
      };
      handleSubmit: () => Promise<void>;
    };
    editVm.form.printPreset = {
      paperSize: 'LETTER',
      orientation: 'PORTRAIT',
      marginTopMm: 15,
      marginRightMm: 15,
      marginBottomMm: 15,
      marginLeftMm: 15,
      defaultCopies: 3,
      maxPrintCount: null,
    };
    await editVm.handleSubmit();
    await flushPromises();

    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/document/templates/90071992547410001',
      expect.objectContaining({
        printPreset: {
          paperSize: 'LETTER',
          orientation: 'PORTRAIT',
          marginTopMm: 15,
          marginRightMm: 15,
          marginBottomMm: 15,
          marginLeftMm: 15,
          defaultCopies: 3,
          maxPrintCount: null,
        },
      }),
    );
    editWrapper.unmount();

    // 3. 记录详情抽屉展示打印次数、上限与末次打印时间
    const detailWrapper = trackWrapper(
      mount(DocRecordDetailDrawer, {
        props: {
          modelValue: true,
          recordId: '90071992547410201',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(detailWrapper.find('[data-testid="doc-record-detail-print-count"]').text()).toContain(
      '4 次',
    );
    expect(detailWrapper.find('[data-testid="doc-record-detail-print-count"]').text()).toContain(
      '上限 5 次',
    );
    expect(
      detailWrapper.find('[data-testid="doc-record-detail-last-printed-at"]').text(),
    ).toContain('2026-12-30 10:15:00（alice）');
  });
});
