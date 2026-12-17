import type { CitationItem, RetrievedDocItem, SseEventHandler } from '@atengk/ai-chat-vue';
import { BusinessException, createStreamClient, type StreamClient } from '@atengk/core';
import { adminAuthManager, adminTenantManager, DEFAULT_TENANT_ID } from '@/utils/http';
import { getSolidLocale } from '@/utils/locale';
import { mapBackendCitationToChatItem } from '../aiHelper';
import type { AiChatMetaPayload, AiCitationVO } from '../api/types';

/**
 * AI 智能对话自定义 `StreamClient` 与命名 SSE 事件拦截适配器（对齐 U42/U43）：
 * 动态注入最新 `satoken-admin` / `X-Tenant-Id` / `Accept-Language`，拦截前置校验 JSON `Result` 错误信封，
 * 并精准消费 `meta` / `rag_retrieved` / `citation` 命名事件（其余交由 `@atengk/ai-chat-vue` 内置路由）。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/** 命名 SSE 流式对话端点路径。 */
export const AI_CHAT_STREAM_URL = '/admin/ext/ai/chat/stream';

/** 自定义流式响应头回调载荷。 */
export interface AiStreamResponseHeaders {
  streamId?: string;
  sessionId?: string;
}

/** 创建管理端自定义 `StreamClient` 的可选配置。 */
export interface CreateAiStreamClientOptions {
  /** 响应头捕获回调（第一时间提取 `X-Ai-Stream-Id` 与 `X-Ai-Session-Id`）。 */
  onResponseHeaders?: (headers: AiStreamResponseHeaders) => void;
  /** 可选自定义底层 `fetch`（供单测离线注入）。 */
  fetchImpl?: typeof fetch;
}

/** 命名 SSE 拦截器业务回调。 */
export interface AiSseEventCallbacks {
  /** 首帧 `event: meta` 到达时触发（保存取消用 `streamId` 与自动创建会话 `sessionId`）。 */
  onMeta?: (meta: AiChatMetaPayload) => void;
  /** `event: citation` 引用溯源到达时触发。 */
  onCitations?: (citations: CitationItem[]) => void;
}

/**
 * 动态生成管理端 SSE 鉴权、工作租户与语种请求头（避免长寿命实例固化旧令牌）。
 */
export function buildAiStreamAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = adminAuthManager.getToken();
  if (token) {
    headers['satoken-admin'] = token;
  }
  const tenantId = adminTenantManager.getTenantId() || DEFAULT_TENANT_ID;
  headers['X-Tenant-Id'] = tenantId;
  const locale = getSolidLocale();
  if (locale) {
    headers['Accept-Language'] = locale;
  }
  return headers;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonSafe(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function inspectJsonErrorResponse(response: Response): Promise<BusinessException | null> {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  const text = await response.clone().text();
  const parsed = parseJsonSafe(text);
  if (!isRecord(parsed)) {
    return null;
  }
  const rawCode = parsed.code;
  const numericCode = typeof rawCode === 'number' ? rawCode : Number(rawCode);
  if (Number.isFinite(numericCode) && numericCode === 200) {
    return null;
  }
  const code = Number.isFinite(numericCode) ? numericCode : response.status || 500;
  const msg =
    (typeof parsed.msg === 'string' && parsed.msg.trim()) ||
    (typeof parsed.message === 'string' && parsed.message.trim()) ||
    `流式请求失败（HTTP ${response.status}）`;
  const traceId = typeof parsed.traceId === 'string' ? parsed.traceId : undefined;
  return new BusinessException(code, msg, traceId, parsed);
}

/**
 * 构建带动态请求头工厂与前置 JSON 错误转译能力的 `StreamClient` 实例。
 */
export function createAiAdminStreamClient(
  options: CreateAiStreamClientOptions = {},
): StreamClient {
  const baseFetch =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const wrappedFetch: typeof fetch = async (input, init) => {
    const response = await baseFetch(input, init);
    const streamId = response.headers.get('x-ai-stream-id') ?? undefined;
    const sessionId = response.headers.get('x-ai-session-id') ?? undefined;
    if (streamId || sessionId) {
      options.onResponseHeaders?.({ streamId, sessionId });
    }

    // 后端前置配额/护栏/观察态校验失败时可能返回 200 或 4xx 的 JSON Result 信封
    const jsonErr = await inspectJsonErrorResponse(response);
    if (jsonErr) {
      if (jsonErr.code === 401 || response.status === 401) {
        adminAuthManager.handleUnauthorized();
      }
      throw jsonErr;
    }

    return response;
  };

  return createStreamClient({
    baseURL: import.meta.env.VITE_API_BASE_URL || '',
    authManager: adminAuthManager,
    tenantManager: adminTenantManager,
    defaultHeaders: () => buildAiStreamAuthHeaders(),
    defaultReconnect: false,
    fetch: wrappedFetch,
  });
}

function normalizeMetaPayload(raw: unknown): AiChatMetaPayload | null {
  if (!isRecord(raw)) {
    return null;
  }
  const streamId = raw.streamId !== undefined ? String(raw.streamId) : '';
  const sessionId = raw.sessionId !== undefined ? String(raw.sessionId) : '';
  if (!streamId || !sessionId) {
    return null;
  }
  return {
    streamId,
    sessionId,
    assistantId: raw.assistantId !== undefined ? String(raw.assistantId) : '',
    userMessageId: raw.userMessageId !== undefined ? String(raw.userMessageId) : '',
    assistantMessageId: raw.assistantMessageId !== undefined ? String(raw.assistantMessageId) : '',
    modelId: raw.modelId !== undefined ? String(raw.modelId) : '',
    modelCode: typeof raw.modelCode === 'string' ? raw.modelCode : '',
    modelName: typeof raw.modelName === 'string' ? raw.modelName : '',
    regenerated: Boolean(raw.regenerated),
    traceId: typeof raw.traceId === 'string' ? raw.traceId : undefined,
  };
}

function normalizeCitationList(raw: unknown): AiCitationVO[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const list: AiCitationVO[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    list.push({
      index: typeof item.index === 'number' ? item.index : list.length + 1,
      kbId: item.kbId !== undefined ? String(item.kbId) : '',
      kbName: typeof item.kbName === 'string' ? item.kbName : undefined,
      docId: item.docId !== undefined ? String(item.docId) : '',
      docName: typeof item.docName === 'string' ? item.docName : undefined,
      chunkId: item.chunkId !== undefined ? String(item.chunkId) : '',
      snippet: typeof item.snippet === 'string' ? item.snippet : '',
      score: typeof item.score === 'number' ? item.score : undefined,
    });
  }
  return list;
}

/**
 * 构建注入 `useAiChat({ onSseEvent })` 的命名 SSE 自定义拦截器。
 * 接管 `meta` / `rag_retrieved` / `citation` 保证雪花 ID 字符串化与 `docName` 字段无损映射；
 * `reasoning` / `text` / `guardrail_replaced` / `error` / `done` 交由底座路由器处理。
 */
export function createAiSseEventHandler(callbacks: AiSseEventCallbacks = {}): SseEventHandler {
  return (event, context) => {
    const eventName = event.event?.trim().toLowerCase() ?? '';
    if (eventName === 'meta') {
      const meta = normalizeMetaPayload(parseJsonSafe(event.data));
      if (meta) {
        if (meta.assistantMessageId) {
          context.assistantMessage.id = meta.assistantMessageId;
        }
        callbacks.onMeta?.(meta);
      }
      return true;
    }

    if (eventName === 'rag_retrieved') {
      const vos = normalizeCitationList(parseJsonSafe(event.data));
      const docs: RetrievedDocItem[] = vos.map(vo => ({
        docId: vo.docId,
        title: vo.docName || `文档 #${vo.docId}`,
        content: vo.snippet,
        snippet: vo.snippet,
        score: vo.score ?? undefined,
        metadata: {
          index: vo.index,
          kbId: vo.kbId,
          kbName: vo.kbName || '',
          chunkId: vo.chunkId,
        },
      }));
      context.assistantMessage.retrievedDocs = docs;
      return true;
    }

    if (eventName === 'citation') {
      const vos = normalizeCitationList(parseJsonSafe(event.data));
      const items = vos.map(mapBackendCitationToChatItem);
      context.assistantMessage.citations = items;
      callbacks.onCitations?.(items);
      return true;
    }

    return false;
  };
}
