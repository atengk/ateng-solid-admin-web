import { createPageResult, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';
import type {
  ScreenCreateRequest,
  ScreenDetailVO,
  ScreenDraftSaveRequest,
  ScreenExportVO,
  ScreenImportRequest,
  ScreenMetricGroupVO,
  ScreenMetricPreviewRequest,
  ScreenPageItemVO,
  ScreenPageQuery,
  ScreenRuntimeMode,
  ScreenRuntimeVO,
  ScreenSchema,
  ScreenShareCreatedVO,
  ScreenShareCreateRequest,
  ScreenShareVO,
  ScreenSnapshotVO,
  ScreenStatus,
  ScreenThemeCode,
  ScreenUpdateRequest,
  ScreenVersionActionRequest,
  ScreenWidgetMetricResultVO,
  ScreenWsTicketRequest,
  ScreenWsTicketVO,
} from './types';

/**
 * 实时数据大屏管理端受保护 HTTP API 客户端（/admin/ext/screen/**）。
 *
 * @author Ateng
 * @since 2026-12-12
 */

const ADMIN_SCREEN_BASE = '/admin/ext/screen';

function toRequiredId(value: unknown, fallback = ''): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return String(value);
}

function toSafeNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeStatus(value: unknown): ScreenStatus {
  if (value === 'PUBLISHED' || value === 'OFFLINE') {
    return value;
  }
  return 'DRAFT';
}

function normalizeTheme(value: unknown): ScreenThemeCode {
  if (value === 'ateng-dark' || value === 'ateng-light') {
    return value;
  }
  return 'ateng-screen-dark';
}

function normalizeRuntimeMode(value: unknown): ScreenRuntimeMode {
  return value === 'draft' ? 'draft' : 'published';
}

function normalizePageItem(item: ScreenPageItemVO): ScreenPageItemVO {
  return {
    ...item,
    id: toRequiredId(item.id),
    status: normalizeStatus(item.status),
    canvasWidth: toSafeNumber(item.canvasWidth, 1920),
    canvasHeight: toSafeNumber(item.canvasHeight, 1080),
    themeCode: normalizeTheme(item.themeCode),
    draftVersion: toSafeNumber(item.draftVersion, 1),
    publishedVersion: toSafeNumber(item.publishedVersion, 0),
    version: toSafeNumber(item.version, 0),
    hasUnpublishedChanges: Boolean(item.hasUnpublishedChanges),
    activeShareCount: toSafeNumber(item.activeShareCount, 0),
    onlineViewerCount: toSafeNumber(item.onlineViewerCount, 0),
  };
}

function normalizeDetail(item: ScreenDetailVO): ScreenDetailVO {
  return {
    ...normalizePageItem(item),
    draftSchema: item.draftSchema ?? null,
    publishedSchema: item.publishedSchema ?? null,
  };
}

function normalizeShareVO(item: ScreenShareVO): ScreenShareVO {
  return {
    ...item,
    id: toRequiredId(item.id),
    screenId: toRequiredId(item.screenId),
    passcodeRequired: Boolean(item.passcodeRequired),
    revoked: Boolean(item.revoked),
    onlineCount: toSafeNumber(item.onlineCount, 0),
  };
}

/**
 * 获取当前容器聚合注册的全部白名单指标分组目录。
 */
export async function getScreenMetricCatalog(): Promise<ScreenMetricGroupVO[]> {
  const groups = await adminHttpClient.get<ScreenMetricGroupVO[]>(`${ADMIN_SCREEN_BASE}/metrics`);
  if (!Array.isArray(groups)) {
    return [];
  }
  return groups.map(group => ({
    group: group.group || '默认分组',
    metrics: Array.isArray(group.metrics) ? group.metrics : [],
  }));
}

/**
 * 获取开箱 1920x1080 24 列 6 类卡片预设模板。
 */
export async function getScreenDefaultTemplate(): Promise<ScreenSchema> {
  return adminHttpClient.get<ScreenSchema>(`${ADMIN_SCREEN_BASE}/templates/default`);
}

/**
 * 分页查询当前租户下的大屏列表。
 */
export async function getScreenPage(
  params?: ScreenPageQuery,
): Promise<PageResult<ScreenPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<ScreenPageItemVO>>(
    `${ADMIN_SCREEN_BASE}/page`,
    { params },
  );
  return createPageResult((page?.records ?? []).map(normalizePageItem), page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单个大屏详情（含草稿与已发布双版本结构）。
 */
export async function getScreenDetail(id: string): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.get<ScreenDetailVO>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}`,
  );
  return normalizeDetail(detail);
}

/**
 * 新建实时数据大屏（初始态 DRAFT）。
 */
export async function createScreen(data: ScreenCreateRequest): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.post<ScreenDetailVO, ScreenCreateRequest>(
    ADMIN_SCREEN_BASE,
    data,
  );
  return normalizeDetail(detail);
}

/**
 * 编辑大屏基础元信息。
 */
export async function updateScreen(id: string, data: ScreenUpdateRequest): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.put<ScreenDetailVO, ScreenUpdateRequest>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}`,
    data,
  );
  return normalizeDetail(detail);
}

/**
 * 逻辑删除大屏并级联软删关联分享配置。
 */
export async function deleteScreen(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}`);
}

/**
 * 保存设计器草稿画布结构。
 */
export async function saveScreenDraft(
  id: string,
  data: ScreenDraftSaveRequest,
): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.put<ScreenDetailVO, ScreenDraftSaveRequest>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/draft`,
    data,
  );
  return normalizeDetail(detail);
}

/**
 * 放弃未发布草稿修改并还原至最近一次已发布快照。
 */
export async function discardScreenDraft(
  id: string,
  data?: ScreenVersionActionRequest,
): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.post<
    ScreenDetailVO,
    ScreenVersionActionRequest | undefined
  >(`${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/draft/discard`, data);
  return normalizeDetail(detail);
}

/**
 * 发布或重新发布大屏。
 */
export async function publishScreen(
  id: string,
  data?: ScreenVersionActionRequest,
): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.post<
    ScreenDetailVO,
    ScreenVersionActionRequest | undefined
  >(`${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/publish`, data);
  return normalizeDetail(detail);
}

/**
 * 下线已发布大屏并即时踢断关联投屏在线会话。
 */
export async function offlineScreen(
  id: string,
  data?: ScreenVersionActionRequest,
): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.post<
    ScreenDetailVO,
    ScreenVersionActionRequest | undefined
  >(`${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/offline`, data);
  return normalizeDetail(detail);
}

/**
 * 导入脱敏大屏 JSON 载体。
 */
export async function importScreen(data: ScreenImportRequest): Promise<ScreenDetailVO> {
  const detail = await adminHttpClient.post<ScreenDetailVO, ScreenImportRequest>(
    `${ADMIN_SCREEN_BASE}/import`,
    data,
  );
  return normalizeDetail(detail);
}

/**
 * 导出脱敏可移植的大屏 JSON 载体。
 */
export async function exportScreen(id: string): Promise<ScreenExportVO> {
  return adminHttpClient.get<ScreenExportVO>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/export`,
  );
}

/**
 * 设计器按需单卡或批量预览白名单指标数据。
 */
export async function previewScreenMetrics(
  data: ScreenMetricPreviewRequest,
): Promise<ScreenWidgetMetricResultVO[]> {
  const items = await adminHttpClient.post<
    ScreenWidgetMetricResultVO[],
    ScreenMetricPreviewRequest
  >(`${ADMIN_SCREEN_BASE}/metrics/preview`, data);
  return Array.isArray(items) ? items : [];
}

/**
 * 获取管理端运行态元信息与画布结构。
 */
export async function getScreenRuntime(
  id: string,
  mode: ScreenRuntimeMode = 'published',
): Promise<ScreenRuntimeVO> {
  const runtime = await adminHttpClient.get<ScreenRuntimeVO>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/runtime`,
    { params: { mode } },
  );
  return {
    ...runtime,
    screenId: toRequiredId(runtime.screenId),
    status: normalizeStatus(runtime.status),
    mode: normalizeRuntimeMode(runtime.mode),
    version: toSafeNumber(runtime.version, 1),
    realtimeEnabled: Boolean(runtime.realtimeEnabled),
  };
}

/**
 * 批量采集运行态整屏首帧或降级轮询指标快照。
 */
export async function getScreenSnapshot(
  id: string,
  mode: ScreenRuntimeMode = 'published',
): Promise<ScreenSnapshotVO> {
  const snapshot = await adminHttpClient.post<ScreenSnapshotVO>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(id.trim())}/metrics/snapshot`,
    undefined,
    { params: { mode } },
  );
  return {
    ...snapshot,
    screenId: toRequiredId(snapshot.screenId),
    mode: normalizeRuntimeMode(snapshot.mode),
    version: toSafeNumber(snapshot.version, 1),
    items: Array.isArray(snapshot.items) ? snapshot.items : [],
  };
}

/**
 * 基于当前管理端会话与工作租户签发 15 秒一次性 rtkt_ WS 握手短票据。
 */
export async function issueAdminScreenWsTicket(
  data?: ScreenWsTicketRequest,
): Promise<ScreenWsTicketVO> {
  return adminHttpClient.post<ScreenWsTicketVO, ScreenWsTicketRequest | undefined>(
    `${ADMIN_SCREEN_BASE}/ws-ticket`,
    data,
  );
}

/**
 * 列出指定大屏关联的脱敏投屏分享记录。
 */
export async function getScreenShares(screenId: string): Promise<ScreenShareVO[]> {
  const shares = await adminHttpClient.get<ScreenShareVO[]>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(screenId.trim())}/shares`,
  );
  return Array.isArray(shares) ? shares.map(normalizeShareVO) : [];
}

/**
 * 创建受控免登录投屏分享（仅本次返回一次性明文 shareToken 与 sharePath）。
 */
export async function createScreenShare(
  screenId: string,
  data: ScreenShareCreateRequest,
): Promise<ScreenShareCreatedVO> {
  const created = await adminHttpClient.post<ScreenShareCreatedVO, ScreenShareCreateRequest>(
    `${ADMIN_SCREEN_BASE}/${encodeURIComponent(screenId.trim())}/shares`,
    data,
  );
  return {
    ...normalizeShareVO(created),
    shareToken: created.shareToken,
    sharePath: created.sharePath,
  };
}

/**
 * 手动撤销指定投屏分享并即时踢断全部在线投屏连接。
 */
export async function revokeScreenShare(shareId: string): Promise<void> {
  await adminHttpClient.post<void>(
    `${ADMIN_SCREEN_BASE}/shares/${encodeURIComponent(shareId.trim())}/revoke`,
  );
}

/**
 * 逻辑删除指定投屏分享并即时清理在线连接与访问凭证。
 */
export async function deleteScreenShare(shareId: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${ADMIN_SCREEN_BASE}/shares/${encodeURIComponent(shareId.trim())}`,
  );
}
