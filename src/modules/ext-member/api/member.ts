import {
  BusinessException,
  checkBlobForJsonError,
  createPageResult,
  type PageQuery,
  type PageResult,
} from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * C 端会员中心管理台 HTTP API 与强类型契约（1:1 对齐服务端 /admin/ext/member/** 20 个运营端点）。
 *
 * @author Ateng
 * @since 2026-12-24
 */

/** 通用二进制开关标记（0 否 / 1 是）。 */
export type MemberBinaryFlag = 0 | 1;

/** 会员或终端应用状态（0 正常/启用，1 停用）。 */
export type MemberStatusValue = 0 | 1;

/** 会员性别编码（0 男，1 女，2 未知）。 */
export type MemberGenderValue = 0 | 1 | 2;

/** 会员注册渠道类型。 */
export type MemberRegisterChannel = 'WECHAT_MP' | 'WECHAT_APP' | 'APPLE' | 'SMS' | 'MOCK';

/** 终端应用渠道类型（支持 WECHAT_MP / WECHAT_APP / APPLE / MOBILE_APP）。 */
export type MemberClientChannelType = 'WECHAT_MP' | 'WECHAT_APP' | 'APPLE' | 'MOBILE_APP';

/** 原生 App 运行平台类型。 */
export type MemberAppPlatform = 'ANDROID' | 'IOS';

/** 原生 App 版本发布状态（0 已发布 / 1 草稿或下线）。 */
export type MemberAppVersionStatus = 0 | 1;

/** 微信小程序码版本标识。 */
export type MemberQrCodeEnvVersion = 'release' | 'trial' | 'develop';

/** 后台会员分页查询参数（phone 仅支持完整 11 位精确等值匹配）。 */
export interface MemberUserPageQuery extends PageQuery {
  memberNo?: string;
  phone?: string;
  nickname?: string;
  status?: MemberStatusValue;
  registerChannel?: MemberRegisterChannel;
  createTimeStart?: string;
  createTimeEnd?: string;
}

/** 会员外部渠道身份绑定视图对象（不含 session_key 等瞬时凭据）。 */
export interface MemberIdentityVO {
  id: string;
  tenantId: string;
  memberId: string;
  channelType: string;
  appId: string;
  openId: string;
  unionId?: string | null;
  boundTime: string;
  lastLoginTime?: string | null;
}

/** 后台会员分页列表项视图对象（phone 由服务端经 @FieldSensitive 动态脱敏）。 */
export interface MemberAdminPageItemVO {
  id: string;
  tenantId: string;
  memberNo: string;
  nickname: string;
  avatarUrl?: string | null;
  phone?: string | null;
  gender: MemberGenderValue;
  status: MemberStatusValue;
  registerChannel: MemberRegisterChannel | string;
  lastLoginTime?: string | null;
  lastLoginIp?: string | null;
  remark?: string | null;
  createTime: string;
}

/** 后台会员详情视图对象（遵循 ADR-0007 返回明文手机号与渠道身份绑定列表）。 */
export interface MemberAdminDetailVO extends MemberAdminPageItemVO {
  updateTime?: string | null;
  identities: MemberIdentityVO[];
}

/** 后台编辑会员资料请求参数（仅开放昵称与客服备注）。 */
export interface MemberUserUpdateRequest {
  nickname: string;
  remark?: string | null;
}

/** 后台切换会员或终端应用启停状态请求参数。 */
export interface MemberStatusUpdateRequest {
  status: MemberStatusValue;
}

/** 后台终端应用分页查询参数。 */
export interface MemberClientPageQuery extends PageQuery {
  clientName?: string;
  appId?: string;
  channelType?: MemberClientChannelType;
  status?: MemberStatusValue;
}

/** 后台终端应用配置视图对象（仅暴露不可逆 secretMasked 掩码）。 */
export interface MemberClientVO {
  id: string;
  tenantId: string;
  channelType: MemberClientChannelType | string;
  clientName: string;
  appId: string;
  publicConfigJson: string;
  appleTeamId?: string | null;
  appleKeyId?: string | null;
  secretMasked?: string | null;
  platformShared: MemberBinaryFlag;
  isDefault: MemberBinaryFlag;
  status: MemberStatusValue;
  remark?: string | null;
  createTime: string;
  updateTime: string;
}

/** 后台新增终端应用配置请求参数。 */
export interface MemberClientCreateRequest {
  channelType: MemberClientChannelType;
  clientName: string;
  appId: string;
  appSecret?: string;
  appleTeamId?: string | null;
  appleKeyId?: string | null;
  applePrivateKeyPem?: string | null;
  publicConfigJson?: string | null;
  platformShared?: MemberBinaryFlag;
  isDefault?: MemberBinaryFlag;
  status?: MemberStatusValue;
  remark?: string | null;
}

/** 后台编辑终端应用配置请求参数（锁定渠道与 AppID，密钥留空不传保留原密文）。 */
export interface MemberClientUpdateRequest {
  channelType?: MemberClientChannelType;
  appId?: string;
  clientName: string;
  appSecret?: string;
  appleTeamId?: string | null;
  appleKeyId?: string | null;
  applePrivateKeyPem?: string | null;
  publicConfigJson?: string | null;
  platformShared?: MemberBinaryFlag;
  isDefault?: MemberBinaryFlag;
  remark?: string | null;
}

/** 终端应用连通性探活结果视图对象（脱敏摘要，绝不含令牌或密钥）。 */
export interface MemberClientProbeVO {
  success: boolean;
  latencyMs: number;
  message: string;
}

/** 实时生成微信小程序码请求参数。 */
export interface MemberClientQrCodeRequest {
  scene: string;
  page?: string | null;
  envVersion?: MemberQrCodeEnvVersion;
  width?: number;
}

/** 后台原生 App 版本分页查询参数。 */
export interface MemberAppVersionPageQuery extends PageQuery {
  platform?: MemberAppPlatform;
  status?: MemberAppVersionStatus;
  keyword?: string;
}

/** 后台原生 App 版本发布视图对象。 */
export interface MemberAppVersionVO {
  id: string;
  tenantId: string;
  platform: MemberAppPlatform | string;
  versionName: string;
  versionCode: number;
  minSupportedCode: number;
  updateLog?: string | null;
  downloadUrl: string;
  status: MemberAppVersionStatus;
  publishTime?: string | null;
  remark?: string | null;
  createTime: string;
  updateTime: string;
}

/** 后台新增原生 App 版本请求参数。 */
export interface MemberAppVersionCreateRequest {
  platform: MemberAppPlatform;
  versionName: string;
  versionCode: number;
  minSupportedCode: number;
  updateLog?: string | null;
  downloadUrl: string;
  status?: MemberAppVersionStatus;
  remark?: string | null;
}

/** 后台编辑原生 App 版本请求参数。 */
export interface MemberAppVersionUpdateRequest {
  platform?: MemberAppPlatform;
  versionName: string;
  versionCode: number;
  minSupportedCode: number;
  updateLog?: string | null;
  downloadUrl: string;
  status?: MemberAppVersionStatus;
  remark?: string | null;
}

const ADMIN_MEMBER_USERS_BASE = '/admin/ext/member/users';
const ADMIN_MEMBER_CLIENTS_BASE = '/admin/ext/member/clients';
const ADMIN_MEMBER_VERSIONS_BASE = '/admin/ext/member/versions';
const QRCODE_EMPTY_ERROR_CODE = 127016;

function toStringId(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function toStatusValue(value: unknown): MemberStatusValue {
  return Number(value) === 1 ? 1 : 0;
}

function toBinaryFlag(value: unknown): MemberBinaryFlag {
  return Number(value) === 1 ? 1 : 0;
}

function toGenderValue(value: unknown): MemberGenderValue {
  const num = Number(value);
  if (num === 0 || num === 1) {
    return num;
  }
  return 2;
}

function encodeIdSegment(id: string): string {
  return encodeURIComponent(id.trim());
}

function normalizeIdentity(item: MemberIdentityVO): MemberIdentityVO {
  return {
    ...item,
    id: toStringId(item.id),
    tenantId: toStringId(item.tenantId),
    memberId: toStringId(item.memberId),
    channelType: item.channelType ?? '',
    appId: item.appId ?? '',
    openId: item.openId ?? '',
    unionId: item.unionId ?? null,
    boundTime: item.boundTime ?? '',
    lastLoginTime: item.lastLoginTime ?? null,
  };
}

function normalizeMemberPageItem(item: MemberAdminPageItemVO): MemberAdminPageItemVO {
  return {
    ...item,
    id: toStringId(item.id),
    tenantId: toStringId(item.tenantId),
    memberNo: item.memberNo ?? '',
    nickname: item.nickname ?? '',
    avatarUrl: item.avatarUrl ?? null,
    phone: item.phone ?? null,
    gender: toGenderValue(item.gender),
    status: toStatusValue(item.status),
    registerChannel: item.registerChannel ?? '',
    lastLoginTime: item.lastLoginTime ?? null,
    lastLoginIp: item.lastLoginIp ?? null,
    remark: item.remark ?? null,
    createTime: item.createTime ?? '',
  };
}

function normalizeMemberDetail(item: MemberAdminDetailVO): MemberAdminDetailVO {
  return {
    ...normalizeMemberPageItem(item),
    updateTime: item.updateTime ?? null,
    identities: Array.isArray(item.identities) ? item.identities.map(normalizeIdentity) : [],
  };
}

function normalizeMemberClient(item: MemberClientVO): MemberClientVO {
  return {
    ...item,
    id: toStringId(item.id),
    tenantId: toStringId(item.tenantId),
    channelType: item.channelType ?? 'WECHAT_MP',
    clientName: item.clientName ?? '',
    appId: item.appId ?? '',
    publicConfigJson: item.publicConfigJson ?? '{}',
    appleTeamId: item.appleTeamId ?? null,
    appleKeyId: item.appleKeyId ?? null,
    secretMasked: item.secretMasked ?? null,
    platformShared: toBinaryFlag(item.platformShared),
    isDefault: toBinaryFlag(item.isDefault),
    status: toStatusValue(item.status),
    remark: item.remark ?? null,
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

function normalizeMemberAppVersion(item: MemberAppVersionVO): MemberAppVersionVO {
  return {
    ...item,
    id: toStringId(item.id),
    tenantId: toStringId(item.tenantId),
    platform: item.platform ?? 'ANDROID',
    versionName: item.versionName ?? '',
    versionCode: Number.isFinite(Number(item.versionCode)) ? Number(item.versionCode) : 0,
    minSupportedCode: Number.isFinite(Number(item.minSupportedCode))
      ? Number(item.minSupportedCode)
      : 0,
    updateLog: item.updateLog ?? null,
    downloadUrl: item.downloadUrl ?? '',
    status: toStatusValue(item.status),
    publishTime: item.publishTime ?? null,
    remark: item.remark ?? null,
    createTime: item.createTime ?? '',
    updateTime: item.updateTime ?? '',
  };
}

/**
 * 1. 分页查询当前租户会员列表（手机号仅支持完整 11 位精确匹配，出参脱敏）。
 */
export async function getMemberUserPage(
  params?: MemberUserPageQuery,
): Promise<PageResult<MemberAdminPageItemVO>> {
  const page = await adminHttpClient.get<PageResult<MemberAdminPageItemVO>>(
    `${ADMIN_MEMBER_USERS_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeMemberPageItem) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 2. 查询会员详情（含 ADR-0007 明文手机号与已绑定渠道身份列表）。
 */
export async function getMemberUserDetail(id: string): Promise<MemberAdminDetailVO> {
  const detail = await adminHttpClient.get<MemberAdminDetailVO>(
    `${ADMIN_MEMBER_USERS_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeMemberDetail(detail);
}

/**
 * 3. 编辑会员昵称与客服备注（禁止改号或改编号）。
 */
export async function updateMemberUser(
  id: string,
  data: MemberUserUpdateRequest,
): Promise<MemberAdminDetailVO> {
  const detail = await adminHttpClient.put<MemberAdminDetailVO, MemberUserUpdateRequest>(
    `${ADMIN_MEMBER_USERS_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeMemberDetail(detail);
}

/**
 * 4. 切换会员启停状态（停用时服务端立即强退该会员全部端在线会话）。
 */
export async function updateMemberUserStatus(
  id: string,
  status: MemberStatusValue,
): Promise<MemberAdminDetailVO> {
  const detail = await adminHttpClient.put<MemberAdminDetailVO, MemberStatusUpdateRequest>(
    `${ADMIN_MEMBER_USERS_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeMemberDetail(detail);
}

/**
 * 5. 主动强退会员全部 C 端设备在线会话。
 */
export async function kickoutMemberUser(id: string): Promise<void> {
  await adminHttpClient.post<void>(`${ADMIN_MEMBER_USERS_BASE}/${encodeIdSegment(id)}/kickout`);
}

/**
 * 6. 分页查询当前租户终端应用配置列表（仅含脱敏密钥掩码）。
 */
export async function getMemberClientPage(
  params?: MemberClientPageQuery,
): Promise<PageResult<MemberClientVO>> {
  const page = await adminHttpClient.get<PageResult<MemberClientVO>>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeMemberClient) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 7. 查询终端应用配置详情（不含明文或密文密钥）。
 */
export async function getMemberClientDetail(id: string): Promise<MemberClientVO> {
  const detail = await adminHttpClient.get<MemberClientVO>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeMemberClient(detail);
}

/**
 * 8. 新增终端应用配置。
 */
export async function createMemberClient(
  data: MemberClientCreateRequest,
): Promise<MemberClientVO> {
  const created = await adminHttpClient.post<MemberClientVO, MemberClientCreateRequest>(
    ADMIN_MEMBER_CLIENTS_BASE,
    data,
  );
  return normalizeMemberClient(created);
}

/**
 * 9. 编辑终端应用配置（锁定渠道与 AppID，密钥留空保留原密文）。
 */
export async function updateMemberClient(
  id: string,
  data: MemberClientUpdateRequest,
): Promise<MemberClientVO> {
  const updated = await adminHttpClient.put<MemberClientVO, MemberClientUpdateRequest>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeMemberClient(updated);
}

/**
 * 10. 逻辑删除未绑定会员身份的终端应用（已绑定会抛出 127010）。
 */
export async function deleteMemberClient(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}`);
}

/**
 * 11. 切换终端应用启停状态并触发集群热驱逐。
 */
export async function updateMemberClientStatus(
  id: string,
  status: MemberStatusValue,
): Promise<MemberClientVO> {
  const updated = await adminHttpClient.put<MemberClientVO, MemberStatusUpdateRequest>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeMemberClient(updated);
}

/**
 * 12. 将指定应用设为当前租户同渠道默认应用（事务内互斥清旧默认）。
 */
export async function setDefaultMemberClient(id: string): Promise<MemberClientVO> {
  const updated = await adminHttpClient.put<MemberClientVO>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}/default`,
  );
  return normalizeMemberClient(updated);
}

/**
 * 13. 强制刷新微信令牌执行连通性探活（仅返回脱敏耗时摘要）。
 */
export async function probeMemberClient(id: string): Promise<MemberClientProbeVO> {
  const res = await adminHttpClient.post<MemberClientProbeVO>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}/probe`,
  );
  return {
    success: Boolean(res?.success),
    latencyMs: Number.isFinite(Number(res?.latencyMs)) ? Number(res.latencyMs) : 0,
    message: res?.message ?? (res?.success ? '连通性探活成功' : '连通性探活未通过'),
  };
}

/**
 * 14. 实时生成不落库微信小程序码 PNG 字节流（内置 Blob 双态 JSON 异常嗅探）。
 */
export async function generateMemberClientQrCode(
  id: string,
  data: MemberClientQrCodeRequest,
): Promise<Blob> {
  const payload = await adminHttpClient.post<Blob, MemberClientQrCodeRequest>(
    `${ADMIN_MEMBER_CLIENTS_BASE}/${encodeIdSegment(id)}/qrcode`,
    data,
    { responseType: 'blob' },
  );
  const contentType = payload instanceof Blob ? payload.type : null;
  await checkBlobForJsonError(payload, contentType);
  if (typeof Blob === 'undefined' || !(payload instanceof Blob) || payload.size === 0) {
    throw new BusinessException(QRCODE_EMPTY_ERROR_CODE, '生成小程序码失败，返回图片为空');
  }
  return payload;
}

/**
 * 15. 分页查询当前租户原生 App 版本发布列表。
 */
export async function getMemberAppVersionPage(
  params?: MemberAppVersionPageQuery,
): Promise<PageResult<MemberAppVersionVO>> {
  const page = await adminHttpClient.get<PageResult<MemberAppVersionVO>>(
    `${ADMIN_MEMBER_VERSIONS_BASE}/page`,
    { params },
  );
  const records = Array.isArray(page?.records) ? page.records.map(normalizeMemberAppVersion) : [];
  return createPageResult(records, Number(page?.total ?? records.length), {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 16. 查询单条原生 App 版本详情。
 */
export async function getMemberAppVersionDetail(id: string): Promise<MemberAppVersionVO> {
  const detail = await adminHttpClient.get<MemberAppVersionVO>(
    `${ADMIN_MEMBER_VERSIONS_BASE}/${encodeIdSegment(id)}`,
  );
  return normalizeMemberAppVersion(detail);
}

/**
 * 17. 新增原生 App 版本记录（默认草稿态，传 0 可直接发布并填充 publishTime）。
 */
export async function createMemberAppVersion(
  data: MemberAppVersionCreateRequest,
): Promise<MemberAppVersionVO> {
  const created = await adminHttpClient.post<MemberAppVersionVO, MemberAppVersionCreateRequest>(
    ADMIN_MEMBER_VERSIONS_BASE,
    data,
  );
  return normalizeMemberAppVersion(created);
}

/**
 * 18. 编辑原生 App 版本记录。
 */
export async function updateMemberAppVersion(
  id: string,
  data: MemberAppVersionUpdateRequest,
): Promise<MemberAppVersionVO> {
  const updated = await adminHttpClient.put<MemberAppVersionVO, MemberAppVersionUpdateRequest>(
    `${ADMIN_MEMBER_VERSIONS_BASE}/${encodeIdSegment(id)}`,
    data,
  );
  return normalizeMemberAppVersion(updated);
}

/**
 * 19. 切换原生 App 版本发布（0）或下线（1）状态。
 */
export async function updateMemberAppVersionStatus(
  id: string,
  status: MemberAppVersionStatus,
): Promise<MemberAppVersionVO> {
  const updated = await adminHttpClient.put<MemberAppVersionVO, MemberStatusUpdateRequest>(
    `${ADMIN_MEMBER_VERSIONS_BASE}/${encodeIdSegment(id)}/status`,
    { status },
  );
  return normalizeMemberAppVersion(updated);
}

/**
 * 20. 逻辑删除草稿或下线态原生 App 版本（已发布态将返回 127029）。
 */
export async function deleteMemberAppVersion(id: string): Promise<void> {
  await adminHttpClient.delete<void>(`${ADMIN_MEMBER_VERSIONS_BASE}/${encodeIdSegment(id)}`);
}
