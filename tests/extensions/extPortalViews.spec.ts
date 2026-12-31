import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extPortalDescriptor from '@/modules/ext-portal';
import type {
  PortalBlockAdminVO,
  PortalCategoryVO,
  PortalDocTreeNodeVO,
  PortalDomainVO,
  PortalDownloadAdminVO,
  PortalEntryAdminVO,
  PortalLeadDetailVO,
  PortalLeadPageItemVO,
  PortalNavVO,
  PortalPreviewTokenVO,
  PortalRecipientOptionVO,
  PortalSiteAdminVO,
} from '@/modules/ext-portal/api/portal';
import PortalDownloadUploader from '@/modules/ext-portal/components/PortalDownloadUploader.vue';
import PortalMarkdownEditor from '@/modules/ext-portal/components/PortalMarkdownEditor.vue';
import {
  PORTAL_DOWNLOAD_MAX_BYTES,
  PORTAL_IMAGE_MAX_BYTES,
  PORTAL_PERMS,
  validatePortalBlockPayload,
  validatePortalDownloadFile,
  validatePortalImageFile,
  validateSafePortalUrl,
} from '@/modules/ext-portal/portalHelper';
import ExtPortalBlocksView from '@/modules/ext-portal/views/blocks/index.vue';
import ExtPortalDocsView from '@/modules/ext-portal/views/docs/index.vue';
import ExtPortalDownloadsView from '@/modules/ext-portal/views/downloads/index.vue';
import ExtPortalEntriesView from '@/modules/ext-portal/views/entries/index.vue';
import ExtPortalLeadsView from '@/modules/ext-portal/views/leads/index.vue';
import ExtPortalSiteView from '@/modules/ext-portal/views/site/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-portal 自研管理端 70000 门户管理 6 视图（站点配置、首页编排、内容管理、帮助文档、资料下载、留资线索）、
 * 纯 Markdown 编辑器 .svg 拦截、50MB 原始流直传与架构边界离线单元测试（#462）。
 *
 * @author Ateng
 * @since 2026-12-31
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-portal');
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

function createExtPortalRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/ext/portal/site', name: 'ExtPortalSite', component: ExtPortalSiteView },
      { path: '/ext/portal/blocks', name: 'ExtPortalBlocks', component: ExtPortalBlocksView },
      { path: '/ext/portal/entries', name: 'ExtPortalEntries', component: ExtPortalEntriesView },
      { path: '/ext/portal/docs', name: 'ExtPortalDocs', component: ExtPortalDocsView },
      { path: '/ext/portal/downloads', name: 'ExtPortalDownloads', component: ExtPortalDownloadsView },
      { path: '/ext/portal/leads', name: 'ExtPortalLeads', component: ExtPortalLeadsView },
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
    enabledExtensions: ['portal'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-31 10:00:00',
    ...overrides,
  };
}

function createSampleSite(): PortalSiteAdminVO {
  return {
    id: '700001',
    tenantId: '0',
    siteCode: '000000',
    primaryDomain: 'www.example.com',
    status: 1,
    defaultLocale: 'zh-CN',
    enabledLocales: ['zh-CN', 'en-US'],
    themePrimaryColor: '#1D4ED8',
    defaultColorMode: 'system',
    logoKey: 'public/0/portal/site/logo.png',
    logoUrl: 'https://cdn.example.com/logo.png',
    darkLogoKey: null,
    darkLogoUrl: null,
    faviconKey: null,
    faviconUrl: null,
    icpNumber: '京ICP备2026000001号',
    icpUrl: 'https://beian.miit.gov.cn/',
    policeNumber: null,
    policeUrl: null,
    contactEmail: 'contact@example.com',
    contactPhone: '400-800-8888',
    socialLinks: [],
    leadNotifyUserIds: ['90071992547400011'],
    leadMessageTemplateCode: null,
    leadMessageReceivers: [],
    siteVersion: 3,
    translations: [
      {
        localeCode: 'zh-CN',
        siteName: 'Ateng Solid 企业官网',
        siteTagline: '企业级全端底座',
        slogan: '稳定内核，全端演进',
        seoTitleSuffix: 'Ateng Solid',
        seoDescription: '企业级可插拔全端框架',
        seoKeywords: 'solid,portal',
        contactAddress: '北京市海淀区',
        copyrightText: 'Copyright 2026 Ateng Solid',
        footerSummary: '企业官网底座',
      },
    ],
    updateTime: '2026-12-31 10:00:00',
  };
}

function createSampleDomains(): PortalDomainVO[] {
  return [
    {
      id: '90071992547470101',
      siteId: '700001',
      domain: 'www.example.com',
      primary: true,
      status: 1,
      remark: '主官网',
    },
    {
      id: '90071992547470102',
      siteId: '700001',
      domain: 'portal.example.com',
      primary: false,
      status: 1,
      remark: '备用域名',
    },
  ];
}

function createSampleBlocks(): PortalBlockAdminVO[] {
  return [
    {
      id: '90071992547470201',
      siteId: '700001',
      pageKey: 'HOME',
      blockType: 'hero',
      blockCode: 'home-hero',
      status: 'PUBLISHED',
      enabled: 1,
      sort: 10,
      config: {},
      translations: [
        {
          localeCode: 'zh-CN',
          title: '全端稳定内核',
          subtitle: '面向长期演进的企业级架构',
          content: { primaryCta: { label: '预约演示', href: '/contact' } },
        },
      ],
      updateTime: '2026-12-31 10:00:00',
    },
    {
      id: '90071992547470202',
      siteId: '700001',
      pageKey: 'HOME',
      blockType: 'cta_banner',
      blockCode: 'home-cta',
      status: 'DRAFT',
      enabled: 1,
      sort: 20,
      config: {},
      translations: [
        {
          localeCode: 'zh-CN',
          title: '立即开启企业数字化',
          subtitle: '预约架构师 1 对 1 演示',
          content: { primaryCta: { label: '联系我们', href: '/contact' } },
        },
      ],
      updateTime: '2026-12-31 10:05:00',
    },
  ];
}

function createSampleEntry(): PortalEntryAdminVO {
  return {
    id: '90071992547470301',
    entryType: 'PRODUCT',
    categoryId: '90071992547470311',
    categoryName: '企业底座',
    slug: 'solid-platform',
    coverKey: null,
    coverUrl: null,
    status: 'PUBLISHED',
    publishTime: '2026-12-31 09:00:00',
    isPinned: 1,
    isFeatured: 1,
    sort: 10,
    viewCount: 128,
    defaultTitle: 'Ateng Solid 全端底座',
    availableLocales: ['zh-CN', 'en-US'],
    extra: {},
    translations: [
      {
        localeCode: 'zh-CN',
        title: 'Ateng Solid 全端底座',
        summary: '同源双装配架构',
        contentMd: '# 核心能力\n\n支持单开关插拔扩展。',
        extraI18n: {},
      },
    ],
    updateTime: '2026-12-31 10:00:00',
  };
}

function createSampleDocTree(): PortalDocTreeNodeVO[] {
  return [
    {
      categoryId: '90071992547470401',
      parentId: '0',
      code: 'quick-start',
      name: '快速开始',
      nameI18n: { 'zh-CN': '快速开始', 'en-US': 'Quick Start' },
      sort: 10,
      status: 1,
      children: [],
      docs: [
        {
          id: '90071992547470411',
          categoryId: '90071992547470401',
          slug: 'install-guide',
          title: '环境安装指南',
          status: 'PUBLISHED',
          sort: 10,
          availableLocales: ['zh-CN'],
        },
      ],
    },
  ];
}

function createSampleDownload(): PortalDownloadAdminVO {
  return {
    id: '90071992547470501',
    categoryId: '90071992547470511',
    categoryName: '白皮书',
    defaultTitle: '2026 架构演进白皮书',
    titleI18n: { 'zh-CN': '2026 架构演进白皮书' },
    summaryI18n: { 'zh-CN': '深度解析同源双装配设计' },
    coverKey: null,
    coverUrl: null,
    fileKey: 'public/0/portal/downloads/whitepaper.pdf',
    fileName: 'whitepaper.pdf',
    fileExt: 'pdf',
    fileSize: 2 * 1024 * 1024,
    versionLabel: 'v1.3',
    status: 1,
    sort: 10,
    downloadCount: 42,
    createTime: '2026-12-31 09:00:00',
    updateTime: '2026-12-31 10:00:00',
  };
}

function createSampleLeadRow(): PortalLeadPageItemVO {
  return {
    id: '90071992547470601',
    leadType: 'DEMO',
    productEntryId: null,
    productSlug: 'solid-platform',
    contactName: '林经理',
    companyName: '星辰科技',
    phone: '138****8888',
    email: 'l***@example.com',
    sourcePage: '/contact',
    sourceLocale: 'zh-CN',
    status: 'NEW',
    assigneeUserId: '90071992547400011',
    assigneeName: '王销售',
    lastFollowTime: null,
    createTime: '2026-12-31 10:30:00',
  };
}

function createSampleLeadDetail(): PortalLeadDetailVO {
  return {
    ...createSampleLeadRow(),
    phone: '13800138888',
    email: 'lin@example.com',
    requirement: '希望了解私有化部署与多租户套餐方案',
    utmSource: 'baidu',
    utmMedium: 'cpc',
    utmCampaign: 'brand2026',
    clientIp: '198.51.100.12',
    updateTime: '2026-12-31 10:30:00',
    logs: [
      {
        id: '90071992547470691',
        actionType: 'CREATE',
        fromStatus: null,
        toStatus: 'NEW',
        operatorUserId: null,
        operatorName: '访客提交',
        content: '通过官网联系页提交预约演示请求',
        createTime: '2026-12-31 10:30:00',
      },
    ],
  };
}

const SAMPLE_RECIPIENTS: PortalRecipientOptionVO[] = [
  { userId: '90071992547400011', username: 'sales_wang', nickname: '王销售', deptName: '商业化部' },
];

const SAMPLE_NAVS: PortalNavVO[] = [
  {
    id: '90071992547470151',
    parentId: '0',
    position: 'HEADER',
    title: '产品方案',
    titleI18n: { 'zh-CN': '产品方案', 'en-US': 'Products' },
    linkType: 'INTERNAL',
    linkUrl: '/products',
    openNewTab: false,
    sort: 10,
    visible: true,
    children: [],
  },
];

const SAMPLE_CATEGORIES: PortalCategoryVO[] = [
  {
    id: '90071992547470311',
    entryType: 'PRODUCT',
    parentId: '0',
    code: 'core-platform',
    name: '企业底座',
    nameI18n: { 'zh-CN': '企业底座' },
    descI18n: {},
    sort: 10,
    status: 1,
    children: [],
  },
];

describe('ext-portal 70000 6 views, markdown/svg/50MB stream upload & architecture invariants (#462)', () => {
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

  it('registers portal descriptor, resolves all 6 dynamic views, enforces zero residual tokens & validates helpers', async () => {
    expect(extPortalDescriptor.id).toBe('portal');

    const expectedViews: Array<[string, string]> = [
      ['ext/portal/site/index', 'ExtPortalSite'],
      ['ext/portal/blocks/index', 'ExtPortalBlocks'],
      ['ext/portal/entries/index', 'ExtPortalEntries'],
      ['ext/portal/docs/index', 'ExtPortalDocs'],
      ['ext/portal/downloads/index', 'ExtPortalDownloads'],
      ['ext/portal/leads/index', 'ExtPortalLeads'],
    ];

    for (const [viewPath, expectedName] of expectedViews) {
      const loader = resolveDynamicViewComponent(viewPath);
      const mod = (await loader()) as { default?: { name?: string } };
      expect(mod.default?.name).toBe(expectedName);
    }

    const files = collectModuleFiles(MODULE_ROOT);
    expect(files.length).toBeGreaterThanOrEqual(16);
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
    }

    // 图片前置校验：拦截 .svg 与超 5MB 文件
    const svgFile = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });
    expect(validatePortalImageFile(svgFile)).toContain('SVG');
    const oversizedPng = new File([new Uint8Array(16)], 'big.png', { type: 'image/png' });
    Object.defineProperty(oversizedPng, 'size', { value: PORTAL_IMAGE_MAX_BYTES + 1 });
    expect(validatePortalImageFile(oversizedPng)).toContain('5MB');
    const validPng = new File([new Uint8Array(32)], 'banner.png', { type: 'image/png' });
    expect(validatePortalImageFile(validPng)).toBeNull();

    // 50MB 公开资料前置校验
    const badExe = new File([new Uint8Array(16)], 'virus.exe', { type: 'application/octet-stream' });
    expect(validatePortalDownloadFile(badExe)).toContain('pdf');
    const oversizedPdf = new File([new Uint8Array(16)], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(oversizedPdf, 'size', { value: PORTAL_DOWNLOAD_MAX_BYTES + 1 });
    expect(validatePortalDownloadFile(oversizedPdf)).toContain('50MB');
    const validPdf = new File([new Uint8Array(64)], 'guide.pdf', { type: 'application/pdf' });
    expect(validatePortalDownloadFile(validPdf)).toBeNull();

    // URL 白名单与区块 Schema 强校验
    expect(validateSafePortalUrl('javascript:alert(1)')).toContain('不安全协议');
    expect(validateSafePortalUrl('/products')).toBeNull();
    expect(
      validatePortalBlockPayload('cta_banner', {}, [
        { localeCode: 'zh-CN', title: 'CTA', subtitle: '', content: {} },
      ]),
    ).toContain('主转化按钮');
    expect(
      validatePortalBlockPayload('stats', {}, [
        {
          localeCode: 'zh-CN',
          title: '核心数据',
          subtitle: '',
          content: { items: [{ label: '客户数', value: '500+' }] },
        },
      ]),
    ).toBeNull();
  });

  it('blocks .svg upload inside PortalMarkdownEditor and streams valid PDF via application/octet-stream in PortalDownloadUploader', async () => {
    const warnSpy = vi.spyOn(ElMessage, 'warning').mockImplementation(() => ({
      close: () => undefined,
    }));
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      objectKey: 'public/0/portal/entry/img.png',
      previewUrl: 'https://cdn.example.com/img.png',
      fileSize: 64,
      mimeType: 'image/png',
    });
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue({
      objectKey: 'public/0/portal/downloads/spec.pdf',
      fileName: 'spec.pdf',
      fileExt: 'pdf',
      fileSize: 128,
      previewUrl: 'https://cdn.example.com/spec.pdf',
    });

    const mdWrapper = trackWrapper(
      mount(PortalMarkdownEditor, {
        props: { modelValue: '# Hello' },
        global: {
          plugins: [pinia, ElementPlus],
          stubs: { AtengEditor: { template: '<div data-testid="stub-ateng-editor" />' } },
        },
      }),
    );

    const vm = mdWrapper.vm as unknown as {
      handleEditorImageUpload: (file: File) => Promise<{ url: string; alt?: string }>;
    };
    const svgFile = new File(['<svg />'], 'bad.svg', { type: 'image/svg+xml' });
    await expect(vm.handleEditorImageUpload(svgFile)).rejects.toThrow(/SVG/);
    expect(postSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();

    const okPng = new File([new Uint8Array(64)], 'ok.png', { type: 'image/png' });
    const uploaded = await vm.handleEditorImageUpload(okPng);
    expect(uploaded.url).toBe('https://cdn.example.com/img.png');
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/media/upload',
      expect.any(FormData),
      expect.objectContaining({ params: { folder: 'entry' } }),
    );

    // 校验 50MB 公开资料原始流直传
    const dlWrapper = trackWrapper(
      mount(PortalDownloadUploader, {
        props: { modelValue: '' },
        global: { plugins: [pinia, ElementPlus] },
      }),
    );
    const uploadComp = dlWrapper.findComponent({ name: 'ElUpload' });
    const httpReq = uploadComp.props('httpRequest') as (opts: { file: File }) => Promise<void>;

    const okPdf = new File([new Uint8Array(128)], 'spec.pdf', { type: 'application/pdf' });
    await httpReq({ file: okPdf });
    await flushPromises();

    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/downloads/upload',
      okPdf,
      expect.objectContaining({
        params: { fileName: 'spec.pdf' },
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
    );
    expect(dlWrapper.emitted('uploaded')?.[0]?.[0]).toMatchObject({
      objectKey: 'public/0/portal/downloads/spec.pdf',
      fileExt: 'pdf',
    });
  });

  it('renders site view with lazy init, primary domain delete guard, and permission gating', async () => {
    const authStore = useAuthStore();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await authStore.fetchUserInfo();
    const router = createExtPortalRouter();

    vi.spyOn(adminHttpClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/admin/ext/portal/site') return createSampleSite();
      if (url === '/admin/ext/portal/domains') return createSampleDomains();
      if (url === '/admin/ext/portal/navs') return SAMPLE_NAVS;
      if (url === '/admin/ext/portal/recipients') return SAMPLE_RECIPIENTS;
      return [];
    });
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue(createSampleSite());

    const wrapper = trackWrapper(
      mount(ExtPortalSiteView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="ext-portal-site-page"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('www.example.com');

    // 存在多个域名时主域名的解绑按钮必须处于禁用态
    const primaryDelBtn = wrapper.find('[data-testid="portal-domain-delete-90071992547470101"]');
    expect(primaryDelBtn.exists()).toBe(true);
    expect(primaryDelBtn.attributes('disabled')).toBeDefined();

    // 点击保存站点配置应调用 PUT /admin/ext/portal/site
    await wrapper.find('[data-testid="portal-site-save-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith('/admin/ext/portal/site', expect.objectContaining({ status: 1 }));
  });

  it('renders blocks view with reorder and 10m ptk_ preview token generation', async () => {
    const authStore = useAuthStore();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await authStore.fetchUserInfo();
    const router = createExtPortalRouter();

    vi.spyOn(adminHttpClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/admin/ext/portal/site') return createSampleSite();
      if (url === '/admin/ext/portal/blocks') return createSampleBlocks();
      return [];
    });
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue(undefined);
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      previewToken: 'ptk_home_test_123',
      targetType: 'HOME',
      targetId: null,
      expireAt: '2026-12-31 11:00:00',
      suggestedPath: '/?previewToken=ptk_home_test_123',
    } satisfies PortalPreviewTokenVO);

    const wrapper = trackWrapper(
      mount(ExtPortalBlocksView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="portal-block-card-90071992547470201"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="portal-block-card-90071992547470202"]').exists()).toBe(true);

    // 点击第二项上移触发 reorderPortalBlocks
    await wrapper.find('[data-testid="portal-block-up-90071992547470202"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/blocks/reorder',
      expect.objectContaining({
        items: [
          { id: '90071992547470202', sort: 10 },
          { id: '90071992547470201', sort: 20 },
        ],
      }),
    );

    // 点击一键草稿预览签发 HOME 预览令牌
    await wrapper.find('[data-testid="portal-home-preview-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/preview-token',
      expect.objectContaining({ targetType: 'HOME' }),
    );
    expect(wrapper.text()).toContain('ptk_home_test_123');
  });

  it('renders entries, docs, downloads and leads views with strict permission isolation, plaintext detail & excel export', async () => {
    const authStore = useAuthStore();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['tenant_admin'],
        permissions: [
          PORTAL_PERMS.SITE_VIEW,
          PORTAL_PERMS.ENTRY_LIST,
          PORTAL_PERMS.DOC_LIST,
          PORTAL_PERMS.DOC_UPDATE,
          PORTAL_PERMS.DOWNLOAD_LIST,
          PORTAL_PERMS.DOWNLOAD_CREATE,
          PORTAL_PERMS.LEAD_LIST,
          PORTAL_PERMS.LEAD_DETAIL,
          PORTAL_PERMS.LEAD_FOLLOW,
          PORTAL_PERMS.LEAD_EXPORT,
        ],
      }),
    );
    await authStore.fetchUserInfo();
    const router = createExtPortalRouter();

    vi.spyOn(adminHttpClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/admin/ext/portal/site') return createSampleSite();
      if (url === '/admin/ext/portal/categories') return SAMPLE_CATEGORIES;
      if (url === '/admin/ext/portal/entries/page') return createPageResult([createSampleEntry()], 1);
      if (url === '/admin/ext/portal/docs/tree') return createSampleDocTree();
      if (url === '/admin/ext/portal/docs/90071992547470411') {
        return { ...createSampleEntry(), id: '90071992547470411', entryType: 'DOC', slug: 'install-guide' };
      }
      if (url === '/admin/ext/portal/downloads/page') return createPageResult([createSampleDownload()], 1);
      if (url === '/admin/ext/portal/leads/page') return createPageResult([createSampleLeadRow()], 1);
      if (url === '/admin/ext/portal/leads/90071992547470601') return createSampleLeadDetail();
      if (url === '/admin/ext/portal/recipients') return SAMPLE_RECIPIENTS;
      return [];
    });
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      ...createSampleLeadDetail(),
      status: 'FOLLOWING',
    });
    const downloadSpy = vi.spyOn(adminHttpClient, 'download').mockResolvedValue(true);

    // 1. 内容管理视图：无 ENTRY_CREATE 权限时隐藏新增按钮
    const entriesWrapper = trackWrapper(
      mount(ExtPortalEntriesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub, AtengEditor: { template: '<div />' } },
        },
      }),
    );
    await flushPromises();
    expect(entriesWrapper.find('[data-testid="ext-portal-entries-page"]').exists()).toBe(true);
    expect(entriesWrapper.find('[data-testid="portal-entry-create-btn"]').exists()).toBe(false);

    // 2. 帮助文档视图：独立 DOC_LIST 权限渲染目录树
    const docsWrapper = trackWrapper(
      mount(ExtPortalDocsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub, AtengEditor: { template: '<div />' } },
        },
      }),
    );
    await flushPromises();
    expect(docsWrapper.find('[data-testid="portal-doc-tree"]').exists()).toBe(true);
    expect(docsWrapper.text()).toContain('快速开始');
    expect(docsWrapper.text()).toContain('环境安装指南');

    // 3. 资料下载视图：渲染台账且有 DOWNLOAD_CREATE 时展示新增按钮
    const dlWrapper = trackWrapper(
      mount(ExtPortalDownloadsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(dlWrapper.find('[data-testid="portal-download-create-btn"]').exists()).toBe(true);
    expect(dlWrapper.text()).toContain('whitepaper.pdf');

    // 4. 留资线索视图：脱敏列表 + 导出 Excel + 打开详情抽屉展示明文并提交跟进
    const leadsWrapper = trackWrapper(
      mount(ExtPortalLeadsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(leadsWrapper.text()).toContain('138****8888');

    await leadsWrapper.find('[data-testid="portal-leads-export-btn"]').trigger('click');
    await flushPromises();
    expect(downloadSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/leads/export',
      '门户留资线索.xlsx',
      expect.any(Object),
    );

    await leadsWrapper.find('[data-testid="portal-lead-detail-90071992547470601"]').trigger('click');
    await flushPromises();
    expect(leadsWrapper.find('[data-testid="portal-lead-detail-phone"]').text()).toBe('13800138888');
    expect(leadsWrapper.find('[data-testid="portal-lead-detail-email"]').text()).toBe('lin@example.com');

    const noteInput = leadsWrapper.find('[data-testid="portal-lead-follow-note"] textarea');
    await noteInput.setValue('已电话确认私有化 POC 时间');
    await leadsWrapper.find('[data-testid="portal-lead-follow-submit"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/portal/leads/90071992547470601/follow',
      expect.objectContaining({ content: '已电话确认私有化 POC 时间' }),
    );
  });
});
