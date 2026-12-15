import type { FieldDiffChangeType, FieldDiffItem } from '@atengk/element-plus';
import { formatAuditOperator } from '@/views/system/log/logHelper';
import type { AuditDiffItemVO } from './api/auditDiff';

/**
 * 数据变更审计界面展示与 `[U34]` AtengFieldDiffTable 契约薄适配纯逻辑工具。
 * 严格遵循「出参归并由服务端完成、前端零重复分组/重脱敏」契约，仅做字段名与枚举薄映射。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 数据变更审计扩展权限与联动查询权限常量。
 */
export const AUDIT_DIFF_PERMS = {
  LIST: 'ext:audit-diff:list',
  OPER_LOG_LIST: 'system:oper-log:list',
} as const;

function resolveFieldDiffChangeType(
  item: AuditDiffItemVO,
  isStrictRedacted: boolean,
): FieldDiffChangeType {
  if (isStrictRedacted) {
    return 'REDACTED';
  }
  if (item.changeType === 'ADDED') {
    return 'ADDED';
  }
  if (item.changeType === 'REMOVED') {
    return 'REMOVED';
  }
  return 'UPDATED';
}

/**
 * 将后端单条 `AuditDiffItemVO` 薄映射为 `@atengk/element-plus` 的 `FieldDiffItem`。
 * - `ENCRYPTED` / `REDACTED` 映射为 `'REDACTED'` 且激活 `masked: true` 并置空 `oldRawValue`/`newRawValue`；
 * - `MASKED` 保留原变更类型并激活 `masked: true`（在表格中渲染锁盾标识并禁止复制）；
 * - 集合字段 `addedItems` / `removedItems` 与展示文案 1:1 透传，严禁前端重复计算差集。
 *
 * @param item 后端返回的字段对比明细条目
 * @returns 可直接传入 `<AtengFieldDiffTable>` 的字段对比条目
 */
export function mapAuditDiffItemToFieldDiff(item: AuditDiffItemVO): FieldDiffItem {
  const isStrictRedacted =
    item.protectionMode === 'ENCRYPTED' || item.protectionMode === 'REDACTED';
  const isProtected =
    Boolean(item.masked) || item.protectionMode === 'MASKED' || isStrictRedacted;

  const fieldName = item.fieldName?.trim() || item.fieldPath?.trim() || 'unknown';
  const fieldLabel = item.fieldLabel?.trim() || undefined;

  return {
    fieldName,
    fieldLabel,
    changeType: resolveFieldDiffChangeType(item, isStrictRedacted),
    oldDisplayValue: item.oldDisplayValue ?? undefined,
    newDisplayValue: item.newDisplayValue ?? undefined,
    oldRawValue: isProtected ? undefined : (item.oldRawValue ?? undefined),
    newRawValue: isProtected ? undefined : (item.newRawValue ?? undefined),
    addedItems: Array.isArray(item.addedItems) ? [...item.addedItems] : undefined,
    removedItems: Array.isArray(item.removedItems) ? [...item.removedItems] : undefined,
    masked: isProtected,
    truncated: Boolean(item.truncated),
  };
}

/**
 * 批量将后端字段对比明细映射为 `<AtengFieldDiffTable>` 数据源（空安全）。
 *
 * @param items 后端返回的字段对比明细数组
 * @returns 映射后的字段对比数组，为空时返回 `[]`
 */
export function mapAuditDiffItemsToFieldDiff(
  items?: readonly AuditDiffItemVO[] | null,
): FieldDiffItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  return items.map(mapAuditDiffItemToFieldDiff);
}

/**
 * 格式化变更字段计数文案；触发截断且总数高于保留数时展示 `保留数 / 总数`。
 *
 * @param changedCount      保留落盘变更数
 * @param totalChangedCount 截断前真实变更总数
 * @param truncated         是否触发截断
 * @returns 用于列表或详情角标展示的计数文本
 */
export function formatAuditDiffChangedCount(
  changedCount?: number | null,
  totalChangedCount?: number | null,
  truncated?: boolean | null,
): string {
  const safeChanged = Number.isFinite(Number(changedCount)) ? Number(changedCount) : 0;
  const safeTotal = Number.isFinite(Number(totalChangedCount)) ? Number(totalChangedCount) : safeChanged;
  if (truncated && safeTotal > safeChanged) {
    return `${safeChanged} / ${safeTotal}`;
  }
  return `${safeChanged}`;
}

/**
 * 格式化审计操作人名称与主键展示文本。
 *
 * @param operatorUserName 操作人账号或昵称快照
 * @param operatorUserId   操作人主键 ID
 * @returns 规范化操作人文本，均为空时返回 `'--'`
 */
export function formatAuditDiffOperatorLabel(
  operatorUserName?: string | null,
  operatorUserId?: string | null,
): string {
  return formatAuditOperator(operatorUserName, operatorUserId);
}

/**
 * 格式化代理态标记展示文案。
 *
 * @param originalUserId 代理前原始用户 ID
 * @returns 代理徽章提示文本
 */
export function formatAuditDiffRunAsLabel(originalUserId?: string | null): string {
  const cleanOriginal = originalUserId?.trim();
  return cleanOriginal ? `代理自 ${cleanOriginal}` : '代理操作';
}
