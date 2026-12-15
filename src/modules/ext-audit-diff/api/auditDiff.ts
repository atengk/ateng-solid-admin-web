import { createPageResult, type PageQuery, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 字段级数据变更 Diff 审计严格只读 HTTP API 与强类型契约（对齐后端 AuditDiffQueryController）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 后端字段级变更类型（对齐 `AuditDiffItemVO.changeType`）。
 */
export type AuditDiffChangeType = 'ADDED' | 'MODIFIED' | 'REMOVED';

/**
 * 后端字段级安全保护防线级别（对齐 `AuditDiffItemVO.protectionMode`）。
 */
export type AuditDiffProtectionMode = 'NONE' | 'PLAIN' | 'MASKED' | 'ENCRYPTED' | 'REDACTED';

/**
 * 变更审计业务类型下拉选项（GET /admin/ext/audit-diff/biz-types）。
 */
export interface AuditDiffBizTypeVO {
  /**
   * 业务类型编码（如 sys_user）
   */
  bizType: string;
  /**
   * 业务中文展示名称（如 系统用户）
   */
  bizName: string;
}

/**
 * 变更审计分页检索请求参数（GET /admin/ext/audit-diff/page）。
 */
export interface AuditDiffPageQuery extends PageQuery {
  /**
   * 业务类型编码精确匹配
   */
  bizType?: string;
  /**
   * 业务主键字符串精确匹配
   */
  bizId?: string;
  /**
   * 操作类型编码（对齐 OperateTypeEnum.code）
   */
  operateType?: number;
  /**
   * 全链路追踪标识精确匹配
   */
  traceId?: string;
  /**
   * 操作人账号或昵称模糊匹配
   */
  operatorUserName?: string;
  /**
   * 综合关键字（匹配 bizLabel 或 changeSummary）
   */
  keyword?: string;
  /**
   * 发生时间起始边界（yyyy-MM-dd HH:mm:ss）
   */
  beginTime?: string;
  /**
   * 发生时间截止边界（yyyy-MM-dd HH:mm:ss）
   */
  endTime?: string;
}

/**
 * 字段级变更审计列表轻量摘要视图对象。
 */
export interface AuditDiffSummaryVO {
  /**
   * 审计记录主键（64 位雪花 ID 字符串）
   */
  id: string;
  /**
   * 全链路追踪标识
   */
  traceId?: string | null;
  /**
   * 业务类型编码
   */
  bizType: string;
  /**
   * 业务中文展示名称
   */
  bizName: string;
  /**
   * 业务主键字符串
   */
  bizId: string;
  /**
   * 变更瞬间目标对象可读名称
   */
  bizLabel?: string | null;
  /**
   * 操作类型编码
   */
  operateType: number;
  /**
   * 操作人用户 ID（64 位雪花 ID 字符串）
   */
  operatorUserId?: string | null;
  /**
   * 操作人账号或昵称快照
   */
  operatorUserName?: string | null;
  /**
   * 代理前原始用户 ID
   */
  originalUserId?: string | null;
  /**
   * 是否处于模拟或代理态
   */
  runAs: boolean;
  /**
   * 本次保留落盘的变更字段条目数
   */
  changedCount: number;
  /**
   * 截断前实际发生变更的总条目数
   */
  totalChangedCount: number;
  /**
   * 是否触发截断护栏
   */
  truncated: boolean;
  /**
   * 人类可读变更摘要
   */
  changeSummary?: string | null;
  /**
   * 变更发生时间
   */
  occurredAt: string;
}

/**
 * 服务端归并及纵深脱敏后的字段级变更明细条目。
 */
export interface AuditDiffItemVO {
  /**
   * 字段层级路径
   */
  fieldPath?: string | null;
  /**
   * 字段属性短名
   */
  fieldName: string;
  /**
   * 字段可读展示标签
   */
  fieldLabel: string;
  /**
   * 字段变更动作类型
   */
  changeType: AuditDiffChangeType;
  /**
   * 安全保护防线级别
   */
  protectionMode: AuditDiffProtectionMode;
  /**
   * 是否命中脱敏、加密或动态遮蔽保护
   */
  masked?: boolean;
  /**
   * 是否触发单值长度截断
   */
  truncated?: boolean;
  /**
   * 排序权值
   */
  order?: number;
  /**
   * 变更前可读展示值
   */
  oldDisplayValue?: string | null;
  /**
   * 变更后可读展示值
   */
  newDisplayValue?: string | null;
  /**
   * 变更前原始值（ENCRYPTED / REDACTED 已由服务端置空）
   */
  oldRawValue?: string | null;
  /**
   * 变更后原始值（ENCRYPTED / REDACTED 已由服务端置空）
   */
  newRawValue?: string | null;
  /**
   * 集合字段服务端归并后的新增项可读标签列表
   */
  addedItems?: string[];
  /**
   * 集合字段服务端归并后的移除项可读标签列表
   */
  removedItems?: string[];
}

/**
 * 变更审计完整详情视图对象。
 */
export interface AuditDiffDetailVO extends AuditDiffSummaryVO {
  /**
   * 结构化字段对比明细列表
   */
  items: AuditDiffItemVO[];
  /**
   * 脱敏扩展元数据映射
   */
  extra: Record<string, unknown>;
}

/**
 * 按追踪号聚合查询的变更审计明细响应视图对象。
 */
export interface AuditDiffTraceListVO {
  /**
   * 检索的链路追踪标识
   */
  traceId: string;
  /**
   * 当前工作租户下该追踪标识关联的变更记录总数
   */
  totalCount: number;
  /**
   * 返回记录是否因超出上限而被截断
   */
  truncated: boolean;
  /**
   * 按发生时间升序排列的变更详情列表
   */
  records: AuditDiffDetailVO[];
}

function normalizeAuditDiffItem(item: AuditDiffItemVO): AuditDiffItemVO {
  return {
    ...item,
    masked: Boolean(item.masked),
    truncated: Boolean(item.truncated),
    order: Number(item.order ?? 0),
    addedItems: Array.isArray(item.addedItems) ? item.addedItems : [],
    removedItems: Array.isArray(item.removedItems) ? item.removedItems : [],
  };
}

function normalizeAuditDiffSummary(summary: AuditDiffSummaryVO): AuditDiffSummaryVO {
  return {
    ...summary,
    id: summary.id != null ? String(summary.id) : '',
    bizId: summary.bizId != null ? String(summary.bizId) : '',
    operateType: Number(summary.operateType ?? 0),
    operatorUserId: summary.operatorUserId != null ? String(summary.operatorUserId) : null,
    originalUserId: summary.originalUserId != null ? String(summary.originalUserId) : null,
    runAs: Boolean(summary.runAs),
    changedCount: Number(summary.changedCount ?? 0),
    totalChangedCount: Number(summary.totalChangedCount ?? summary.changedCount ?? 0),
    truncated: Boolean(summary.truncated),
  };
}

function normalizeAuditDiffDetail(detail: AuditDiffDetailVO): AuditDiffDetailVO {
  return {
    ...normalizeAuditDiffSummary(detail),
    items: Array.isArray(detail.items) ? detail.items.map(normalizeAuditDiffItem) : [],
    extra: detail.extra && typeof detail.extra === 'object' ? detail.extra : {},
  };
}

/**
 * 分页查询当前工作租户的字段变更审计摘要列表。
 *
 * @param params 分页与筛选查询参数
 * @returns 空安全变更审计摘要分页结果
 */
export async function getAuditDiffPage(
  params?: AuditDiffPageQuery,
): Promise<PageResult<AuditDiffSummaryVO>> {
  const page = await adminHttpClient.get<PageResult<AuditDiffSummaryVO>>(
    '/admin/ext/audit-diff/page',
    { params },
  );
  const records = (page?.records ?? []).map(normalizeAuditDiffSummary);
  return createPageResult(records, page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

/**
 * 查询单条字段变更审计完整详情（含服务端集合芯片归并与受保护字段原始值置空）。
 *
 * @param id     变更审计主键 ID
 * @param signal 可选取消信号
 * @returns 字段变更审计完整详情
 */
export async function getAuditDiffDetail(
  id: string,
  signal?: AbortSignal,
): Promise<AuditDiffDetailVO> {
  const detail = await adminHttpClient.get<AuditDiffDetailVO>(
    `/admin/ext/audit-diff/${encodeURIComponent(id.trim())}`,
    { signal },
  );
  return normalizeAuditDiffDetail(detail);
}

/**
 * 按链路追踪标识聚合查询关联字段变更详情列表。
 *
 * @param traceId 链路追踪标识（通过 Query 参数透传以兼容冒号字符）
 * @param limit   返回条数上限（默认 20）
 * @param signal  可选取消信号
 * @returns 关联变更集合与截断统计（traceId 为空时直接返回空结果且不发起网络请求）
 */
export async function getAuditDiffByTrace(
  traceId: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<AuditDiffTraceListVO> {
  const cleanTraceId = traceId.trim();
  if (!cleanTraceId) {
    return {
      traceId: '',
      totalCount: 0,
      truncated: false,
      records: [],
    };
  }
  const result = await adminHttpClient.get<AuditDiffTraceListVO>(
    '/admin/ext/audit-diff/by-trace',
    {
      params: { traceId: cleanTraceId, limit },
      signal,
    },
  );
  return {
    traceId: result?.traceId ?? cleanTraceId,
    totalCount: Number(result?.totalCount ?? 0),
    truncated: Boolean(result?.truncated),
    records: Array.isArray(result?.records) ? result.records.map(normalizeAuditDiffDetail) : [],
  };
}

/**
 * 获取当前系统注册的所有受审计业务类型选项列表。
 *
 * @param signal 可选取消信号
 * @returns 业务类型编码与中文名称选项列表，兜底为空数组
 */
export async function getAuditDiffBizTypes(signal?: AbortSignal): Promise<AuditDiffBizTypeVO[]> {
  const list = await adminHttpClient.get<AuditDiffBizTypeVO[]>(
    '/admin/ext/audit-diff/biz-types',
    { signal },
  );
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter(item => Boolean(item?.bizType?.trim()))
    .map(item => ({
      bizType: item.bizType.trim(),
      bizName: item.bizName?.trim() || item.bizType.trim(),
    }));
}
