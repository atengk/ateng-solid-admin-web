import { createPageResult, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';
import { sanitizeAiDirectUploadHeaders } from '../aiHelper';
import type {
  AiAssistantCreateRequest,
  AiAssistantDetailVO,
  AiAssistantPageItemVO,
  AiAssistantPageQuery,
  AiAssistantUpdateRequest,
  AiAssistantAvailableVO,
  AiAuditLogPageQuery,
  AiAuditLogVO,
  AiAuditSummaryQuery,
  AiAuditSummaryVO,
  AiKbChunkPageQuery,
  AiKbChunkUpdateRequest,
  AiKbChunkVO,
  AiKbCreateRequest,
  AiKbDetailVO,
  AiKbDocPageQuery,
  AiKbDocUploadCommitRequest,
  AiKbDocUploadInitRequest,
  AiKbDocVO,
  AiKbManualDocCreateRequest,
  AiKbOptionVO,
  AiKbPageItemVO,
  AiKbPageQuery,
  AiKbRebuildRequest,
  AiKbSearchTestRequest,
  AiKbSearchTestVO,
  AiKbUpdateRequest,
  AiKbUploadInitVO,
  AiKbUploadPartVO,
  AiMessageVO,
  AiModelCreateRequest,
  AiModelDetailVO,
  AiModelOptionVO,
  AiModelPageItemVO,
  AiModelPageQuery,
  AiModelTestResultVO,
  AiModelType,
  AiModelUpdateRequest,
  AiPromptCloneRequest,
  AiPromptCreateRequest,
  AiPromptOptionVO,
  AiPromptPageItemVO,
  AiPromptPageQuery,
  AiPromptPromoteRequest,
  AiPromptUpdateRequest,
  AiPromptVersionVO,
  AiQuotaMySummaryVO,
  AiQuotaPolicyUpsertRequest,
  AiQuotaPolicyVO,
  AiSessionCreateRequest,
  AiSessionPageQuery,
  AiSessionUpdateRequest,
  AiSessionVO,
  AiStatusUpdateRequest,
} from './types';

export * from './types';

/**
 * AI 知识库与企业助手后端 `/admin/ext/ai/**` 强类型 REST API 封装。
 * 所有集合与分页响应均保底空数组，大文件分片上传、重建与探活采用 60s 局部超时。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/** 重型操作（分片上传、模型探活、索引重建、召回测试）局部超时（毫秒）。 */
export const AI_HEAVY_REQUEST_TIMEOUT_MS = 60_000;

/* ==================== 1. 模型管理 ==================== */

/** 分页查询可见 AI 模型（含平台只读共享模型）。 */
export async function getAiModelPage(
  params?: AiModelPageQuery,
): Promise<PageResult<AiModelPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<AiModelPageItemVO>>(
    '/admin/ext/ai/models/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询启用且可见的模型轻量选项。 */
export async function getAiModelOptions(modelType?: AiModelType): Promise<AiModelOptionVO[]> {
  const list = await adminHttpClient.get<AiModelOptionVO[]>('/admin/ext/ai/models/options', {
    params: modelType ? { modelType } : undefined,
  });
  return list ?? [];
}

/** 查询单个模型详情（仅含掩码与头键名）。 */
export async function getAiModelDetail(id: string): Promise<AiModelDetailVO> {
  return adminHttpClient.get<AiModelDetailVO>(
    `/admin/ext/ai/models/${encodeURIComponent(id.trim())}`,
  );
}

/** 新建 AI 模型。 */
export async function createAiModel(payload: AiModelCreateRequest): Promise<AiModelDetailVO> {
  return adminHttpClient.post<AiModelDetailVO, AiModelCreateRequest>(
    '/admin/ext/ai/models',
    payload,
  );
}

/** 更新 AI 模型（只写掩码留空不回传 `apiKey` 即保留原密文）。 */
export async function updateAiModel(
  id: string,
  payload: AiModelUpdateRequest,
): Promise<AiModelDetailVO> {
  return adminHttpClient.put<AiModelDetailVO, AiModelUpdateRequest>(
    `/admin/ext/ai/models/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/** 切换模型启用/停用状态。 */
export async function updateAiModelStatus(
  id: string,
  payload: AiStatusUpdateRequest,
): Promise<AiModelDetailVO> {
  return adminHttpClient.put<AiModelDetailVO, AiStatusUpdateRequest>(
    `/admin/ext/ai/models/${encodeURIComponent(id.trim())}/status`,
    payload,
  );
}

/** 批量删除 AI 模型。 */
export async function deleteAiModels(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/ai/models/${pathIds}`);
}

/** 仅对已保存模型 ID 发起受限连通性探活。 */
export async function testAiModel(id: string): Promise<AiModelTestResultVO> {
  return adminHttpClient.post<AiModelTestResultVO>(
    `/admin/ext/ai/models/${encodeURIComponent(id.trim())}/test`,
    undefined,
    { timeout: AI_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/* ==================== 2. 版本化提示词 ==================== */

/** 分页查询聚合提示词列表。 */
export async function getAiPromptPage(
  params?: AiPromptPageQuery,
): Promise<PageResult<AiPromptPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<AiPromptPageItemVO>>(
    '/admin/ext/ai/prompts/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询同编码全部历史版本。 */
export async function getAiPromptVersions(
  code: string,
  platformShared?: boolean,
): Promise<AiPromptVersionVO[]> {
  const list = await adminHttpClient.get<AiPromptVersionVO[]>(
    `/admin/ext/ai/prompts/${encodeURIComponent(code.trim())}/versions`,
    {
      params: platformShared !== undefined ? { platformShared } : undefined,
    },
  );
  return list ?? [];
}

/** 查询可绑定的启用提示词选项。 */
export async function getAiPromptOptions(): Promise<AiPromptOptionVO[]> {
  const list = await adminHttpClient.get<AiPromptOptionVO[]>('/admin/ext/ai/prompts/options');
  return list ?? [];
}

/** 新建或追加提示词版本。 */
export async function createAiPrompt(payload: AiPromptCreateRequest): Promise<AiPromptVersionVO> {
  return adminHttpClient.post<AiPromptVersionVO, AiPromptCreateRequest>(
    '/admin/ext/ai/prompts',
    payload,
  );
}

/** 编辑指定提示词版本。 */
export async function updateAiPrompt(
  id: string,
  payload: AiPromptUpdateRequest,
): Promise<AiPromptVersionVO> {
  return adminHttpClient.put<AiPromptVersionVO, AiPromptUpdateRequest>(
    `/admin/ext/ai/prompts/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/** 发布或回滚提示词版本为 `PROD` 或 `CANARY`。 */
export async function promoteAiPrompt(
  id: string,
  payload?: AiPromptPromoteRequest,
): Promise<AiPromptVersionVO> {
  return adminHttpClient.post<AiPromptVersionVO, AiPromptPromoteRequest>(
    `/admin/ext/ai/prompts/${encodeURIComponent(id.trim())}/promote`,
    payload ?? { targetLabel: 'PROD' },
  );
}

/** 一键克隆平台共享提示词至本租户。 */
export async function cloneAiPrompt(
  id: string,
  payload?: AiPromptCloneRequest,
): Promise<AiPromptVersionVO> {
  return adminHttpClient.post<AiPromptVersionVO, AiPromptCloneRequest>(
    `/admin/ext/ai/prompts/${encodeURIComponent(id.trim())}/clone`,
    payload ?? {},
  );
}

/** 删除指定提示词版本。 */
export async function deleteAiPrompt(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`/admin/ext/ai/prompts/${encodeURIComponent(id.trim())}`);
}

/* ==================== 3. 知识库与召回测试 ==================== */

/** 分页查询可见知识库列表。 */
export async function getAiKbPage(params?: AiKbPageQuery): Promise<PageResult<AiKbPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<AiKbPageItemVO>>('/admin/ext/ai/kbs/page', {
    params,
  });
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询当前调用人可见且启用的知识库选项。 */
export async function getAiKbOptions(): Promise<AiKbOptionVO[]> {
  const list = await adminHttpClient.get<AiKbOptionVO[]>('/admin/ext/ai/kbs/options');
  return list ?? [];
}

/** 查询知识库详情与容量指标。 */
export async function getAiKbDetail(id: string): Promise<AiKbDetailVO> {
  return adminHttpClient.get<AiKbDetailVO>(`/admin/ext/ai/kbs/${encodeURIComponent(id.trim())}`);
}

/** 新建知识库。 */
export async function createAiKb(payload: AiKbCreateRequest): Promise<AiKbDetailVO> {
  return adminHttpClient.post<AiKbDetailVO, AiKbCreateRequest>('/admin/ext/ai/kbs', payload);
}

/** 更新知识库常规配置与可见性。 */
export async function updateAiKb(id: string, payload: AiKbUpdateRequest): Promise<AiKbDetailVO> {
  return adminHttpClient.put<AiKbDetailVO, AiKbUpdateRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/** 触发异步换模或索引版本原子重建。 */
export async function rebuildAiKb(
  id: string,
  payload?: AiKbRebuildRequest,
): Promise<AiKbDetailVO> {
  return adminHttpClient.post<AiKbDetailVO, AiKbRebuildRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(id.trim())}/rebuild`,
    payload ?? {},
    { timeout: AI_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/** 批量删除知识库。 */
export async function deleteAiKbs(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/ai/kbs/${pathIds}`);
}

/** 执行单知识库混合召回命中测试。 */
export async function searchTestAiKb(
  id: string,
  payload: AiKbSearchTestRequest,
): Promise<AiKbSearchTestVO> {
  return adminHttpClient.post<AiKbSearchTestVO, AiKbSearchTestRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(id.trim())}/search-test`,
    payload,
    { timeout: AI_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/* ==================== 4. 文档三模上传与切片微调 ==================== */

/** 初始化知识库文档上传会话（<= 20MB，5 类白名单）。 */
export async function initAiKbDocUpload(
  kbId: string,
  payload: AiKbDocUploadInitRequest,
  signal?: AbortSignal,
): Promise<AiKbUploadInitVO> {
  return adminHttpClient.post<AiKbUploadInitVO, AiKbDocUploadInitRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(kbId.trim())}/docs/upload-init`,
    payload,
    { signal },
  );
}

/** 纯净直传二进制块至对象存储预签名 URL（严禁携带管理端鉴权头与 Cookie）。 */
export async function putAiKbPresignedChunk(
  uploadUrl: string,
  payload: Blob,
  rawHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const headers = sanitizeAiDirectUploadHeaders(rawHeaders);
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    body: payload,
    headers,
    signal,
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error(`对象存储直传失败（HTTP ${response.status}）`);
  }
}

/** 经服务端二进制代理通道上传单个分片（<= 4MB）。 */
export async function uploadAiKbProxyPart(
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<AiKbUploadPartVO> {
  return adminHttpClient.put<AiKbUploadPartVO, Blob>(
    `/admin/ext/ai/kbs/upload-parts/${encodeURIComponent(uploadToken.trim())}/${partNumber}`,
    chunk,
    {
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: AI_HEAVY_REQUEST_TIMEOUT_MS,
      signal: options?.signal,
      onUploadProgress: options?.onUploadProgress
        ? event => {
            const total = event.total ?? chunk.size;
            options.onUploadProgress?.(event.loaded, total);
          }
        : undefined,
    },
  );
}

/** 一步提交消费上传令牌并触发异步文档摄取。 */
export async function commitAiKbDocUpload(
  kbId: string,
  payload: AiKbDocUploadCommitRequest,
  signal?: AbortSignal,
): Promise<AiKbDocVO> {
  return adminHttpClient.post<AiKbDocVO, AiKbDocUploadCommitRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(kbId.trim())}/docs/upload-commit`,
    payload,
    { timeout: AI_HEAVY_REQUEST_TIMEOUT_MS, signal },
  );
}

/** 直接录入纯文本 / Markdown 手工 FAQ 文档。 */
export async function createAiKbManualDoc(
  kbId: string,
  payload: AiKbManualDocCreateRequest,
): Promise<AiKbDocVO> {
  return adminHttpClient.post<AiKbDocVO, AiKbManualDocCreateRequest>(
    `/admin/ext/ai/kbs/${encodeURIComponent(kbId.trim())}/docs/manual`,
    payload,
  );
}

/** 分页查询指定知识库文档列表。 */
export async function getAiKbDocPage(
  kbId: string,
  params?: AiKbDocPageQuery,
): Promise<PageResult<AiKbDocVO>> {
  const page = await adminHttpClient.get<PageResult<AiKbDocVO>>(
    `/admin/ext/ai/kbs/${encodeURIComponent(kbId.trim())}/docs/page`,
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 重试摄取失败的知识库文档。 */
export async function retryAiKbDoc(docId: string): Promise<AiKbDocVO> {
  return adminHttpClient.post<AiKbDocVO>(
    `/admin/ext/ai/kbs/docs/${encodeURIComponent(docId.trim())}/retry`,
  );
}

/** 删除指定知识库文档。 */
export async function deleteAiKbDoc(docId: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `/admin/ext/ai/kbs/docs/${encodeURIComponent(docId.trim())}`,
  );
}

/** 分页检视文档当前激活版本切片。 */
export async function getAiKbChunkPage(
  docId: string,
  params?: AiKbChunkPageQuery,
): Promise<PageResult<AiKbChunkVO>> {
  const page = await adminHttpClient.get<PageResult<AiKbChunkVO>>(
    `/admin/ext/ai/kbs/docs/${encodeURIComponent(docId.trim())}/chunks/page`,
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 在线编辑单切片正文或切换启停态（正文变化自动重算向量）。 */
export async function updateAiKbChunk(
  chunkId: string,
  payload: AiKbChunkUpdateRequest,
): Promise<AiKbChunkVO> {
  return adminHttpClient.put<AiKbChunkVO, AiKbChunkUpdateRequest>(
    `/admin/ext/ai/kbs/chunks/${encodeURIComponent(chunkId.trim())}`,
    payload,
    { timeout: AI_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/* ==================== 5. 企业助手 ==================== */

/** 分页查询企业助手管理列表。 */
export async function getAiAssistantPage(
  params?: AiAssistantPageQuery,
): Promise<PageResult<AiAssistantPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<AiAssistantPageItemVO>>(
    '/admin/ext/ai/assistants/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 获取当前用户可见且启用的企业助手列表。 */
export async function getAiAvailableAssistants(): Promise<AiAssistantAvailableVO[]> {
  const list = await adminHttpClient.get<AiAssistantAvailableVO[]>(
    '/admin/ext/ai/assistants/available',
  );
  return list ?? [];
}

/** 查询单个助手详情。 */
export async function getAiAssistantDetail(id: string): Promise<AiAssistantDetailVO> {
  return adminHttpClient.get<AiAssistantDetailVO>(
    `/admin/ext/ai/assistants/${encodeURIComponent(id.trim())}`,
  );
}

/** 新建企业助手。 */
export async function createAiAssistant(
  payload: AiAssistantCreateRequest,
): Promise<AiAssistantDetailVO> {
  return adminHttpClient.post<AiAssistantDetailVO, AiAssistantCreateRequest>(
    '/admin/ext/ai/assistants',
    payload,
  );
}

/** 编辑企业助手。 */
export async function updateAiAssistant(
  id: string,
  payload: AiAssistantUpdateRequest,
): Promise<AiAssistantDetailVO> {
  return adminHttpClient.put<AiAssistantDetailVO, AiAssistantUpdateRequest>(
    `/admin/ext/ai/assistants/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/** 切换助手启停状态。 */
export async function updateAiAssistantStatus(
  id: string,
  payload: AiStatusUpdateRequest,
): Promise<AiAssistantDetailVO> {
  return adminHttpClient.put<AiAssistantDetailVO, AiStatusUpdateRequest>(
    `/admin/ext/ai/assistants/${encodeURIComponent(id.trim())}/status`,
    payload,
  );
}

/** 批量删除企业助手。 */
export async function deleteAiAssistants(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/ai/assistants/${pathIds}`);
}

/* ==================== 6. 个人会话与流式取消 ==================== */

/** 分页查询本人个人会话列表。 */
export async function getAiSessionPage(
  params?: AiSessionPageQuery,
): Promise<PageResult<AiSessionVO>> {
  const page = await adminHttpClient.get<PageResult<AiSessionVO>>(
    '/admin/ext/ai/sessions/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询本人指定会话有效单线历史消息。 */
export async function getAiSessionMessages(sessionId: string): Promise<AiMessageVO[]> {
  const list = await adminHttpClient.get<AiMessageVO[]>(
    `/admin/ext/ai/sessions/${encodeURIComponent(sessionId.trim())}/messages`,
  );
  return list ?? [];
}

/** 新建个人空白会话。 */
export async function createAiSession(payload?: AiSessionCreateRequest): Promise<AiSessionVO> {
  return adminHttpClient.post<AiSessionVO, AiSessionCreateRequest>(
    '/admin/ext/ai/sessions',
    payload ?? {},
  );
}

/** 更新个人会话（重命名、置顶、临时模型覆盖）。 */
export async function updateAiSession(
  sessionId: string,
  payload: AiSessionUpdateRequest,
): Promise<AiSessionVO> {
  return adminHttpClient.put<AiSessionVO, AiSessionUpdateRequest>(
    `/admin/ext/ai/sessions/${encodeURIComponent(sessionId.trim())}`,
    payload,
  );
}

/** 删除本人个人会话。 */
export async function deleteAiSession(sessionId: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `/admin/ext/ai/sessions/${encodeURIComponent(sessionId.trim())}`,
  );
}

/** 主动中止本人当前在途流式生成任务（跨节点 Pub/Sub 同步取消）。 */
export async function cancelAiChatStream(streamId: string): Promise<void> {
  const safeId = streamId.trim();
  if (!safeId) {
    return;
  }
  await adminHttpClient.post<void>(`/admin/ext/ai/chat/cancel/${encodeURIComponent(safeId)}`);
}

/* ==================== 7. 双层硬配额与只读审计 ==================== */

/** 查询当前租户全部配额策略。 */
export async function getAiQuotaPolicies(): Promise<AiQuotaPolicyVO[]> {
  const list = await adminHttpClient.get<AiQuotaPolicyVO[]>('/admin/ext/ai/quotas/policies');
  return list ?? [];
}

/** 查询当前登录用户与租户实时配额摘要。 */
export async function getAiMyQuotaSummary(modelId?: string): Promise<AiQuotaMySummaryVO> {
  return adminHttpClient.get<AiQuotaMySummaryVO>('/admin/ext/ai/quotas/my-summary', {
    params: modelId ? { modelId } : undefined,
  });
}

/** 幂等新建或更新配额策略。 */
export async function upsertAiQuotaPolicy(
  payload: AiQuotaPolicyUpsertRequest,
): Promise<AiQuotaPolicyVO> {
  return adminHttpClient.put<AiQuotaPolicyVO, AiQuotaPolicyUpsertRequest>(
    '/admin/ext/ai/quotas/policies',
    payload,
  );
}

/** 物理删除指定配额策略（恢复租户默认基线）。 */
export async function deleteAiQuotaPolicy(id: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `/admin/ext/ai/quotas/policies/${encodeURIComponent(id.trim())}`,
  );
}

/** 只读分页查询脱敏调用审计流水。 */
export async function getAiAuditLogPage(
  params?: AiAuditLogPageQuery,
): Promise<PageResult<AiAuditLogVO>> {
  const page = await adminHttpClient.get<PageResult<AiAuditLogVO>>(
    '/admin/ext/ai/audit/logs/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/** 查询租户维度调用次数、Token 与费用汇总。 */
export async function getAiAuditSummary(params?: AiAuditSummaryQuery): Promise<AiAuditSummaryVO> {
  return adminHttpClient.get<AiAuditSummaryVO>('/admin/ext/ai/audit/summary', { params });
}
