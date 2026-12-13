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
import extMessageDescriptor from '@/modules/ext-message';
import type {
  MessageChannelDetailVO,
  MessageChannelOptionVO,
  MessageChannelPageItemVO,
  MessageChannelTestResultVO,
  MessageLogDetailVO,
  MessageLogPageItemVO,
  MessageRecipientUserVO,
  MessageSendResult,
  MessageTemplateDetailVO,
  MessageTemplateOptionVO,
  MessageTemplatePageItemVO,
  MessageTemplatePreviewVO,
} from '@/modules/ext-message/api/message';
import MessageChannelFormDrawer from '@/modules/ext-message/components/MessageChannelFormDrawer.vue';
import MessageChannelTab from '@/modules/ext-message/components/MessageChannelTab.vue';
import MessageLogTab from '@/modules/ext-message/components/MessageLogTab.vue';
import MessageSendDrawer from '@/modules/ext-message/components/MessageSendDrawer.vue';
import MessageTemplateFormDrawer from '@/modules/ext-message/components/MessageTemplateFormDrawer.vue';
import MessageTemplateTab from '@/modules/ext-message/components/MessageTemplateTab.vue';
import {
  formatDurationMs,
  getAllowedContentTypes,
  isContentTypeAllowed,
  parseExplicitReceivers,
  summarizeChannelSecretStatus,
  supportsPlatformShared,
  validateTemplateDraftVariables,
} from '@/modules/ext-message/messageHelper';
import ExtMessageView from '@/modules/ext-message/views/index.vue';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-message 自研管理端模块三 Tab 控制台、U29 模板编辑器集成、
 * 沙箱权威预览、零 PII 选人发信、不可变重发及权限裁剪单元测试（#225）。
 *
 * @author Ateng
 * @since 2026-12-13
 */

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-message');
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

function createExtMessageRouter(): Router {
  const StubView = defineComponent({ name: 'StubView', template: '<div>stub</div>' });
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: StubView },
      { path: '/dashboard', name: 'Dashboard', component: StubView },
      { path: '/ext/message', name: 'ExtMessage', component: ExtMessageView },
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
    enabledExtensions: ['message'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-13 09:00:00',
    ...overrides,
  };
}

function createSampleChannelItem(
  overrides: Partial<MessageChannelPageItemVO> = {},
): MessageChannelPageItemVO {
  return {
    id: '5101',
    tenantId: '0',
    channelName: '运维告警企微群',
    channelCode: 'ops_wecom',
    channelType: 'WECOM',
    providerCode: 'wecom',
    publicConfig: { permitsPerMinute: 20 },
    secretStatus: {
      webhookUrlConfigured: true,
      webhookUrlMasked: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=***abcd',
      webhookSecretConfigured: false,
      accessKeySecretConfigured: false,
      passwordConfigured: false,
      accessTokenConfigured: false,
    },
    isDefault: 1,
    platformShared: 0,
    status: 0,
    remark: '生产告警渠道',
    version: 1,
    updateTime: '2026-12-13 09:30:00',
    ...overrides,
  };
}

function createSampleChannelDetail(
  overrides: Partial<MessageChannelDetailVO> = {},
): MessageChannelDetailVO {
  return {
    ...createSampleChannelItem(),
    createBy: 'superadmin',
    createTime: '2026-12-13 08:00:00',
    updateBy: 'superadmin',
    ...overrides,
  };
}

function createSampleChannelOptions(): MessageChannelOptionVO[] {
  return [
    {
      id: '5101',
      channelName: '运维告警企微群',
      channelCode: 'ops_wecom',
      channelType: 'WECOM',
      isDefault: 1,
    },
    {
      id: '5102',
      channelName: '阿里云业务短信',
      channelCode: 'aliyun_sms',
      channelType: 'SMS',
      isDefault: 1,
    },
    {
      id: '5103',
      channelName: '企业邮箱 SMTP',
      channelCode: 'corp_email',
      channelType: 'EMAIL',
      isDefault: 1,
    },
  ];
}

function createSampleTemplateItem(
  overrides: Partial<MessageTemplatePageItemVO> = {},
): MessageTemplatePageItemVO {
  return {
    id: '6101',
    tenantId: '0',
    templateName: '订单异常邮件通知',
    templateCode: 'order_alert_mail',
    channelType: 'EMAIL',
    channelId: '5103',
    contentType: 'HTML',
    providerTemplateId: null,
    allowMentionAll: 0,
    platformShared: 1,
    status: 0,
    remark: 'HTML 邮件告警',
    version: 1,
    updateTime: '2026-12-13 09:40:00',
    ...overrides,
  };
}

function createSampleTemplateDetail(
  overrides: Partial<MessageTemplateDetailVO> = {},
): MessageTemplateDetailVO {
  return {
    ...createSampleTemplateItem(),
    titleTemplate: '工单 ${orderNo} 异常提醒',
    contentTemplate: '<p>订单 <b>${orderNo}</b> 触发告警</p>',
    variableSchema: [
      {
        key: 'orderNo',
        label: '订单号',
        required: true,
        defaultValue: '',
        exampleValue: 'SO20261213001',
      },
    ],
    cardConfig: null,
    createBy: 'superadmin',
    createTime: '2026-12-13 08:20:00',
    updateBy: 'superadmin',
    ...overrides,
  };
}

function createSampleTemplateOptions(): MessageTemplateOptionVO[] {
  return [
    {
      id: '6101',
      templateName: '订单异常邮件通知',
      templateCode: 'order_alert_mail',
      channelType: 'EMAIL',
      channelId: '5103',
      contentType: 'HTML',
      providerTemplateId: null,
      allowMentionAll: 0,
      variableSchema: [
        {
          key: 'orderNo',
          label: '订单号',
          required: true,
          defaultValue: '',
          exampleValue: 'SO20261213001',
        },
      ],
    },
    {
      id: '6102',
      templateName: '企微值班播报',
      templateCode: 'wecom_duty_alert',
      channelType: 'WECOM',
      channelId: '5101',
      contentType: 'MARKDOWN',
      providerTemplateId: null,
      allowMentionAll: 1,
      variableSchema: [
        {
          key: 'summary',
          label: '播报摘要',
          required: true,
          defaultValue: '巡检正常',
          exampleValue: 'CPU 使用率高于 85%',
        },
      ],
    },
  ];
}

function createSampleLogItem(
  overrides: Partial<MessageLogPageItemVO> = {},
): MessageLogPageItemVO {
  return {
    id: '7101',
    tenantId: '0',
    batchId: 'msg-7101',
    rootLogId: '7101',
    retryFromLogId: null,
    channelId: '5103',
    channelCode: 'corp_email',
    channelTenantId: '0',
    channelType: 'EMAIL',
    templateId: '6101',
    templateCode: 'order_alert_mail',
    receiverType: 'EMAIL',
    receiverUserId: '1001',
    receiverMasked: 'a***@example.com',
    renderedSubject: '工单 SO20261213001 异常提醒',
    status: 'FAILED',
    errorCode: '118022',
    errorMessage: 'SMTP 连接超时',
    providerMsgId: null,
    durationMs: 320,
    isTest: 0,
    retryable: 1,
    retryCount: 1,
    retryResolved: 0,
    canResend: true,
    bizType: 'ORDER_ALERT',
    bizId: 'SO20261213001',
    traceId: 'trace-msg-7101',
    createBy: 'superadmin',
    createTime: '2026-12-13 10:00:00',
    ...overrides,
  };
}

function createSampleLogDetail(
  overrides: Partial<MessageLogDetailVO> = {},
): MessageLogDetailVO {
  return {
    ...createSampleLogItem(),
    renderedSnippet: '<p>订单 <b>SO20261213001</b> 触发告警</p>',
    updateTime: '2026-12-13 10:00:02',
    ...overrides,
  };
}

describe('ext-message self-contained 3-tab console, U29 template editor, sandbox preview & immutable resend (#225)', () => {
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

  it('registers descriptor, resolves ext/message/index, enforces architecture guards, 1440px column budgets & helpers', async () => {
    expect(extMessageDescriptor.id).toBe('message');

    const loader = resolveDynamicViewComponent('ext/message/index');
    const mod = (await loader()) as { default?: { name?: string } };
    expect(mod.default?.name).toBe('ExtMessage');

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(
        /\bas\s+any\b|@ts-expect-error|:visible=|!important|\bv-html\b|innerHTML/,
      );
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-message/);
      expect(content).not.toMatch(/@atengk\/(?:editor-vue|code-editor-vue)/);
    }

    const tableBudgetSpecs = [
      { file: 'components/MessageChannelTab.vue', hidden: ['id', 'providerCode', 'remark'] },
      { file: 'components/MessageTemplateTab.vue', hidden: ['id', 'providerTemplateId', 'remark'] },
      {
        file: 'components/MessageLogTab.vue',
        hidden: ['id', 'batchId', 'channelCode', 'bizType'],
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
      expect(widthSum).toBeLessThanOrEqual(1146);
    }

    expect(getAllowedContentTypes('SMS')).toEqual(['TEXT']);
    expect(getAllowedContentTypes('EMAIL')).toEqual(['TEXT', 'HTML']);
    expect(getAllowedContentTypes('WECOM')).toEqual(['TEXT', 'MARKDOWN', 'CARD']);
    expect(isContentTypeAllowed('SMS', 'HTML')).toBe(false);
    expect(supportsPlatformShared('SMS')).toBe(true);
    expect(supportsPlatformShared('WECOM')).toBe(false);
    expect(formatDurationMs(450)).toBe('450 ms');
    expect(formatDurationMs(1250)).toBe('1.25 s');
    expect(parseExplicitReceivers('13800138000, 13900139000\n13800138000')).toEqual([
      '13800138000',
      '13900139000',
    ]);
    expect(
      summarizeChannelSecretStatus('WECOM', createSampleChannelItem().secretStatus)[0],
    ).toContain('***abcd');

    const invalidDraft = validateTemplateDraftVariables({
      titleTemplate: '标题 ${missingKey}',
      contentTemplate: '用户 ${user.name} 订单 $!{raw}',
      contentType: 'TEXT',
      declaredKeys: ['orderNo'],
    });
    expect(invalidDraft.valid).toBe(false);
    expect(invalidDraft.undeclared).toContain('missingKey');
    expect(invalidDraft.nestedPaths).toContain('user.name');
    expect(invalidDraft.unsafeSyntaxTokens).toContain('$!{raw}');
  });

  it('renders 3-tab console with lazy loading across channels, templates and logs', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/channels/options') {
        return createSampleChannelOptions();
      }
      if (url === '/admin/ext/message/templates/options') {
        return createSampleTemplateOptions();
      }
      if (url === '/admin/ext/message/channels/page') {
        return createPageResult([createSampleChannelItem()], 1);
      }
      if (url === '/admin/ext/message/templates/page') {
        return createPageResult([createSampleTemplateItem()], 1);
      }
      if (url === '/admin/ext/message/logs/page') {
        return createPageResult([createSampleLogItem()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const router = createExtMessageRouter();
    await router.push('/ext/message');
    await router.isReady();

    const wrapper = trackWrapper(
      mount(ExtMessageView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(wrapper.find('[data-testid="message-tabs"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-tab-channels"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-tab-templates"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-tab-logs"]').exists()).toBe(true);

    // 首屏仅挂载 channels，不提前请求 templates/page 与 logs/page
    expect(wrapper.find('[data-testid="message-channel-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-template-table"]').exists()).toBe(false);
    expect(getSpy).not.toHaveBeenCalledWith(
      '/admin/ext/message/templates/page',
      expect.anything(),
    );
    expect(getSpy).not.toHaveBeenCalledWith('/admin/ext/message/logs/page', expect.anything());

    await wrapper.find('[data-testid="message-tab-templates"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="message-template-table"]').exists()).toBe(true);

    await wrapper.find('[data-testid="message-tab-logs"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="message-log-table"]').exists()).toBe(true);
  });

  it('enforces 5-permission matrix visibility for list-only and log-only roles', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/channels/options') {
        return createSampleChannelOptions();
      }
      if (url === '/admin/ext/message/templates/options') {
        return createSampleTemplateOptions();
      }
      if (url === '/admin/ext/message/channels/page') {
        return createPageResult([createSampleChannelItem()], 1);
      }
      if (url === '/admin/ext/message/templates/page') {
        return createPageResult([createSampleTemplateItem()], 1);
      }
      if (url === '/admin/ext/message/logs/page') {
        return createPageResult([createSampleLogItem()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const router = createExtMessageRouter();
    await router.push('/ext/message');
    await router.isReady();

    // 仅 ext:message:list：隐藏日志 Tab 与写操作按钮
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['msg_viewer'],
        permissions: ['ext:message:list'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const listOnlyWrapper = trackWrapper(
      mount(ExtMessageView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(listOnlyWrapper.find('[data-testid="message-tab-channels"]').exists()).toBe(true);
    expect(listOnlyWrapper.find('[data-testid="message-tab-templates"]').exists()).toBe(true);
    expect(listOnlyWrapper.find('[data-testid="message-tab-logs"]').exists()).toBe(false);
    expect(listOnlyWrapper.find('[data-testid="message-channel-create-btn"]').exists()).toBe(false);
    expect(listOnlyWrapper.find('[data-testid="message-channel-delete-btn-5101"]').exists()).toBe(
      false,
    );
    listOnlyWrapper.unmount();

    // 仅 ext:message:log：仅挂载发送记录 Tab 且不请求受限的渠道/模板接口
    getSpy.mockClear();
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({
        roles: ['msg_auditor'],
        permissions: ['ext:message:log'],
      }),
    );
    await useAuthStore().fetchUserInfo();

    const logOnlyWrapper = trackWrapper(
      mount(ExtMessageView, {
        global: {
          plugins: [pinia, router, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(logOnlyWrapper.find('[data-testid="message-tab-channels"]').exists()).toBe(false);
    expect(logOnlyWrapper.find('[data-testid="message-tab-logs"]').exists()).toBe(true);
    expect(logOnlyWrapper.find('[data-testid="message-log-table"]').exists()).toBe(true);
    expect(getSpy).not.toHaveBeenCalledWith(
      '/admin/ext/message/channels/page',
      expect.anything(),
    );
    expect(getSpy).not.toHaveBeenCalledWith(
      '/admin/ext/message/channels/options',
      expect.anything(),
    );
  });

  it('handles 5-type channel drawer, masked edit without secret echo, platformShared gating, connectivity test & deletion', async () => {
    const channelRow = createSampleChannelItem({ id: '5101' });
    const channelDetail = createSampleChannelDetail({
      id: '5101',
      channelType: 'DINGTALK',
      channelCode: 'ops_dingtalk',
      channelName: '告警钉钉群',
      secretStatus: {
        webhookUrlConfigured: true,
        webhookUrlMasked: 'https://oapi.dingtalk.com/robot/send?access_token=***9988',
        webhookSecretConfigured: true,
        accessKeySecretConfigured: false,
        passwordConfigured: false,
        accessTokenConfigured: false,
      },
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/channels/page') {
        return createPageResult([channelRow], 1);
      }
      if (url === '/admin/ext/message/channels/5101') {
        return channelDetail;
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/message/channels') {
          return createSampleChannelDetail({ id: '5109', channelType: 'SMS' });
        }
        if (url === '/admin/ext/message/channels/test') {
          return {
            logId: '7901',
            success: true,
            providerMsgId: 'ding-msg-01',
            errorCode: null,
            errorMessage: '连通性测试成功',
            durationMs: 64,
          } satisfies MessageChannelTestResultVO;
        }
        return null;
      }) as unknown as typeof adminHttpClient.post);

    const putSpy = vi
      .spyOn(adminHttpClient, 'put')
      .mockResolvedValue(channelDetail as unknown as never);
    const deleteSpy = vi.spyOn(adminHttpClient, 'delete').mockResolvedValue(undefined);
    vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
      'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
    );
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const tabWrapper = trackWrapper(
      mount(MessageChannelTab, {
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
    await nextTick();

    // 新建抽屉：验证 WECOM 不显示平台共享开关，切换至 SMS 后平台租户显示平台共享开关
    await tabWrapper.find('[data-testid="message-channel-create-btn"]').trigger('click');
    await flushPromises();
    expect(tabWrapper.find('[data-testid="message-channel-drawer"]').exists()).toBe(true);
    expect(
      tabWrapper.find('[data-testid="message-channel-platform-shared-switch"]').exists(),
    ).toBe(false);

    const drawerWrapper = tabWrapper.findComponent(MessageChannelFormDrawer);
    const drawerVm = drawerWrapper.vm as unknown as {
      form: {
        channelName: string;
        channelCode: string;
        channelType: string;
        supplier: string;
        accessKeySecret: string;
        platformShared: number;
      };
      handleChannelTypeChange: (nextType: 'WECOM' | 'SMS' | 'EMAIL') => void;
    };
    drawerVm.form.channelType = 'SMS';
    drawerVm.handleChannelTypeChange('SMS');
    await nextTick();

    expect(tabWrapper.find('[data-testid="message-channel-sms-supplier-select"]').exists()).toBe(
      true,
    );
    expect(
      tabWrapper.find('[data-testid="message-channel-platform-shared-switch"]').exists(),
    ).toBe(true);

    // 切换至非平台租户视角，立即隐藏平台共享兜底开关
    adminTenantManager.setTenantId('2001');
    await nextTick();
    expect(useTenantStore().activeTenantId).toBe('2001');
    expect(
      tabWrapper.find('[data-testid="message-channel-platform-shared-switch"]').exists(),
    ).toBe(false);
    adminTenantManager.setTenantId('0');
    await nextTick();

    // 删除按钮触发确认后调用 DELETE /channels/5101
    await tabWrapper.find('[data-testid="message-channel-delete-btn-5101"]').trigger('click');
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('/admin/ext/message/channels/5101');

    // 编辑态抽屉：脱敏摘要回显、留空不篡改密码、发起连通性测试展示结果
    const editDrawer = trackWrapper(
      mount(MessageChannelFormDrawer, {
        props: {
          modelValue: true,
          mode: 'edit',
          channelId: '5101',
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();

    // watch 需响应 modelValue=true 触发拉数，手动打开切换确保准备完成
    await editDrawer.setProps({ modelValue: false });
    await nextTick();
    await editDrawer.setProps({ modelValue: true });
    await flushPromises();

    const drawerText = editDrawer.find('[data-testid="message-channel-drawer"]').text();
    expect(drawerText).toContain('***9988');
    const webhookUrlWrapper = editDrawer.find('[data-testid="message-channel-webhook-url-input"]');
    const webhookUrlInput =
      webhookUrlWrapper.element.tagName.toLowerCase() === 'input'
        ? (webhookUrlWrapper.element as HTMLInputElement)
        : (webhookUrlWrapper.find('input').element as HTMLInputElement);
    expect(webhookUrlInput.value).toBe('');

    await editDrawer.find('[data-testid="message-channel-test-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/message/channels/test',
      expect.objectContaining({
        channelId: '5101',
        channelType: 'DINGTALK',
      }),
    );
    expect(editDrawer.find('[data-testid="message-channel-test-result"]').text()).toContain(
      '连通性测试通过',
    );

    await editDrawer.find('[data-testid="message-channel-form-submit"]').trigger('click');
    await flushPromises();
    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/message/channels/5101',
      expect.objectContaining({
        channelName: '告警钉钉群',
        secretConfig: expect.objectContaining({
          webhookUrl: null,
          webhookSecret: null,
        }),
      }),
    );
  });

  it('integrates U29 AtengTemplateEditor chip insertion, blocks dotted paths & calls sandboxed authoritative preview', async () => {
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/templates/page') {
        return createPageResult([createSampleTemplateItem()], 1);
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi
      .spyOn(adminHttpClient, 'post')
      .mockImplementation((async (url: string) => {
        if (url === '/admin/ext/message/templates/preview') {
          return {
            renderedSubject: '工单 SO20261213001 异常提醒',
            renderedContent: '<p>订单 &lt;b&gt;SO20261213001&lt;/b&gt;</p><p>${extraNote}</p>',
            renderedCard: null,
            missingVariables: ['extraNote'],
          } satisfies MessageTemplatePreviewVO;
        }
        return createSampleTemplateDetail();
      }) as unknown as typeof adminHttpClient.post);

    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const tabWrapper = trackWrapper(
      mount(MessageTemplateTab, {
        props: {
          channelOptions: createSampleChannelOptions(),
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

    expect(tabWrapper.find('[data-testid="message-template-send-btn-6101"]').exists()).toBe(true);

    await tabWrapper.find('[data-testid="message-template-create-btn"]').trigger('click');
    await flushPromises();
    expect(tabWrapper.find('[data-testid="message-template-drawer"]').exists()).toBe(true);
    expect(tabWrapper.find('[data-testid="message-template-editor"]').exists()).toBe(true);

    const drawerWrapper = tabWrapper.findComponent(MessageTemplateFormDrawer);
    const drawerVm = drawerWrapper.vm as unknown as {
      form: {
        templateName: string;
        templateCode: string;
        channelType: 'WECOM' | 'EMAIL';
        contentType: 'TEXT' | 'HTML';
        titleTemplate: string;
        contentTemplate: string;
        variableSchema: Array<{
          key: string;
          label: string;
          required: boolean;
          exampleValue: string;
          defaultValue: string;
        }>;
      };
      handleChannelTypeChange: (nextType: 'WECOM' | 'EMAIL') => void;
    };

    drawerVm.form.templateName = 'HTML 邮件模板';
    drawerVm.form.templateCode = 'html_mail_tpl';
    drawerVm.form.channelType = 'EMAIL';
    drawerVm.handleChannelTypeChange('EMAIL');
    drawerVm.form.contentType = 'HTML';
    drawerVm.form.titleTemplate = '工单 ${orderNo} 异常提醒';
    drawerVm.form.contentTemplate = '<p>订单 ';
    drawerVm.form.variableSchema = [
      {
        key: 'orderNo',
        label: '订单号',
        required: true,
        exampleValue: 'SO20261213001',
        defaultValue: '',
      },
      {
        key: 'extraNote',
        label: '补充说明',
        required: false,
        exampleValue: '',
        defaultValue: '',
      },
    ];
    await nextTick();

    // 点击芯片插入变量 ${orderNo}
    const chip = tabWrapper.find('[data-testid="message-template-var-chip-orderNo"]');
    expect(chip.exists()).toBe(true);
    await chip.trigger('click');
    await flushPromises();
    expect(drawerVm.form.contentTemplate).toContain('${orderNo}');

    // 插入非法嵌套路径 ${user.name} 时前端即时诊断告警并阻断提交
    drawerVm.form.contentTemplate = '<p>订单 ${orderNo} ${user.name}</p>';
    await nextTick();
    expect(tabWrapper.find('[data-testid="message-template-var-diagnostic"]').text()).toContain(
      'user.name',
    );
    await tabWrapper.find('[data-testid="message-template-form-submit"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalledWith('/admin/ext/message/templates', expect.anything());

    // 修正正文为合法变量，点击权威预览，校验 <iframe sandbox=""> 与缺失变量提示
    drawerVm.form.contentTemplate = '<p>订单 ${orderNo}</p><p>${extraNote}</p>';
    await nextTick();

    await tabWrapper.find('[data-testid="message-template-preview-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/message/templates/preview',
      expect.objectContaining({
        channelType: 'EMAIL',
        contentType: 'HTML',
      }),
    );
    const iframe = tabWrapper.find('[data-testid="message-template-preview-iframe"]');
    expect(iframe.exists()).toBe(true);
    expect(iframe.attributes('sandbox')).toBe('');
    expect(iframe.attributes('srcdoc')).toContain('${extraNote}');
    expect(tabWrapper.find('[data-testid="message-template-preview-missing"]').text()).toContain(
      'extraNote',
    );
  });

  it('enforces zero-PII recipient dropdown, <= 100 receiver limit, @all disabling in test mode & manual send receipt', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/recipient-users') {
        return [
          {
            userId: '2001',
            username: 'alice',
            nickname: '张三',
            deptId: '301',
            deptName: '运维部',
          },
        ] satisfies MessageRecipientUserVO[];
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue({
      batchId: 'test-9001',
      status: 'SUCCESS',
      totalCount: 1,
      successCount: 1,
      failedCount: 0,
      items: [
        {
          logId: '9001',
          receiverMasked: 'a***@example.com',
          success: true,
          errorCode: null,
          errorMessage: null,
        },
      ],
    } satisfies MessageSendResult as unknown as never);

    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);

    const wrapper = trackWrapper(
      mount(MessageSendDrawer, {
        props: {
          modelValue: true,
          initialTemplateId: '6101',
          templateOptions: createSampleTemplateOptions(),
          channelOptions: createSampleChannelOptions(),
        },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await wrapper.setProps({ modelValue: false });
    await nextTick();
    await wrapper.setProps({ modelValue: true });
    await flushPromises();

    expect(wrapper.find('[data-testid="message-send-drawer"]').exists()).toBe(true);
    expect(getSpy).toHaveBeenCalledWith('/admin/ext/message/recipient-users', expect.anything());

    const vm = wrapper.vm as unknown as {
      form: {
        templateId: string;
        isTest: boolean;
        explicitReceiversText: string;
        selectedUserIds: string[];
        mentionAll: boolean;
        variables: Record<string, string>;
      };
      recipientOptions: MessageRecipientUserVO[];
      formatRecipientLabel: (u: MessageRecipientUserVO) => string;
      handleTemplateChange: (id: string) => void;
    };

    const optionLabel = vm.formatRecipientLabel(vm.recipientOptions[0]!);
    expect(optionLabel).toContain('张三 (alice) · 运维部');
    expect(optionLabel).not.toMatch(/13\d{9}|@/);

    // 超过 100 个接收人本地阻断
    const overflowList = Array.from(
      { length: 101 },
      (_, idx) => `u${idx}@example.com`,
    ).join('\n');
    vm.form.explicitReceiversText = overflowList;
    vm.form.variables.orderNo = 'SO20261213001';
    await nextTick();
    expect(wrapper.find('[data-testid="message-send-receiver-count"]').text()).toContain('101 / 100');
    await wrapper.find('[data-testid="message-send-submit-btn"]').trigger('click');
    await flushPromises();
    expect(postSpy).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="message-send-form-error"]').text()).toContain('100');

    // 切至企微模板：试发态禁用 @all
    vm.handleTemplateChange('6102');
    await flushPromises();
    expect(
      wrapper.find('[data-testid="message-send-mention-all-switch"] input').attributes('disabled'),
    ).toBeDefined();

    // 切回邮件模板合法发送 1 人，展示批次脱敏回执
    vm.handleTemplateChange('6101');
    await flushPromises();
    vm.form.explicitReceiversText = '';
    vm.form.selectedUserIds = ['2001'];
    vm.form.variables.orderNo = 'SO20261213001';
    await nextTick();

    await wrapper.find('[data-testid="message-send-submit-btn"]').trigger('click');
    await flushPromises();

    expect(postSpy).toHaveBeenCalledWith(
      '/admin/ext/message/send',
      expect.objectContaining({
        templateId: '6101',
        userIds: ['2001'],
        isTest: true,
        variables: { orderNo: 'SO20261213001' },
      }),
    );
    expect(wrapper.find('[data-testid="message-send-result"]').text()).toContain('test-9001');
    expect(wrapper.find('[data-testid="message-send-result"]').text()).toContain('a***@example.com');
  });

  it('renders message log table, masked detail drawer & conditional confirmed immutable resend', async () => {
    const resendableLog = createSampleLogItem({
      id: '7101',
      canResend: true,
      retryCount: 1,
    });
    const closedLog = createSampleLogItem({
      id: '7102',
      status: 'SUCCESS',
      isTest: 1,
      canResend: false,
      retryCount: 0,
    });

    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/message/logs/page') {
        return createPageResult([resendableLog, closedLog], 2);
      }
      if (url === '/admin/ext/message/logs/7101') {
        return createSampleLogDetail();
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);

    const postSpy = vi.spyOn(adminHttpClient, 'post').mockResolvedValue(
      createSampleLogDetail({
        id: '7103',
        rootLogId: '7101',
        retryFromLogId: '7101',
        status: 'SUCCESS',
        retryCount: 2,
        retryResolved: 1,
        canResend: false,
      }) as unknown as never,
    );

    const confirmSpy = vi
      .spyOn(ElMessageBox, 'confirm')
      .mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({}) as never);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    await useAuthStore().fetchUserInfo();

    const wrapper = trackWrapper(
      mount(MessageLogTab, {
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

    expect(wrapper.find('[data-testid="message-log-table"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-log-detail-btn-7101"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-log-resend-btn-7101"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-log-resend-btn-7102"]').exists()).toBe(false);

    await wrapper.find('[data-testid="message-log-detail-btn-7101"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="message-log-detail-drawer"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="message-log-detail-snippet"]').text()).toContain(
      'SO20261213001',
    );

    await wrapper.find('[data-testid="message-log-resend-btn-7101"]').trigger('click');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith('/admin/ext/message/logs/7101/resend');
  });
});
