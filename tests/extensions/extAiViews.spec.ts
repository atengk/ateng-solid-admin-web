import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineComponent, nextTick } from 'vue';
import type { ChatMessage } from '@atengk/ai-chat-vue';
import { createPageResult, type SseEvent } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, TeleportStub, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/api/auth';
import type { AdminProfileVO } from '@/api/auth';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extAiDescriptor from '@/modules/ext-ai';
import {
  AI_PERMS,
  AI_RESULT_CODE_MESSAGES,
  isMaskedApiKeySentinel,
  parseOptionalQuotaInput,
  validateAiKbUploadFile,
} from '@/modules/ext-ai/aiHelper';
import AiModelFormDrawer from '@/modules/ext-ai/components/AiModelFormDrawer.vue';
import {
  buildAiStreamAuthHeaders,
  createAiAdminStreamClient,
  createAiSseEventHandler,
} from '@/modules/ext-ai/composables/useAiStreamClient';
import ExtAiAssistantView from '@/modules/ext-ai/views/assistant/index.vue';
import ExtAiChatView from '@/modules/ext-ai/views/chat/index.vue';
import ExtAiKbView from '@/modules/ext-ai/views/kb/index.vue';
import ExtAiModelView from '@/modules/ext-ai/views/model/index.vue';
import ExtAiQuotaView from '@/modules/ext-ai/views/quota/index.vue';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-ai 自研管理端 62000 AI 中心五子页面、自定义 StreamClient 动态头与 SSE 分流、
 * 只写掩码更新、配额三态解析、代理拆包围栏及静态安全架构守卫测试（#314）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

vi.mock('@atengk/ai-chat-vue', async () => {
  const { ref } = await import('vue');
  return {
    AtengAiChat: defineComponent({
      name: 'AtengAiChat',
      props: {
        messages: { type: Array, default: () => [] },
        isStreaming: { type: Boolean, default: false },
        disabled: { type: Boolean, default: false },
        height: { type: String, default: '100%' },
      },
      template: '<div class="mock-ateng-ai-chat"><slot name="messages" /><slot name="input" /></div>',
    }),
    AtengChatMessage: defineComponent({
      name: 'AtengChatMessage',
      props: {
        message: { type: Object, required: true },
        isLast: { type: Boolean, default: false },
        isStreaming: { type: Boolean, default: false },
      },
      template:
        '<div class="mock-ateng-chat-message"><slot name="reasoning" :reasoning="message.reasoning || {}" /><slot name="content" :content="message.content" /><slot v-if="message.citations?.length" name="citations" :citations="message.citations" :message="message" /><slot name="toolbar" :message="message" /></div>',
    }),
    AtengMarkdownRenderer: defineComponent({
      name: 'AtengMarkdownRenderer',
      props: {
        content: { type: String, default: '' },
        isStreaming: { type: Boolean, default: false },
      },
      template: '<div class="mock-markdown">{{ content }}</div>',
    }),
    useAiChat: () => {
      const messages = ref<Array<Record<string, unknown>>>([]);
      const isStreaming = ref(false);
      return {
        messages,
        isStreaming,
        error: ref(null),
        sendMessage: vi.fn(async () => undefined),
        abort: vi.fn(),
        clearMessages: vi.fn(() => {
          messages.value = [];
        }),
        regenerate: vi.fn(async () => undefined),
      };
    },
  };
});
vi.mock('@atengk/ai-chat-vue/style.css', () => ({}));

const ADMIN_WEB_ROOT = resolve(__dirname, '../..');
const MODULE_ROOT = resolve(ADMIN_WEB_ROOT, 'src/modules/ext-ai');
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

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '100',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'aiadmin',
    nickname: 'AI 管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['ai'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-17 09:00:00',
    ...overrides,
  };
}

describe('ext-ai 62000 AI center, streaming adapter, masking & architecture guards (#314)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    localStorage.clear();
    pinia = createPinia();
    setActivePinia(pinia);
    adminAuthManager.setToken('token-ai-initial');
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

  it('registers descriptor, view keys, proxy/chunk fences, security rules & 1440px table column budgets', async () => {
    expect(extAiDescriptor.id).toBe('ai');
    const viewExpectations: Array<[string, string]> = [
      ['ext/ai/chat/index', 'ExtAiChat'],
      ['ext/ai/kb/index', 'ExtAiKb'],
      ['ext/ai/assistant/index', 'ExtAiAssistant'],
      ['ext/ai/model/index', 'ExtAiModel'],
      ['ext/ai/quota/index', 'ExtAiQuota'],
    ];
    for (const [key, expectedName] of viewExpectations) {
      const mod = (await resolveDynamicViewComponent(key)()) as { default?: { name?: string } };
      expect(mod.default?.name).toBe(expectedName);
    }

    const moduleFiles = collectModuleFiles(MODULE_ROOT);
    expect(moduleFiles.length).toBeGreaterThan(0);
    for (const filePath of moduleFiles) {
      const content = readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/\bas\s+any\b|@ts-expect-error|!important|\bv-html\b|innerHTML/);
      expect(content).not.toMatch(/(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/);
      expect(content).not.toMatch(/@\/modules\/ext-ai/);
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(content).not.toMatch(/['"`]mermaid['"`]/);
    }

    const viteConfig = readFileSync(resolve(ADMIN_WEB_ROOT, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toContain('EXT:AI_PROXY:START');
    expect(viteConfig).toContain('/admin/ext/ai/chat/stream');
    expect(viteConfig).toContain('300_000');
    expect(viteConfig).toContain('EXT:AI_CHUNK:START');
    expect(viteConfig).toContain('@atengk/ai-chat-vue');

    const nginxTpl = readFileSync(
      resolve(ADMIN_WEB_ROOT, 'deploy/docker/default.conf.template'),
      'utf8',
    );
    expect(nginxTpl).toContain('EXT:AI_PROXY:START');
    expect(nginxTpl).toContain('location = /admin/ext/ai/chat/stream');
    expect(nginxTpl).toContain('proxy_buffering off;');
    expect(nginxTpl).toContain('gzip off;');
    expect(nginxTpl).toContain('proxy_read_timeout 300s;');

    const tableBudgets = [
      { file: 'views/kb/index.vue', hidden: ['id', 'embeddingModelName', 'updateTime'] },
      { file: 'components/AiAssistantTab.vue', hidden: ['id', 'promptCode', 'updateTime'] },
      { file: 'components/AiPromptTab.vue', hidden: ['id', 'category', 'updateTime'] },
      { file: 'views/model/index.vue', hidden: ['id', 'baseUrl', 'updateTime'] },
      { file: 'components/AiQuotaPolicyTab.vue', hidden: ['id', 'remark', 'updateTime'] },
      { file: 'components/AiAuditLogTab.vue', hidden: ['id', 'traceId', 'errorMessage'] },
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

  it('validates aiHelper error codes, upload whitelist, apiKey masking & quota triple-state parsing', () => {
    expect(Object.keys(AI_RESULT_CODE_MESSAGES)).toHaveLength(26);
    expect(validateAiKbUploadFile({ name: 'doc.pdf', size: 1024 })).toBe('');
    expect(validateAiKbUploadFile({ name: 'legacy.doc', size: 1024 })).toContain('.pdf');
    expect(validateAiKbUploadFile({ name: 'big.md', size: 21 * 1024 * 1024 })).toContain('上限');

    expect(isMaskedApiKeySentinel('', 'sk-****1234')).toBe(true);
    expect(isMaskedApiKeySentinel('sk-****1234', 'sk-****1234')).toBe(true);
    expect(isMaskedApiKeySentinel('sk-real-new-key', 'sk-****1234')).toBe(false);

    expect(parseOptionalQuotaInput('')).toBeNull();
    expect(parseOptionalQuotaInput(null)).toBeNull();
    expect(parseOptionalQuotaInput('0')).toBe(0);
    expect(parseOptionalQuotaInput(500)).toBe(500);
    expect(Number.isNaN(parseOptionalQuotaInput('-1'))).toBe(true);
  });

  it('injects dynamic auth/tenant headers into custom StreamClient and translates HTTP 200 JSON envelopes', async () => {
    adminAuthManager.setToken('satoken-rotated');
    adminTenantManager.setTenantId('42');
    expect(buildAiStreamAuthHeaders()).toMatchObject({
      'satoken-admin': 'satoken-rotated',
      'X-Tenant-Id': '42',
    });

    const capturedHeaders: Record<string, string>[] = [];
    const client = createAiAdminStreamClient({
      fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedHeaders.push((init?.headers ?? {}) as Record<string, string>);
        return new Response(
          JSON.stringify({ code: 123023, msg: '个人配额已满', traceId: 'tr-1' }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }) as typeof fetch,
    });

    await expect(
      client.subscribe('/admin/ext/ai/chat/stream', { method: 'POST', body: { message: 'hi' } }),
    ).rejects.toMatchObject({ code: 123023, msg: '个人配额已满' });
    expect(capturedHeaders[0]?.['satoken-admin']).toBe('satoken-rotated');
    expect(capturedHeaders[0]?.['X-Tenant-Id']).toBe('42');

    const onMeta = vi.fn();
    const handler = createAiSseEventHandler({ onMeta });
    const msg: ChatMessage = {
      id: 'tmp',
      role: 'assistant',
      status: 'streaming',
      content: '',
      createdAt: 0,
    };
    const ctx = {
      assistantMessage: msg,
      feedText: vi.fn(),
      feedReasoning: vi.fn(),
      replaceContent: vi.fn(),
      setError: vi.fn(),
    };
    const metaEvent: SseEvent = {
      event: 'meta',
      data: JSON.stringify({
        streamId: 's-1',
        sessionId: '10001',
        assistantMessageId: '20002',
        modelId: '30003',
      }),
    };
    expect(handler(metaEvent, ctx)).toBe(true);
    expect(onMeta).toHaveBeenCalledWith(expect.objectContaining({ streamId: 's-1', sessionId: '10001' }));
    expect(msg.id).toBe('20002');
    expect(
      handler(
        {
          event: 'citation',
          data: JSON.stringify([{ index: 1, kbId: '1', docId: '2', docName: '制度.pdf', chunkId: '3', snippet: '摘录' }]),
        },
        ctx,
      ),
    ).toBe(true);
    expect(msg.citations?.[0]?.title).toBe('制度.pdf');
    expect(handler({ event: 'text', data: '你好' }, ctx)).toBe(false);
  });

  it('hides all 5 AI pages and sends zero requests when extension ai is disabled', async () => {
    const getSpy = vi.spyOn(adminHttpClient, 'get');
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile({ enabledExtensions: [] }));
    await useAuthStore().fetchUserInfo();

    for (const [comp, testId] of [
      [ExtAiChatView, 'ext-ai-chat-page'],
      [ExtAiKbView, 'ext-ai-kb-page'],
      [ExtAiAssistantView, 'ext-ai-assistant-page'],
      [ExtAiModelView, 'ext-ai-model-page'],
      [ExtAiQuotaView, 'ext-ai-quota-page'],
    ] as const) {
      const wrapper = trackWrapper(
        mount(comp, {
          global: { plugins: [pinia, ElementPlus, AtengElementPlus, atengVue] },
        }),
      );
      await flushPromises();
      expect(wrapper.find(`[data-testid="${testId}"]`).exists()).toBe(false);
    }
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('renders chat page with symmetric data-testid markers and zero attachment upload controls', async () => {
    vi.spyOn(adminHttpClient, 'get').mockImplementation((async (url: string) => {
      if (url === '/admin/ext/ai/assistants/available') {
        return [{ id: '1', assistantCode: 'default', assistantName: '通用助手', builtIn: true, suggestedQuestions: ['如何请假？'], historyTurns: 6 }];
      }
      if (url === '/admin/ext/ai/models/options') {
        return [{ id: '10', modelCode: 'gpt', modelName: 'GPT', modelType: 'CHAT', providerCode: 'MOCK', supportsReasoning: true, inputPricePerMillion: 0, outputPricePerMillion: 0, platformShared: false, shared: false }];
      }
      if (url === '/admin/ext/ai/sessions/page') {
        return createPageResult([], 0);
      }
      if (url === '/admin/ext/ai/quotas/my-summary') {
        return { tenantId: '0', userId: '100', userDailyRequestsUsed: 2, userDailyRequestsLimit: 100 };
      }
      return null;
    }) as unknown as typeof adminHttpClient.get);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile({ permissions: [AI_PERMS.CHAT_USE] }));
    await useAuthStore().fetchUserInfo();

    const wrapper = trackWrapper(
      mount(ExtAiChatView, {
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await flushPromises();
    await nextTick();

    expect(wrapper.find('[data-testid="ext-ai-chat-page"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ai-chat-session-list"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ai-chat-new-session-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ai-chat-assistant-select"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ai-chat-quota-badge"]').text()).toContain('98');
    expect(wrapper.find('[data-testid="ai-chat-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ai-chat-send-btn"]').exists()).toBe(true);
    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
  });

  it('omits apiKey when left blank during model edit so existing ciphertext is preserved', async () => {
    vi.spyOn(adminHttpClient, 'get').mockResolvedValue({
      id: '9001',
      tenantId: '0',
      modelCode: 'mock_chat',
      modelName: 'Mock Chat',
      modelType: 'CHAT',
      providerCode: 'MOCK',
      baseUrl: 'https://mock.example.com/v1',
      modelIdentifier: 'mock-gpt',
      apiKeyMasked: 'sk-****1234',
      hasApiKey: true,
      customHeaderKeys: [],
      maxContextTokens: 8192,
      supportsReasoning: true,
      inputPricePerMillion: 0,
      outputPricePerMillion: 0,
      timeoutSeconds: 60,
      platformShared: false,
      shared: false,
      canManage: true,
      status: 0,
      enabled: true,
      version: 1,
    });
    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue({});
    vi.spyOn(ElMessage, 'success').mockImplementation(() => ({ close: () => undefined }));

    const wrapper = trackWrapper(
      mount(AiModelFormDrawer, {
        props: { modelValue: false, mode: 'edit', modelId: '9001' },
        global: {
          plugins: [pinia, ElementPlus, AtengElementPlus, atengVue],
          stubs: { Teleport: TeleportStub },
        },
      }),
    );
    await wrapper.setProps({ modelValue: true });
    await flushPromises();

    const vm = wrapper.vm as unknown as { handleSubmit: () => Promise<void> };
    await vm.handleSubmit();
    await flushPromises();

    expect(putSpy).toHaveBeenCalledTimes(1);
    const payload = putSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.apiKey).toBeUndefined();
  });
});
