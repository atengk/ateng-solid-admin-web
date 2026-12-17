import type { PageQuery } from '@atengk/core';

/**
 * AI 知识库与企业助手（ext-ai）强类型接口契约定义。
 * 严格对齐后端 `/admin/ext/ai/**` 9 个控制器 Request/VO/Enum，所有雪花主键与租户标识均为 `string`。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/** AI 模型类型。 */
export type AiModelType = 'CHAT' | 'EMBEDDING' | 'RERANK';

/** AI 模型厂商协议编码。 */
export type AiProviderCode =
  | 'OPENAI_COMPATIBLE'
  | 'DEEPSEEK'
  | 'DASHSCOPE'
  | 'OLLAMA'
  | 'VLLM'
  | 'MOCK';

/** 重排模型协议。 */
export type AiRerankProtocol = 'AUTO' | 'OPENAI_COMPATIBLE' | 'DASHSCOPE';

/** 提示词版本标签。 */
export type AiPromptLabel = 'DRAFT' | 'CANARY' | 'PROD';

/** 知识库检索模式。 */
export type AiKbRetrievalMode = 'HYBRID' | 'BM25_ONLY';

/** 知识库文档分块策略。 */
export type AiKbSplitterType = 'RECURSIVE' | 'MARKDOWN_HEADER';

/** 知识库索引重建状态。 */
export type AiKbRebuildStatus = 'IDLE' | 'REBUILDING' | 'FAILED';

/** 知识库与企业助手可见性范围。 */
export type AiVisibilityScope = 'ALL_TENANT' | 'SPECIFIED_DEPT_ROLE' | 'PRIVATE';

/** 知识库文档来源类型。 */
export type AiKbDocSourceType = 'FILE' | 'MANUAL_TEXT';

/** 知识库文档格式白名单。 */
export type AiKbFileFormat = 'PDF' | 'DOCX' | 'XLSX' | 'TXT' | 'MD';

/** 知识库文档摄取状态。 */
export type AiKbDocParseStatus = 'PENDING' | 'INDEXING' | 'READY' | 'FAILED';

/** 知识库文档三模上传模式。 */
export type AiKbUploadMode = 'PRESIGNED_SINGLE' | 'PRESIGNED_MULTIPART' | 'SERVER_PROXY';

/** 配额策略作用域。 */
export type AiQuotaScopeType = 'TENANT_DEFAULT' | 'USER_OVERRIDE';

/** AI 审计调用来源。 */
export type AiAuditInvokeSource =
  | 'CHAT_STREAM'
  | 'SPI_CHAT'
  | 'SPI_SEARCH'
  | 'MODEL_TEST'
  | 'KB_INGEST';

/** AI 审计执行状态。 */
export type AiAuditStatus = 'SUCCESS' | 'CANCELLED' | 'CLIENT_ABORTED' | 'ERROR';

/** 通用启停状态更新请求（0 启用，1 停用）。 */
export interface AiStatusUpdateRequest {
  status?: number;
  enabled?: boolean;
}

/* ==================== 模型管理 ==================== */

/** 模型分页查询入参。 */
export interface AiModelPageQuery extends PageQuery {
  modelCode?: string;
  modelName?: string;
  modelType?: AiModelType;
  providerCode?: AiProviderCode;
  status?: number;
  sourceScope?: string;
}

/** 模型分页列表项视图。 */
export interface AiModelPageItemVO {
  id: string;
  tenantId: string;
  modelCode: string;
  modelName: string;
  modelType: AiModelType;
  providerCode: AiProviderCode;
  baseUrl: string;
  modelIdentifier: string;
  apiKeyMasked?: string | null;
  hasApiKey: boolean;
  customHeaderKeys: string[];
  embeddingDimension?: number | null;
  rerankProtocol?: AiRerankProtocol | null;
  maxContextTokens: number;
  supportsReasoning: boolean;
  inputPricePerMillion: string | number;
  outputPricePerMillion: string | number;
  timeoutSeconds: number;
  platformShared: boolean;
  shared: boolean;
  canManage: boolean;
  status: number;
  enabled: boolean;
  remark?: string | null;
  createTime?: string;
  updateTime?: string;
}

/** 模型详情视图（严禁包含明文 apiKey 或附加头值）。 */
export interface AiModelDetailVO extends AiModelPageItemVO {
  version: number;
  createBy?: string;
}

/** 模型轻量下拉选项视图。 */
export interface AiModelOptionVO {
  id: string;
  modelCode: string;
  modelName: string;
  modelType: AiModelType;
  providerCode: AiProviderCode;
  embeddingDimension?: number | null;
  supportsReasoning: boolean;
  inputPricePerMillion: string | number;
  outputPricePerMillion: string | number;
  platformShared: boolean;
  shared: boolean;
}

/** 新建模型请求体。 */
export interface AiModelCreateRequest {
  modelCode: string;
  modelName: string;
  modelType: AiModelType;
  providerCode: AiProviderCode;
  baseUrl: string;
  modelIdentifier: string;
  apiKey: string;
  customHeaders?: Record<string, string>;
  embeddingDimension?: number | null;
  rerankProtocol?: AiRerankProtocol | null;
  maxContextTokens?: number;
  supportsReasoning?: boolean;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  timeoutSeconds?: number;
  platformShared?: boolean;
  status?: number;
  enabled?: boolean;
  remark?: string;
}

/** 更新模型请求体（留空 apiKey 保持原密文不回传）。 */
export interface AiModelUpdateRequest {
  modelName?: string;
  providerCode?: AiProviderCode;
  baseUrl?: string;
  modelIdentifier?: string;
  apiKey?: string;
  customHeaders?: Record<string, string>;
  removeHeaderKeys?: string[];
  clearCustomHeaders?: boolean;
  embeddingDimension?: number | null;
  rerankProtocol?: AiRerankProtocol | null;
  maxContextTokens?: number;
  supportsReasoning?: boolean;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  timeoutSeconds?: number;
  platformShared?: boolean;
  status?: number;
  enabled?: boolean;
  remark?: string;
}

/** 已保存模型探活结果。 */
export interface AiModelTestResultVO {
  modelId: string;
  modelCode: string;
  modelType: AiModelType;
  reachable: boolean;
  latencyMs: number;
  detectedDimension?: number | null;
  message: string;
}

/* ==================== 版本化提示词 ==================== */

/** 提示词变量声明项。 */
export interface AiPromptVariableSchema {
  name: string;
  label?: string;
  required?: boolean;
  defaultValue?: string;
  description?: string;
}

/** 提示词分页查询入参。 */
export interface AiPromptPageQuery extends PageQuery {
  promptCode?: string;
  promptName?: string;
  category?: string;
  status?: number;
  sourceScope?: string;
}

/** 提示词聚合列表项。 */
export interface AiPromptPageItemVO {
  id: string;
  tenantId: string;
  promptCode: string;
  promptName: string;
  category?: string | null;
  activeVersionNo: number;
  activeLabel: AiPromptLabel;
  totalVersions: number;
  contentPreview: string;
  variablesSchema: AiPromptVariableSchema[];
  platformShared: boolean;
  shared: boolean;
  canManage: boolean;
  status: number;
  enabled: boolean;
  updateTime?: string;
}

/** 提示词单版本详情。 */
export interface AiPromptVersionVO {
  id: string;
  tenantId: string;
  promptCode: string;
  promptName: string;
  category?: string | null;
  versionNo: number;
  label: AiPromptLabel;
  content: string;
  variablesSchema: AiPromptVariableSchema[];
  platformShared: boolean;
  shared: boolean;
  canManage: boolean;
  status: number;
  enabled: boolean;
  remark?: string | null;
  version: number;
  createBy?: string;
  createTime?: string;
  updateTime?: string;
}

/** 助手可绑定的启用提示词选项。 */
export interface AiPromptOptionVO {
  promptCode: string;
  promptName: string;
  category?: string | null;
  activeLabel: AiPromptLabel;
  activeVersionNo: number;
  platformShared: boolean;
  shared: boolean;
}

/** 新建/追加提示词版本请求。 */
export interface AiPromptCreateRequest {
  promptCode: string;
  promptName: string;
  category?: string;
  label?: AiPromptLabel;
  content: string;
  variablesSchema?: AiPromptVariableSchema[];
  platformShared?: boolean;
  status?: number;
  enabled?: boolean;
  remark?: string;
}

/** 编辑提示词版本请求。 */
export interface AiPromptUpdateRequest {
  promptName?: string;
  category?: string;
  content?: string;
  variablesSchema?: AiPromptVariableSchema[];
  status?: number;
  enabled?: boolean;
  remark?: string;
}

/** 发布或回滚提示词版本请求。 */
export interface AiPromptPromoteRequest {
  targetLabel?: AiPromptLabel;
  remark?: string;
}

/** 克隆平台共享提示词请求。 */
export interface AiPromptCloneRequest {
  targetPromptCode?: string;
  targetPromptName?: string;
  targetLabel?: AiPromptLabel;
}

/* ==================== 知识库、文档与切片 ==================== */

/** 知识库分页查询入参。 */
export interface AiKbPageQuery extends PageQuery {
  kbCode?: string;
  kbName?: string;
  retrievalMode?: AiKbRetrievalMode;
  rebuildStatus?: AiKbRebuildStatus;
  status?: number;
  visibilityScope?: AiVisibilityScope;
}

/** 知识库列表项视图。 */
export interface AiKbPageItemVO {
  id: string;
  tenantId: string;
  kbCode: string;
  kbName: string;
  description?: string | null;
  retrievalMode: AiKbRetrievalMode;
  embeddingModelId?: string | null;
  embeddingModelName?: string | null;
  embeddingDimension: number;
  splitterType: AiKbSplitterType;
  chunkSize: number;
  chunkOverlap: number;
  activeIndexVersion: number;
  rebuildingIndexVersion?: number | null;
  rebuildStatus: AiKbRebuildStatus;
  visibilityScope: AiVisibilityScope;
  ownerUserId: string;
  docCount: number;
  chunkCount: number;
  status: number;
  enabled: boolean;
  createTime?: string;
  updateTime?: string;
}

/** 知识库详情视图。 */
export interface AiKbDetailVO extends AiKbPageItemVO {
  visibilityDeptIds: string[];
  visibilityRoleIds: string[];
  vectorStoreMode: string;
  dbMaxChunksPerKb: number;
  cachedChunkCount: number;
  globalCachedChunkCount: number;
  version: number;
  createBy?: string;
}

/** 知识库下拉选项视图。 */
export interface AiKbOptionVO {
  id: string;
  kbCode: string;
  kbName: string;
  retrievalMode: AiKbRetrievalMode;
  embeddingModelId?: string | null;
  embeddingDimension: number;
  visibilityScope: AiVisibilityScope;
  docCount: number;
  chunkCount: number;
}

/** 新建知识库请求。 */
export interface AiKbCreateRequest {
  kbCode: string;
  kbName: string;
  description?: string;
  retrievalMode: AiKbRetrievalMode;
  embeddingModelId?: string | null;
  splitterType?: AiKbSplitterType;
  chunkSize?: number;
  chunkOverlap?: number;
  visibilityScope: AiVisibilityScope;
  visibilityDeptIds?: string[];
  visibilityRoleIds?: string[];
  status?: number;
  enabled?: boolean;
}

/** 编辑知识库请求（不直改模型或检索模式）。 */
export interface AiKbUpdateRequest {
  kbName?: string;
  description?: string;
  splitterType?: AiKbSplitterType;
  chunkSize?: number;
  chunkOverlap?: number;
  visibilityScope?: AiVisibilityScope;
  visibilityDeptIds?: string[];
  visibilityRoleIds?: string[];
  status?: number;
  enabled?: boolean;
}

/** 知识库异步换模重建请求。 */
export interface AiKbRebuildRequest {
  targetRetrievalMode?: AiKbRetrievalMode;
  targetEmbeddingModelId?: string | null;
  splitterType?: AiKbSplitterType;
  chunkSize?: number;
  chunkOverlap?: number;
}

/** 知识库召回测试请求。 */
export interface AiKbSearchTestRequest {
  query: string;
  topK?: number;
  minScore?: number;
  rerankModelId?: string | null;
  rerankTopN?: number;
}

/** 单条召回测试命中片段。 */
export interface AiKbSearchHitVO {
  kbId: string;
  kbName: string;
  docId: string;
  docName: string;
  chunkId: string;
  chunkNo: number;
  indexVersion: number;
  content: string;
  score?: number | null;
  vectorScore?: number | null;
  bm25Score?: number | null;
  rrfScore?: number | null;
  rerankScore?: number | null;
  metadata: Record<string, unknown>;
}

/** 知识库召回测试响应。 */
export interface AiKbSearchTestVO {
  kbId: string;
  kbName: string;
  retrievalMode: AiKbRetrievalMode;
  activeIndexVersion: number;
  rerankModelId?: string | null;
  reranked: boolean;
  elapsedMs: number;
  hits: AiKbSearchHitVO[];
}

/** 知识库文档分页入参。 */
export interface AiKbDocPageQuery extends PageQuery {
  docName?: string;
  sourceType?: AiKbDocSourceType;
  parseStatus?: AiKbDocParseStatus;
}

/** 知识库文档视图。 */
export interface AiKbDocVO {
  id: string;
  tenantId: string;
  kbId: string;
  sourceType: AiKbDocSourceType;
  docName: string;
  fileFormat: AiKbFileFormat;
  objectKey?: string | null;
  fileSize: number;
  docHash: string;
  parseStatus: AiKbDocParseStatus;
  chunkCount: number;
  errorMessage?: string | null;
  indexVersion: number;
  leaseExpireAt?: string | null;
  createBy?: string;
  createTime?: string;
  updateTime?: string;
}

/** 文档三模上传初始化请求。 */
export interface AiKbDocUploadInitRequest {
  filename: string;
  fileSize: number;
}

/** 预签名分片上传地址。 */
export interface AiKbUploadPartUrlVO {
  partNumber: number;
  uploadUrl: string;
}

/** 文档三模上传初始化结果。 */
export interface AiKbUploadInitVO {
  uploadToken: string;
  uploadMode: AiKbUploadMode;
  formatCode: string;
  partSize: number;
  totalParts: number;
  uploadUrl?: string | null;
  uploadHeaders?: Record<string, string>;
  partUrls: AiKbUploadPartUrlVO[];
  expireAt?: string;
}

/** SERVER_PROXY 分片上传回执。 */
export interface AiKbUploadPartVO {
  uploadToken: string;
  partNumber: number;
  partSize: number;
}

/** 文档三模上传提交入参。 */
export interface AiKbDocUploadCommitRequest {
  uploadToken: string;
  docName?: string;
}

/** 手工纯文本 FAQ 文档创建请求。 */
export interface AiKbManualDocCreateRequest {
  docName: string;
  fileFormat?: 'TXT' | 'MD';
  content: string;
}

/** 文档切片分页入参。 */
export interface AiKbChunkPageQuery extends PageQuery {
  keyword?: string;
  enabled?: number;
}

/** 知识切片视图。 */
export interface AiKbChunkVO {
  id: string;
  kbId: string;
  docId: string;
  indexVersion: number;
  chunkNo: number;
  content: string;
  tokenCount: number;
  embeddingDimension: number;
  hasVector: boolean;
  metadataJson?: string | null;
  enabled: boolean;
  createTime?: string;
  updateTime?: string;
}

/** 单条切片在线微调请求。 */
export interface AiKbChunkUpdateRequest {
  content?: string;
  enabled?: boolean;
}

/* ==================== 企业助手、个人会话与对话 ==================== */

/** 企业助手分页入参。 */
export interface AiAssistantPageQuery extends PageQuery {
  assistantCode?: string;
  assistantName?: string;
  status?: number;
}

/** 企业助手管理列表项。 */
export interface AiAssistantPageItemVO {
  id: string;
  tenantId: string;
  assistantCode: string;
  assistantName: string;
  description?: string | null;
  icon?: string | null;
  builtIn: boolean;
  chatModelId?: string | null;
  chatModelName?: string | null;
  promptCode?: string | null;
  promptVersionLabel: AiPromptLabel;
  kbIds: string[];
  rerankModelId?: string | null;
  topK: number;
  rerankTopN: number;
  minScore: string | number;
  temperature: string | number;
  maxOutputTokens?: number | null;
  historyTurns: number;
  visibilityScope: AiVisibilityScope;
  ownerUserId: string;
  sort: number;
  status: number;
  updateTime?: string;
}

/** 企业助手详情。 */
export interface AiAssistantDetailVO extends AiAssistantPageItemVO {
  systemPromptOverride?: string | null;
  openingMessage?: string | null;
  suggestedQuestions: string[];
  visibilityDeptIds: string[];
  visibilityRoleIds: string[];
  createTime?: string;
}

/** 智能对话工作台可见可用助手轻量项。 */
export interface AiAssistantAvailableVO {
  id: string;
  assistantCode: string;
  assistantName: string;
  description?: string | null;
  icon?: string | null;
  builtIn: boolean;
  chatModelId?: string | null;
  chatModelName?: string | null;
  openingMessage?: string | null;
  suggestedQuestions: string[];
  historyTurns: number;
}

/** 新建企业助手请求。 */
export interface AiAssistantCreateRequest {
  assistantCode: string;
  assistantName: string;
  description?: string;
  icon?: string;
  chatModelId?: string | null;
  promptCode?: string | null;
  promptVersionLabel?: AiPromptLabel;
  systemPromptOverride?: string;
  kbIds?: string[];
  rerankModelId?: string | null;
  topK?: number;
  rerankTopN?: number;
  minScore?: number;
  temperature?: number;
  maxOutputTokens?: number | null;
  historyTurns?: number;
  openingMessage?: string;
  suggestedQuestions?: string[];
  visibilityScope: AiVisibilityScope;
  visibilityDeptIds?: string[];
  visibilityRoleIds?: string[];
  sort?: number;
  status?: number;
}

/** 编辑企业助手请求（支持显式清空可空引用字段）。 */
export interface AiAssistantUpdateRequest {
  assistantCode?: string;
  assistantName?: string;
  description?: string;
  icon?: string;
  chatModelId?: string | null;
  clearChatModel?: boolean;
  promptCode?: string | null;
  clearPromptCode?: boolean;
  promptVersionLabel?: AiPromptLabel;
  systemPromptOverride?: string;
  kbIds?: string[];
  rerankModelId?: string | null;
  clearRerankModel?: boolean;
  topK?: number;
  rerankTopN?: number;
  minScore?: number;
  temperature?: number;
  maxOutputTokens?: number | null;
  clearMaxOutputTokens?: boolean;
  historyTurns?: number;
  openingMessage?: string;
  suggestedQuestions?: string[];
  visibilityScope?: AiVisibilityScope;
  visibilityDeptIds?: string[];
  visibilityRoleIds?: string[];
  sort?: number;
  status?: number;
}

/** 个人会话分页入参。 */
export interface AiSessionPageQuery extends PageQuery {
  assistantId?: string;
  title?: string;
}

/** 个人会话视图。 */
export interface AiSessionVO {
  id: string;
  tenantId: string;
  userId: string;
  assistantId: string;
  assistantName?: string | null;
  title: string;
  overrideModelId?: string | null;
  messageCount: number;
  pinned: boolean;
  lastMessageTime: string;
  createTime?: string;
}

/** 新建个人空白会话请求。 */
export interface AiSessionCreateRequest {
  assistantId?: string;
  title?: string;
  overrideModelId?: string | null;
}

/** 更新个人会话请求。 */
export interface AiSessionUpdateRequest {
  title?: string;
  pinned?: boolean;
  overrideModelId?: string | null;
  clearOverrideModel?: boolean;
}

/** 后端 RAG 引用溯源视图。 */
export interface AiCitationVO {
  index: number;
  kbId: string;
  kbName?: string | null;
  docId: string;
  docName?: string | null;
  chunkId: string;
  snippet: string;
  score?: number | null;
}

/** 后端单条对话消息视图。 */
export interface AiMessageVO {
  id: string;
  sessionId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  reasoningContent?: string | null;
  citations?: AiCitationVO[] | null;
  status: 'STREAMING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  modelId?: string | null;
  modelNameSnapshot?: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  durationMs: number;
  traceId?: string | null;
  errorMessage?: string | null;
  createTime?: string;
}

/** 命名 SSE 流式对话请求体。 */
export interface AiChatStreamRequest {
  sessionId?: string | null;
  assistantId?: string | null;
  message?: string;
  regenerateMessageId?: string | null;
  overrideModelId?: string | null;
}

/** 命名 SSE 首帧 `event: meta` 载荷。 */
export interface AiChatMetaPayload {
  streamId: string;
  sessionId: string;
  assistantId: string;
  userMessageId: string;
  assistantMessageId: string;
  modelId: string;
  modelCode: string;
  modelName: string;
  regenerated: boolean;
  traceId?: string;
}

/* ==================== 双层硬配额与只读审计 ==================== */

/** 双层配额策略视图。 */
export interface AiQuotaPolicyVO {
  id: string;
  tenantId: string;
  scopeType: AiQuotaScopeType;
  targetUserId: string;
  modelId: string;
  modelName?: string | null;
  dailyRequestLimit?: string | number | null;
  dailyTokenLimit?: string | number | null;
  monthlyRequestLimit?: string | number | null;
  monthlyTokenLimit?: string | number | null;
  userDefaultDailyRequestLimit?: string | number | null;
  userDefaultDailyTokenLimit?: string | number | null;
  userDefaultMonthlyRequestLimit?: string | number | null;
  userDefaultMonthlyTokenLimit?: string | number | null;
  status: number;
  remark?: string | null;
  updateTime?: string;
}

/** 当前用户与所属租户配额实时余量摘要。 */
export interface AiQuotaMySummaryVO {
  tenantId: string;
  userId: string;
  modelId?: string | null;
  userDailyRequestsUsed: number | string;
  userDailyRequestsLimit?: number | string | null;
  userDailyTokensUsed: number | string;
  userDailyTokensLimit?: number | string | null;
  userMonthlyRequestsUsed: number | string;
  userMonthlyRequestsLimit?: number | string | null;
  userMonthlyTokensUsed: number | string;
  userMonthlyTokensLimit?: number | string | null;
  tenantDailyRequestsUsed: number | string;
  tenantDailyRequestsLimit?: number | string | null;
  tenantDailyTokensUsed: number | string;
  tenantDailyTokensLimit?: number | string | null;
  tenantMonthlyRequestsUsed: number | string;
  tenantMonthlyRequestsLimit?: number | string | null;
  tenantMonthlyTokensUsed: number | string;
  tenantMonthlyTokensLimit?: number | string | null;
}

/** 幂等新建/更新配额策略请求（null 不限，0 显式禁止，正整数硬上限）。 */
export interface AiQuotaPolicyUpsertRequest {
  scopeType: AiQuotaScopeType;
  targetUserId?: string;
  modelId?: string;
  dailyRequestLimit: number | null;
  dailyTokenLimit: number | null;
  monthlyRequestLimit: number | null;
  monthlyTokenLimit: number | null;
  userDefaultDailyRequestLimit?: number | null;
  userDefaultDailyTokenLimit?: number | null;
  userDefaultMonthlyRequestLimit?: number | null;
  userDefaultMonthlyTokenLimit?: number | null;
  status?: number;
  remark?: string;
}

/** 审计分页查询入参。 */
export interface AiAuditLogPageQuery extends PageQuery {
  userId?: string;
  username?: string;
  invokeSource?: AiAuditInvokeSource;
  modelId?: string;
  modelCode?: string;
  status?: AiAuditStatus;
  startTime?: string;
  endTime?: string;
}

/** 审计统计汇总筛选入参。 */
export interface AiAuditSummaryQuery {
  userId?: string;
  modelId?: string;
  invokeSource?: AiAuditInvokeSource;
  startTime?: string;
  endTime?: string;
}

/** 永久脱敏只读调用审计流水项。 */
export interface AiAuditLogVO {
  id: string;
  tenantId: string;
  traceId?: string | null;
  sessionId?: string | null;
  assistantId?: string | null;
  userId: string;
  username: string;
  invokeSource: AiAuditInvokeSource;
  modelId?: string | null;
  modelCode?: string | null;
  modelType?: AiModelType | null;
  promptSummary?: string | null;
  responseSummary?: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimated: boolean;
  estimatedCost: string | number;
  firstTokenMs?: number | null;
  durationMs: number;
  status: AiAuditStatus;
  errorCode?: string | null;
  errorMessage?: string | null;
  createTime?: string;
}

/** 租户维度审计费用汇总视图。 */
export interface AiAuditSummaryVO {
  tenantId: string;
  totalRequests: number | string;
  successRequests: number | string;
  cancelledRequests: number | string;
  errorRequests: number | string;
  totalPromptTokens: number | string;
  totalCompletionTokens: number | string;
  totalTokens: number | string;
  totalEstimatedCost: string | number;
}
