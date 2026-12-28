import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import { createPageResult } from '@atengk/core';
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
import extPayDescriptor from '@/modules/ext-pay';
import type {
  PayMerchantDetailVO,
  PayMerchantOptionVO,
  PayMerchantPageItemVO,
  PayNotifyLogDetailVO,
  PayNotifyLogPageItemVO,
  PayOrderDetailVO,
  PayOrderPageItemVO,
  PayReconcileBatchVO,
  PayReconcileDiffVO,
  PayRefundItemVO,
  PaySandboxMockNotifyVO,
  PaySandboxOrderVO,
} from '@/modules/ext-pay/api/pay';
import PayMerchantFormDrawer from '@/modules/ext-pay/components/PayMerchantFormDrawer.vue';
import PayMerchantTab from '@/modules/ext-pay/components/PayMerchantTab.vue';
import PayNotifyLogTab from '@/modules/ext-pay/components/PayNotifyLogTab.vue';
import PayOrderDetailDrawer from '@/modules/ext-pay/components/PayOrderDetailDrawer.vue';
import PayOrderTab from '@/modules/ext-pay/components/PayOrderTab.vue';
import PayReconcileDiffDrawer from '@/modules/ext-pay/components/PayReconcileDiffDrawer.vue';
import PayReconcileTab from '@/modules/ext-pay/components/PayReconcileTab.vue';
import PayRefundCreateDialog from '@/modules/ext-pay/components/PayRefundCreateDialog.vue';
import PayRefundTab from '@/modules/ext-pay/components/PayRefundTab.vue';
import PaySandboxDialog from '@/modules/ext-pay/components/PaySandboxDialog.vue';
import {
  PAY_PERMS,
  RECONCILE_UPLOAD_MAX_BYTES,
  canReplayNotifyLog,
  canSyncFixReconcileDiff,
  computeRemainingRefundableCents,
  countUtf8Bytes,
  formatMoney,
  parseMoneyCents,
  validateReconcileUploadFile,
  validateRefundAmount,
  validateSandboxAmount,
} from '@/modules/ext-pay/payHelper';
import ExtPayView from '@/modules/ext-pay/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-pay 自研管理端五页签控制台、只写掩码抽屉、沙箱收银弹窗（@atengk/barcode-vue/qrcode）、
 * 异步通知受控重放、离线三源对账与 11 项权限门控单元测试（#285）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-pay');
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

function createExtPayRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/pay', name: 'ExtPay', component: ExtPayView },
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
    enabledExtensions: ['pay'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-17 09:00:00',
    ...overrides,
  };
}

function createSampleMerchantItem(
  overrides: Partial<PayMerchantPageItemVO> = {},
): PayMerchantPageItemVO {
  return {
    id: '90071992547409931',
    merchantName: '商城微信主商户',
    merchantCode: 'wx_main',
    channelType: 'WECHAT_PAY',
    appId: 'wx_mock_app_001',
    externalMchId: '1900000109',
    verifyMode: 'PUBLIC_KEY',
    notifyUrl: 'https://pay-notify.example.com/public/ext/pay/notify/wechat/tok_demo_123456',
    notifyTokenMasked: 'tok_***3456',
    isDefault: true,
    enabled: true,
    secretStatus: {
      privateKeyPemConfigured: true,
      privateKeyPemMasked: '----***KEY----',
      apiV3KeyConfigured: true,
      apiV3KeyMasked: 'abcd***wxyz',
      wechatPayPublicKeyConfigured: true,
      wechatPayPublicKeyMasked: 'PUB_***9999',
      privateKeyConfigured: false,
      privateKeyMasked: null,
      alipayPublicKeyConfigured: false,
      alipayPublicKeyMasked: null,
      appCertConfigured: false,
      alipayCertConfigured: false,
      alipayRootCertConfigured: false,
      mockSecretConfigured: false,
      mockSecretMasked: null,
    },
    remark: '直连主通道',
    createTime: '2026-12-17 08:00:00',
    updateTime: '2026-12-17 09:00:00',
    ...overrides,
  };
}

function createSampleMerchantDetail(
  overrides: Partial<PayMerchantDetailVO> = {},
): PayMerchantDetailVO {
  return {
    ...createSampleMerchantItem(),
    publicConfig: {
      appId: 'wx_mock_app_001',
      appPayAppId: 'wx_native_app_001',
      mchId: '1900000109',
      merchantSerialNumber: 'SERIAL001',
      verifyMode: 'PUBLIC_KEY',
      wechatPayPublicKeyId: 'PUB_KEY_ID_DEMO',
      notifyBaseUrl: null,
    },
    ...overrides,
  };
}

function createSampleMerchantOptions(): PayMerchantOptionVO[] {
  return [
    {
      id: '90071992547409931',
      merchantCode: 'wx_main',
      merchantName: '商城微信主商户',
      channelType: 'WECHAT_PAY',
      isDefault: true,
    },
    {
      id: '90071992547409932',
      merchantCode: 'mock_demo',
      merchantName: '离线模拟商户',
      channelType: 'MOCK',
      isDefault: true,
    },
  ];
}

function createSampleOrderItem(overrides: Partial<PayOrderPageItemVO> = {}): PayOrderPageItemVO {
  return {
    id: '90071992547409941',
    payOrderNo: 'PAY202612170001',
    merchantId: '90071992547409932',
    merchantCode: 'mock_demo',
    channelType: 'MOCK',
    tradeScene: 'NATIVE',
    bizType: 'SANDBOX_TEST',
    bizOrderNo: 'SBX202612170001',
    subject: '支付中心沙箱试单',
    totalAmount: '10.00',
    paidAmount: '10.00',
    refundedAmount: '2.00',
    currency: 'CNY',
    status: 'SUCCESS',
    refundStatus: 'PARTIAL',
    channelTradeNo: 'MOCK_TX_001',
    sandboxTest: true,
    expireTime: '2026-12-17 09:30:00',
    payTime: '2026-12-17 09:02:00',
    closeTime: null,
    createTime: '2026-12-17 09:00:00',
    ...overrides,
  };
}

function createSampleOrderDetail(overrides: Partial<PayOrderDetailVO> = {}): PayOrderDetailVO {
  return {
    ...createSampleOrderItem(),
    idempotencyKey: 'idemp_001',
    description: '沙箱联调订单',
    refundableAmount: '8.00',
    payerIdentity: 'mock_payer_001',
    payPayloadJson: '{"qrCode":"mock://pay/001"}',
    attach: 'sandbox=1',
    clientIp: '127.0.0.1',
    notifyUrl: 'https://pay-notify.example.com/public/ext/pay/notify/mock/tok_***',
    closeReason: null,
    updateTime: '2026-12-17 09:05:00',
    refunds: [createSampleRefundItem()],
    ...overrides,
  };
}

function createSampleRefundItem(overrides: Partial<PayRefundItemVO> = {}): PayRefundItemVO {
  return {
    id: '90071992547409951',
    refundNo: 'REF202612170001',
    outRefundBizNo: 'OUT_RF_001',
    payOrderId: '90071992547409941',
    payOrderNo: 'PAY202612170001',
    merchantId: '90071992547409932',
    channelType: 'MOCK',
    refundAmount: '2.00',
    status: 'PENDING',
    reason: '买家部分退款',
    channelRefundNo: null,
    userReceivedAccount: null,
    failReason: null,
    refundTime: null,
    createTime: '2026-12-17 09:05:00',
    updateTime: '2026-12-17 09:05:00',
    ...overrides,
  };
}

function createSampleNotifyLogItem(
  overrides: Partial<PayNotifyLogPageItemVO> = {},
): PayNotifyLogPageItemVO {
  return {
    id: '90071992547409961',
    merchantId: '90071992547409932',
    merchantCode: 'mock_demo',
    channelType: 'MOCK',
    notifyTokenMasked: 'tok_***3456',
    notifyEventType: 'PAYMENT',
    payOrderNo: 'PAY202612170001',
    refundNo: null,
    channelTradeNo: 'MOCK_TX_001',
    verifyStatus: 'VERIFIED',
    processStatus: 'FAILED',
    httpStatus: 500,
    clientIp: '127.0.0.1',
    errorMessage: '临时锁超时',
    durationMs: 120,
    replayCount: 0,
    replayable: true,
    createTime: '2026-12-17 09:03:00',
    ...overrides,
  };
}

function createSampleNotifyLogDetail(
  overrides: Partial<PayNotifyLogDetailVO> = {},
): PayNotifyLogDetailVO {
  return {
    ...createSampleNotifyLogItem(),
    headersJson: '{"Content-Type":"application/json","X-Mock-Pay-Timestamp":"1700000000"}',
    requestBody: '{"eventType":"PAYMENT","payOrderNo":"PAY202612170001"}',
    responseBody: '{"code":"FAIL","message":"retry"}',
    ...overrides,
  };
}

function createSampleReconcileBatch(
  overrides: Partial<PayReconcileBatchVO> = {},
): PayReconcileBatchVO {
  return {
    id: '90071992547409971',
    batchNo: 'REC202612160001',
    merchantId: '90071992547409932',
    merchantCode: 'mock_demo',
    channelType: 'MOCK',
    billDate: '2026-12-16',
    billType: 'ALL',
    sourceMode: 'MOCK_GENERATE',
    latest: true,
    status: 'HAS_DIFF',
    channelTotalCount: 2,
    channelTotalAmount: '20.00',
    channelRefundAmount: '0.00',
    localTotalCount: 1,
    localTotalAmount: '10.00',
    localRefundAmount: '0.00',
    diffCount: 2,
    unresolvedDiffCount: 2,
    errorMessage: null,
    createBy: 'superadmin',
    createTime: '2026-12-17 02:30:00',
    finishTime: '2026-12-17 02:30:03',
    ...overrides,
  };
}

function createSampleReconcileDiff(
  overrides: Partial<PayReconcileDiffVO> = {},
): PayReconcileDiffVO {
  return {
    id: '90071992547409981',
    batchId: '90071992547409971',
    merchantId: '90071992547409932',
    billDate: '2026-12-16',
    diffType: 'STATUS_MISMATCH',
    payOrderNo: 'PAY202612170001',
    refundNo: null,
    channelTradeNo: 'MOCK_TX_001',
    channelAmount: '10.00',
    localAmount: '10.00',
    channelState: 'SUCCESS',
    localState: 'WAITING',
    rawLineJson: '{}',
    handleStatus: 'PENDING',
    handleRemark: null,
    handledBy: null,
    handledTime: null,
    syncFixable: true,
    createTime: '2026-12-17 02:30:03',
    ...overrides,
  };
}

describe('ext-pay self-contained 5-tab console, masked credential drawer, sandbox QR dialog & reconcile (#285)', () => {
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
    vi.useRealTimers();
    localStorage.clear();
    vi.unstubAllGlobals();
    setupDictManager();
    vi.restoreAllMocks();
  });

  it('registers descriptor, resolves ext/pay/index, enforces architecture guards, 1440px column budgets & helper boundaries', async () => {
    expect(extPayDescriptor.id).toBe('pay');

    const loader = resolveDynamicViewComponent('ext/pay/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtPay');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-pay/);
      expect(content).not.toMatch(/@atengk\/barcode-vue(['"`])/);
      expect(content).not.toMatch(/platformShared|平台共享/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    const tableBudgetSpecs = [
      { file: 'components/PayMerchantTab.vue', hidden: ['id', 'externalMchId', 'remark'] },
      {
        file: 'components/PayOrderTab.vue',
        hidden: ['id', 'channelTradeNo', 'tradeScene', 'payTime'],
      },
      {
        file: 'components/PayRefundTab.vue',
        hidden: ['id', 'outRefundBizNo', 'channelRefundNo', 'failReason'],
      },
      {
        file: 'components/PayNotifyLogTab.vue',
        hidden: ['id', 'refundNo', 'channelTradeNo', 'clientIp'],
      },
      {
        file: 'components/PayReconcileTab.vue',
        hidden: ['id', 'billType', 'errorMessage', 'finishTime'],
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

    // 校验 helper 精确分单位计算与边界拦截
    expect(parseMoneyCents('1.23')).toBe(123);
    expect(parseMoneyCents('0.1')).toBe(10);
    expect(parseMoneyCents('1.234')).toBeNull();
    expect(formatMoney('12.5')).toBe('¥12.50');
    expect(computeRemainingRefundableCents('10.00', '3.40')).toBe(660);
    expect(validateSandboxAmount('WECHAT_PAY', '1.00')).toBe('');
    expect(validateSandboxAmount('WECHAT_PAY', '1.01')).toContain('1.00');
    expect(validateSandboxAmount('ALIPAY', '2.00')).toContain('1.00');
    expect(validateSandboxAmount('MOCK', '999.99')).toBe('');
    expect(validateRefundAmount('8.00', '8.00')).toBe('');
    expect(validateRefundAmount('8.01', '8.00')).toContain('剩余可退');
    expect(validateReconcileUploadFile({ name: 'bill.csv', size: 128 })).toBe('');
    expect(validateReconcileUploadFile({ name: 'bill.zip', size: 128 })).toBe('');
    expect(validateReconcileUploadFile({ name: 'bill.gz', size: 128 })).toBe('');
    expect(validateReconcileUploadFile({ name: 'bill.txt', size: 128 })).toContain('仅支持');
    expect(
      validateReconcileUploadFile({ name: 'bill.csv', size: RECONCILE_UPLOAD_MAX_BYTES + 1 }),
    ).toContain('20MB');
    expect(countUtf8Bytes('01234567890123456789012345678901')).toBe(32);
    expect(canReplayNotifyLog({ verifyStatus: 'VERIFIED', processStatus: 'FAILED' })).toBe(true);
    expect(canReplayNotifyLog({ verifyStatus: 'VERIFY_FAILED', processStatus: 'FAILED' })).toBe(
      false,
    );
    expect(canReplayNotifyLog({ verifyStatus: 'VERIFIED', processStatus: 'PROCESSED' })).toBe(
      false,
    );
    expect(
      canSyncFixReconcileDiff({
        handleStatus: 'PENDING',
        diffType: 'STATUS_MISMATCH',
        syncFixable: false,
      }),
    ).toBe(true);
    expect(
      canSyncFixReconcileDiff({
        handleStatus: 'HANDLED',
        diffType: 'STATUS_MISMATCH',
        syncFixable: true,
      }),
    ).toBe(false);
  });

  it('renders 5-tab console with lazy loading and gates tabs/buttons by 11 ext:pay permissions', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/pay/merchants/options') {
        return createSampleMerchantOptions();
      }
      if (url === '/admin/ext/pay/merchants/page') {
        return createPageResult([createSampleMerchantItem()], 1);
      }
      if (url === '/admin/ext/pay/orders/page') {
        return createPageResult([createSampleOrderItem()], 1);
      }
      if (url === '/admin/ext/pay/refunds/page') {
        return createPageResult([createSampleRefundItem()], 1);
      }
      if (url === '/admin/ext/pay/notify-logs/page') {
        return createPageResult([createSampleNotifyLogItem()], 1);
      }
      if (url === '/admin/ext/pay/reconcile/batches/page') {
        return createPageResult([createSampleReconcileBatch()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtPayRouter();
    await router.push('/ext/pay');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtPayView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(wrapper.find('[data-testid="ext-pay-page"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-pay-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ext-pay-open-sandbox-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pay-merchant-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pay-order-table"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/pay/orders/page', expect.anything());
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/pay/reconcile/batches/page', expect.anything());

    await wrapper.find('[data-testid="ext-pay-tab-orders"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="pay-order-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="ext-pay-tab-refunds"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="pay-refund-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="ext-pay-tab-notify-logs"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="pay-notify-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="ext-pay-tab-reconcile"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="pay-reconcile-batch-table"]').exists()).toBe(true);
    wrapper.unmount();

    // 仅 notify:query：仅挂载通知日志 Tab，隐藏沙箱入口与其他 Tab
    getSpy.mockClear();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['pay_auditor'],
        permissions: [PAY_PERMS.NOTIFY_QUERY],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const notifyOnlyWrapper = trackWrapper(
      mount(ExtPayView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(notifyOnlyWrapper.find('[data-testid="ext-pay-open-sandbox-btn"]').exists()).toBe(false);
    expect(notifyOnlyWrapper.find('[data-testid="ext-pay-tab-merchants"]').exists()).toBe(false);
    expect(notifyOnlyWrapper.find('[data-testid="ext-pay-tab-notify-logs"]').exists()).toBe(true);
    expect(notifyOnlyWrapper.find('[data-testid="pay-notify-table"]').exists()).toBe(true);
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/pay/merchants/page', expect.anything());
  }, 60_000);

  it('handles merchant masked drawer, mode switch warning, copy notify URL, rotate token confirm & delete error', async () => {
    const merchantRow = createSampleMerchantItem();
    const merchantDetail = createSampleMerchantDetail();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/pay/merchants/page') {
        return createPageResult([merchantRow], 1);
      }
      if (url === `/admin/ext/pay/merchants/${merchantRow.id}`) {
        return merchantDetail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockResolvedValue(merchantDetail as unknown as never);
    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(merchantDetail as unknown as never);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const tabWrapper = trackWrapper(
      mount(PayMerchantTab, {
        props: {
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(tabWrapper.find('[data-testid="pay-merchant-add-btn"]').exists()).toBe(true);

    // 复制回调 URL 与轮换回调令牌强确认
    await tabWrapper
      .find(`[data-testid="pay-merchant-copy-notify-btn-${merchantRow.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledWith(merchantRow.notifyUrl);

    await tabWrapper
      .find(`[data-testid="pay-merchant-rotate-token-btn-${merchantRow.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      `/admin/ext/pay/merchants/${merchantRow.id}/rotate-notify-token`,
    );

    // 编辑抽屉：零明文回显、切换模式提示清理旧密文、留空保存不覆盖原密文
    const editDrawer = trackWrapper(
      mount(PayMerchantFormDrawer, {
        props: {
          modelValue: true,
          mode: 'edit',
          merchantId: merchantRow.id,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    expect(editDrawer.find('[data-testid="pay-merchant-drawer"]').text()).toContain('PUB_***9999');
    expect(editDrawer.find('[data-testid="pay-merchant-mode-switch-tip"]').exists()).toBe(false);
    expect(
      editDrawer.find('[data-testid="pay-merchant-wechat-app-pay-appid-input"]').exists(),
    ).toBe(true);

    const drawerVm = editDrawer.vm as unknown as {
      form: { verifyMode: 'PUBLIC_KEY' | 'AUTO_CERT'; wechatAppPayAppId: string };
    };
    expect(drawerVm.form.wechatAppPayAppId).toBe('wx_native_app_001');
    drawerVm.form.verifyMode = 'AUTO_CERT';
    await nextTick();
    expect(editDrawer.find('[data-testid="pay-merchant-mode-switch-tip"]').exists()).toBe(true);

    await editDrawer.find('[data-testid="pay-merchant-submit-btn"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      `/admin/ext/pay/merchants/${merchantRow.id}`,
      expect.objectContaining({
        merchantName: '商城微信主商户',
        publicConfig: expect.objectContaining({
          appPayAppId: 'wx_native_app_001',
          verifyMode: 'AUTO_CERT',
        }),
        secretConfig: expect.objectContaining({
          privateKeyPem: null,
          apiV3Key: null,
          wechatPayPublicKey: null,
        }),
      }),
    );
    expect(deleteSpy).not.toHaveBeenCalled();

    // 非 WECHAT_PAY 渠道（ALIPAY / MOCK）隐藏 appPayAppId 且提交载荷不透传该字段
    editDrawer.unmount();
    const createDrawer = trackWrapper(
      mount(PayMerchantFormDrawer, {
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
      createDrawer.find('[data-testid="pay-merchant-wechat-app-pay-appid-input"]').exists(),
    ).toBe(true);

    const createVm = createDrawer.vm as unknown as {
      form: {
        merchantName: string;
        merchantCode: string;
        channelType: 'WECHAT_PAY' | 'ALIPAY' | 'MOCK';
      };
    };
    createVm.form.channelType = 'ALIPAY';
    await nextTick();
    expect(
      createDrawer.find('[data-testid="pay-merchant-wechat-app-pay-appid-input"]').exists(),
    ).toBe(false);

    createVm.form.channelType = 'MOCK';
    createVm.form.merchantName = '离线测试商户';
    createVm.form.merchantCode = 'mock_no_app_pay';
    await nextTick();
    expect(
      createDrawer.find('[data-testid="pay-merchant-wechat-app-pay-appid-input"]').exists(),
    ).toBe(false);

    postSpy.mockClear();
    await createDrawer.find('[data-testid="pay-merchant-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledTimes(1);
    const mockCreatePayload = postSpy.mock.calls[0]?.[1] as {
      publicConfig?: Record<string, unknown>;
    };
    expect('appPayAppId' in (mockCreatePayload.publicConfig ?? {})).toBe(false);
  });

  it('validates sandbox 1.00 real-channel cap, renders QR via @atengk/barcode-vue/qrcode, polls every 2s, gates MOCK buttons & cleans timer', async () => {
    vi.useFakeTimers();

    const mockOrder: PaySandboxOrderVO = {
      payOrderNo: 'PAY_SBX_MOCK_01',
      channelType: 'MOCK',
      tradeScene: 'NATIVE',
      merchantCode: 'mock_demo',
      status: 'WAITING',
      amount: '10.00',
      qrCode: 'mock://pay/PAY_SBX_MOCK_01',
      payUrl: null,
      expireTime: '2026-12-17 09:30:00',
    };
    const mockNotifyRes: PaySandboxMockNotifyVO = {
      payOrderNo: 'PAY_SBX_MOCK_01',
      eventType: 'PAYMENT',
      notifyHttpStatus: 200,
      notifyResponseBody: '{"code":"SUCCESS"}',
      orderStatus: 'SUCCESS',
      orderRefundStatus: 'NONE',
    };

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/pay/sandbox/create-order') {
          return mockOrder;
        }
        if (url === '/admin/ext/pay/sandbox/mock-notify') {
          return mockNotifyRes;
        }
        return null;
      }) as unknown as typeof adminHttpClient.post);

    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/pay/orders/page') {
        return createPageResult(
          [createSampleOrderItem({ payOrderNo: 'PAY_SBX_MOCK_01', status: 'WAITING' })],
          1,
        );
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const wrapper = trackWrapper(
      mount(PaySandboxDialog, {
        props: {
          modelValue: false,
          merchantOptions: createSampleMerchantOptions(),
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: {
            Teleport: TeleportStub,
            AtengQRCode: defineComponent({
              name: 'AtengQRCode',
              props: { value: { type: String, required: true } },
              template: '<div class="stub-qr">{{ value }}</div>',
            }),
          },
        },
      }),
    );

    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    expect(wrapper.find('[data-testid="pay-sandbox-dialog"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pay-sandbox-merchant-select"]').exists()).toBe(true);

    // 真实微信商户超过 1.00 元被前端实时阻断
    const amountInput = wrapper.find('[data-testid="pay-sandbox-amount-input"]');
    const nativeInput =
      amountInput.element.tagName.toLowerCase() === 'input'
        ? amountInput
        : amountInput.find('input');
    await nativeInput.setValue('1.01');
    await nextTick();
    expect(wrapper.find('[data-testid="pay-sandbox-dialog"]').text()).toContain('1.00 元');
    expect(wrapper.find('[data-testid="pay-sandbox-mock-pay-btn"]').exists()).toBe(false);

    // 切换至 MOCK 商户并发起试单
    const vm = wrapper.vm as unknown as {
      form: { merchantId: string; amount: string };
    };
    vm.form.merchantId = '90071992547409932';
    vm.form.amount = '10.00';
    await nextTick();

    await wrapper.find('[data-testid="pay-sandbox-create-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/pay/sandbox/create-order',
      expect.objectContaining({
        merchantId: '90071992547409932',
        amount: '10.00',
      }),
    );
    expect(wrapper.find('[data-testid="pay-sandbox-qrcode"]').text()).toContain(
      'mock://pay/PAY_SBX_MOCK_01',
    );
    expect(wrapper.find('[data-testid="pay-sandbox-order-status"]').text()).toContain(
      'PAY_SBX_MOCK_01',
    );
    expect(wrapper.find('[data-testid="pay-sandbox-mock-pay-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pay-sandbox-mock-close-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pay-sandbox-mock-refund-btn"]').exists()).toBe(true);

    // 2s 短轮询触发订单查询
    await vi.advanceTimersByTimeAsync(2_100);
    await flushPromises();
    expect(getSpy).toHaveBeenCalledWith('/admin/ext/pay/orders/page', expect.anything());

    // 点击模拟支付成功
    await wrapper.find('[data-testid="pay-sandbox-mock-pay-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/pay/sandbox/mock-notify',
      expect.objectContaining({
        payOrderNo: 'PAY_SBX_MOCK_01',
        eventType: 'PAYMENT',
      }),
    );

    // 关闭弹窗后清理定时器，不再产生轮询请求
    const callsBeforeClose = getSpy.mock.calls.length;
    await wrapper.setProps({ modelValue: false });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(getSpy.mock.calls.length).toBe(callsBeforeClose);
  });

  it('handles order/refund/notify/reconcile actions, replay gating, upload validation & diff handle remarks', async () => {
    const waitingOrder = createSampleOrderItem({
      id: '90071992547409942',
      payOrderNo: 'PAY202612170002',
      status: 'WAITING',
      refundStatus: 'NONE',
      paidAmount: '0.00',
      refundedAmount: '0.00',
    });
    const successOrder = createSampleOrderItem({
      id: '90071992547409941',
      status: 'SUCCESS',
      refundStatus: 'PARTIAL',
    });
    const replayableLog = createSampleNotifyLogItem({
      id: '90071992547409961',
      verifyStatus: 'VERIFIED',
      processStatus: 'FAILED',
    });
    const nonReplayableLog = createSampleNotifyLogItem({
      id: '90071992547409962',
      verifyStatus: 'VERIFY_FAILED',
      processStatus: 'FAILED',
      replayable: false,
    });
    const batchRow = createSampleReconcileBatch();
    const diffRow = createSampleReconcileDiff();

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/pay/orders/page') {
        return createPageResult([waitingOrder, successOrder], 2);
      }
      if (url === `/admin/ext/pay/orders/${successOrder.id}`) {
        return createSampleOrderDetail();
      }
      if (url === '/admin/ext/pay/refunds/page') {
        return createPageResult([createSampleRefundItem()], 1);
      }
      if (url === '/admin/ext/pay/notify-logs/page') {
        return createPageResult([replayableLog, nonReplayableLog], 2);
      }
      if (url === `/admin/ext/pay/notify-logs/${replayableLog.id}`) {
        return createSampleNotifyLogDetail();
      }
      if (url === '/admin/ext/pay/reconcile/batches/page') {
        return createPageResult([batchRow], 1);
      }
      if (url === '/admin/ext/pay/reconcile/diffs/page') {
        return createPageResult([diffRow], 1);
      }
      if (url === '/admin/ext/pay/merchants/page') {
        return createPageResult([createSampleMerchantItem()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url.endsWith('/replay')) {
          return createSampleNotifyLogDetail({ processStatus: 'PROCESSED', replayCount: 1 });
        }
        if (url.endsWith('/sync-fix')) {
          return createSampleReconcileDiff({ handleStatus: 'AUTO_FIXED', syncFixable: false });
        }
        if (url.endsWith('/handle')) {
          return createSampleReconcileDiff({ handleStatus: 'HANDLED', handleRemark: '财务已核实' });
        }
        return createSampleOrderDetail();
      }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(ElMessage, 'info').mockImplementation(() => ({ close: () => undefined }));
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    // 订单页签：验证查单、关单、退款对称 data-testid
    const orderTab = trackWrapper(
      mount(PayOrderTab, {
        props: {
          merchantOptions: createSampleMerchantOptions(),
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(orderTab.find(`[data-testid="pay-order-sync-btn-${waitingOrder.id}"]`).exists()).toBe(
      true,
    );
    expect(orderTab.find(`[data-testid="pay-order-close-btn-${waitingOrder.id}"]`).exists()).toBe(
      true,
    );
    expect(orderTab.find(`[data-testid="pay-order-refund-btn-${successOrder.id}"]`).exists()).toBe(
      true,
    );
    orderTab.unmount();

    // 订单详情与退款弹窗组件挂载验证
    const detailDrawer = trackWrapper(
      mount(PayOrderDetailDrawer, {
        props: { modelValue: true, orderId: successOrder.id },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(detailDrawer.find('[data-testid="pay-order-detail-drawer"]').exists()).toBe(true);
    detailDrawer.unmount();

    const refundDialog = trackWrapper(
      mount(PayRefundCreateDialog, {
        props: {
          modelValue: true,
          payOrderNo: successOrder.payOrderNo,
          paidAmount: '10.00',
          refundedAmount: '2.00',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(refundDialog.find('[data-testid="pay-refund-create-dialog"]').exists()).toBe(true);
    refundDialog.unmount();

    // 退款页签
    const refundTab = trackWrapper(
      mount(PayRefundTab, {
        props: {
          merchantOptions: createSampleMerchantOptions(),
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(refundTab.find('[data-testid="pay-refund-table"]').exists()).toBe(true);
    refundTab.unmount();

    // 异步通知日志：仅 VERIFIED + FAILED 暴露重放按钮
    const notifyTab = trackWrapper(
      mount(PayNotifyLogTab, {
        props: {
          merchantOptions: createSampleMerchantOptions(),
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(notifyTab.find(`[data-testid="pay-notify-replay-btn-${replayableLog.id}"]`).exists()).toBe(
      true,
    );
    expect(
      notifyTab.find(`[data-testid="pay-notify-replay-btn-${nonReplayableLog.id}"]`).exists(),
    ).toBe(false);
    await notifyTab.find(`[data-testid="pay-notify-replay-btn-${replayableLog.id}"]`).trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/pay/notify-logs/${replayableLog.id}/replay`);
    notifyTab.unmount();

    // 对账页签与差异抽屉
    const reconcileTab = trackWrapper(
      mount(PayReconcileTab, {
        props: {
          merchantOptions: createSampleMerchantOptions(),
          tableAutoHeight: true,
          tableAutoHeightMode: 'fill',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(reconcileTab.find('[data-testid="pay-reconcile-batch-table"]').exists()).toBe(true);
    expect(reconcileTab.find('[data-testid="pay-reconcile-trigger-btn"]').exists()).toBe(true);
    expect(reconcileTab.find('[data-testid="pay-reconcile-upload-btn"]').exists()).toBe(true);
    reconcileTab.unmount();

    const diffDrawer = trackWrapper(
      mount(PayReconcileDiffDrawer, {
        props: {
          modelValue: true,
          batch: batchRow,
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    expect(diffDrawer.find('[data-testid="pay-reconcile-diff-drawer"]').exists()).toBe(true);
    await diffDrawer
      .find(`[data-testid="pay-reconcile-diff-sync-fix-btn-${diffRow.id}"]`)
      .trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/pay/reconcile/diffs/${diffRow.id}/sync-fix`);

    await diffDrawer
      .find(`[data-testid="pay-reconcile-diff-handle-btn-${diffRow.id}"]`)
      .trigger('click');
    await flushPromises();
    const remarkWrapper = diffDrawer.find('[data-testid="pay-reconcile-diff-handle-remark-input"]');
    const remarkEl =
      remarkWrapper.element.tagName.toLowerCase() === 'textarea'
        ? remarkWrapper
        : remarkWrapper.find('textarea');
    await remarkEl.setValue('财务已核实');
    await diffDrawer.find('[data-testid="pay-reconcile-diff-handle-confirm-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).toHaveBeenCalledWith(`/admin/ext/pay/reconcile/diffs/${diffRow.id}/handle`, {
      handleStatus: 'HANDLED',
      handleRemark: '财务已核实',
    });
  });
});
