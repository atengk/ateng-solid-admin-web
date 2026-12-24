import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent } from 'vue';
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
import extMallDescriptor from '@/modules/ext-mall';
import type {
  MallAfterSaleAdminDetailVO,
  MallAfterSaleAdminPageItemVO,
  MallBannerVO,
  MallCategoryTreeVO,
  MallOrderAdminDetailVO,
  MallOrderAdminPageItemVO,
  MallProductDetailVO,
  MallProductPageItemVO,
} from '@/modules/ext-mall/api/mall';
import MallAfterSaleDetailDrawer from '@/modules/ext-mall/components/MallAfterSaleDetailDrawer.vue';
import MallBannerFormDrawer from '@/modules/ext-mall/components/MallBannerFormDrawer.vue';
import MallOrderDetailDrawer from '@/modules/ext-mall/components/MallOrderDetailDrawer.vue';
import MallOrderShipDialog from '@/modules/ext-mall/components/MallOrderShipDialog.vue';
import MallProductFormDrawer from '@/modules/ext-mall/components/MallProductFormDrawer.vue';
import MallSkuStockDialog from '@/modules/ext-mall/components/MallSkuStockDialog.vue';
import {
  CATEGORY_DELETE_BLOCKED_ALERT,
  MALL_ERROR_CODES,
  MALL_EXACT_PHONE_HINT,
  MALL_EXACT_PHONE_PLACEHOLDER,
  MALL_PERMS,
  PRODUCT_DELETE_BLOCKED_ALERT,
  PRODUCT_ON_SALE_INVALID_ALERT,
  containsForbiddenHtml,
  formatMallAmount,
  formatMallPriceRange,
  formatMallReceiverPhoneDisplay,
  generateCartesianSkus,
  isCategoryDeleteBlockedError,
  isProductDeleteBlockedError,
  isProductOnSaleInvalidError,
  moveArrayItem,
  validateMallImageFile,
} from '@/modules/ext-mall/mallHelper';
import ExtMallAfterSalesView from '@/modules/ext-mall/views/after-sales/index.vue';
import ExtMallBannersView from '@/modules/ext-mall/views/banners/index.vue';
import ExtMallCategoriesView from '@/modules/ext-mall/views/categories/index.vue';
import ExtMallOrdersView from '@/modules/ext-mall/views/orders/index.vue';
import ExtMallProductsView from '@/modules/ext-mall/views/products/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-mall 自研管理端 67000 商城管理 5 页面、聚合抽屉与架构守卫组件交互测试（#332）。
 * 仅在 adminHttpClient HTTP 边界 Mock 响应，覆盖停用态零渲染零请求与全量关键交互链路。
 *
 * @author Ateng
 * @since 2026-12-25
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-mall');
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

function createMallRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/mall/banners', name: 'ExtMallBanners', component: ExtMallBannersView },
      { path: '/ext/mall/categories', name: 'ExtMallCategories', component: ExtMallCategoriesView },
      { path: '/ext/mall/products', name: 'ExtMallProducts', component: ExtMallProductsView },
      { path: '/ext/mall/orders', name: 'ExtMallOrders', component: ExtMallOrdersView },
      {
        path: '/ext/mall/after-sales',
        name: 'ExtMallAfterSales',
        component: ExtMallAfterSalesView,
      },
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
    enabledExtensions: ['member', 'mall'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-25 09:00:00',
    ...overrides,
  };
}

function createSampleBanner(overrides: Partial<MallBannerVO> = {}): MallBannerVO {
  return {
    id: '91000000000000001',
    title: '春季精品茶器',
    imageKey: 'public/0/mall/banner/demo1.png',
    imageUrl: 'https://cdn.example.com/banner/demo1.png',
    linkType: 'PRODUCT',
    linkTarget: '92000000000000001',
    sort: 1,
    status: 0,
    createTime: '2026-12-25 08:00:00',
    updateTime: '2026-12-25 08:30:00',
    ...overrides,
  };
}

function createSampleCategoryTree(): MallCategoryTreeVO[] {
  return [
    {
      id: '91100000000000001',
      parentId: '0',
      categoryName: '精品茶具',
      iconKey: 'public/0/mall/category/tea.png',
      iconUrl: 'https://cdn.example.com/category/tea.png',
      sort: 1,
      status: 0,
      children: [
        {
          id: '91100000000000002',
          parentId: '91100000000000001',
          categoryName: '紫砂茶壶',
          iconKey: null,
          iconUrl: null,
          sort: 1,
          status: 0,
          children: [],
        },
      ],
    },
  ];
}

function createSampleProductItem(
  overrides: Partial<MallProductPageItemVO> = {},
): MallProductPageItemVO {
  return {
    id: '92000000000000001',
    spuCode: 'SPU-TEA-001',
    spuName: '手工景德镇白瓷茶杯',
    subtitle: '礼盒装',
    categoryId: '91100000000000002',
    categoryName: '紫砂茶壶',
    specMode: 'MULTI',
    coverKey: 'public/0/mall/product/cup.png',
    coverUrl: 'https://cdn.example.com/product/cup.png',
    minPrice: 99,
    maxPrice: 159,
    totalStock: 42,
    salesCount: 18,
    isRecommended: 1,
    saleStatus: 'ON_SALE',
    sort: 1,
    createTime: '2026-12-25 08:00:00',
    updateTime: '2026-12-25 08:30:00',
    ...overrides,
  };
}

function createSampleProductDetail(
  overrides: Partial<MallProductDetailVO> = {},
): MallProductDetailVO {
  return {
    ...createSampleProductItem(),
    specSchema: [{ name: '颜色', values: ['月白', '青灰'] }],
    sliderImageKeys: ['public/0/mall/product/s1.png'],
    sliderImages: ['https://cdn.example.com/product/s1.png'],
    detailBlocks: [
      { type: 'TEXT', content: '高温瓷质细腻温润', imageKey: null, imageUrl: null, caption: null },
      {
        type: 'IMAGE',
        content: null,
        imageKey: 'public/0/mall/product/d1.png',
        imageUrl: 'https://cdn.example.com/product/d1.png',
        caption: '器型细节',
      },
    ],
    skus: [
      {
        id: '92100000000000001',
        spuId: '92000000000000001',
        skuCode: 'SKU-CUP-WHITE',
        specLabel: '月白',
        specValues: [{ name: '颜色', value: '月白' }],
        price: 99,
        marketPrice: 129,
        stock: 30,
        soldCount: 12,
        imageKey: null,
        imageUrl: null,
        status: 0,
      },
      {
        id: '92100000000000002',
        spuId: '92000000000000001',
        skuCode: 'SKU-CUP-GRAY',
        specLabel: '青灰',
        specValues: [{ name: '颜色', value: '青灰' }],
        price: 159,
        marketPrice: 199,
        stock: 12,
        soldCount: 6,
        imageKey: null,
        imageUrl: null,
        status: 0,
      },
    ],
    ...overrides,
  };
}

function createSampleOrderItem(
  overrides: Partial<MallOrderAdminPageItemVO> = {},
): MallOrderAdminPageItemVO {
  return {
    id: '93000000000000001',
    orderNo: 'MO93000000000000001',
    memberId: '90071992547410001',
    memberNo: 'M90071992547410001',
    memberNickname: '林间客',
    status: 'PENDING_SHIP',
    afterSaleStatus: 'NONE',
    goodsAmount: 99,
    freightAmount: 0,
    payAmount: 99,
    receiverName: '张三',
    receiverPhone: '138****5678',
    payOrderNo: 'PO93000000000000001',
    payChannel: 'WECHAT_PAY',
    payTime: '2026-12-25 08:20:00',
    payAnomaly: 0,
    expireTime: '2026-12-25 08:50:00',
    shipCompany: null,
    shipNo: null,
    shipTime: null,
    receiveTime: null,
    closeTime: null,
    closeReason: null,
    merchantRemark: null,
    itemCount: 1,
    firstItemName: '手工景德镇白瓷茶杯',
    firstItemImageUrl: 'https://cdn.example.com/product/cup.png',
    createTime: '2026-12-25 08:15:00',
    ...overrides,
  };
}

function createSampleOrderDetail(
  overrides: Partial<MallOrderAdminDetailVO> = {},
): MallOrderAdminDetailVO {
  return {
    ...createSampleOrderItem({ receiverPhone: '13812345678', payAnomaly: 1, status: 'CLOSED' }),
    member: {
      memberId: '90071992547410001',
      tenantId: '0',
      memberNo: 'M90071992547410001',
      nickname: '林间客',
      phone: '13812345678',
    },
    receiverRegion: '浙江省 杭州市 西湖区',
    receiverAddress: '文三路 88 号',
    buyerRemark: '请加固包装',
    items: [
      {
        id: '93100000000000001',
        spuId: '92000000000000001',
        skuId: '92100000000000001',
        spuName: '手工景德镇白瓷茶杯',
        specLabel: '月白',
        imageKey: 'public/0/mall/product/cup.png',
        imageUrl: 'https://cdn.example.com/product/cup.png',
        unitPrice: 99,
        qty: 1,
        subtotal: 99,
      },
    ],
    afterSales: [],
    updateTime: '2026-12-25 08:30:00',
    ...overrides,
  };
}

function createSampleAfterSaleItem(
  overrides: Partial<MallAfterSaleAdminPageItemVO> = {},
): MallAfterSaleAdminPageItemVO {
  return {
    id: '94000000000000001',
    afterSaleNo: 'MA94000000000000001',
    orderId: '93000000000000001',
    orderNo: 'MO93000000000000001',
    memberId: '90071992547410001',
    memberNo: 'M90071992547410001',
    memberNickname: '林间客',
    afterSaleType: 'RETURN_REFUND',
    status: 'APPLIED',
    refundAmount: 99,
    reason: '杯沿有微小划痕',
    returnCompany: null,
    returnNo: null,
    payRefundNo: null,
    retrySeq: 0,
    refundFailReason: null,
    auditTime: null,
    refundTime: null,
    createTime: '2026-12-25 09:00:00',
    ...overrides,
  };
}

function createSampleAfterSaleDetail(
  overrides: Partial<MallAfterSaleAdminDetailVO> = {},
): MallAfterSaleAdminDetailVO {
  return {
    ...createSampleAfterSaleItem(),
    member: {
      memberId: '90071992547410001',
      tenantId: '0',
      memberNo: 'M90071992547410001',
      nickname: '林间客',
    },
    description: '收到货开箱即见划痕',
    evidenceKeys: ['mall-after-sale/0/90071992547410001/ev1.png'],
    evidenceUrls: ['https://cdn.example.com/signed/ev1.png?X-Amz-Signature=demo'],
    returnInstructions: null,
    auditRemark: null,
    outRefundBizNo: null,
    orderStatus: 'SHIPPED',
    receiverName: '张三',
    receiverPhone: '13812345678',
    receiverRegion: '浙江省 杭州市 西湖区',
    receiverAddress: '文三路 88 号',
    payOrderNo: 'PO93000000000000001',
    payChannel: 'WECHAT_PAY',
    payTime: '2026-12-25 08:20:00',
    shipCompany: '顺丰速运',
    shipNo: 'SF1234567890',
    shipTime: '2026-12-25 08:40:00',
    receiveTime: null,
    items: createSampleOrderDetail().items,
    updateTime: '2026-12-25 09:05:00',
    ...overrides,
  };
}

describe('ext-mall 67000 5 admin views, aggregate drawer, logistics & after-sale flows (#332)', () => {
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

  it('registers descriptor, resolves all 5 views, enforces architecture guards, 1440px column budgets & helper invariants', async () => {
    expect(extMallDescriptor.id).toBe('mall');

    const expectedViews = [
      ['ext/mall/banners/index', 'ExtMallBanners'],
      ['ext/mall/categories/index', 'ExtMallCategories'],
      ['ext/mall/products/index', 'ExtMallProducts'],
      ['ext/mall/orders/index', 'ExtMallOrders'],
      ['ext/mall/after-sales/index', 'ExtMallAfterSales'],
    ] as const;

    for (const [viewKey, compName] of expectedViews) {
      const loader = resolveDynamicViewComponent(viewKey);
      const mod = (await loader()) as { default?: { name?: string } };
      expect(mod.default?.name).toBe(compName);
    }

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThanOrEqual(16);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-mall/);
      expect(content).not.toMatch(
        /@atengk\/(?:barcode-vue|flow-vue|form-designer-vue|file-viewer-vue|print-vue|ai-chat-vue)/,
      );
      expect(content).not.toMatch(/['"`]vue-i18n['"`]/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    const budgetSpecs = [
      { file: 'views/banners/index.vue', hidden: ['id', 'createTime'] },
      { file: 'views/categories/index.vue', hidden: [] as string[] },
      { file: 'views/products/index.vue', hidden: ['id', 'spuCode', 'createTime'] },
      { file: 'views/orders/index.vue', hidden: ['id', 'payOrderNo', 'merchantRemark'] },
      { file: 'views/after-sales/index.vue', hidden: ['id', 'payRefundNo', 'reason'] },
    ];
    for (const spec of budgetSpecs) {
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

    expect(formatMallAmount(99.5)).toBe('¥99.50');
    expect(formatMallPriceRange(99, 99)).toBe('¥99.00');
    expect(formatMallPriceRange(99, 159)).toBe('¥99.00 ~ ¥159.00');
    expect(formatMallReceiverPhoneDisplay('138****5678')).toBe('138****5678');
    expect(formatMallReceiverPhoneDisplay('13812345678')).toBe('138****5678');
    expect(containsForbiddenHtml('<script>alert(1)</script>')).toBe(true);
    expect(containsForbiddenHtml('纯文本说明 100% 瓷质')).toBe(false);
    expect(validateMallImageFile({ name: 'a.svg', size: 100 })).toContain('jpg');
    expect(validateMallImageFile({ name: 'a.png', size: 6 * 1024 * 1024 })).toContain('5MB');
    expect(validateMallImageFile({ name: 'a.webp', size: 1024 })).toBe('');
    expect(moveArrayItem(['a', 'b', 'c'], 1, 'up')).toEqual(['b', 'a', 'c']);
    expect(moveArrayItem(['a', 'b', 'c'], 1, 'down')).toEqual(['a', 'c', 'b']);

    expect(
      isCategoryDeleteBlockedError(
        new BusinessException(MALL_ERROR_CODES.CATEGORY_HAS_CHILDREN_OR_PRODUCTS, '存在子分类'),
      ),
    ).toBe(true);
    expect(
      isProductDeleteBlockedError(
        new BusinessException(MALL_ERROR_CODES.PRODUCT_DELETE_FORBIDDEN, '在途'),
      ),
    ).toBe(true);
    expect(
      isProductOnSaleInvalidError(
        new BusinessException(MALL_ERROR_CODES.PRODUCT_ON_SALE_INVALID, '无有效SKU'),
      ),
    ).toBe(true);

    const cartesian = generateCartesianSkus(
      [
        { name: '颜色', values: ['月白', '青灰'] },
        { name: '容量', values: ['150ml'] },
      ],
      [
        {
          rowKey: 'sku-1',
          id: '92100000000000001',
          skuCode: 'SKU-OLD',
          specLabel: '月白 / 150ml',
          specValues: [
            { name: '颜色', value: '月白' },
            { name: '容量', value: '150ml' },
          ],
          price: 128,
          marketPrice: 168,
          stock: 25,
          soldCount: 9,
          imageKey: 'public/0/mall/sku/1.png',
          imageUrl: 'https://cdn.example.com/sku/1.png',
          status: 0,
        },
      ],
    );
    expect(cartesian).toHaveLength(2);
    expect(cartesian[0]?.id).toBe('92100000000000001');
    expect(cartesian[0]?.stock).toBe(25);
    expect(cartesian[0]?.soldCount).toBe(9);
    expect(cartesian[1]?.id).toBeUndefined();
    expect(cartesian[1]?.stock).toBe(0);
  });

  it('renders zero DOM and issues zero requests across all 5 views when mall extension is disabled', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockResolvedValue(null as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ enabledExtensions: ['member'] }),
    );
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/products');
    await router.isReady();

    const viewSpecs = [
      [ExtMallBannersView, 'ext-mall-banners-page'],
      [ExtMallCategoriesView, 'ext-mall-categories-page'],
      [ExtMallProductsView, 'ext-mall-products-page'],
      [ExtMallOrdersView, 'ext-mall-orders-page'],
      [ExtMallAfterSalesView, 'ext-mall-after-sales-page'],
    ] as const;

    for (const [comp, testId] of viewSpecs) {
      const wrapper = trackWrapper(
        mount(comp, {
          global: {
            plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
            stubs: { Teleport: TeleportStub },
          },
        }),
      );
      await flushPromises();
      expect(wrapper.find(`[data-testid="${testId}"]`).exists()).toBe(false);
    }
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('supports 67100 banners list, whitelist link target selector & status/delete actions', async () => {
    const banner = createSampleBanner();
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/mall/banners/page') {
        return createPageResult([banner], 1);
      }
      if (url === '/admin/ext/mall/products/page') {
        return createPageResult([createSampleProductItem()], 1);
      }
      if (url === '/admin/ext/mall/categories/tree') {
        return createSampleCategoryTree();
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(banner as unknown as never);
    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(banner as unknown as never);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined as never);
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/banners');
    await router.isReady();
    const wrapper = trackWrapper(
      mount(ExtMallBannersView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.text()).toContain('春季精品茶器');
    expect(getSpy).toHaveBeenCalledWith('/admin/ext/mall/banners/page', expect.anything());

    await wrapper.find(`[data-testid="mall-banner-delete-btn-${banner.id}"]`).trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith(`/admin/ext/mall/banners/${banner.id}`);

    const drawer = trackWrapper(
      mount(MallBannerFormDrawer, {
        props: { modelValue: true, mode: 'edit', banner },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(drawer.find('[data-testid="mall-banner-product-select"]').exists()).toBe(true);
    expect(drawer.find('[data-testid="mall-banner-image-uploader"]').exists()).toBe(true);
    await drawer.find('[data-testid="mall-banner-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      `/admin/ext/mall/banners/${banner.id}`,
      expect.objectContaining({
        imageUrl: 'public/0/mall/banner/demo1.png',
        linkType: 'PRODUCT',
        linkTarget: '92000000000000001',
      }),
    );
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('supports 67200 two-level category tree guardrail & 128007 delete block alert', async () => {
    const tree = createSampleCategoryTree();
    vi.spyOn(adminHttpClient, 'get').mockResolvedValue(tree as unknown as never);
    const deleteSpy = vi
      .spyOn(adminHttpClient, 'delete')
      .mockRejectedValue(
        new BusinessException(MALL_ERROR_CODES.CATEGORY_HAS_CHILDREN_OR_PRODUCTS, '存在子分类'),
      );
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    const alertSpy = vi
      .spyOn(ElMessageBox, 'alert')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.alert>>);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/categories');
    await router.isReady();
    const wrapper = trackWrapper(
      mount(ExtMallCategoriesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 仅一级分类行渲染新增子分类按钮，二级行严禁渲染
    expect(wrapper.find('[data-testid="mall-category-add-child-btn-91100000000000001"]').exists()).toBe(
      true,
    );
    expect(wrapper.find('[data-testid="mall-category-add-child-btn-91100000000000002"]').exists()).toBe(
      false,
    );

    await wrapper
      .find('[data-testid="mall-category-delete-btn-91100000000000001"]')
      .trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('/admin/ext/mall/categories/91100000000000001');
    expect(alertSpy).toHaveBeenCalledWith(
      CATEGORY_DELETE_BLOCKED_ALERT,
      '禁止删除商品分类',
      expect.objectContaining({ type: 'warning' }),
    );
  });

  it('supports 67300 product aggregate drawer (cartesian SKU preservation + structured blocks), 128012 status alert, stock dialog & 128011 delete alert', async () => {
    const item = createSampleProductItem();
    const detail = createSampleProductDetail();
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/mall/products/page') {
        return createPageResult([item], 1);
      }
      if (url === `/admin/ext/mall/products/${item.id}`) {
        return detail;
      }
      if (url === '/admin/ext/mall/categories/tree') {
        return createSampleCategoryTree();
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockImplementation((async (url: string) => {
      if (url.endsWith('/status')) {
        throw new BusinessException(MALL_ERROR_CODES.PRODUCT_ON_SALE_INVALID, '无有效SKU');
      }
      if (url.includes('/skus/')) {
        return { ...detail.skus[0], stock: 45 };
      }
      return detail;
    }) as unknown as typeof adminHttpClient.put);
    const deleteSpy = vi
      .spyOn(adminHttpClient, 'delete')
      .mockRejectedValue(
        new BusinessException(MALL_ERROR_CODES.PRODUCT_DELETE_FORBIDDEN, '上架中禁止删除'),
      );
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    const alertSpy = vi
      .spyOn(ElMessageBox, 'alert')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.alert>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/products');
    await router.isReady();
    const view = trackWrapper(
      mount(ExtMallProductsView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 删除遇 128011 弹窗告警
    await view.find(`[data-testid="mall-product-delete-btn-${item.id}"]`).trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith(`/admin/ext/mall/products/${item.id}`);
    expect(alertSpy).toHaveBeenCalledWith(
      PRODUCT_DELETE_BLOCKED_ALERT,
      '禁止删除商品',
      expect.objectContaining({ type: 'warning' }),
    );

    // 快捷上架遇 128012 弹窗告警
    const vm = view.vm as unknown as {
      handleToggleSaleStatus: (row: MallProductPageItemVO, onSale: boolean) => Promise<void>;
    };
    await vm.handleToggleSaleStatus({ ...item, saleStatus: 'OFF_SALE' }, true);
    expect(alertSpy).toHaveBeenCalledWith(
      PRODUCT_ON_SALE_INVALID_ALERT,
      '商品暂不满足上架条件',
      expect.objectContaining({ type: 'warning' }),
    );

    // 快捷调库存弹窗
    const stockDialog = trackWrapper(
      mount(MallSkuStockDialog, {
        props: { modelValue: true, productId: item.id },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await stockDialog.find('[data-testid="mall-stock-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      `/admin/ext/mall/products/${item.id}/skus/${detail.skus[0]?.id}/stock`,
      expect.objectContaining({ mode: 'INCREASE', quantity: 1 }),
    );

    // 全宽聚合抽屉：保留既有 SKU 只读库存销量、纯结构化详情块拒绝 HTML 与上下排序
    const productDrawer = trackWrapper(
      mount(MallProductFormDrawer, {
        props: { modelValue: true, mode: 'edit', productId: item.id },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(
      productDrawer.find(`[data-testid="mall-sku-stock-readonly-${detail.skus[0]?.id}"]`).text(),
    ).toContain('30');
    expect(
      productDrawer.find(`[data-testid="mall-sku-sold-${detail.skus[0]?.id}"]`).text(),
    ).toContain('12');

    // 上移第二个块并注入 HTML 标签提交应被前端拦截
    await productDrawer.find('[data-testid="mall-detail-block-up-1"]').trigger('click');
    await flushPromises();
    await productDrawer.find('[data-testid="mall-detail-block-text-1"]').setValue('<b>XSS</b>');
    putSpy.mockClear();
    await productDrawer.find('[data-testid="mall-product-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).not.toHaveBeenCalled();
    expect(productDrawer.find('[data-testid="mall-product-form-error"]').text()).toContain('HTML');
  });

  it('supports 67400 orders exact phone hint, pay_anomaly badge, SHIPPED logistics update & plaintext detail drawer', async () => {
    const pendingShipOrder = createSampleOrderItem({ id: '9301', status: 'PENDING_SHIP' });
    const shippedAnomalyOrder = createSampleOrderItem({
      id: '9302',
      orderNo: 'MO9302',
      status: 'SHIPPED',
      payAnomaly: 1,
      shipCompany: '顺丰速运',
      shipNo: 'SF001',
    });
    const detail = createSampleOrderDetail({ id: '9302', orderNo: 'MO9302', payAnomaly: 1 });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/mall/orders/page') {
        return createPageResult([pendingShipOrder, shippedAnomalyOrder], 2);
      }
      if (url === '/admin/ext/mall/orders/9302') {
        return detail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(detail as unknown as never);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/orders');
    await router.isReady();
    const view = trackWrapper(
      mount(ExtMallOrdersView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(view.find('[data-testid="mall-orders-query-phone"]').attributes('placeholder')).toBe(
      MALL_EXACT_PHONE_PLACEHOLDER,
    );
    expect(view.find('[data-testid="mall-orders-phone-hint"]').text()).toContain(
      MALL_EXACT_PHONE_HINT,
    );
    expect(view.find('[data-testid="mall-order-anomaly-badge-9302"]').text()).toContain(
      '迟到支付异常',
    );
    expect(view.find('[data-testid="mall-order-ship-btn-9301"]').exists()).toBe(true);
    expect(view.find('[data-testid="mall-order-logistics-btn-9302"]').exists()).toBe(true);
    expect(view.text()).toContain('138****5678');

    // SHIPPED 修正物流弹窗
    const shipDialog = trackWrapper(
      mount(MallOrderShipDialog, {
        props: { modelValue: true, mode: 'logistics', order: shippedAnomalyOrder },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await shipDialog.find('[data-testid="mall-order-ship-no-input"]').setValue('SF999');
    await shipDialog.find('[data-testid="mall-order-ship-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith('/admin/ext/mall/orders/9302/logistics', {
      shipCompany: '顺丰速运',
      shipNo: 'SF999',
    });

    // 详情抽屉：明文收货手机号、迟到支付异常告警、保存商家备注
    const detailDrawer = trackWrapper(
      mount(MallOrderDetailDrawer, {
        props: { modelValue: true, orderId: '9302' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(detailDrawer.find('[data-testid="mall-order-detail-anomaly-alert"]').exists()).toBe(true);
    expect(detailDrawer.find('[data-testid="mall-order-detail-phone"]').text()).toBe('13812345678');

    putSpy.mockClear();
    await detailDrawer.find('[data-testid="mall-order-remark-input"]').setValue('已核实待人工退');
    await detailDrawer.find('[data-testid="mall-order-remark-save-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith('/admin/ext/mall/orders/9302/remark', {
      merchantRemark: '已核实待人工退',
    });
  });

  it('supports 67500 after-sales private evidence preview, refundFailReason alert, audit with returnInstructions, confirm receive & sync refund', async () => {
    const appliedRow = createSampleAfterSaleItem({ id: '9401', status: 'APPLIED' });
    const refundingRow = createSampleAfterSaleItem({
      id: '9402',
      status: 'REFUNDING',
      payRefundNo: 'PR9402',
      refundFailReason: '渠道余额不足',
    });
    const detail = createSampleAfterSaleDetail({
      id: '9401',
      status: 'APPLIED',
      refundFailReason: '渠道余额不足',
      retrySeq: 1,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/mall/after-sales/page') {
        return createPageResult([appliedRow, refundingRow], 2);
      }
      if (url === '/admin/ext/mall/after-sales/9401') {
        return detail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue(
      { ...detail, status: 'APPROVED' } as unknown as never,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createMallRouter();
    await router.push('/ext/mall/after-sales');
    await router.isReady();
    const view = trackWrapper(
      mount(ExtMallAfterSalesView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // 列表触发手动同步退款
    await view.find('[data-testid="mall-after-sale-sync-btn-9402"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/mall/after-sales/9402/sync-refund');

    // 详情抽屉：2h 预签名私有凭证图 + 失败原因提示 + RETURN_REFUND 填写退货收件说明并审核通过
    const drawer = trackWrapper(
      mount(MallAfterSaleDetailDrawer, {
        props: { modelValue: true, afterSaleId: '9401' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(drawer.find('[data-testid="mall-after-sale-fail-alert"]').text()).toContain(
      '渠道余额不足',
    );
    expect(drawer.find('[data-testid="mall-after-sale-evidence-list"]').exists()).toBe(true);

    postSpy.mockClear();
    await drawer
      .find('[data-testid="mall-after-sale-return-instructions-input"]')
      .setValue('退货寄往杭州市西湖区仓 1 号门');
    await drawer.find('[data-testid="mall-after-sale-audit-remark-input"]').setValue('同意退货');
    await drawer.find('[data-testid="mall-after-sale-audit-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/mall/after-sales/9401/audit', {
      approved: true,
      auditRemark: '同意退货',
      returnInstructions: '退货寄往杭州市西湖区仓 1 号门',
    });

    // 状态推进为 APPROVED 后展示「确认收货并原路退款」按钮
    expect(drawer.find('[data-testid="mall-after-sale-confirm-receive-btn"]').exists()).toBe(true);
    expect(MALL_PERMS.AFTER_SALE_SYNC_REFUND).toBe('ext:mall:after-sale:sync-refund');
  });
});
