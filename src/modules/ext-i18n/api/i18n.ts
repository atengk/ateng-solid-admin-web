import { BusinessException, createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import type { CommonStatus } from '@/api/types';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';
import type {
  I18nExcelExportMode,
  I18nExportScope,
  I18nImportConflictStrategy,
  I18nJsonExportFormat,
  I18nMessageCategory,
  I18nMessageSource,
} from '../i18nHelper';

/**
 * 企业动态多语言治理扩展（ext-i18n）强类型 API 契约与接口封装。
 * 对齐后端 2 个公开运行态端点与 20 个管理台端点；所有雪花主外键与 `tenantId` 均统一声明为 `string`。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 平台全局语种视图模型（GET /admin/ext/i18n/languages）。
 */
export interface I18nLanguageVO {
  id: string;
  localeCode: string;
  displayName: string;
  englishName?: string | null;
  isDefault: boolean;
  sort: number;
  status: CommonStatus;
  remark?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
}

/**
 * 公开启用语种清单响应模型（GET /public/ext/i18n/languages）。
 */
export interface I18nPublicLanguagesVO {
  defaultLocale: string;
  resolvedLocale: string;
  languages: I18nLanguageVO[];
}

/**
 * 公开 UI 语言包响应模型（GET /public/ext/i18n/bundle）。
 */
export interface I18nBundleVO {
  locale: string;
  defaultLocale: string;
  tenantId: string;
  etag: string;
  messages: Record<string, string>;
}

/**
 * 公开 UI 语言包抓取结果（区分布尔 `304 Not Modified` 复用与 `200 OK` 全新快照）。
 */
export type FetchPublicBundleResult =
  | { status: 'not-modified' }
  | { status: 'ok'; bundle: I18nBundleVO };

/**
 * 新增平台语种请求载荷（POST /admin/ext/i18n/languages）。
 */
export interface I18nLanguageCreateRequest {
  localeCode: string;
  displayName: string;
  englishName?: string | null;
  isDefault?: boolean;
  sort?: number;
  status?: CommonStatus;
  remark?: string | null;
}

/**
 * 修改平台语种请求载荷（PUT /admin/ext/i18n/languages/{id}）。
 */
export interface I18nLanguageUpdateRequest {
  displayName: string;
  englishName?: string | null;
  sort?: number;
  remark?: string | null;
}

/**
 * 词条双视角合并分页查询参数（GET /admin/ext/i18n/messages/page）。
 */
export interface I18nMessagePageQuery extends PageQuery {
  targetLocale?: string;
  baseLocale?: string;
  category?: I18nMessageCategory;
  keyword?: string;
  source?: I18nMessageSource;
  missingOnly?: boolean;
  status?: CommonStatus;
}

/**
 * 词条双视角合并分页行视图模型。
 */
export interface I18nMessageMergedVO {
  id?: string | null;
  tenantId: string;
  platformMessageId?: string | null;
  overrideMessageId?: string | null;
  localeCode: string;
  baseLocale: string;
  category: I18nMessageCategory;
  messageKey: string;
  source: I18nMessageSource;
  baselineValue?: string | null;
  platformValue?: string | null;
  overrideValue?: string | null;
  effectiveValue?: string | null;
  missing: boolean;
  status?: CommonStatus | null;
  remark?: string | null;
  canEdit: boolean;
  canRestoreBaseline: boolean;
  updateTime?: string | null;
}

/**
 * 单条词条物理记录详情模型（GET /admin/ext/i18n/messages/{id}）。
 */
export interface I18nMessageDetailVO {
  id: string;
  tenantId: string;
  localeCode: string;
  category: I18nMessageCategory;
  messageKey: string;
  messageValue: string;
  status: CommonStatus;
  remark?: string | null;
  createBy?: string | null;
  createTime?: string | null;
  updateBy?: string | null;
  updateTime?: string | null;
}

/**
 * 缺失译文统计摘要视图模型（GET /admin/ext/i18n/messages/missing-summary）。
 */
export interface I18nMissingSummaryVO {
  targetLocale: string;
  baseLocale: string;
  totalMissing: number;
  byCategory: Record<string, number>;
}

/**
 * 新增词条请求载荷（POST /admin/ext/i18n/messages）。
 */
export interface I18nMessageCreateRequest {
  localeCode: string;
  category: I18nMessageCategory;
  messageKey: string;
  messageValue: string;
  status?: CommonStatus;
  remark?: string | null;
}

/**
 * 修改词条请求载荷（PUT /admin/ext/i18n/messages/{id}）。
 */
export interface I18nMessageUpdateRequest {
  messageValue: string;
  status?: CommonStatus;
  remark?: string | null;
}

/**
 * 行内补译或租户覆写幂等 Upsert 请求载荷（PUT /admin/ext/i18n/messages/upsert）。
 */
export interface I18nMessageUpsertRequest {
  localeCode: string;
  category: I18nMessageCategory;
  messageKey: string;
  messageValue: string;
  status?: CommonStatus;
  remark?: string | null;
}

/**
 * JSON 导入请求体载荷（POST /admin/ext/i18n/messages/import/json）。
 */
export interface I18nJsonImportRequest {
  localeCode: string;
  category: I18nMessageCategory;
  conflictStrategy: I18nImportConflictStrategy;
  payload?: Record<string, unknown>;
  rawJson?: string;
}

/**
 * 单条批量导入校验失败明细模型。
 */
export interface I18nImportErrorVO {
  rowNum?: number | null;
  keyPath?: string | null;
  columnName?: string | null;
  errorCode?: number | null;
  errorMessage: string;
  rawValue?: string | null;
}

/**
 * 原子批量导入汇总响应模型。
 */
export interface I18nImportResultVO {
  totalCount: number;
  successCount: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failCount: number;
  errors: I18nImportErrorVO[];
  feedbackToken?: string | null;
}

/**
 * JSON 导出筛选与展开参数（GET /admin/ext/i18n/messages/export/json）。
 */
export interface I18nJsonExportQuery {
  localeCode: string;
  category?: I18nMessageCategory;
  format?: I18nJsonExportFormat;
  scope?: I18nExportScope;
}

/**
 * Excel 导出筛选与模板模式参数（GET /admin/ext/i18n/messages/export/excel）。
 */
export interface I18nExcelExportQuery {
  targetLocale?: string;
  baseLocale?: string;
  category?: I18nMessageCategory;
  keyword?: string;
  source?: I18nMessageSource;
  mode?: I18nExcelExportMode;
}

/**
 * L2 缓存预热刷新与广播结果模型（POST /admin/ext/i18n/cache/refresh）。
 */
export interface I18nCacheRefreshVO {
  localeCode?: string | null;
  refreshedLanguages: number;
  refreshedTenants: number;
  refreshedBuckets: number;
  l2Writable: boolean;
  refreshedAt?: string | null;
}

/**
 * 拉取公开启用态语种清单与当前协商语种（支持通过 `loginExtensions` 元数据路径覆写）。
 */
export async function getPublicI18nLanguages(
  params?: { lang?: string },
  endpointPath = '/public/ext/i18n/languages',
): Promise<I18nPublicLanguagesVO> {
  const data = await adminHttpClient.get<I18nPublicLanguagesVO>(endpointPath, {
    params: params?.lang ? { lang: params.lang } : undefined,
  });
  return {
    defaultLocale: data?.defaultLocale ?? 'zh-CN',
    resolvedLocale: data?.resolvedLocale ?? 'zh-CN',
    languages: data?.languages ?? [],
  };
}

/**
 * 拉取公开 `UI` 语言包，内置强 `ETag` (`If-None-Match`) 与 HTTP `304 Not Modified` 识别。
 */
export async function fetchPublicI18nBundle(options?: {
  lang?: string;
  ifNoneMatch?: string;
  endpointPath?: string;
}): Promise<FetchPublicBundleResult> {
  const endpointPath = options?.endpointPath || '/public/ext/i18n/bundle';
  const headers = options?.ifNoneMatch ? { 'If-None-Match': options.ifNoneMatch } : undefined;
  try {
    const data = await adminHttpClient.get<I18nBundleVO | null | undefined | ''>(endpointPath, {
      params: options?.lang ? { lang: options.lang } : undefined,
      headers,
      validateStatus: status => (status >= 200 && status < 300) || status === 304,
    });
    if (!data || typeof data !== 'object' || typeof data.locale !== 'string') {
      return { status: 'not-modified' };
    }
    return {
      status: 'ok',
      bundle: {
        locale: data.locale,
        defaultLocale: data.defaultLocale ?? 'zh-CN',
        tenantId: data.tenantId ?? '0',
        etag: data.etag ?? '',
        messages: data.messages ?? {},
      },
    };
  } catch (error) {
    if (error instanceof BusinessException && error.code === 304) {
      return { status: 'not-modified' };
    }
    throw error;
  }
}

/**
 * 查询全部平台语种列表（含启停状态与默认标记）。
 */
export async function listI18nLanguages(): Promise<I18nLanguageVO[]> {
  const list = await adminHttpClient.get<I18nLanguageVO[]>('/admin/ext/i18n/languages');
  return list ?? [];
}

/**
 * 查询单个平台语种详情。
 */
export async function getI18nLanguageDetail(id: string): Promise<I18nLanguageVO> {
  return adminHttpClient.get<I18nLanguageVO>(
    `/admin/ext/i18n/languages/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 新增平台全局语种。
 */
export async function createI18nLanguage(data: I18nLanguageCreateRequest): Promise<string> {
  return adminHttpClient.post<string, I18nLanguageCreateRequest>('/admin/ext/i18n/languages', data);
}

/**
 * 修改平台全局语种基础展示信息。
 */
export async function updateI18nLanguage(
  id: string,
  data: I18nLanguageUpdateRequest,
): Promise<void> {
  await adminHttpClient.put<void, I18nLanguageUpdateRequest>(
    `/admin/ext/i18n/languages/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 切换平台语种启停状态。
 */
export async function updateI18nLanguageStatus(id: string, status: CommonStatus): Promise<void> {
  await adminHttpClient.put<void, { status: CommonStatus }>(
    `/admin/ext/i18n/languages/${encodeURIComponent(id.trim())}/status`,
    { status },
  );
}

/**
 * 将指定启用态语种切换为系统默认语种。
 */
export async function setDefaultI18nLanguage(id: string): Promise<void> {
  await adminHttpClient.put<void>(
    `/admin/ext/i18n/languages/${encodeURIComponent(id.trim())}/default`,
  );
}

/**
 * 物理删除无词条引用的非默认语种。
 */
export async function deleteI18nLanguage(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`/admin/ext/i18n/languages/${encodeURIComponent(id.trim())}`);
}

/**
 * 分页查询目标语种词条的双视角合并视图。
 */
export async function getI18nMessagePage(
  params?: I18nMessagePageQuery,
): Promise<PageResult<I18nMessageMergedVO>> {
  const page = await adminHttpClient.get<PageResult<I18nMessageMergedVO>>(
    '/admin/ext/i18n/messages/page',
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 统计目标语种相对基准对照语种的未译摘要计数。
 */
export async function getI18nMissingSummary(params?: {
  targetLocale?: string;
  baseLocale?: string;
}): Promise<I18nMissingSummaryVO> {
  const summary = await adminHttpClient.get<I18nMissingSummaryVO>(
    '/admin/ext/i18n/messages/missing-summary',
    { params },
  );
  return {
    targetLocale: summary?.targetLocale ?? '',
    baseLocale: summary?.baseLocale ?? '',
    totalMissing: summary?.totalMissing ?? 0,
    byCategory: summary?.byCategory ?? {},
  };
}

/**
 * 查询单条词条物理记录详情。
 */
export async function getI18nMessageDetail(id: string): Promise<I18nMessageDetailVO> {
  return adminHttpClient.get<I18nMessageDetailVO>(
    `/admin/ext/i18n/messages/${encodeURIComponent(id.trim())}`,
  );
}

/**
 * 新增多语言词条。
 */
export async function createI18nMessage(data: I18nMessageCreateRequest): Promise<string> {
  return adminHttpClient.post<string, I18nMessageCreateRequest>('/admin/ext/i18n/messages', data);
}

/**
 * 按物理主键修改词条译文、状态与备注。
 */
export async function updateI18nMessage(
  id: string,
  data: I18nMessageUpdateRequest,
): Promise<void> {
  await adminHttpClient.put<void, I18nMessageUpdateRequest>(
    `/admin/ext/i18n/messages/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 行内补译或租户一键覆写幂等 Upsert 保存。
 */
export async function upsertI18nMessage(data: I18nMessageUpsertRequest): Promise<string> {
  return adminHttpClient.put<string, I18nMessageUpsertRequest>(
    '/admin/ext/i18n/messages/upsert',
    data,
  );
}

/**
 * 批量物理删除词条或还原租户覆写记录至平台基线。
 */
export async function deleteI18nMessages(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/i18n/messages/${pathIds}`);
}

function normalizeImportResult(raw: I18nImportResultVO): I18nImportResultVO {
  return {
    totalCount: raw?.totalCount ?? 0,
    successCount: raw?.successCount ?? 0,
    createdCount: raw?.createdCount ?? 0,
    updatedCount: raw?.updatedCount ?? 0,
    skippedCount: raw?.skippedCount ?? 0,
    failCount: raw?.failCount ?? 0,
    errors: raw?.errors ?? [],
    feedbackToken: raw?.feedbackToken ?? null,
  };
}

/**
 * 通过文件上传整批原子校验导入 JSON 语言包。
 */
export async function importI18nJsonFile(
  file: File,
  options: {
    localeCode: string;
    category: I18nMessageCategory;
    conflictStrategy: I18nImportConflictStrategy;
  },
): Promise<I18nImportResultVO> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('localeCode', options.localeCode);
  formData.append('category', options.category);
  formData.append('conflictStrategy', options.conflictStrategy);
  const result = await adminHttpClient.post<I18nImportResultVO, FormData>(
    '/admin/ext/i18n/messages/import/json',
    formData,
    { timeout: 120_000 },
  );
  return normalizeImportResult(result);
}

/**
 * 通过 JSON 文本或对象请求体执行整批原子校验导入。
 */
export async function importI18nJsonPayload(
  data: I18nJsonImportRequest,
): Promise<I18nImportResultVO> {
  const result = await adminHttpClient.post<I18nImportResultVO, I18nJsonImportRequest>(
    '/admin/ext/i18n/messages/import/json',
    data,
    { timeout: 120_000 },
  );
  return normalizeImportResult(result);
}

/**
 * 导出 JSON 语言包并触发浏览器下载。
 */
export async function exportI18nJson(params: I18nJsonExportQuery): Promise<boolean> {
  const filename = `i18n-${params.localeCode}.json`;
  return adminHttpClient.download('/admin/ext/i18n/messages/export/json', filename, {
    params,
  });
}

/**
 * 上传 Excel 工作簿（`.xlsx` <= 5MB / <= 5,000 行）执行整批原子校验导入。
 */
export async function importI18nExcel(
  file: File,
  options?: {
    defaultLocale?: string;
    conflictStrategy?: I18nImportConflictStrategy;
  },
): Promise<I18nImportResultVO> {
  const formData = new FormData();
  formData.append('file', file);
  if (options?.defaultLocale) {
    formData.append('defaultLocale', options.defaultLocale);
  }
  if (options?.conflictStrategy) {
    formData.append('conflictStrategy', options.conflictStrategy);
  }
  const result = await adminHttpClient.post<I18nImportResultVO, FormData>(
    '/admin/ext/i18n/messages/import/excel',
    formData,
    { timeout: 120_000 },
  );
  return normalizeImportResult(result);
}

/**
 * 流式导出 Excel 词条台账或缺失待补译对照模板工作簿。
 */
export async function exportI18nExcel(params?: I18nExcelExportQuery): Promise<boolean> {
  const defaultName =
    params?.mode === 'MISSING_TEMPLATE'
      ? `i18n-missing-${params.targetLocale || 'template'}.xlsx`
      : `i18n-messages-${params?.targetLocale || 'all'}.xlsx`;
  return adminHttpClient.download('/admin/ext/i18n/messages/export/excel', defaultName, {
    params,
  });
}

/**
 * 按令牌下载 Excel 导入标红批注纠错工作簿。
 */
export async function downloadI18nImportFeedback(feedbackToken: string): Promise<Blob> {
  return adminHttpClient.get<Blob>(
    `/admin/ext/i18n/messages/import/feedback/${encodeURIComponent(feedbackToken.trim())}`,
    { responseType: 'blob' },
  );
}

/**
 * 手动刷新预热多语言 L2 缓存并广播集群失效。
 */
export async function refreshI18nCache(localeCode?: string): Promise<I18nCacheRefreshVO> {
  const trimmed = localeCode?.trim();
  return adminHttpClient.post<I18nCacheRefreshVO, { localeCode?: string }>(
    '/admin/ext/i18n/cache/refresh',
    trimmed ? { localeCode: trimmed } : {},
  );
}
