import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 文件与附件管理扩展 HTTP API 与强类型契约（对齐后端 ExtFileController / ExtFileUploadController）。
 *
 * @author Ateng
 * @since 2026-12-04
 */

/**
 * 附件访问级别字面量（PRIVATE=私有，PUBLIC=公开）。
 */
export type FileAccessLevel = 'PRIVATE' | 'PUBLIC';

/**
 * 附件分类字面量（IMAGE / DOCUMENT / TEXT / ARCHIVE / OTHER）。
 */
export type FileCategory = 'IMAGE' | 'DOCUMENT' | 'TEXT' | 'ARCHIVE' | 'OTHER';

/**
 * 附件业务空间域字面量（LEDGER=后台台账，PERSONAL_DROP=个人快传）。
 */
export type FileBizScope = 'LEDGER' | 'PERSONAL_DROP';

/**
 * 受控文件外链状态字面量（ACTIVE=生效中，REVOKED=已撤销）。
 */
export type FileShareStatus = 'ACTIVE' | 'REVOKED';

/**
 * 上传传输协议模式字面量。
 */
export type ExtFileUploadMode = 'PRESIGNED_SINGLE' | 'PRESIGNED_MULTIPART' | 'SERVER_PROXY';

/**
 * 附件访问外链类型字面量（PUBLIC_DIRECT=永久公开直链，PRESIGNED=限时预签名链接）。
 */
export type ExtFileUrlType = 'PUBLIC_DIRECT' | 'PRESIGNED';

/**
 * 文件台账分页查询参数。
 */
export interface ExtFileQuery extends PageQuery {
  /**
   * 原始文件名关键字
   */
  originalName?: string;
  /**
   * 访问级别筛选
   */
  accessLevel?: FileAccessLevel;
  /**
   * 文件分类筛选
   */
  fileCategory?: FileCategory;
  /**
   * 业务类型关键字
   */
  bizType?: string;
  /**
   * 业务空间域筛选（LEDGER=后台台账，PERSONAL_DROP=个人快传）
   */
  bizScope?: FileBizScope;
  /**
   * 上传人账号关键字
   */
  uploadUserName?: string;
  /**
   * 上传开始时间（yyyy-MM-dd HH:mm:ss）
   */
  beginTime?: string;
  /**
   * 上传结束时间（yyyy-MM-dd HH:mm:ss）
   */
  endTime?: string;
}

/**
 * 不可变附件台账列表与详情视图对象。
 */
export interface ExtFileVO {
  id: string;
  tenantId: string;
  originalName: string;
  objectKey: string;
  storageType: string;
  fileExt: string;
  fileCategory: FileCategory;
  contentType: string;
  fileSize: number;
  accessLevel: FileAccessLevel;
  etag?: string | null;
  contentSha256?: string | null;
  bizScope?: FileBizScope | string | null;
  uploadUserId: string;
  uploadUserName: string;
  bizType?: string | null;
  bizId?: string | null;
  remark?: string | null;
  createTime: string;
}

/**
 * 文件访问或下载链接响应模型。
 */
export interface FileAccessUrlVO {
  id: string;
  url: string;
  urlType: ExtFileUrlType;
  disposition: string;
  expireAt?: string | null;
}

/**
 * 纯文本文件安全在线预览响应模型。
 */
export interface FileTextPreviewVO {
  id: string;
  originalName: string;
  fileExt: string;
  contentType: string;
  fileSize: number;
  charset: string;
  content: string;
}

/**
 * 上传初始化请求参数。
 */
export interface FileUploadInitRequest {
  originalName: string;
  contentType?: string;
  fileSize: number;
  accessLevel?: FileAccessLevel;
  bizType?: string;
  bizId?: string;
  remark?: string;
}

/**
 * 分片预签名直传地址视图。
 */
export interface FileUploadPartUrlVO {
  partNumber: number;
  uploadUrl: string;
  headers?: Record<string, string>;
}

/**
 * 上传初始化响应视图。
 */
export interface FileUploadInitVO {
  uploadToken: string;
  uploadMode: ExtFileUploadMode;
  objectKey: string;
  partSize: number;
  totalParts: number;
  uploadUrl?: string | null;
  uploadHeaders?: Record<string, string>;
  partUrls?: FileUploadPartUrlVO[];
  expireAt: string;
}

/**
 * 代理上传分片回执视图。
 */
export interface FileUploadPartVO {
  uploadToken: string;
  partNumber: number;
  uploadedSize: number;
  etag?: string | null;
}

/**
 * 创建受控文件外链分享请求参数（POST /admin/ext/file/shares）。
 */
export interface FileShareCreateRequest {
  /**
   * 目标附件主键（64 位雪花 ID 字符串）
   */
  fileId: string;
  /**
   * 有效天数（默认 7 天，上限 30 天）
   */
  expireDays?: number;
  /**
   * 显式过期时间（可选，优先于 expireDays）
   */
  expireTime?: string;
  /**
   * 是否申请永不过期（默认 false）
   */
  permanent?: boolean;
  /**
   * 可选 4~8 位字母数字提取码（留空表示免提取码）
   */
  extractCode?: string;
  /**
   * 可选最大下载次数上限（1~10000，留空表示不限）
   */
  maxDownloads?: number;
}

/**
 * 全租户外链分享治理分页查询参数（GET /admin/ext/file/shares/page）。
 */
export interface FileSharePageQuery extends PageQuery {
  /**
   * 外链状态筛选（ACTIVE / REVOKED）
   */
  status?: FileShareStatus;
  /**
   * 关联原始文件名关键字（模糊匹配）
   */
  originalName?: string;
  /**
   * 公开分享短码（精确匹配）
   */
  shareCode?: string;
  /**
   * 关联附件主键筛选
   */
  fileId?: string;
}

/**
 * 受控文件外链分享列表与创建视图对象。
 * 后台全租户管理列表恒不返回 extractCode 明文，仅透出 hasExtractCode 保护状态。
 */
export interface FileShareVO {
  id: string;
  fileId: string;
  originalName?: string | null;
  fileSize?: number | null;
  fileExt?: string | null;
  bizScope?: FileBizScope | string | null;
  fileDeleted?: boolean | null;
  shareCode: string;
  hasExtractCode: boolean;
  extractCode?: string | null;
  expireTime?: string | null;
  maxDownloads?: number | null;
  downloadCount: number;
  status: FileShareStatus;
  revokedTime?: string | null;
  creatorUserId: string;
  creatorUserName: string;
  createTime: string;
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
 * 清洗浏览器 S3 预签名直传请求头，强制剥离管理端认证头、租户头与浏览器禁用头。
 *
 * @param rawHeaders 后端下发的签名建议请求头
 * @returns 干净的可透传直传请求头映射
 */
export function sanitizeDirectUploadHeaders(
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

/**
 * 分页查询当前工作租户下的附件台账。
 *
 * @param params 查询与分页条件
 * @returns 空安全分页结果
 */
export async function getExtFilePage(params?: ExtFileQuery): Promise<PageResult<ExtFileVO>> {
  const page = await adminHttpClient.get<PageResult<ExtFileVO>>('/admin/ext/file/page', {
    params,
  });
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条附件档案详情。
 *
 * @param id 附件主键
 * @returns 附件详情视图
 */
export async function getExtFileDetail(id: string): Promise<ExtFileVO> {
  return adminHttpClient.get<ExtFileVO>(`/admin/ext/file/${encodeURIComponent(id.trim())}`);
}

/**
 * 签发附件访问或下载链接（后端按访问级别、驱动与公开基址动态返回直链或短效预签名链接）。
 *
 * @param id          附件主键
 * @param disposition 内容处置方式（attachment / inline）
 * @returns 访问链接与有效期描述
 */
export async function getExtFileAccessUrl(
  id: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): Promise<FileAccessUrlVO> {
  return adminHttpClient.get<FileAccessUrlVO>(
    `/admin/ext/file/${encodeURIComponent(id.trim())}/access-url`,
    {
      params: { disposition },
    },
  );
}

/**
 * 安全读取受控纯文本附件内容用于前端纯文本转义预览。
 *
 * @param id 附件主键
 * @returns UTF-8 纯文本预览响应
 */
export async function getExtFileTextPreview(id: string): Promise<FileTextPreviewVO> {
  return adminHttpClient.get<FileTextPreviewVO>(
    `/admin/ext/file/${encodeURIComponent(id.trim())}/text-preview`,
  );
}

/**
 * 批量删除指定附件台账记录（单次最多 50 条）。
 *
 * @param ids 单个主键或主键数组
 * @returns 空完成 Promise
 */
export async function deleteExtFiles(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/file/${pathIds}`);
}

/**
 * 初始化上传会话并获取服务端裁决的传输协议（PRESIGNED_SINGLE / PRESIGNED_MULTIPART / SERVER_PROXY）。
 *
 * @param data   上传初始化声明参数
 * @param signal 可选取消信号
 * @returns 上传会话令牌与调度载荷
 */
export async function initExtFileUpload(
  data: FileUploadInitRequest,
  signal?: AbortSignal,
): Promise<FileUploadInitVO> {
  return adminHttpClient.post<FileUploadInitVO, FileUploadInitRequest>(
    '/admin/ext/file/upload/init',
    data,
    { signal },
  );
}

/**
 * 使用纯净独立请求客户端向 S3 预签名地址直传二进制数据块（严禁附带管理端认证/租户请求头与禁用头）。
 *
 * @param uploadUrl  预签名上传地址
 * @param payload    二进制文件或分片切片
 * @param rawHeaders 后端返回的签名自定义头
 * @param signal     可选取消信号
 */
export async function putPresignedObject(
  uploadUrl: string,
  payload: Blob,
  rawHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const headers = sanitizeDirectUploadHeaders(rawHeaders);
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
 * 经服务端二进制流代理上传单个分片（经受控管理端客户端发送并保留鉴权与租户头）。
 *
 * @param uploadToken 上传会话令牌
 * @param partNumber  1-based 分片序号
 * @param chunk       原始二进制切片
 * @param options     取消与进度回调选项
 * @returns 分片上传回执
 */
export async function uploadExtFileProxyPart(
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<FileUploadPartVO> {
  return adminHttpClient.put<FileUploadPartVO, Blob>(
    `/admin/ext/file/upload/proxy/${encodeURIComponent(uploadToken)}/${partNumber}`,
    chunk,
    {
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      timeout: 120_000,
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
 * 提交上传完成确认请求，触发服务端四步安全闸校验与入库。
 *
 * @param uploadToken 上传会话令牌
 * @param signal      可选取消信号
 * @returns 已归档的不可变附件档案视图
 */
export async function confirmExtFileUpload(
  uploadToken: string,
  signal?: AbortSignal,
): Promise<ExtFileVO> {
  return adminHttpClient.post<ExtFileVO, { uploadToken: string }>(
    '/admin/ext/file/upload/confirm',
    { uploadToken },
    {
      timeout: 120_000,
      signal,
    },
  );
}

/**
 * 主动中止进行中的上传会话并通知后端清理存储残留。
 *
 * @param uploadToken 上传会话令牌
 */
export async function abortExtFileUpload(uploadToken: string): Promise<void> {
  if (!uploadToken.trim()) {
    return;
  }
  await adminHttpClient.post<void, { uploadToken: string }>('/admin/ext/file/upload/abort', {
    uploadToken,
  });
}

/**
 * 管理台为当前工作租户下指定附件创建受控外链（需要 ext:file:share:manage 权限）。
 *
 * @param data 外链创建配置参数
 * @returns 创建成功的外链视图（当次响应含本人配置的提取码便于复制）
 */
export async function createAdminFileShare(data: FileShareCreateRequest): Promise<FileShareVO> {
  return adminHttpClient.post<FileShareVO, FileShareCreateRequest>('/admin/ext/file/shares', data);
}

/**
 * 管理台分页查询当前工作租户下全部受控外链分享台账（不含他人明文提取码）。
 *
 * @param params 分页与筛选参数
 * @returns 空安全分页结果
 */
export async function getAdminFileSharePage(
  params?: FileSharePageQuery,
): Promise<PageResult<FileShareVO>> {
  const page = await adminHttpClient.get<PageResult<FileShareVO>>('/admin/ext/file/shares/page', {
    params,
  });
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 管理台强制撤销指定受控外链分享（撤销后立即对外失效）。
 *
 * @param id 外链分享主键
 */
export async function revokeAdminFileShare(id: string): Promise<void> {
  const trimmed = id.trim();
  if (!trimmed) {
    return;
  }
  await adminHttpClient.put<void>(`/admin/ext/file/shares/${encodeURIComponent(trimmed)}/revoke`);
}
