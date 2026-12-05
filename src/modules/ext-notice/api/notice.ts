import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient, formatBatchPathIds } from '@/utils/http';

/**
 * 通知公告与站内信扩展 HTTP API 与强类型契约（对齐后端 ExtNoticeController / ExtNoticeInboxController）。
 *
 * @author Ateng
 * @since 2026-12-05
 */

/**
 * 通知体裁字面量（ANNOUNCEMENT=公告，MESSAGE=站内信）。
 */
export type NoticeType = 'ANNOUNCEMENT' | 'MESSAGE';

/**
 * 通知重要程度字面量（NORMAL=普通，IMPORTANT=重要，URGENT=紧急）。
 */
export type NoticeLevel = 'NORMAL' | 'IMPORTANT' | 'URGENT';

/**
 * 通知生命周期状态字面量（DRAFT=草稿，SCHEDULED=待发布，PUBLISHED=已发布，REVOKED=已撤回）。
 */
export type NoticeStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'REVOKED';

/**
 * 通知投递范围字面量（ALL=全员，DEPT=指定部门，ROLE=指定角色，USER=指定人员）。
 */
export type NoticeTargetType = 'ALL' | 'DEPT' | 'ROLE' | 'USER';

/**
 * 新增/编辑保存时的提交动作字面量（DRAFT=保存草稿，PUBLISH=立即发布，SCHEDULE=定时发布）。
 */
export type NoticePublishAction = 'DRAFT' | 'PUBLISH' | 'SCHEDULE';

/**
 * 管理端通知分页检索请求参数。
 */
export interface ExtNoticeQuery extends PageQuery {
  /**
   * 通知标题关键字
   */
  title?: string;
  /**
   * 通知体裁筛选
   */
  noticeType?: NoticeType;
  /**
   * 重要程度筛选
   */
  level?: NoticeLevel;
  /**
   * 生命周期状态筛选
   */
  status?: NoticeStatus;
  /**
   * 投递范围筛选
   */
  targetType?: NoticeTargetType;
  /**
   * 创建起始时间（yyyy-MM-dd HH:mm:ss）
   */
  beginTime?: string;
  /**
   * 创建截止时间（yyyy-MM-dd HH:mm:ss）
   */
  endTime?: string;
}

/**
 * 管理端通知列表与详情视图对象。
 */
export interface ExtNoticeVO {
  id: string;
  tenantId: string;
  title: string;
  content: string;
  noticeType: NoticeType;
  level: NoticeLevel;
  status: NoticeStatus;
  targetType: NoticeTargetType;
  targetIds: string[];
  targetNames: string[];
  bizUrl?: string | null;
  publishTime?: string | null;
  revokeTime?: string | null;
  snapshotRecipientCount: number;
  failReason?: string | null;
  publishUserId?: string | null;
  publishUserName?: string | null;
  readCount: number | string;
  unreadCount?: number | string | null;
  createBy: string;
  createTime: string;
  updateTime: string;
}

/**
 * 新增或编辑通知保存请求体。
 */
export interface NoticeSaveRequest {
  title: string;
  content: string;
  noticeType: NoticeType;
  level: NoticeLevel;
  targetType: NoticeTargetType;
  targetIds?: string[];
  bizUrl?: string | null;
  publishAction?: NoticePublishAction;
  publishTime?: string | null;
}

/**
 * 草稿立即发布或提交定时发布请求体。
 */
export interface NoticePublishRequest {
  publishTime?: string | null;
}

/**
 * 管理端阅读回执分页检索参数。
 */
export interface NoticeReceiptQuery extends PageQuery {
  /**
   * 已读状态筛选（0=未读，1=已读）
   */
  isRead?: 0 | 1;
}

/**
 * 管理端阅读回执明细视图对象。
 */
export interface NoticeReceiptVO {
  id: string;
  noticeId: string;
  userId: string;
  username?: string | null;
  nickname?: string | null;
  deptName?: string | null;
  isRead: 0 | 1;
  readTime?: string | null;
  isHidden: 0 | 1;
  hiddenTime?: string | null;
  createTime: string;
}

/**
 * 只读目标选择器：部门树轻量选项。
 */
export interface RecipientDeptOption {
  id: string;
  parentId: string;
  deptName: string;
  sort: number;
  children: RecipientDeptOption[];
}

/**
 * 只读目标选择器：角色轻量选项。
 */
export interface RecipientRoleOption {
  id: string;
  roleName: string;
  roleKey: string;
  sort: number;
}

/**
 * 只读目标选择器：在职用户非敏感展示摘要。
 */
export interface RecipientUserOption {
  userId: string;
  username: string;
  nickname: string;
  deptId?: string | null;
  deptName?: string | null;
}

/**
 * 终端用户个人收件箱分页查询参数。
 */
export interface NoticeInboxQuery extends PageQuery {
  title?: string;
  noticeType?: NoticeType;
  level?: NoticeLevel;
  isRead?: 0 | 1;
}

/**
 * 个人收件箱、顶栏最近通知及详情视图对象。
 */
export interface NoticeInboxVO {
  id: string;
  noticeType: NoticeType;
  level: NoticeLevel;
  title: string;
  content?: string | null;
  targetType: NoticeTargetType;
  bizUrl?: string | null;
  publishTime?: string | null;
  isRead: 0 | 1;
  readTime?: string | null;
}

/**
 * SSE `event: notice` 轻量信封载荷（不含正文）。
 */
export interface NoticeSseEnvelopeVO {
  noticeId: string;
  title: string;
  noticeType: NoticeType;
  level: NoticeLevel;
  publishTime?: string | null;
  bizUrl?: string | null;
}

function normalizeDeptTree(nodes?: RecipientDeptOption[] | null): RecipientDeptOption[] {
  if (!Array.isArray(nodes)) {
    return [];
  }
  return nodes.map(node => ({
    ...node,
    id: String(node.id),
    parentId: String(node.parentId ?? '0'),
    children: normalizeDeptTree(node.children),
  }));
}

function normalizeNoticeRecord(record: ExtNoticeVO): ExtNoticeVO {
  return {
    ...record,
    id: String(record.id),
    tenantId: String(record.tenantId),
    targetIds: Array.isArray(record.targetIds) ? record.targetIds.map(id => String(id)) : [],
    targetNames: Array.isArray(record.targetNames) ? [...record.targetNames] : [],
  };
}

/**
 * 分页查询当前工作租户下的通知公告记录。
 *
 * @param params 查询与分页条件
 * @returns 空安全通知分页结果
 */
export async function getExtNoticePage(
  params?: ExtNoticeQuery,
): Promise<PageResult<ExtNoticeVO>> {
  const page = await adminHttpClient.get<PageResult<ExtNoticeVO>>('/admin/ext/notice/page', {
    params,
  });
  return createPageResult(
    Array.isArray(page?.records) ? page.records.map(normalizeNoticeRecord) : [],
    page?.total,
    {
      current: page?.current,
      size: page?.size,
      pages: page?.pages,
    },
  );
}

/**
 * 查询单条通知管理端详情（包含目标名称回显与实时已读统计）。
 *
 * @param id 通知主键
 * @returns 通知详情视图
 */
export async function getExtNoticeDetail(id: string): Promise<ExtNoticeVO> {
  const detail = await adminHttpClient.get<ExtNoticeVO>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}`,
  );
  return normalizeNoticeRecord(detail);
}

/**
 * 新增通知记录（支持保存草稿、立即发布或提交定时发布）。
 *
 * @param data 通知保存请求体
 * @returns 新建通知主键字符串
 */
export async function createExtNotice(data: NoticeSaveRequest): Promise<string> {
  const id = await adminHttpClient.post<string | number, NoticeSaveRequest>(
    '/admin/ext/notice',
    data,
  );
  return String(id);
}

/**
 * 修改草稿或待发布定时通知记录。
 *
 * @param id   通知主键
 * @param data 通知保存请求体
 */
export async function updateExtNotice(id: string, data: NoticeSaveRequest): Promise<void> {
  await adminHttpClient.put<void, NoticeSaveRequest>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}`,
    data,
  );
}

/**
 * 将草稿立即发布或提交定时发布。
 *
 * @param id   通知主键
 * @param data 可选定时发布时间载荷
 */
export async function publishExtNotice(
  id: string,
  data?: NoticePublishRequest,
): Promise<void> {
  await adminHttpClient.put<void, NoticePublishRequest | undefined>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}/publish`,
    data,
  );
}

/**
 * 将待发布定时通知退回草稿。
 *
 * @param id 通知主键
 */
export async function cancelExtNoticeSchedule(id: string): Promise<void> {
  await adminHttpClient.put<void>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}/cancel-schedule`,
  );
}

/**
 * 不可逆撤回已发布通知。
 *
 * @param id 通知主键
 */
export async function revokeExtNotice(id: string): Promise<void> {
  await adminHttpClient.put<void>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}/revoke`,
  );
}

/**
 * 批量逻辑删除通知（仅限草稿与已撤回状态，单次最多 50 条）。
 *
 * @param ids 单个主键或主键数组
 */
export async function deleteExtNotices(ids: string | string[]): Promise<void> {
  const pathIds = formatBatchPathIds(ids);
  if (!pathIds) {
    return;
  }
  await adminHttpClient.delete<void>(`/admin/ext/notice/${pathIds}`);
}

/**
 * 分页查询指定通知的阅读回执明细。
 *
 * @param id     通知主键
 * @param params 分页与已读筛选参数
 * @returns 阅读回执分页结果
 */
export async function getExtNoticeReceiptsPage(
  id: string,
  params?: NoticeReceiptQuery,
): Promise<PageResult<NoticeReceiptVO>> {
  const page = await adminHttpClient.get<PageResult<NoticeReceiptVO>>(
    `/admin/ext/notice/${encodeURIComponent(id.trim())}/receipts/page`,
    { params },
  );
  return createPageResult(page?.records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 只读目标选择器：获取当前工作租户在用部门树。
 *
 * @returns 部门树选项列表
 */
export async function getNoticeTargetDepts(): Promise<RecipientDeptOption[]> {
  const list = await adminHttpClient.get<RecipientDeptOption[]>(
    '/admin/ext/notice/targets/depts',
  );
  return normalizeDeptTree(list);
}

/**
 * 只读目标选择器：获取当前工作租户在用角色列表。
 *
 * @returns 角色选项列表
 */
export async function getNoticeTargetRoles(): Promise<RecipientRoleOption[]> {
  const list = await adminHttpClient.get<RecipientRoleOption[]>(
    '/admin/ext/notice/targets/roles',
  );
  return Array.isArray(list)
    ? list.map(item => ({ ...item, id: String(item.id) }))
    : [];
}

/**
 * 只读目标选择器：按关键字搜索当前工作租户正常在职用户非敏感摘要。
 *
 * @param params 查询关键字与返回上限
 * @returns 用户展示摘要列表
 */
export async function getNoticeTargetUsers(params?: {
  keyword?: string;
  limit?: number;
}): Promise<RecipientUserOption[]> {
  const list = await adminHttpClient.get<RecipientUserOption[]>(
    '/admin/ext/notice/targets/users',
    { params },
  );
  return Array.isArray(list)
    ? list.map(item => ({
        ...item,
        userId: String(item.userId),
        deptId: item.deptId != null ? String(item.deptId) : null,
      }))
    : [];
}

/**
 * 分页查询个人收件箱可见通知列表（不返回正文）。
 *
 * @param params 分页与筛选参数
 * @returns 个人收件箱分页结果
 */
export async function getNoticeInboxPage(
  params?: NoticeInboxQuery,
): Promise<PageResult<NoticeInboxVO>> {
  const page = await adminHttpClient.get<PageResult<NoticeInboxVO>>(
    '/admin/ext/notice/inbox/page',
    { params },
  );
  return createPageResult(
    Array.isArray(page?.records)
      ? page.records.map(item => ({ ...item, id: String(item.id) }))
      : [],
    page?.total,
    {
      current: page?.current,
      size: page?.size,
      pages: page?.pages,
    },
  );
}

/**
 * 获取顶栏铃铛抽屉最近通知列表（默认最多 8 条，未读优先）。
 *
 * @param limit 最大返回条数
 * @returns 最近通知列表
 */
export async function getRecentNoticeInbox(limit = 8): Promise<NoticeInboxVO[]> {
  const list = await adminHttpClient.get<NoticeInboxVO[]>('/admin/ext/notice/inbox/recent', {
    params: { limit },
  });
  return Array.isArray(list) ? list.map(item => ({ ...item, id: String(item.id) })) : [];
}

/**
 * 查看个人收件箱单条通知详情（含纯文本正文，后端自动标为已读）。
 *
 * @param id 通知主键
 * @returns 个人通知详情视图
 */
export async function getNoticeInboxDetail(id: string): Promise<NoticeInboxVO> {
  const detail = await adminHttpClient.get<NoticeInboxVO>(
    `/admin/ext/notice/inbox/${encodeURIComponent(id.trim())}`,
  );
  return { ...detail, id: String(detail.id) };
}

/**
 * 获取登录人归属租户下的未读通知总数。
 *
 * @returns 非负未读计数
 */
export async function getNoticeUnreadCount(): Promise<number> {
  const raw = await adminHttpClient.get<number | string>('/admin/ext/notice/unread-count');
  const parsed = Number(raw ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

/**
 * 单条通知幂等标记为已读。
 *
 * @param id 通知主键
 */
export async function markNoticeRead(id: string): Promise<void> {
  await adminHttpClient.put<void>(
    `/admin/ext/notice/inbox/${encodeURIComponent(id.trim())}/read`,
  );
}

/**
 * 一键全部已读（两步法幂等收敛可见已有与全员公告缺失回执）。
 */
export async function markAllNoticesRead(): Promise<void> {
  await adminHttpClient.put<void>('/admin/ext/notice/inbox/read-all');
}

/**
 * 从个人收件箱隐藏移除单条通知（严禁伪造已读状态）。
 *
 * @param id 通知主键
 */
export async function hideInboxNotice(id: string): Promise<void> {
  await adminHttpClient.put<void>(
    `/admin/ext/notice/inbox/${encodeURIComponent(id.trim())}/hide`,
  );
}
