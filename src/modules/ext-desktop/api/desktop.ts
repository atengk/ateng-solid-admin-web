import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 跨平台桌面端发版与终端治理管理台 HTTP API 与强类型契约
 * （1:1 对齐服务端 /admin/ext/desktop/releases/** 与 /admin/ext/desktop/devices/**）。
 *
 * @author Ateng
 * @since 2026-12-30
 */

/** 桌面端更新发布通道（stable 正式版 / beta 测试版）。 */
export type DesktopChannel = 'stable' | 'beta';

/** Tauri 目标操作系统标识（windows / darwin / linux）。 */
export type DesktopTarget = 'windows' | 'darwin' | 'linux';

/** Tauri 目标 CPU 架构标识（x86_64 / aarch64）。 */
export type DesktopArch = 'x86_64' | 'aarch64';

/** 桌面版本发布状态（0 已发布 / 1 草稿或下线）。 */
export type DesktopReleaseStatus = 0 | 1;

/** 桌面终端操作系统类型枚举值。 */
export type DesktopOsType = 'WINDOWS' | 'MACOS' | 'LINUX';

/** 桌面终端 4 态信任与远程擦除状态。 */
export type DesktopDeviceTrustStatus = 'ACTIVE' | 'REVOKED' | 'WIPE_PENDING' | 'WIPED';

/** 平台桌面版本发布分页查询参数。 */
export interface DesktopReleasePageQuery extends PageQuery {
  channel?: DesktopChannel;
  target?: DesktopTarget;
  arch?: DesktopArch;
  status?: DesktopReleaseStatus;
  keyword?: string;
}

/** 平台桌面版本发布视图对象（64 位主键统一 string）。 */
export interface DesktopReleaseVO {
  id: string;
  channel: DesktopChannel | string;
  target: DesktopTarget | string;
  arch: DesktopArch | string;
  version: string;
  minSupportedVersion?: string | null;
  downloadUrl: string;
  signature: string;
  releaseNotes?: string | null;
  status: DesktopReleaseStatus;
  publishTime?: string | null;
  remark?: string | null;
  createBy?: string | null;
  createTime?: string | null;
  updateBy?: string | null;
  updateTime?: string | null;
}

/** 新增平台桌面版本发布请求参数。 */
export interface DesktopReleaseCreateRequest {
  channel: DesktopChannel;
  target: DesktopTarget;
  arch: DesktopArch;
  version: string;
  minSupportedVersion?: string | null;
  downloadUrl: string;
  signature: string;
  releaseNotes?: string | null;
  status?: DesktopReleaseStatus;
  remark?: string | null;
}

/** 编辑平台桌面版本发布请求参数。 */
export interface DesktopReleaseUpdateRequest {
  channel?: DesktopChannel;
  target?: DesktopTarget;
  arch?: DesktopArch;
  version: string;
  minSupportedVersion?: string | null;
  downloadUrl: string;
  signature: string;
  releaseNotes?: string | null;
  status?: DesktopReleaseStatus;
  remark?: string | null;
}

/** 切换桌面版本发布/下线状态请求参数。 */
export interface DesktopReleaseStatusRequest {
  status: DesktopReleaseStatus;
}

/** 租户桌面终端信任台账分页查询参数。 */
export interface DesktopDevicePageQuery extends PageQuery {
  trustStatus?: DesktopDeviceTrustStatus;
  osType?: DesktopOsType;
  keyword?: string;
}

/** 桌面终端信任与远程擦除审计台账视图对象（不含任何防伪密钥字段）。 */
export interface DesktopDeviceVO {
  id: string;
  userId: string;
  username: string;
  deviceId: string;
  deviceName?: string | null;
  osType: DesktopOsType | string;
  osVersion?: string | null;
  arch?: string | null;
  appVersion: string;
  channel: DesktopChannel | string;
  trustStatus: DesktopDeviceTrustStatus | string;
  lastIp?: string | null;
  lastHeartbeatTime: string;
  revokeReason?: string | null;
  revokedBy?: string | null;
  revokedTime?: string | null;
  wipeRequestedBy?: string | null;
  wipeRequestedTime?: string | null;
  wipedAt?: string | null;
  currentDevice?: boolean | null;
  createTime?: string | null;
  updateTime?: string | null;
}

/** 桌面终端吊销或发起远程安全擦除请求参数。 */
export interface DesktopDeviceActionRequest {
  reason?: string | null;
}

const ADMIN_DESKTOP_RELEASES_BASE = '/admin/ext/desktop/releases';
const ADMIN_DESKTOP_DEVICES_BASE = '/admin/ext/desktop/devices';

function toStringId(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function toReleaseStatus(value: unknown): DesktopReleaseStatus {
  return Number(value) === 0 ? 0 : 1;
}

function encodeIdSegment(id: string): string {
  return encodeURIComponent(id.trim());
}

function normalizeDesktopRelease(item: DesktopReleaseVO): DesktopReleaseVO {
  return {
    ...item,
    id: toStringId(item.id),
    channel: item.channel ?? 'stable',
    target: item.target ?? 'windows',
    arch: item.arch ?? 'x86_64',
    version: item.version ?? '',
    minSupportedVersion: item.minSupportedVersion ?? null,
    downloadUrl: item.downloadUrl ?? '',
    signature: item.signature ?? '',
    releaseNotes: item.releaseNotes ?? null,
    status: toReleaseStatus(item.status),
    publishTime: item.publishTime ?? null,
    remark: item.remark ?? null,
    createBy: item.createBy ?? null,
    createTime: item.createTime ?? null,
    updateBy: item.updateBy ?? null,
    updateTime: item.updateTime ?? null,
  };
}

function normalizeDesktopDevice(item: DesktopDeviceVO): DesktopDeviceVO {
  return {
    ...item,
    id: toStringId(item.id),
    userId: toStringId(item.userId),
    username: item.username ?? '',
    deviceId: item.deviceId ?? '',
    deviceName: item.deviceName ?? null,
    osType: item.osType ?? 'WINDOWS',
    osVersion: item.osVersion ?? null,
    arch: item.arch ?? null,
    appVersion: item.appVersion ?? '',
    channel: item.channel ?? 'stable',
    trustStatus: item.trustStatus ?? 'ACTIVE',
    lastIp: item.lastIp ?? null,
    lastHeartbeatTime: item.lastHeartbeatTime ?? '',
    revokeReason: item.revokeReason ?? null,
    revokedBy: item.revokedBy ?? null,
    revokedTime: item.revokedTime ?? null,
    wipeRequestedBy: item.wipeRequestedBy ?? null,
    wipeRequestedTime: item.wipeRequestedTime ?? null,
    wipedAt: item.wipedAt ?? null,
    currentDevice: item.currentDevice ?? false,
    createTime: item.createTime ?? null,
    updateTime: item.updateTime ?? null,
  };
}

// ==================== 1. 平台版本发布管理（菜单 68100） ====================

/**
 * 分页查询平台桌面版本发布列表。
 */
export async function getDesktopReleasePage(
  params?: DesktopReleasePageQuery,
): Promise<PageResult<DesktopReleaseVO>> {
  const page = await adminHttpClient.get<PageResult<DesktopReleaseVO>>(
    `${ADMIN_DESKTOP_RELEASES_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeDesktopRelease) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条桌面版本发布详情。
 */
export async function getDesktopReleaseDetail(id: string): Promise<DesktopReleaseVO> {
  const detail = await adminHttpClient.get<DesktopReleaseVO>(
    `${ADMIN_DESKTOP_RELEASES_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeDesktopRelease(detail);
}

/**
 * 新增桌面版本发布记录（缺省为草稿态 status=1，显式传 0 可直接发布）。
 */
export async function createDesktopRelease(
  data: DesktopReleaseCreateRequest,
): Promise<DesktopReleaseVO> {
  const created = await adminHttpClient.post<DesktopReleaseVO, DesktopReleaseCreateRequest>(
    ADMIN_DESKTOP_RELEASES_BASE,
    data,
  );
  return normalizeDesktopRelease(created);
}

/**
 * 编辑桌面版本发布记录。
 */
export async function updateDesktopRelease(
  id: string,
  data: DesktopReleaseUpdateRequest,
): Promise<DesktopReleaseVO> {
  const updated = await adminHttpClient.put<DesktopReleaseVO, DesktopReleaseUpdateRequest>(
    `${ADMIN_DESKTOP_RELEASES_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeDesktopRelease(updated);
}

/**
 * 切换桌面版本发布（0）或下线（1）状态。
 */
export async function updateDesktopReleaseStatus(
  id: string,
  status: DesktopReleaseStatus,
): Promise<DesktopReleaseVO> {
  const updated = await adminHttpClient.put<DesktopReleaseVO, DesktopReleaseStatusRequest>(
    `${ADMIN_DESKTOP_RELEASES_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeDesktopRelease(updated);
}

/**
 * 逻辑删除草稿或下线态桌面版本（已发布版本将返回业务错码 129004）。
 */
export async function deleteDesktopRelease(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_DESKTOP_RELEASES_BASE}/${encodeIdSegment(id)}`);
}

// ==================== 2. 租户桌面终端治理（菜单 68200） ====================

/**
 * 分页查询当前生效工作租户的桌面终端信任台账。
 */
export async function getDesktopDevicePage(
  params?: DesktopDevicePageQuery,
): Promise<PageResult<DesktopDeviceVO>> {
  const page = await adminHttpClient.get<PageResult<DesktopDeviceVO>>(
    `${ADMIN_DESKTOP_DEVICES_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeDesktopDevice) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条桌面终端审计详情。
 */
export async function getDesktopDeviceDetail(id: string): Promise<DesktopDeviceVO> {
  const detail = await adminHttpClient.get<DesktopDeviceVO>(
    `${ADMIN_DESKTOP_DEVICES_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeDesktopDevice(detail);
}

/**
 * 管理端仅吊销终端信任（ACTIVE -> REVOKED）并强退该终端会话。
 */
export async function revokeDesktopDevice(
  id: string,
  data?: DesktopDeviceActionRequest,
): Promise<DesktopDeviceVO> {
  const updated = await adminHttpClient.post<DesktopDeviceVO, DesktopDeviceActionRequest>(
    `${ADMIN_DESKTOP_DEVICES_BASE}/${encodeIdSegment(id)}/revoke`,
    data ?? {},
  );
  return normalizeDesktopDevice(updated);
}

/**
 * 管理端发起桌面终端远程安全擦除（ACTIVE|REVOKED -> WIPE_PENDING）并强退会话。
 */
export async function wipeDesktopDevice(
  id: string,
  data?: DesktopDeviceActionRequest,
): Promise<DesktopDeviceVO> {
  const updated = await adminHttpClient.post<DesktopDeviceVO, DesktopDeviceActionRequest>(
    `${ADMIN_DESKTOP_DEVICES_BASE}/${encodeIdSegment(id)}/wipe`,
    data ?? {},
  );
  return normalizeDesktopDevice(updated);
}

/**
 * 管理端恢复桌面终端信任（REVOKED|WIPED -> ACTIVE）并清空旧密钥触发强制轮换。
 */
export async function trustDesktopDevice(id: string): Promise<DesktopDeviceVO> {
  const updated = await adminHttpClient.put<DesktopDeviceVO>(
    `${ADMIN_DESKTOP_DEVICES_BASE}/${encodeIdSegment(id)}/trust`,
  );
  return normalizeDesktopDevice(updated);
}
