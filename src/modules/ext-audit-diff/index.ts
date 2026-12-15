import type { SolidModuleDescriptor } from '@/extensions/types';
import { AUDIT_DIFF_PERMS } from './auditDiffHelper';

/**
 * 字段级数据变更审计扩展自研端模块自注册描述符（零核心静态依赖）。
 * 仅在后端启用 `audit-diff` 扩展且当前账号持有 `ext:audit-diff:list` 权限时，
 * 才向第 6 核心壳位 `'oper-log-detail'` 按需懒加载内嵌变更明细卡片。
 *
 * @author Ateng
 * @since 2026-12-15
 */
const extAuditDiffModuleDescriptor: SolidModuleDescriptor = {
  id: 'audit-diff',
  name: '数据变更审计',
  slots: [
    {
      target: 'oper-log-detail',
      key: 'oper-log-audit-diff',
      label: '数据变更明细',
      order: 10,
      isAvailable: context =>
        context.hasExtension('audit-diff') && context.hasPermission(AUDIT_DIFF_PERMS.LIST),
      loader: () => import('./components/OperLogAuditDiffPanel.vue'),
    },
  ],
};

export default extAuditDiffModuleDescriptor;
