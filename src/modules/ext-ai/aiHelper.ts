import type { ChatMessage, CitationItem } from '@atengk/ai-chat-vue';
import { BusinessException } from '@atengk/core';
import { DEFAULT_TENANT_ID, resolveErrorMessage } from '@/utils/http';
import type {
  AiAuditInvokeSource,
  AiAuditStatus,
  AiCitationVO,
  AiKbDocParseStatus,
  AiKbRebuildStatus,
  AiKbRetrievalMode,
  AiKbSplitterType,
  AiMessageVO,
  AiModelType,
  AiPromptLabel,
  AiProviderCode,
  AiQuotaScopeType,
  AiRerankProtocol,
  AiVisibilityScope,
} from './api/types';

/**
 * AI 中心领域权限常量、错误码映射、表单选项与纯函数工具集。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/** Element Plus 语义标签类型。 */
export type SemanticTagType = 'primary' | 'success' | 'warning' | 'danger' | 'info';

/** `ext-ai` 全部 12 项细粒度权限编码（对齐 V1.0.0 菜单种子 62101~62503）。 */
export const AI_PERMS = {
  CHAT_USE: 'ext:ai:chat:use',
  KB_LIST: 'ext:ai:kb:list',
  KB_MANAGE: 'ext:ai:kb:manage',
  ASSISTANT_LIST: 'ext:ai:assistant:list',
  ASSISTANT_MANAGE: 'ext:ai:assistant:manage',
  PROMPT_LIST: 'ext:ai:prompt:list',
  PROMPT_MANAGE: 'ext:ai:prompt:manage',
  MODEL_LIST: 'ext:ai:model:list',
  MODEL_MANAGE: 'ext:ai:model:manage',
  QUOTA_LIST: 'ext:ai:quota:list',
  QUOTA_MANAGE: 'ext:ai:quota:manage',
  AUDIT_LIST: 'ext:ai:audit:list',
} as const;

/** 知识库文档单文件大小上限（20MB）。 */
export const AI_KB_MAX_FILE_BYTES = 20 * 1024 * 1024;

/** 知识库允许上传的 5 类文档扩展名白名单。 */
export const AI_KB_ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'txt', 'md'] as const;

/** `123001 ~ 123026` 全部 26 项业务错误码友好中文文案映射。 */
export const AI_RESULT_CODE_MESSAGES: Record<number, string> = {
  123001: 'AI 模型不存在或无权访问',
  123002: '当前未配置可用对话模型或模型已停用',
  123003: '模型编码在当前租户下已存在',
  123004: '模型服务地址不合法或未通过内网安全白名单校验',
  123005: '平台共享模型仅平台管理员可编辑或删除',
  123006: '该模型已被知识库、助手或配额规则引用，请先解绑后再删除',
  123007: '模型连通性探测失败，请检查密钥、地址或模型标识',
  123008: '提示词版本不存在或无权访问',
  123009: '平台共享提示词仅平台管理员可修改，请先克隆至本租户',
  123010: '该提示词已被启用助手引用，禁止删空全部版本',
  123011: '知识库不存在或正在重建索引中，请稍后再试',
  123012: '知识库切片数超出当前轻量存储模式上限，请精简文档或启用 Milvus',
  123013: '当前知识库已存在相同内容的文档，请勿重复上传',
  123014: '文档格式不受支持、魔数校验失败或超出 20MB 限制',
  123015: '文档上传会话不存在、已过期或归属无效',
  123016: '文档正在解析切片中，请勿并发删除或重复提交',
  123017: '非私有可见的助手严禁绑定个人私有知识库',
  123018: '系统内置通用助手不可删除或修改编码',
  123019: '无权访问他人个人对话会话或禁止跨租户观察态发起对话',
  123020: '流式会话不存在或无权中止该生成任务',
  123021: '当前租户 AI 调用次数已达上限，请明日再试或联系管理员调整',
  123022: '当前租户 AI Token 配额已耗尽，请明日再试或联系管理员调整',
  123023: '您的个人 AI 调用次数已达今日或本月上限',
  123024: '您的个人 AI Token 配额已达上限',
  123025: 'AI 请求过于频繁，请稍后重试',
  123026: '请求内容触发安全合规护栏拦截，已中止本次请求',
};

/** 解析 AI 域业务异常为用户可读中文提示。 */
export function resolveAiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof BusinessException && AI_RESULT_CODE_MESSAGES[error.code]) {
    return error.msg || AI_RESULT_CODE_MESSAGES[error.code] || fallback;
  }
  return resolveErrorMessage(error, fallback);
}

/** 通用启停状态选项（0 启用，1 停用）。 */
export const AI_ENABLED_STATUS_OPTIONS = [
  { label: '启用', value: 0 },
  { label: '停用', value: 1 },
] as const;

/** 来源筛选选项（租户自建 / 平台共享）。 */
export const AI_SOURCE_SCOPE_OPTIONS = [
  { label: '全部可见', value: 'ALL' },
  { label: '本租户自建', value: 'TENANT' },
  { label: '平台只读共享', value: 'PLATFORM_SHARED' },
] as const;

/** 模型类型选项。 */
export const AI_MODEL_TYPE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiModelType;
  tagType: SemanticTagType;
}> = [
  { label: '对话模型 (CHAT)', value: 'CHAT', tagType: 'primary' },
  { label: '嵌入模型 (EMBEDDING)', value: 'EMBEDDING', tagType: 'success' },
  { label: '精排模型 (RERANK)', value: 'RERANK', tagType: 'warning' },
];

/** 模型厂商协议选项。 */
export const AI_PROVIDER_CODE_OPTIONS: ReadonlyArray<{ label: string; value: AiProviderCode }> = [
  { label: 'OpenAI 兼容', value: 'OPENAI_COMPATIBLE' },
  { label: 'DeepSeek', value: 'DEEPSEEK' },
  { label: '阿里百炼 (DashScope)', value: 'DASHSCOPE' },
  { label: 'Ollama 本地', value: 'OLLAMA' },
  { label: 'vLLM 私有网关', value: 'VLLM' },
  { label: '离线 Mock 服务', value: 'MOCK' },
];

/** 重排协议选项。 */
export const AI_RERANK_PROTOCOL_OPTIONS: ReadonlyArray<{ label: string; value: AiRerankProtocol }> =
  [
    { label: '自动探测 (AUTO)', value: 'AUTO' },
    { label: 'OpenAI 兼容', value: 'OPENAI_COMPATIBLE' },
    { label: '阿里百炼原生 (DASHSCOPE)', value: 'DASHSCOPE' },
  ];

/** 提示词版本标签选项。 */
export const AI_PROMPT_LABEL_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiPromptLabel;
  tagType: SemanticTagType;
}> = [
  { label: '草稿 (DRAFT)', value: 'DRAFT', tagType: 'info' },
  { label: '灰度 (CANARY)', value: 'CANARY', tagType: 'warning' },
  { label: '生产 (PROD)', value: 'PROD', tagType: 'success' },
];

/** 知识库检索模式选项。 */
export const AI_KB_RETRIEVAL_MODE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiKbRetrievalMode;
  tagType: SemanticTagType;
}> = [
  { label: '混合检索 (向量 + BM25)', value: 'HYBRID', tagType: 'primary' },
  { label: '纯关键词 (BM25)', value: 'BM25_ONLY', tagType: 'info' },
];

/** 知识库分块策略选项。 */
export const AI_KB_SPLITTER_OPTIONS: ReadonlyArray<{ label: string; value: AiKbSplitterType }> = [
  { label: '递归字符分块 (RECURSIVE)', value: 'RECURSIVE' },
  { label: 'Markdown 标题分块', value: 'MARKDOWN_HEADER' },
];

/** 知识库重建状态映射。 */
export const AI_KB_REBUILD_STATUS_META: Record<
  AiKbRebuildStatus,
  { label: string; tagType: SemanticTagType }
> = {
  IDLE: { label: '就绪', tagType: 'success' },
  REBUILDING: { label: '重建中', tagType: 'warning' },
  FAILED: { label: '重建失败', tagType: 'danger' },
};

/** 知识库文档摄取状态映射。 */
export const AI_KB_DOC_STATUS_META: Record<
  AiKbDocParseStatus,
  { label: string; tagType: SemanticTagType }
> = {
  PENDING: { label: '待解析', tagType: 'info' },
  INDEXING: { label: '解析切片中', tagType: 'warning' },
  READY: { label: '已就绪', tagType: 'success' },
  FAILED: { label: '解析失败', tagType: 'danger' },
};

/** 可见范围选项。 */
export const AI_VISIBILITY_SCOPE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiVisibilityScope;
  tagType: SemanticTagType;
}> = [
  { label: '全租户可见', value: 'ALL_TENANT', tagType: 'success' },
  { label: '指定部门/角色', value: 'SPECIFIED_DEPT_ROLE', tagType: 'warning' },
  { label: '仅本人私有', value: 'PRIVATE', tagType: 'info' },
];

/** 配额作用域选项。 */
export const AI_QUOTA_SCOPE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiQuotaScopeType;
  tagType: SemanticTagType;
}> = [
  { label: '租户默认策略', value: 'TENANT_DEFAULT', tagType: 'primary' },
  { label: '指定用户覆写', value: 'USER_OVERRIDE', tagType: 'warning' },
];

/** 审计调用来源选项。 */
export const AI_AUDIT_SOURCE_OPTIONS: ReadonlyArray<{
  label: string;
  value: AiAuditInvokeSource;
}> = [
  { label: '工作台流式对话', value: 'CHAT_STREAM' },
  { label: 'SPI 同步对话', value: 'SPI_CHAT' },
  { label: 'SPI 知识检索', value: 'SPI_SEARCH' },
  { label: '模型连通性探活', value: 'MODEL_TEST' },
  { label: '知识库文档摄取', value: 'KB_INGEST' },
];

/** 审计状态映射。 */
export const AI_AUDIT_STATUS_META: Record<
  AiAuditStatus,
  { label: string; tagType: SemanticTagType }
> = {
  SUCCESS: { label: '成功', tagType: 'success' },
  CANCELLED: { label: '已中止', tagType: 'warning' },
  CLIENT_ABORTED: { label: '连接断开', tagType: 'warning' },
  ERROR: { label: '异常', tagType: 'danger' },
};

/** 查找标签中文名与语义类型。 */
export function resolveVisibilityMeta(scope: AiVisibilityScope): {
  label: string;
  tagType: SemanticTagType;
} {
  return (
    AI_VISIBILITY_SCOPE_OPTIONS.find(item => item.value === scope) ?? {
      label: scope,
      tagType: 'info',
    }
  );
}

/** 查找模型类型中文名与语义类型。 */
export function resolveModelTypeMeta(type: AiModelType): {
  label: string;
  tagType: SemanticTagType;
} {
  return (
    AI_MODEL_TYPE_OPTIONS.find(item => item.value === type) ?? {
      label: type,
      tagType: 'info',
    }
  );
}

/** 查找提示词标签中文名与语义类型。 */
export function resolvePromptLabelMeta(label: AiPromptLabel): {
  label: string;
  tagType: SemanticTagType;
} {
  return (
    AI_PROMPT_LABEL_OPTIONS.find(item => item.value === label) ?? {
      label,
      tagType: 'info',
    }
  );
}

/** 查找审计调用来源中文名。 */
export function resolveAuditSourceLabel(source: string): string {
  return AI_AUDIT_SOURCE_OPTIONS.find(item => item.value === source)?.label ?? source;
}

/** 格式化文件字节大小。 */
export function formatAiFileSize(bytes?: number | null): string {
  const safeBytes = Number(bytes ?? 0);
  if (!Number.isFinite(safeBytes) || safeBytes <= 0) {
    return '0 B';
  }
  if (safeBytes < 1024) {
    return `${safeBytes} B`;
  }
  if (safeBytes < 1024 * 1024) {
    return `${(safeBytes / 1024).toFixed(1)} KB`;
  }
  return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 校验知识库待上传文件（白名单扩展名 + <= 20MB）。返回空串表示通过。 */
export function validateAiKbUploadFile(
  file: { name: string; size: number },
  maxBytes = AI_KB_MAX_FILE_BYTES,
): string {
  const name = file.name.trim();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : '';
  if (!AI_KB_ALLOWED_EXTENSIONS.includes(ext as (typeof AI_KB_ALLOWED_EXTENSIONS)[number])) {
    return '仅支持上传 .pdf、.docx、.xlsx、.txt 或 .md 格式的知识库文档';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return '文档内容为空，无法上传';
  }
  if (file.size > maxBytes) {
    return `文档体积超出 ${formatAiFileSize(maxBytes)} 上限`;
  }
  return '';
}

/** 剥离 S3 预签名直传禁止携带的宿主/认证或受限请求头。 */
export function sanitizeAiDirectUploadHeaders(
  rawHeaders?: Record<string, string>,
): Record<string, string> {
  if (!rawHeaders) {
    return {};
  }
  const blocked = new Set([
    'authorization',
    'cookie',
    'host',
    'content-length',
    'satoken-admin',
    'x-tenant-id',
  ]);
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (!blocked.has(key.toLowerCase()) && value !== undefined && value !== '') {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/** 判断编辑态输入的 apiKey 是否为空白或未改动的掩码哨兵（避免回传误清空原密文）。 */
export function isMaskedApiKeySentinel(input?: string | null, masked?: string | null): boolean {
  const trimmed = input?.trim() ?? '';
  if (!trimmed) {
    return true;
  }
  const safeMasked = masked?.trim() ?? '';
  if (safeMasked && trimmed === safeMasked) {
    return true;
  }
  return /^[*•·]+$/.test(trimmed);
}

/**
 * 解析可空配额输入框值：
 * - 空串 / null / undefined ➔ `null`（不限）
 * - '0' / 0 ➔ `0`（显式禁止）
 * - 正整数 ➔ 对应整数
 * - 非法值（负数/小数/非数字）➔ `NaN`（交由表单拦截）
 */
export function parseOptionalQuotaInput(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) {
      return Number.NaN;
    }
    return raw;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

/** 将可空配额数字转为输入框回显文本。 */
export function formatQuotaInputValue(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  return String(value);
}

/** 格式化配额上限文案（区分不限、禁止与具体数值）。 */
export function formatQuotaLimit(limit?: string | number | null): string {
  if (limit === null || limit === undefined || limit === '') {
    return '不限';
  }
  const num = Number(limit);
  if (Number.isFinite(num) && num === 0) {
    return '已禁止 (0)';
  }
  return Number.isFinite(num) ? num.toLocaleString('zh-CN') : String(limit);
}

/** 格式化 Token 数值。 */
export function formatTokenCount(count?: string | number | null): string {
  const num = Number(count ?? 0);
  if (!Number.isFinite(num)) {
    return '0';
  }
  return Math.trunc(num).toLocaleString('zh-CN');
}

/** 格式化估算费用（固定 4~6 位可读精度）。 */
export function formatEstimatedCost(cost?: string | number | null): string {
  const num = Number(cost ?? 0);
  if (!Number.isFinite(num) || num === 0) {
    return '¥0.0000';
  }
  return num < 0.01 ? `¥${num.toFixed(6)}` : `¥${num.toFixed(4)}`;
}

/** 判断当前是否为平台租户 `0` 且非跨租户观察态（仅该态允许管理平台共享资产）。 */
export function isPlatformNonObserving(ownerTenantId: string, activeTenantId: string): boolean {
  return ownerTenantId === DEFAULT_TENANT_ID && activeTenantId === DEFAULT_TENANT_ID;
}

/** 将后端 `AiCitationVO` 归一化为 `@atengk/ai-chat-vue` 的 `CitationItem`。 */
export function mapBackendCitationToChatItem(vo: AiCitationVO): CitationItem {
  return {
    index: vo.index,
    docId: String(vo.docId),
    title: vo.docName || `文档 #${vo.docId}`,
    snippet: vo.snippet,
    score: typeof vo.score === 'number' ? vo.score : undefined,
    metadata: {
      kbId: String(vo.kbId),
      kbName: vo.kbName || '',
      docId: String(vo.docId),
      docName: vo.docName || '',
      chunkId: String(vo.chunkId),
    },
  };
}

/** 将后端历史消息 `AiMessageVO` 映射为 `@atengk/ai-chat-vue` 受控 `ChatMessage`。 */
export function mapBackendMessageToChatMessage(vo: AiMessageVO): ChatMessage {
  const statusMap: Record<AiMessageVO['status'], ChatMessage['status']> = {
    STREAMING: 'streaming',
    COMPLETED: 'completed',
    CANCELLED: 'completed',
    FAILED: 'error',
  };
  const createdAt = vo.createTime ? Date.parse(vo.createTime.replace(' ', 'T')) : Date.now();
  return {
    id: String(vo.id),
    role: vo.role === 'USER' ? 'user' : 'assistant',
    status: statusMap[vo.status] ?? 'completed',
    content: vo.content ?? '',
    reasoning: vo.reasoningContent
      ? {
          text: vo.reasoningContent,
          collapsed: true,
          isStreaming: false,
        }
      : undefined,
    citations: Array.isArray(vo.citations)
      ? vo.citations.map(mapBackendCitationToChatItem)
      : undefined,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    error: vo.status === 'FAILED' ? vo.errorMessage || '对话生成失败' : undefined,
  };
}
