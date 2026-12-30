import {
  createPageResult,
  triggerUrlDownload,
  type PageQuery,
  type PageResult,
} from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 文档中心（ext-document）强类型 HTTP API 契约与底层直传工具：
 * 对齐后端 DocCapability / DocTemplate / DocSeal / DocGovern / DocRecord 5 个控制器，
 * 所有雪花主外键 ID 全程保持 string；重型套打、转换、批量打包与 PDF 治理单次请求显式覆写 60s 超时；
 * 单页栅格定位底图口令仅通过请求头 `X-Pdf-Password` 传递，严禁写入 URL Query。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 文档套打、转换、批量打包与 PDF 治理接口局部超时（对齐网关文档服务 60000ms）。
 */
export const DOC_HEAVY_REQUEST_TIMEOUT_MS = 60_000;

export type DocumentTemplateType = 'WORD_DOCX' | 'PDF_FORM';
export type DocumentFieldRenderKind =
  | 'TEXT'
  | 'IMAGE'
  | 'FLOATING_SEAL'
  | 'LOOP_ROW'
  | 'LOOP_COLUMN'
  | 'CONDITION';
export type DocumentSealScope = 'TENANT_PUBLIC' | 'PERSONAL';
export type DocumentRetentionPolicy = 'TRIAL_TEMP' | 'STANDARD' | 'PERMANENT';
export type DocumentOutputFormat = 'ORIGINAL' | 'PDF';
export type DocumentOperationType =
  | 'TEMPLATE_RENDER'
  | 'TEMPLATE_TRIAL'
  | 'BATCH_RENDER'
  | 'DOCX_TO_PDF'
  | 'PDF_GOVERN'
  | 'PDF_DECRYPT';
export type DocumentWatermarkLayer = 'OVERLAY' | 'UNDERLAY';
export type DocumentSealPositionMode = 'COORDINATE' | 'KEYWORD' | 'CROSS_PAGE';
export type DocumentSealMatchMode = 'FIRST' | 'LAST' | 'ALL';
export type DocGovernUploadMode = 'PRESIGNED_SINGLE' | 'PRESIGNED_MULTIPART' | 'SERVER_PROXY';
export type DocTemplateSourceScope = 'ALL' | 'TENANT' | 'PLATFORM_SHARED';
export type DocRecordStatus = 'SUCCESS' | 'FAILED';
export type DocumentPrintPaperSize = 'A4' | 'A5' | 'LETTER' | 'THERMAL_80MM';
export type DocumentPrintOrientation = 'PORTRAIT' | 'LANDSCAPE';

/**
 * 模板级本机原生打印预设模型（对齐后端 DocPrintPresetDTO）。
 */
export interface DocPrintPresetDTO {
  paperSize: DocumentPrintPaperSize;
  orientation: DocumentPrintOrientation;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  defaultCopies: number;
  maxPrintCount?: number | null;
}

export interface DocCapabilitiesVO {
  pdfConvertAvailable: boolean;
  asyncBatchAvailable: boolean;
  uploadMode: 'AUTO' | 'SERVER_PROXY';
  maxTemplateBytes: number;
  maxSealBytes: number;
  maxPdfInputBytes: number;
  maxPdfPages: number;
  maxWatermarkTextLength: number;
  previewImageMaxDpi: number;
  syncBatchMaxCount: number;
  asyncBatchMaxCount: number;
  trialRetentionHours: number;
  standardRetentionDays: number;
  visualSealDisclaimer: string;
}

export interface DocTemplateFieldSchema {
  name: string;
  label?: string | null;
  renderKind?: DocumentFieldRenderKind | null;
  required?: boolean | null;
  defaultValue?: string | null;
  exampleValue?: string | null;
  childFields?: DocTemplateFieldSchema[] | null;
}

export interface DocTemplatePageQuery extends PageQuery {
  templateCode?: string;
  templateName?: string;
  templateType?: DocumentTemplateType;
  category?: string;
  status?: number;
  sourceScope?: DocTemplateSourceScope;
}

export interface DocTemplatePageItemVO {
  id: string;
  tenantId: string;
  templateCode: string;
  templateName: string;
  templateType: DocumentTemplateType;
  category?: string | null;
  description?: string | null;
  originalFilename: string;
  fileSize: number;
  fileSha256: string;
  templateRevision: number;
  defaultRetentionPolicy: DocumentRetentionPolicy;
  printPreset?: DocPrintPresetDTO | null;
  platformShared: boolean;
  isShared: boolean;
  canManage: boolean;
  status: number;
  enabled: boolean;
  version: number;
  createBy?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

export interface DocTemplateDetailVO extends DocTemplatePageItemVO {
  fieldSchema: DocTemplateFieldSchema[];
}

export interface DocTemplateOptionVO {
  id: string;
  tenantId: string;
  templateCode: string;
  templateName: string;
  templateType: DocumentTemplateType;
  category?: string | null;
  templateRevision: number;
  defaultRetentionPolicy: DocumentRetentionPolicy;
  isShared: boolean;
  fieldSchema: DocTemplateFieldSchema[];
}

export interface DocTemplateUpdateRequest {
  templateName: string;
  category?: string | null;
  description?: string | null;
  defaultRetentionPolicy?: DocumentRetentionPolicy;
  platformShared?: boolean;
  fieldSchema?: DocTemplateFieldSchema[];
  printPreset?: DocPrintPresetDTO | null;
  version?: number;
}

export interface DocTemplateCloneRequest {
  templateCode?: string;
  templateName?: string;
  category?: string;
}

export interface DocumentWatermarkSpec {
  text?: string | null;
  imageSealId?: string | null;
  layer?: DocumentWatermarkLayer;
  opacity?: number;
  rotation?: number;
  fontSize?: number;
  colorHex?: string;
  targetPages?: number[];
  skipPages?: number[];
}

export interface DocumentSealSpec {
  sealId: string;
  positionMode: DocumentSealPositionMode;
  pageNo?: number;
  x?: number;
  y?: number;
  widthPt?: number;
  heightPt?: number;
  keyword?: string;
  ignoreCase?: boolean;
  matchMode?: DocumentSealMatchMode;
  offsetX?: number;
  offsetY?: number;
  targetPages?: number[];
}

export interface DocumentRedactAreaSpec {
  pageNo: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DocumentRedactSpec {
  keywords?: string[];
  ignoreCase?: boolean;
  areas?: DocumentRedactAreaSpec[];
  stripMetadata?: boolean;
}

export interface DocumentSecuritySpec {
  ownerPassword?: string | null;
  userPassword?: string | null;
  allowPrint?: boolean;
  allowCopy?: boolean;
  allowModify?: boolean;
}

export interface DocumentGovernanceSpec {
  sourcePassword?: string | null;
  flattenForms?: boolean;
  redact?: DocumentRedactSpec | null;
  seals?: DocumentSealSpec[];
  watermark?: DocumentWatermarkSpec | null;
  security?: DocumentSecuritySpec | null;
}

export interface DocTemplateRenderRequest {
  variables?: Record<string, unknown>;
  sealBindings?: Record<string, string>;
  outputFormat?: DocumentOutputFormat;
  governance?: DocumentGovernanceSpec | null;
  trial?: boolean;
  retentionPolicy?: DocumentRetentionPolicy;
  bizType?: string;
  bizNo?: string;
}

export interface DocBatchRenderRequest {
  rows: Record<string, unknown>[];
  sealBindings?: Record<string, string>;
  outputFormat?: DocumentOutputFormat;
  governance?: DocumentGovernanceSpec | null;
  retentionPolicy?: DocumentRetentionPolicy;
  async?: boolean;
  bizType?: string;
  bizNo?: string;
}

export interface DocOperationResultVO {
  recordId: string;
  recordNo: string;
  operationType: DocumentOperationType;
  filename: string;
  contentType: string;
  fileSize: number;
  sha256: string;
  pageCount: number;
  retentionPolicy: DocumentRetentionPolicy;
  artifactExpireTime?: string | null;
  previewUrl: string;
}

export interface DocBatchRenderResultVO {
  asyncSubmitted: boolean;
  asyncTaskId?: string | null;
  totalCount: number;
  record?: DocOperationResultVO | null;
}

export interface DocSealPageQuery extends PageQuery {
  sealCode?: string;
  sealName?: string;
  sealScope?: DocumentSealScope;
  status?: number;
}

export interface DocSealPageItemVO {
  id: string;
  tenantId: string;
  sealCode: string;
  sealName: string;
  sealScope: DocumentSealScope;
  ownerUserId: string;
  contentType: string;
  fileSize: number;
  imageWidth: number;
  imageHeight: number;
  fileSha256: string;
  defaultWidthPt: number;
  defaultHeightPt: number;
  status: number;
  enabled: boolean;
  remark?: string | null;
  canManage: boolean;
  imageUrl: string;
  visualSealDisclaimer?: string | null;
  version: number;
  createBy?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

export interface DocSealOptionVO {
  id: string;
  sealCode: string;
  sealName: string;
  sealScope: DocumentSealScope;
  contentType: string;
  imageWidth: number;
  imageHeight: number;
  defaultWidthPt: number;
  defaultHeightPt: number;
  imageUrl: string;
  visualSealDisclaimer?: string | null;
}

export interface DocSealUpdateRequest {
  sealName: string;
  defaultWidthPt?: number;
  defaultHeightPt?: number;
  remark?: string | null;
  version?: number;
}

export interface DocGovernUploadInitRequest {
  filename: string;
  fileSize: number;
  contentType?: string;
}

export interface DocGovernUploadPartUrlVO {
  partNumber: number;
  uploadUrl: string;
}

export interface DocGovernUploadInitVO {
  uploadToken: string;
  uploadMode: DocGovernUploadMode;
  partSize: number;
  totalParts: number;
  uploadUrl?: string | null;
  uploadHeaders?: Record<string, string>;
  partUrls?: DocGovernUploadPartUrlVO[];
  expireAt: string;
}

export interface DocGovernUploadPartVO {
  uploadToken: string;
  partNumber: number;
  partSize: number;
}

export interface DocGovernExecuteRequest {
  uploadToken?: string;
  sourceRecordId?: string;
  governance: DocumentGovernanceSpec;
  retentionPolicy?: DocumentRetentionPolicy;
  bizType?: string;
  bizNo?: string;
}

export interface DocGovernDecryptRequest {
  uploadToken?: string;
  sourceRecordId?: string;
  sourcePassword: string;
  retentionPolicy?: DocumentRetentionPolicy;
  bizType?: string;
  bizNo?: string;
}

export interface DocRecordPageQuery extends PageQuery {
  recordNo?: string;
  operationType?: DocumentOperationType;
  keyword?: string;
  status?: DocRecordStatus;
  retentionPolicy?: DocumentRetentionPolicy;
  artifactCleaned?: number;
  beginTime?: string;
  endTime?: string;
}

export interface DocRecordPageItemVO {
  id: string;
  recordNo: string;
  bizType?: string | null;
  bizNo?: string | null;
  operationType: DocumentOperationType;
  templateId?: string | null;
  templateCode?: string | null;
  templateName?: string | null;
  templateRevision?: number | null;
  sourceRecordId?: string | null;
  operatorUserId: string;
  operatorUsername: string;
  sourceFilename?: string | null;
  sourceSha256?: string | null;
  sourceFileSize?: number | null;
  artifactFilename?: string | null;
  artifactContentType?: string | null;
  artifactFileSize: number;
  artifactSha256?: string | null;
  pageCount: number;
  retentionPolicy: DocumentRetentionPolicy;
  artifactExpireTime?: string | null;
  artifactCleaned: boolean;
  printCount?: number | null;
  lastPrintedAt?: string | null;
  lastPrintedBy?: string | null;
  printPreset?: DocPrintPresetDTO | null;
  status: DocRecordStatus;
  errorMessage?: string | null;
  durationMs: number;
  traceId?: string | null;
  createTime: string;
  canPreview: boolean;
  canDownload: boolean;
  canRegovern: boolean;
}

export interface DocRecordDetailVO extends DocRecordPageItemVO {
  paramsSnapshotJson?: string | null;
  previewUrl?: string | null;
}

export interface DocRecordDownloadUrlVO {
  recordId: string;
  filename: string;
  downloadUrl: string;
  expireAt: string;
}

export interface DocPageImageFetchOptions {
  dpi?: number;
  sourcePassword?: string;
  signal?: AbortSignal;
}

const DIRECT_FORBIDDEN_HEADER_NAMES = new Set([
  'satoken-admin',
  'authorization',
  'x-tenant-id',
  'content-length',
  'host',
  'connection',
]);

/**
 * 清洗 S3 预签名直传请求头，强制剥离管理端认证头、租户头与浏览器禁止覆写头。
 */
export function sanitizeDocDirectUploadHeaders(
  rawHeaders?: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!rawHeaders) {
    return {};
  }
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    const cleanKey = key.trim();
    if (!cleanKey || DIRECT_FORBIDDEN_HEADER_NAMES.has(cleanKey.toLowerCase())) {
      continue;
    }
    if (typeof value === 'string' && value.length > 0) {
      sanitized[cleanKey] = value;
    }
  }
  return sanitized;
}

function buildPdfPasswordHeaders(sourcePassword?: string): Record<string, string> | undefined {
  const trimmed = sourcePassword?.trim();
  if (!trimmed) {
    return undefined;
  }
  return { 'X-Pdf-Password': trimmed };
}

function toSafeDocNumber(value: unknown, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : fallback;
}

/**
 * 探测当前运行环境的 Gotenberg 转 PDF 可用性、异步批量开关与安全限制阈值。
 */
export async function getDocCapabilities(): Promise<DocCapabilitiesVO> {
  const raw = await adminHttpClient.get<DocCapabilitiesVO>('/admin/ext/document/capabilities');
  return {
    ...raw,
    maxTemplateBytes: toSafeDocNumber(raw?.maxTemplateBytes, 5 * 1024 * 1024),
    maxSealBytes: toSafeDocNumber(raw?.maxSealBytes, 2 * 1024 * 1024),
    maxPdfInputBytes: toSafeDocNumber(raw?.maxPdfInputBytes, 20 * 1024 * 1024),
    maxPdfPages: toSafeDocNumber(raw?.maxPdfPages, 100),
    maxWatermarkTextLength: toSafeDocNumber(raw?.maxWatermarkTextLength, 120),
    previewImageMaxDpi: toSafeDocNumber(raw?.previewImageMaxDpi, 150),
    syncBatchMaxCount: toSafeDocNumber(raw?.syncBatchMaxCount, 20),
    asyncBatchMaxCount: toSafeDocNumber(raw?.asyncBatchMaxCount, 200),
    trialRetentionHours: toSafeDocNumber(raw?.trialRetentionHours, 24),
    standardRetentionDays: toSafeDocNumber(raw?.standardRetentionDays, 7),
  };
}

/**
 * 分页查询可见文档模板（含本租户模板及平台共享只读模板）。
 */
export async function getDocTemplatePage(
  params?: DocTemplatePageQuery,
): Promise<PageResult<DocTemplatePageItemVO>> {
  const page = await adminHttpClient.get<PageResult<DocTemplatePageItemVO>>(
    '/admin/ext/document/templates/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询本租户及平台共享启用模板下拉选项。
 */
export async function getDocTemplateOptions(
  templateType?: DocumentTemplateType,
): Promise<DocTemplateOptionVO[]> {
  const list = await adminHttpClient.get<DocTemplateOptionVO[]>(
    '/admin/ext/document/templates/options',
    { params: templateType ? { templateType } : undefined },
  );
  return Array.isArray(list) ? list : [];
}

/**
 * 查询单个文档模板详情（含结构化变量 Schema）。
 */
export async function getDocTemplateDetail(id: string): Promise<DocTemplateDetailVO> {
  return adminHttpClient.get<DocTemplateDetailVO>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * Multipart 上传新建文档模板（<= 5MB）。
 */
export async function createDocTemplate(formData: FormData): Promise<DocTemplateDetailVO> {
  return adminHttpClient.post<DocTemplateDetailVO, FormData>(
    '/admin/ext/document/templates',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
    },
  );
}

/**
 * 更新文档模板元数据与变量 Schema。
 */
export async function updateDocTemplate(
  id: string,
  payload: DocTemplateUpdateRequest,
): Promise<DocTemplateDetailVO> {
  return adminHttpClient.put<DocTemplateDetailVO, DocTemplateUpdateRequest>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/**
 * Multipart 覆写上传模板文件，递增修订号并保留已有变量中文配置。
 */
export async function overwriteDocTemplateFile(
  id: string,
  file: File,
): Promise<DocTemplateDetailVO> {
  const formData = new FormData();
  formData.append('file', file);
  return adminHttpClient.post<DocTemplateDetailVO, FormData>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/file`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
    },
  );
}

/**
 * 一键克隆平台共享或已有模板至当前工作租户。
 */
export async function cloneDocTemplate(
  id: string,
  payload: DocTemplateCloneRequest = {},
): Promise<DocTemplateDetailVO> {
  return adminHttpClient.post<DocTemplateDetailVO, DocTemplateCloneRequest>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/clone`,
    payload,
  );
}

/**
 * 切换文档模板启用/停用状态。
 */
export async function updateDocTemplateStatus(
  id: string,
  enabled: boolean,
): Promise<DocTemplateDetailVO> {
  return adminHttpClient.put<DocTemplateDetailVO, { status: number; enabled: boolean }>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/status`,
    { status: enabled ? 0 : 1, enabled },
  );
}

/**
 * 批量软删除文档模板（严禁删除平台共享模板）。
 */
export async function deleteDocTemplates(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/document/templates/${pathIds}`);
}

/**
 * 执行单份模板试渲染或正式套打（局部 60s 超时）。
 */
export async function renderDocTemplate(
  id: string,
  payload: DocTemplateRenderRequest,
): Promise<DocOperationResultVO> {
  return adminHttpClient.post<DocOperationResultVO, DocTemplateRenderRequest>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/render`,
    payload,
    { timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/**
 * 执行 JSON 行数组批量套打打包 ZIP（局部 60s 超时）。
 */
export async function batchRenderDocTemplate(
  id: string,
  payload: DocBatchRenderRequest,
): Promise<DocBatchRenderResultVO> {
  return adminHttpClient.post<DocBatchRenderResultVO, DocBatchRenderRequest>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/batch-render`,
    payload,
    { timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/**
 * 执行 `.xlsx` / `.csv` 数据文件批量套打打包 ZIP（局部 60s 超时）。
 */
export async function batchRenderDocTemplateFile(
  id: string,
  formData: FormData,
): Promise<DocBatchRenderResultVO> {
  return adminHttpClient.post<DocBatchRenderResultVO, FormData>(
    `/admin/ext/document/templates/${encodeURIComponent(id.trim())}/batch-render-file`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
    },
  );
}

/**
 * 分页查询当前租户公章及本人个人签名章。
 */
export async function getDocSealPage(
  params?: DocSealPageQuery,
): Promise<PageResult<DocSealPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<DocSealPageItemVO>>(
    '/admin/ext/document/seals/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询套打与盖章下拉可用的启用态视觉印章列表。
 */
export async function getAvailableDocSeals(): Promise<DocSealOptionVO[]> {
  const list = await adminHttpClient.get<DocSealOptionVO[]>('/admin/ext/document/seals/available');
  return Array.isArray(list) ? list : [];
}

/**
 * 同源鉴权拉取视觉印章 PNG / WEBP 二进制 Blob。
 */
export async function fetchDocSealImageBlob(id: string, signal?: AbortSignal): Promise<Blob> {
  return adminHttpClient.get<Blob>(
    `/admin/ext/document/seals/${encodeURIComponent(id.trim())}/image`,
    {
      responseType: 'blob',
      signal,
    },
  );
}

/**
 * Multipart 上传新增视觉印章（<= 2MB PNG/WEBP）。
 */
export async function createDocSeal(formData: FormData): Promise<DocSealPageItemVO> {
  return adminHttpClient.post<DocSealPageItemVO, FormData>(
    '/admin/ext/document/seals',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
    },
  );
}

/**
 * 更新视觉印章名称、默认尺寸与备注。
 */
export async function updateDocSeal(
  id: string,
  payload: DocSealUpdateRequest,
): Promise<DocSealPageItemVO> {
  return adminHttpClient.put<DocSealPageItemVO, DocSealUpdateRequest>(
    `/admin/ext/document/seals/${encodeURIComponent(id.trim())}`,
    payload,
  );
}

/**
 * 切换视觉印章启用/停用状态。
 */
export async function updateDocSealStatus(
  id: string,
  enabled: boolean,
): Promise<DocSealPageItemVO> {
  return adminHttpClient.put<DocSealPageItemVO, { status: number; enabled: boolean }>(
    `/admin/ext/document/seals/${encodeURIComponent(id.trim())}/status`,
    { status: enabled ? 0 : 1, enabled },
  );
}

/**
 * 批量软删除视觉印章。
 */
export async function deleteDocSeals(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/document/seals/${pathIds}`);
}

/**
 * 初始化待治理大 PDF（<= 20MB）上传会话。
 */
export async function initDocGovernUpload(
  payload: DocGovernUploadInitRequest,
  signal?: AbortSignal,
): Promise<DocGovernUploadInitVO> {
  return adminHttpClient.post<DocGovernUploadInitVO, DocGovernUploadInitRequest>(
    '/admin/ext/document/govern/upload-init',
    payload,
    { signal },
  );
}

/**
 * 纯净请求向 S3 预签名地址直传二进制数据块（剥离管理端鉴权头）。
 */
export async function putDocPresignedChunk(
  uploadUrl: string,
  payload: Blob,
  rawHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const headers = sanitizeDocDirectUploadHeaders(rawHeaders);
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

/**
 * 经服务端原始二进制代理通道上传单个分片（<= 4MB）。
 */
export async function uploadDocGovernProxyPart(
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<DocGovernUploadPartVO> {
  return adminHttpClient.put<DocGovernUploadPartVO, Blob>(
    `/admin/ext/document/govern/upload-parts/${encodeURIComponent(uploadToken.trim())}/${partNumber}`,
    chunk,
    {
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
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

/**
 * 拉取待治理上传会话指定页（1-based）PNG 定位底图（可选源口令仅走请求头 X-Pdf-Password）。
 */
export async function fetchUploadSessionPageImageBlob(
  uploadToken: string,
  pageNo: number,
  options: DocPageImageFetchOptions = {},
): Promise<Blob> {
  return adminHttpClient.get<Blob>(
    `/admin/ext/document/govern/upload-sessions/${encodeURIComponent(uploadToken.trim())}/pages/${pageNo}/image`,
    {
      responseType: 'blob',
      params: options.dpi ? { dpi: options.dpi } : undefined,
      headers: buildPdfPasswordHeaders(options.sourcePassword),
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
      signal: options.signal,
    },
  );
}

/**
 * 执行固定 6 步安全治理管道（局部 60s 超时）。
 */
export async function executeDocGovernance(
  payload: DocGovernExecuteRequest,
): Promise<DocOperationResultVO> {
  return adminHttpClient.post<DocOperationResultVO, DocGovernExecuteRequest>(
    '/admin/ext/document/govern/execute',
    payload,
    { timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/**
 * 执行独立高危 PDF 去密导出（局部 60s 超时）。
 */
export async function decryptDocPdf(
  payload: DocGovernDecryptRequest,
): Promise<DocOperationResultVO> {
  return adminHttpClient.post<DocOperationResultVO, DocGovernDecryptRequest>(
    '/admin/ext/document/govern/decrypt',
    payload,
    { timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS },
  );
}

/**
 * 分页查询文档处理与治理只读归档台账。
 */
export async function getDocRecordPage(
  params?: DocRecordPageQuery,
): Promise<PageResult<DocRecordPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<DocRecordPageItemVO>>(
    '/admin/ext/document/records/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条文档归档台账详情（含脱敏参数快照）。
 */
export async function getDocRecordDetail(id: string): Promise<DocRecordDetailVO> {
  return adminHttpClient.get<DocRecordDetailVO>(
    `/admin/ext/document/records/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 拉取既有 PDF 归档记录指定页（1-based）PNG 定位底图（可选源口令仅走请求头 X-Pdf-Password）。
 */
export async function fetchRecordPageImageBlob(
  id: string,
  pageNo: number,
  options: DocPageImageFetchOptions = {},
): Promise<Blob> {
  return adminHttpClient.get<Blob>(
    `/admin/ext/document/records/${encodeURIComponent(id.trim())}/pages/${pageNo}/image`,
    {
      responseType: 'blob',
      params: options.dpi ? { dpi: options.dpi } : undefined,
      headers: buildPdfPasswordHeaders(options.sourcePassword),
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
      signal: options.signal,
    },
  );
}

/**
 * 现签 5 分钟短 TTL attachment 下载链接。
 */
export async function getDocRecordDownloadUrl(id: string): Promise<DocRecordDownloadUrlVO> {
  return adminHttpClient.get<DocRecordDownloadUrlVO>(
    `/admin/ext/document/records/${encodeURIComponent(id.trim())}/download-url`,
  );
}

/**
 * 获取短链并触发下载：本地回退 `/admin/...` 端点走带鉴权头流式下载，跨源预签名外链走原生直链下载。
 */
export async function downloadDocRecordArtifact(
  recordId: string,
  fallbackFilename?: string | null,
): Promise<DocRecordDownloadUrlVO> {
  const issued = await getDocRecordDownloadUrl(recordId);
  const targetFilename = issued.filename || fallbackFilename || `document-${recordId}`;
  const url = issued.downloadUrl?.trim();
  if (!url) {
    throw new Error('服务端未返回有效下载地址');
  }
  if (url.startsWith('/admin/')) {
    await adminHttpClient.download(url, {
      filename: targetFilename,
      timeout: DOC_HEAVY_REQUEST_TIMEOUT_MS,
    });
  } else {
    triggerUrlDownload(url, targetFilename);
  }
  return issued;
}
