import type { PageQuery } from '@atengk/core';

/**
 * 轻量审批工作流前端强类型请求、响应与图/表单契约定义（全部雪花主键统一声明为 string）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 流程节点类型（与后端 WorkflowNodeType 对齐）。
 */
export type WorkflowNodeType =
  | 'START'
  | 'END'
  | 'USER_TASK'
  | 'SERVICE_TASK'
  | 'CC_TASK'
  | 'EXCLUSIVE_GATEWAY'
  | 'PARALLEL_GATEWAY';

/**
 * 审批节点会签模式。
 */
export type SignType = 'SINGLE' | 'OR_SIGN' | 'AND_SIGN';

/**
 * 会签通过阈值类型。
 */
export type AndSignThresholdType = 'ALL' | 'PERCENT' | 'COUNT';

/**
 * 会签驳回短路策略。
 */
export type AndSignRejectPolicy = 'IMPOSSIBLE_TO_PASS' | 'ONE_REJECT' | 'WAIT_ALL';

/**
 * 并行网关角色。
 */
export type ParallelGatewayRole = 'FORK' | 'JOIN';

/**
 * 审批人解析策略类型（开放 7 类后端受控类型）。
 */
export type AssigneeType =
  | 'USERS'
  | 'ROLES'
  | 'DEPT_LEADER'
  | 'REPORT_LINE'
  | 'FORM_FIELD'
  | 'STARTER'
  | 'STARTER_SELECT';

/**
 * 审批人解析为空时的兜底策略。
 */
export type EmptyAssigneePolicy = 'FAIL_FAST' | 'FALLBACK_ASSIGNEE' | 'AUTO_PASS' | 'AUTO_REJECT';

/**
 * 撤回策略。
 */
export type WithdrawPolicy = 'DISABLED' | 'BEFORE_FIRST_APPROVAL' | 'ANYTIME_RUNNING';

/**
 * 退回范围策略。
 */
export type ReturnScope = 'ANY_PASSED' | 'PREVIOUS' | 'START';

/**
 * 流程定义状态。
 */
export type ProcessDefinitionStatus = 'DRAFT' | 'PUBLISHED' | 'SUSPENDED';

/**
 * 流程实例状态。
 */
export type ProcessInstanceStatus =
  | 'RUNNING'
  | 'RETURNED'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'TERMINATED';

/**
 * 审批任务状态。
 */
export type WorkflowTaskStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'CANCELLED';

/**
 * 抄送阅读状态。
 */
export type CcReadStatus = 'UNREAD' | 'READ';

/**
 * 后端字段权限枚举（大写，需经适配层转为 form-designer-vue 小写矩阵）。
 */
export type BackendFieldPermission = 'EDITABLE' | 'READONLY' | 'HIDDEN' | 'REQUIRED';

/**
 * 条件组逻辑关系。
 */
export type ConditionLogic = 'AND' | 'OR';

/**
 * 结构化条件运算符。
 */
export type ConditionOperator =
  | 'EQ'
  | 'NE'
  | 'GT'
  | 'GTE'
  | 'LT'
  | 'LTE'
  | 'IN'
  | 'NOT_IN'
  | 'CONTAINS'
  | 'IS_EMPTY'
  | 'IS_NOT_EMPTY';

/**
 * 审批流转动作类型。
 */
export type WorkflowActionType =
  | 'START'
  | 'RESUBMIT'
  | 'APPROVE'
  | 'REJECT'
  | 'RETURN'
  | 'TRANSFER'
  | 'CC'
  | 'WITHDRAW'
  | 'AUTO_PASS'
  | 'AUTO_REJECT'
  | 'SERVICE_EXEC'
  | 'ADMIN_REASSIGN'
  | 'ADMIN_TERMINATE'
  | string;

/**
 * 审批附件上传模式。
 */
export type WorkflowAttachmentUploadMode =
  | 'PRESIGNED_SINGLE'
  | 'PRESIGNED_MULTIPART'
  | 'SERVER_PROXY';

/**
 * 节点会签配置。
 */
export interface AndSignConfig {
  thresholdType?: AndSignThresholdType;
  thresholdValue?: number;
  rejectPolicy?: AndSignRejectPolicy;
}

/**
 * 节点审批人配置。
 */
export interface AssigneeConfig {
  type: AssigneeType;
  values?: string[];
  level?: number;
  formField?: string;
  params?: Record<string, unknown>;
}

/**
 * 单条结构化条件规则。
 */
export interface ConditionRule {
  fieldPath: string;
  operator: ConditionOperator;
  value?: unknown;
}

/**
 * 结构化条件组。
 */
export interface ConditionGroup {
  logic: ConditionLogic;
  rules?: ConditionRule[];
  groups?: ConditionGroup[];
}

/**
 * 流程图节点定义（几何坐标保存在 properties.{x,y,width,height}）。
 */
export interface WorkflowNode {
  nodeId: string;
  nodeName: string;
  nodeType: WorkflowNodeType;
  signType?: SignType;
  andSignConfig?: AndSignConfig;
  assigneeConfig?: AssigneeConfig;
  emptyAssigneePolicy?: EmptyAssigneePolicy;
  fallbackAssigneeIds?: string[];
  handlerKey?: string;
  gatewayRole?: ParallelGatewayRole;
  endStatus?: ProcessInstanceStatus;
  properties?: Record<string, unknown>;
}

/**
 * 流程图连线定义（折线锚点保存在 properties.{pointsList,text}）。
 */
export interface WorkflowEdge {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  edgeName?: string;
  priority?: number;
  defaultEdge?: boolean;
  conditionGroup?: ConditionGroup;
  spelExpression?: string;
  properties?: Record<string, unknown>;
}

/**
 * 后端标准流程图结构。
 */
export interface ProcessGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

/**
 * 流程全局策略。
 */
export interface ProcessPolicy {
  withdrawPolicy?: WithdrawPolicy;
  preventDuplicateActiveBusinessKey?: boolean;
  fieldPermissionMode?: 'REJECT' | 'STRIP' | string;
}

/**
 * 后端规范表单 Schema 容器（顶层键固定为 widgets）。
 */
export interface CanonicalWorkflowFormSchema {
  version?: '1.0' | string;
  formConfig?: Record<string, unknown>;
  widgets: Array<Record<string, unknown>>;
  dynamicRules?: Array<Record<string, unknown>>;
  id?: string;
  title?: string;
  description?: string;
}

/**
 * 白名单 SERVICE_TASK 处理器元数据。
 */
export interface WorkflowServiceHandlerVO {
  handlerKey: string;
  displayName: string;
  description?: string;
}

/**
 * 内置只读示范流程预设模板。
 */
export interface WorkflowPresetVO {
  presetKey: string;
  suggestedKey: string;
  name: string;
  category: string;
  categoryLabel?: string;
  description?: string;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  fieldPermissions: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy;
}

/**
 * 流程定义主模板及草稿视图对象。
 */
export interface WorkflowDefinitionVO {
  id: string;
  tenantId: string;
  processKey: string;
  name: string;
  category?: string;
  categoryLabel?: string;
  status: ProcessDefinitionStatus;
  statusLabel?: string;
  latestVersion?: number | null;
  publishedVersion?: number | null;
  version?: number | null;
  draftGraph?: ProcessGraph | null;
  draftFormSchema?: Record<string, unknown>;
  draftFieldPermissions?: Record<string, Record<string, BackendFieldPermission>>;
  draftPolicy?: ProcessPolicy | null;
  spelEnabled: boolean;
  createTime?: string;
  updateTime?: string;
}

/**
 * 已发布不可变版本快照视图对象。
 */
export interface WorkflowDefinitionVersionVO {
  id: string;
  tenantId: string;
  processDefId: string;
  processKey: string;
  versionNo: number;
  name: string;
  category?: string;
  categoryLabel?: string;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  fieldPermissions: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy | null;
  spelEnabled: boolean;
  createTime?: string;
}

/**
 * 干跑校验单条诊断问题。
 */
export interface WorkflowValidationIssueVO {
  code?: number;
  errorKey?: string;
  path?: string;
  message: string;
}

/**
 * 干跑校验结果。
 */
export interface WorkflowValidationVO {
  valid: boolean;
  issues: WorkflowValidationIssueVO[];
}

/**
 * 部门选项节点（含负责人 ID）。
 */
export interface WorkflowDeptOptionVO {
  id: string;
  parentId: string;
  deptName: string;
  sort?: number;
  leaderUserId?: string | null;
  children: WorkflowDeptOptionVO[];
}

/**
 * 角色选项节点。
 */
export interface WorkflowRoleOptionVO {
  id: string;
  roleName: string;
  roleKey: string;
  sort?: number;
}

/**
 * 脱敏在职人员选项节点（不含手机号、邮箱）。
 */
export interface WorkflowUserOptionVO {
  userId: string;
  username: string;
  nickname: string;
  deptId?: string | null;
  deptName?: string | null;
}

/**
 * 统一选人非敏感选项聚合视图。
 */
export interface WorkflowRecipientOptionsVO {
  departments: WorkflowDeptOptionVO[];
  roles: WorkflowRoleOptionVO[];
  users: WorkflowUserOptionVO[];
}

/**
 * 发起人自选审批人节点候选规则摘要。
 */
export interface StarterSelectableNodeVO {
  nodeId: string;
  nodeName: string;
  candidateType?: 'USER' | 'ROLE' | 'DEPT' | string | null;
  candidateIds: string[];
  multiple: boolean;
}

/**
 * 发起申请页可用流程定义视图。
 */
export interface WorkflowAvailableDefinitionVO {
  processKey: string;
  name: string;
  category?: string;
  categoryLabel?: string;
  versionNo: number;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  startFieldPermissions: Record<string, BackendFieldPermission>;
  policy?: ProcessPolicy | null;
  starterSelectableNodes: StarterSelectableNodeVO[];
}

/**
 * 流程实例列表行与概要视图。
 */
export interface WorkflowInstanceVO {
  id: string;
  tenantId: string;
  processDefId: string;
  processKey: string;
  processName?: string | null;
  versionNo: number;
  businessKey?: string | null;
  bizType?: string | null;
  bizKey?: string | null;
  title: string;
  starterId: string;
  starterName?: string | null;
  status: ProcessInstanceStatus;
  statusLabel?: string | null;
  formData: Record<string, unknown>;
  variables: Record<string, unknown>;
  startTime?: string;
  endTime?: string | null;
}

/**
 * 不可变审批流转流水视图。
 */
export interface WorkflowTaskHistoryVO {
  id: string;
  tenantId: string;
  instanceId: string;
  taskId?: string | null;
  nodeId?: string | null;
  nodeName?: string | null;
  actionType: WorkflowActionType;
  actionLabel?: string | null;
  operatorId?: string | null;
  operatorName?: string | null;
  targetUserId?: string | null;
  targetUserName?: string | null;
  targetNodeId?: string | null;
  comment?: string | null;
  operateTime?: string;
}

/**
 * 待办与已办任务行视图。
 */
export interface WorkflowTaskVO {
  id: string;
  tenantId: string;
  instanceId: string;
  tokenId?: string | null;
  processKey?: string | null;
  title?: string | null;
  starterId?: string | null;
  starterName?: string | null;
  nodeId: string;
  nodeName?: string | null;
  assigneeId: string;
  assigneeName?: string | null;
  assigneeInactive: boolean;
  signType?: SignType;
  status: WorkflowTaskStatus;
  statusLabel?: string | null;
  comment?: string | null;
  dueTime?: string | null;
  finishTime?: string | null;
  createTime?: string;
}

/**
 * 流程实例全量聚合详情视图。
 */
export interface WorkflowInstanceDetailVO {
  instance: WorkflowInstanceVO;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  effectiveFieldPermissions: Record<string, BackendFieldPermission>;
  policy?: ProcessPolicy | null;
  nodeStatusMap: Record<string, string>;
  histories: WorkflowTaskHistoryVO[];
  pendingTasks: WorkflowTaskVO[];
  viewMode: 'PERSONAL' | 'MONITOR' | string;
  canWithdraw: boolean;
  canResubmit: boolean;
  canIntervene: boolean;
  starterSelectableNodes: StarterSelectableNodeVO[];
}

/**
 * 待办可执行动作策略。
 */
export interface TaskAvailableActionsVO {
  approve: boolean;
  reject: boolean;
  returnTask: boolean;
  transfer: boolean;
  cc: boolean;
  returnScope?: ReturnScope | string | null;
}

/**
 * 待办办理详情视图。
 */
export interface WorkflowTaskDetailVO {
  task: WorkflowTaskVO;
  instance: WorkflowInstanceVO;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  fieldPermissions: Record<string, BackendFieldPermission>;
  nodeStatusMap: Record<string, string>;
  histories: WorkflowTaskHistoryVO[];
  availableActions: TaskAvailableActionsVO;
}

/**
 * 允许退回的前置节点视图。
 */
export interface WorkflowReturnableNodeVO {
  nodeId: string;
  nodeName: string;
  nodeType: WorkflowNodeType;
}

/**
 * 抄送收件箱记录视图。
 */
export interface WorkflowCcRecordVO {
  id: string;
  tenantId: string;
  instanceId: string;
  processKey?: string | null;
  title?: string | null;
  taskId?: string | null;
  nodeId?: string | null;
  nodeName?: string | null;
  receiverId: string;
  receiverName?: string | null;
  senderId?: string | null;
  senderName?: string | null;
  comment?: string | null;
  readStatus: CcReadStatus;
  readTime?: string | null;
  createTime?: string;
}

/**
 * 工作台四 Tab 徽标统计视图。
 */
export interface WorkflowWorkbenchCountsVO {
  todoCount: number;
  unreadCcCount: number;
  returnedCount: number;
}

/**
 * 附件上传预签名分片项。
 */
export interface WorkflowAttachmentPartUrlVO {
  partNumber: number;
  uploadUrl: string;
  headers?: Record<string, string>;
}

/**
 * 审批附件上传初始化响应。
 */
export interface WorkflowAttachmentInitVO {
  uploadToken: string;
  uploadMode: WorkflowAttachmentUploadMode;
  partSize: number;
  totalParts: number;
  uploadUrl?: string | null;
  uploadHeaders?: Record<string, string>;
  partUrls?: WorkflowAttachmentPartUrlVO[];
  expireAt: string;
}

/**
 * 审批附件完成上传脱敏视图。
 */
export interface WorkflowAttachmentVO {
  fileId: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

/**
 * 审批附件现签下载短链视图。
 */
export interface WorkflowAttachmentDownloadVO {
  fileId: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  downloadUrl: string;
  expireAt: string;
}

/**
 * 流程定义分页查询参数。
 */
export interface WorkflowDefinitionPageQuery extends PageQuery {
  processKey?: string;
  nameKeyword?: string;
  category?: string;
  status?: ProcessDefinitionStatus;
}

/**
 * 干跑校验请求载荷。
 */
export interface WorkflowValidateDefinitionRequest {
  processKey?: string;
  graph: ProcessGraph;
  formSchema?: Record<string, unknown>;
  fieldPermissions?: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy;
}

/**
 * 保存流程定义草稿请求载荷。
 */
export interface WorkflowSaveDraftRequest {
  processKey: string;
  name: string;
  category?: string;
  graph: ProcessGraph;
  formSchema?: Record<string, unknown>;
  fieldPermissions?: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy;
  version?: number;
}

/**
 * 发起审批实例请求载荷。
 */
export interface WorkflowInstanceStartRequest {
  processKey: string;
  versionNo?: number;
  bizType?: string;
  bizKey?: string;
  businessKey?: string;
  title?: string;
  formData?: Record<string, unknown>;
  variables?: Record<string, unknown>;
  starterSelectedAssignees?: Record<string, string[]>;
  ccUserIds?: string[];
  comment?: string;
  preventDuplicateActiveBusinessKey?: boolean;
}

/**
 * 重提退回实例请求载荷。
 */
export interface WorkflowInstanceResubmitRequest {
  formData?: Record<string, unknown>;
  variables?: Record<string, unknown>;
  starterSelectedAssignees?: Record<string, string[]>;
  ccUserIds?: string[];
  comment?: string;
}

/**
 * 撤回在途实例请求载荷。
 */
export interface WorkflowInstanceWithdrawRequest {
  comment?: string;
}

/**
 * 流程实例分页查询参数。
 */
export interface WorkflowInstancePageQuery extends PageQuery {
  processKey?: string;
  businessKey?: string;
  status?: ProcessInstanceStatus;
  titleKeyword?: string;
  starterId?: string;
}

/**
 * 任务分页查询参数。
 */
export interface WorkflowTaskPageQuery extends PageQuery {
  instanceId?: string;
  nodeId?: string;
  status?: WorkflowTaskStatus;
}

/**
 * 同意审批待办请求载荷。
 */
export interface WorkflowApproveTaskRequest {
  comment?: string;
  formData?: Record<string, unknown>;
  ccUserIds?: string[];
}

/**
 * 驳回终止待办请求载荷。
 */
export interface WorkflowRejectTaskRequest {
  comment?: string;
  ccUserIds?: string[];
}

/**
 * 退回前置节点请求载荷。
 */
export interface WorkflowReturnTaskRequest {
  targetNodeId: string;
  comment?: string;
  ccUserIds?: string[];
}

/**
 * 转办待办请求载荷。
 */
export interface WorkflowTransferTaskRequest {
  targetUserId: string;
  comment?: string;
  ccUserIds?: string[];
}

/**
 * 人工抄送请求载荷。
 */
export interface WorkflowCcProcessRequest {
  taskId?: string;
  receiverIds: string[];
  comment?: string;
}

/**
 * 抄送分页查询参数。
 */
export interface WorkflowCcPageQuery extends PageQuery {
  instanceId?: string;
  readStatus?: CcReadStatus;
}

/**
 * 批量已读请求载荷。
 */
export interface WorkflowCcReadBatchRequest {
  ccIds: string[];
}

/**
 * 管理员强制改派请求载荷。
 */
export interface WorkflowAdminReassignRequest {
  targetUserId: string;
  reason?: string;
}

/**
 * 管理员强制终止请求载荷。
 */
export interface WorkflowAdminTerminateRequest {
  reason?: string;
}

/**
 * 审批附件上传初始化请求。
 */
export interface WorkflowAttachmentInitRequest {
  fileName: string;
  fileSize: number;
  contentType?: string;
}

/**
 * 审批附件上传完成确认请求。
 */
export interface WorkflowAttachmentCompleteRequest {
  uploadToken: string;
}

/**
 * 标准定义 JSON 导入导出载荷。
 */
export interface WorkflowExportDefinitionPayload {
  schemaVersion: '1.0';
  processKey: string;
  name: string;
  category?: string;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  fieldPermissions: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy;
}
