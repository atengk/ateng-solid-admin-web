import type {
  AuditRecord,
  ExecutionStatus,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowStatusMap,
  FlowTextConfig,
} from '@atengk/flow-vue/viewer';
import type {
  FieldPermission,
  FieldPermissionMatrix,
  FormConfig,
  FormSchema,
  FormWidget,
} from '@atengk/form-designer-vue/renderer';
import type {
  AndSignConfig,
  AssigneeConfig,
  BackendFieldPermission,
  ConditionGroup,
  EmptyAssigneePolicy,
  ParallelGatewayRole,
  ProcessDefinitionStatus,
  ProcessGraph,
  ProcessInstanceStatus,
  ProcessPolicy,
  SignType,
  WorkflowDefinitionVO,
  WorkflowEdge,
  WorkflowExportDefinitionPayload,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowTaskHistoryVO,
  WorkflowTaskStatus,
} from './api/types';

/**
 * 审批工作流权限码常量、双端同源 14+3 规范表单白名单、流程图无损双向适配与五态轨迹归并助手。
 *
 * 注意：仅从 `@atengk/flow-vue/viewer` 与 `@atengk/form-designer-vue/renderer` 引入类型，
 * 保障运行态四页绝对不触发设计器根入口打入主包或运行态分包。
 *
 * @author Ateng
 * @since 2026-12-15
 */

export const WORKFLOW_PERMS = {
  DEFINITION: 'ext:workflow:definition',
  PUBLISH: 'ext:workflow:publish',
  START: 'ext:workflow:start',
  APPROVE: 'ext:workflow:approve',
  MONITOR: 'ext:workflow:monitor',
  INTERVENE: 'ext:workflow:intervene',
} as const;

export const WORKFLOW_OBSERVATION_BLOCKED_TIP =
  '当前处于平台超管跨租户观察态，仅允许流程定义治理与实例监控，禁止发起、审批、转办、抄送或上传个人草案附件。';

/**
 * 双端同源 14 类规范叶子控件白名单（与后端 WorkflowDefinitionValidator 严格一致）。
 */
export const CANONICAL_LEAF_WIDGET_TYPES = [
  'input',
  'textarea',
  'input-number',
  'select',
  'radio',
  'checkbox',
  'switch',
  'date-picker',
  'date-range',
  'time-picker',
  'dict-select',
  'user-picker',
  'dept-picker',
  'file-upload',
] as const;

/**
 * 双端同源 3 类规范容器控件白名单。
 */
export const CANONICAL_CONTAINER_WIDGET_TYPES = ['grid', 'card', 'subform'] as const;

export const CANONICAL_LEAF_WIDGET_SET = new Set<string>(CANONICAL_LEAF_WIDGET_TYPES);
export const CANONICAL_CONTAINER_WIDGET_SET = new Set<string>(CANONICAL_CONTAINER_WIDGET_TYPES);

export interface CanonicalWidgetCatalogItem {
  type: string;
  label: string;
  group: 'basic' | 'business' | 'layout' | 'collection';
  description: string;
  isContainer?: boolean;
  isCollection?: boolean;
  containerType?: 'layout' | 'data';
}

export const CANONICAL_WIDGET_CATALOG: readonly CanonicalWidgetCatalogItem[] = [
  { type: 'input', label: '单行文本', group: 'basic', description: '短文本输入' },
  { type: 'textarea', label: '多行文本', group: 'basic', description: '事由与备注' },
  { type: 'input-number', label: '数字输入', group: 'basic', description: '金额与天数' },
  { type: 'select', label: '下拉选择', group: 'basic', description: '静态单选下拉' },
  { type: 'radio', label: '单选组', group: 'basic', description: '互斥单选' },
  { type: 'checkbox', label: '复选框', group: 'basic', description: '多选或布尔勾选' },
  { type: 'switch', label: '开关', group: 'basic', description: '是/否切换' },
  { type: 'date-picker', label: '日期选择', group: 'basic', description: '单日选择' },
  { type: 'date-range', label: '日期区间', group: 'basic', description: '起止日期范围' },
  { type: 'time-picker', label: '时间选择', group: 'basic', description: '时分秒选择' },
  { type: 'dict-select', label: '字典下拉', group: 'business', description: '关联系统字典' },
  { type: 'user-picker', label: '人员选择', group: 'business', description: '选择在职成员' },
  { type: 'dept-picker', label: '部门选择', group: 'business', description: '选择组织部门' },
  { type: 'file-upload', label: '受控附件', group: 'business', description: '三模安全上传' },
  {
    type: 'grid',
    label: '栅格容器',
    group: 'layout',
    description: '多列响应式排版',
    isContainer: true,
    containerType: 'layout',
  },
  {
    type: 'card',
    label: '卡片分组',
    group: 'layout',
    description: '标题分组区块',
    isContainer: true,
    containerType: 'layout',
  },
  {
    type: 'subform',
    label: '明细子表',
    group: 'collection',
    description: '单层可增删行明细',
    isCollection: true,
    containerType: 'data',
  },
] as const;

export const WORKFLOW_CATEGORY_OPTIONS = [
  { label: '综合行政', value: 'GENERAL' },
  { label: '人事考勤', value: 'HR' },
  { label: '财务费控', value: 'FINANCE' },
  { label: '研发运维', value: 'IT' },
  { label: '采购合同', value: 'PURCHASE' },
  { label: '其他', value: 'OTHER' },
] as const;

const FLOW_TYPE_TO_BACKEND: Record<string, WorkflowNodeType> = {
  'flow:start': 'START',
  start: 'START',
  'bpmn:startEvent': 'START',
  'flow:end': 'END',
  end: 'END',
  'bpmn:endEvent': 'END',
  'flow:user-task': 'USER_TASK',
  'user-task': 'USER_TASK',
  'approval-card': 'USER_TASK',
  'flow:approval-card': 'USER_TASK',
  'bpmn:userTask': 'USER_TASK',
  'flow:service-task': 'SERVICE_TASK',
  'service-task': 'SERVICE_TASK',
  'bpmn:serviceTask': 'SERVICE_TASK',
  'flow:cc-task': 'CC_TASK',
  'cc-task': 'CC_TASK',
  'flow:exclusive-gateway': 'EXCLUSIVE_GATEWAY',
  'exclusive-gateway': 'EXCLUSIVE_GATEWAY',
  'bpmn:exclusiveGateway': 'EXCLUSIVE_GATEWAY',
  'flow:parallel-gateway': 'PARALLEL_GATEWAY',
  'parallel-gateway': 'PARALLEL_GATEWAY',
  'bpmn:parallelGateway': 'PARALLEL_GATEWAY',
};

const BACKEND_TO_FLOW_TYPE: Record<WorkflowNodeType, string> = {
  START: 'flow:start',
  END: 'flow:end',
  USER_TASK: 'flow:user-task',
  SERVICE_TASK: 'flow:service-task',
  CC_TASK: 'flow:cc-task',
  EXCLUSIVE_GATEWAY: 'flow:exclusive-gateway',
  PARALLEL_GATEWAY: 'flow:parallel-gateway',
};

const NODE_DEFAULT_SIZE: Record<WorkflowNodeType, { width: number; height: number }> = {
  START: { width: 120, height: 60 },
  END: { width: 120, height: 60 },
  USER_TASK: { width: 160, height: 72 },
  SERVICE_TASK: { width: 160, height: 68 },
  CC_TASK: { width: 160, height: 68 },
  EXCLUSIVE_GATEWAY: { width: 120, height: 72 },
  PARALLEL_GATEWAY: { width: 120, height: 72 },
};

const TRANSIENT_GRAPH_PROP_KEYS = new Set([
  'status',
  'executionStatus',
  'audit',
  'auditCount',
  '__hasError',
]);

const FORBIDDEN_FORM_KEYS = new Set([
  'validator',
  'asyncvalidator',
  'script',
  'jscode',
  'html',
  'innerhtml',
  'dangerouslysetinnerhtml',
]);

const DANGEROUS_EVENT_KEY_PATTERN = /^on[A-Z].*/;
const MODEL_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

let widgetSeq = 0;

function readFiniteNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function readOptionalFiniteNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function readTextValue(raw?: string | FlowTextConfig): string {
  if (typeof raw === 'string') {
    return raw.trim();
  }
  if (raw && typeof raw === 'object' && typeof raw.value === 'string') {
    return raw.value.trim();
  }
  return '';
}

function cloneJsonValue<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function stripTransientKeys(source?: Record<string, unknown>): Record<string, unknown> {
  if (!source || typeof source !== 'object') {
    return {};
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (TRANSIENT_GRAPH_PROP_KEYS.has(key)) {
      continue;
    }
    cleaned[key] = cloneJsonValue(value);
  }
  return cleaned;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parsePointsList(raw: unknown): Array<{ x: number; y: number }> | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const pts: Array<{ x: number; y: number }> = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    const x = readOptionalFiniteNumber(item.x);
    const y = readOptionalFiniteNumber(item.y);
    if (x !== undefined && y !== undefined) {
      pts.push({ x, y });
    }
  }
  return pts.length > 0 ? pts : undefined;
}

function parseTextCoords(raw: unknown): { x?: number; y?: number } | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const x = readOptionalFiniteNumber(raw.x);
  const y = readOptionalFiniteNumber(raw.y);
  if (x === undefined && y === undefined) {
    return undefined;
  }
  return { x, y };
}

/**
 * 将后端 ProcessGraph 无损转换为 @atengk/flow-vue FlowGraph（完整保留节点坐标宽高与边折线锚点）。
 *
 * @param graph 后端标准流程图模型
 * @returns 前端画布/查看器图数据模型
 */
export function toFlowGraph(graph?: ProcessGraph | null): FlowGraph {
  if (!graph) {
    return { nodes: [], edges: [] };
  }
  const nodes: FlowNode[] = (graph.nodes ?? []).map((node, index) => {
    const rawProps = isRecord(node.properties) ? stripTransientKeys(node.properties) : {};
    const defaultSize = NODE_DEFAULT_SIZE[node.nodeType] ?? { width: 160, height: 72 };
    const x = readFiniteNumber(rawProps.x, 160 + index * 220);
    const y = readFiniteNumber(rawProps.y, 220);
    const width = readOptionalFiniteNumber(rawProps.width) ?? defaultSize.width;
    const height = readOptionalFiniteNumber(rawProps.height) ?? defaultSize.height;

    const restProps: Record<string, unknown> = { ...rawProps };
    delete restProps.x;
    delete restProps.y;
    delete restProps.width;
    delete restProps.height;

    if (node.signType !== undefined) restProps.signType = node.signType;
    if (node.andSignConfig !== undefined) restProps.andSignConfig = cloneJsonValue(node.andSignConfig);
    if (node.assigneeConfig !== undefined) restProps.assigneeConfig = cloneJsonValue(node.assigneeConfig);
    if (node.emptyAssigneePolicy !== undefined) restProps.emptyAssigneePolicy = node.emptyAssigneePolicy;
    if (node.fallbackAssigneeIds !== undefined) {
      restProps.fallbackAssigneeIds = cloneJsonValue(node.fallbackAssigneeIds);
    }
    if (node.handlerKey !== undefined) restProps.handlerKey = node.handlerKey;
    if (node.gatewayRole !== undefined) restProps.gatewayRole = node.gatewayRole;
    if (node.endStatus !== undefined) restProps.endStatus = node.endStatus;

    return {
      id: node.nodeId,
      type: BACKEND_TO_FLOW_TYPE[node.nodeType] ?? 'flow:user-task',
      x,
      y,
      width,
      height,
      text: {
        value: node.nodeName || node.nodeId,
        x,
        y,
      },
      properties: restProps,
    };
  });

  const edges: FlowEdge[] = (graph.edges ?? []).map(edge => {
    const rawProps = isRecord(edge.properties) ? stripTransientKeys(edge.properties) : {};
    const pointsList = parsePointsList(rawProps.pointsList);
    const textCoords = parseTextCoords(rawProps.text);

    const restProps: Record<string, unknown> = { ...rawProps };
    delete restProps.pointsList;
    delete restProps.text;
    if (edge.priority !== undefined) restProps.priority = edge.priority;
    if (edge.defaultEdge !== undefined) restProps.defaultEdge = edge.defaultEdge;
    if (edge.conditionGroup !== undefined) {
      restProps.conditionGroup = cloneJsonValue(edge.conditionGroup);
    }
    if (edge.spelExpression !== undefined) restProps.spelExpression = edge.spelExpression;

    const textConfig: FlowTextConfig | undefined =
      edge.edgeName || textCoords
        ? {
            value: edge.edgeName ?? '',
            ...(textCoords?.x !== undefined ? { x: textCoords.x } : {}),
            ...(textCoords?.y !== undefined ? { y: textCoords.y } : {}),
          }
        : undefined;

    return {
      id: edge.edgeId,
      type: 'polyline',
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      ...(pointsList ? { pointsList } : {}),
      ...(textConfig ? { text: textConfig } : {}),
      properties: restProps,
    };
  });

  return { nodes, edges };
}

/**
 * 将 @atengk/flow-vue getDefinitionGraph() 结果无损转换回后端 ProcessGraph（剥离瞬态且固化宽高与 pointsList）。
 *
 * @param flowGraph 前端设计器导出的图谱数据
 * @returns 后端可持久化校验的标准流程图模型
 */
export function fromFlowGraph(flowGraph?: FlowGraph | null): ProcessGraph {
  if (!flowGraph) {
    return { nodes: [], edges: [] };
  }

  const nodes: WorkflowNode[] = (flowGraph.nodes ?? []).map(node => {
    const nodeType: WorkflowNodeType = FLOW_TYPE_TO_BACKEND[node.type] ?? 'USER_TASK';
    const rawProps = isRecord(node.properties) ? stripTransientKeys(node.properties) : {};

    const signType = rawProps.signType as SignType | undefined;
    const andSignConfig = rawProps.andSignConfig as AndSignConfig | undefined;
    const assigneeConfig = rawProps.assigneeConfig as AssigneeConfig | undefined;
    const emptyAssigneePolicy = rawProps.emptyAssigneePolicy as EmptyAssigneePolicy | undefined;
    const fallbackAssigneeIds = Array.isArray(rawProps.fallbackAssigneeIds)
      ? rawProps.fallbackAssigneeIds.map(item => String(item)).filter(Boolean)
      : undefined;
    const handlerKey = typeof rawProps.handlerKey === 'string' ? rawProps.handlerKey.trim() : undefined;
    const gatewayRole = rawProps.gatewayRole as ParallelGatewayRole | undefined;
    const endStatus = rawProps.endStatus as ProcessInstanceStatus | undefined;

    const cleanProps: Record<string, unknown> = { ...rawProps };
    delete cleanProps.signType;
    delete cleanProps.andSignConfig;
    delete cleanProps.assigneeConfig;
    delete cleanProps.emptyAssigneePolicy;
    delete cleanProps.fallbackAssigneeIds;
    delete cleanProps.handlerKey;
    delete cleanProps.gatewayRole;
    delete cleanProps.endStatus;

    const defaultSize = NODE_DEFAULT_SIZE[nodeType];
    cleanProps.x = Math.round(readFiniteNumber(node.x, 160));
    cleanProps.y = Math.round(readFiniteNumber(node.y, 220));
    cleanProps.width = Math.round(readOptionalFiniteNumber(node.width) ?? defaultSize.width);
    cleanProps.height = Math.round(readOptionalFiniteNumber(node.height) ?? defaultSize.height);

    const nodeName = readTextValue(node.text) || node.id;

    return {
      nodeId: node.id,
      nodeName,
      nodeType,
      ...(nodeType === 'USER_TASK' && signType ? { signType } : {}),
      ...(nodeType === 'USER_TASK' && andSignConfig ? { andSignConfig: cloneJsonValue(andSignConfig) } : {}),
      ...(assigneeConfig && (nodeType === 'USER_TASK' || nodeType === 'CC_TASK')
        ? { assigneeConfig: cloneJsonValue(assigneeConfig) }
        : {}),
      ...(nodeType === 'USER_TASK' && emptyAssigneePolicy ? { emptyAssigneePolicy } : {}),
      ...(nodeType === 'USER_TASK' && fallbackAssigneeIds && fallbackAssigneeIds.length > 0
        ? { fallbackAssigneeIds }
        : {}),
      ...(nodeType === 'SERVICE_TASK' && handlerKey ? { handlerKey } : {}),
      ...(nodeType === 'PARALLEL_GATEWAY' && gatewayRole ? { gatewayRole } : {}),
      ...(nodeType === 'END' && endStatus ? { endStatus } : {}),
      properties: cleanProps,
    };
  });

  const edges: WorkflowEdge[] = (flowGraph.edges ?? []).map(edge => {
    const rawProps = isRecord(edge.properties) ? stripTransientKeys(edge.properties) : {};
    const priority = readOptionalFiniteNumber(rawProps.priority) ?? 0;
    const defaultEdge = Boolean(rawProps.defaultEdge);
    const conditionGroup = isRecord(rawProps.conditionGroup)
      ? (cloneJsonValue(rawProps.conditionGroup) as unknown as ConditionGroup)
      : undefined;
    const spelExpression =
      typeof rawProps.spelExpression === 'string' && rawProps.spelExpression.trim()
        ? rawProps.spelExpression.trim()
        : undefined;

    const cleanProps: Record<string, unknown> = { ...rawProps };
    delete cleanProps.priority;
    delete cleanProps.defaultEdge;
    delete cleanProps.conditionGroup;
    delete cleanProps.spelExpression;

    const pointsList = parsePointsList(edge.pointsList);
    if (pointsList) {
      cleanProps.pointsList = pointsList.map(pt => ({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
      }));
    }
    if (edge.text && typeof edge.text === 'object') {
      const tx = readOptionalFiniteNumber(edge.text.x);
      const ty = readOptionalFiniteNumber(edge.text.y);
      if (tx !== undefined || ty !== undefined) {
        cleanProps.text = {
          ...(tx !== undefined ? { x: Math.round(tx) } : {}),
          ...(ty !== undefined ? { y: Math.round(ty) } : {}),
        };
      }
    }

    const edgeName = readTextValue(edge.text);

    return {
      edgeId: edge.id,
      sourceNodeId: edge.sourceNodeId,
      targetNodeId: edge.targetNodeId,
      ...(edgeName ? { edgeName } : {}),
      priority,
      defaultEdge,
      ...(conditionGroup ? { conditionGroup } : {}),
      ...(spelExpression ? { spelExpression } : {}),
      properties: cleanProps,
    };
  });

  return { nodes, edges };
}

/**
 * 将后端大写五态节点状态与审批历史归并为 AtengFlowViewer 消费的小写 FlowStatusMap（附带审计浮层数据）。
 *
 * @param nodeStatusMap 后端返回节点 ID -> 大写状态映射
 * @param histories     不可变审批流转流水列表
 * @param graph         可选流程图，用于同步推导已完成连线的高亮态
 * @returns AtengFlowViewer 可直接消费的五态状态映射字典
 */
export function buildFlowStatusMap(
  nodeStatusMap?: Record<string, string> | null,
  histories?: readonly WorkflowTaskHistoryVO[] | null,
  graph?: ProcessGraph | null,
): FlowStatusMap {
  const result: FlowStatusMap = {};
  const auditByNode = new Map<string, AuditRecord[]>();

  for (const item of histories ?? []) {
    const nodeId = item.nodeId?.trim();
    if (!nodeId) {
      continue;
    }
    const status = mapActionToExecutionStatus(item.actionType);
    const list = auditByNode.get(nodeId) ?? [];
    list.push({
      id: item.id,
      operator: item.operatorName || (item.operatorId ? `#${item.operatorId}` : '系统'),
      status,
      statusText: item.actionLabel || resolveActionLabel(item.actionType),
      time: item.operateTime,
      comment: item.comment ?? undefined,
    });
    auditByNode.set(nodeId, list);
  }

  for (const [nodeId, rawStatus] of Object.entries(nodeStatusMap ?? {})) {
    const status = mapBackendNodeStatus(rawStatus);
    const audit = auditByNode.get(nodeId);
    result[nodeId] = audit && audit.length > 0 ? { status, audit } : status;
  }

  // 为起止均已完成或起点完成且终点流转中的连线补齐 completed 状态
  if (graph?.edges && nodeStatusMap) {
    for (const edge of graph.edges) {
      const src = mapBackendNodeStatus(nodeStatusMap[edge.sourceNodeId]);
      const tgt = mapBackendNodeStatus(nodeStatusMap[edge.targetNodeId]);
      if (src === 'completed' && (tgt === 'completed' || tgt === 'processing' || tgt === 'rejected')) {
        result[edge.edgeId] = 'completed';
      }
    }
  }

  return result;
}

export function mapBackendNodeStatus(raw?: string | null): ExecutionStatus {
  switch ((raw ?? '').trim().toUpperCase()) {
    case 'COMPLETED':
    case 'APPROVED':
      return 'completed';
    case 'CURRENT':
    case 'PROCESSING':
    case 'RUNNING':
      return 'processing';
    case 'REJECTED':
    case 'RETURNED':
      return 'rejected';
    case 'TERMINATED':
    case 'WITHDRAWN':
      return 'terminated';
    default:
      return 'pending';
  }
}

function mapActionToExecutionStatus(actionType?: string | null): ExecutionStatus {
  switch ((actionType ?? '').trim().toUpperCase()) {
    case 'REJECT':
    case 'AUTO_REJECT':
    case 'RETURN':
      return 'rejected';
    case 'ADMIN_TERMINATE':
    case 'WITHDRAW':
      return 'terminated';
    default:
      return 'completed';
  }
}

/**
 * 清洗任意候选标识为后端允许的合法英文 modelKey（满足 ^[A-Za-z][A-Za-z0-9_]{0,63}$）。
 */
export function sanitizeModelKey(raw?: string | null, prefix = 'field'): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/-/g, '_')
    .replace(/[^A-Za-z0-9_]/g, '');
  if (MODEL_KEY_PATTERN.test(cleaned)) {
    return cleaned;
  }
  const safePrefix = MODEL_KEY_PATTERN.test(prefix) ? prefix : 'field';
  const suffix = cleaned.replace(/^[^A-Za-z0-9]+/, '');
  const merged = suffix ? `${safePrefix}_${suffix}` : `${safePrefix}_${Date.now().toString(36).slice(-4)}`;
  return merged.slice(0, 64);
}

/**
 * 将后端或旧版控件类型名归一化为 14+3 规范短名。
 */
export function normalizeCanonicalWidgetType(rawType?: string | null): string {
  const trimmed = (rawType ?? '').trim().toLowerCase();
  if (trimmed === 'checkbox-group') {
    return 'checkbox';
  }
  const stripped = trimmed.startsWith('el-') ? trimmed.slice(3) : trimmed;
  return stripped;
}

function ensureWidgetId(rawId: unknown, type: string): string {
  if (typeof rawId === 'string' && rawId.trim()) {
    return rawId.trim();
  }
  widgetSeq += 1;
  return `${type.replace(/-/g, '_')}_${widgetSeq}_${Date.now().toString(36).slice(-3)}`;
}

function extractRawWidgets(rawSchema: Record<string, unknown> | null | undefined): unknown[] {
  if (!rawSchema) {
    return [];
  }
  for (const key of ['widgets', 'widgetList', 'fields', 'items']) {
    const candidate = rawSchema[key];
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }
  return [];
}

function normalizeWidgetNode(raw: unknown, subformDepth: number): FormWidget | null {
  if (!isRecord(raw)) {
    return null;
  }
  const normalizedType = normalizeCanonicalWidgetType(
    typeof raw.type === 'string' ? raw.type : undefined,
  );
  if (
    !CANONICAL_LEAF_WIDGET_SET.has(normalizedType) &&
    !CANONICAL_CONTAINER_WIDGET_SET.has(normalizedType)
  ) {
    return null;
  }
  if (normalizedType === 'subform' && subformDepth >= 1) {
    return null;
  }

  const id = ensureWidgetId(raw.id, normalizedType);
  const isLayout = normalizedType === 'grid' || normalizedType === 'card';
  const isSubform = normalizedType === 'subform';
  const rawProps = isRecord(raw.props) ? stripForbiddenFormProps(raw.props) : {};

  // 兼容顶层旧版 options 属性迁移至 props.options
  if (Array.isArray(raw.options) && !Array.isArray(rawProps.options)) {
    rawProps.options = cloneJsonValue(raw.options);
  }

  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : normalizedType;
  const rawKey = typeof raw.modelKey === 'string' ? raw.modelKey : typeof raw.key === 'string' ? raw.key : undefined;
  const modelKey = isLayout ? undefined : sanitizeModelKey(rawKey || id, isSubform ? 'items' : 'field');

  const widget: FormWidget = {
    id,
    type: normalizedType,
    label,
    ...(modelKey ? { modelKey } : {}),
    ...(typeof raw.placeholder === 'string' ? { placeholder: raw.placeholder } : {}),
    ...(raw.defaultValue !== undefined ? { defaultValue: cloneJsonValue(raw.defaultValue) } : {}),
    props: rawProps,
    rules: Array.isArray(raw.rules)
      ? raw.rules
          .filter(isRecord)
          .map(rule => stripForbiddenFormProps(rule))
      : [],
    ...(isRecord(raw.layout) ? { layout: cloneJsonValue(raw.layout) } : {}),
    ...(Array.isArray(raw.dynamicRules)
      ? { dynamicRules: cloneJsonValue(raw.dynamicRules) }
      : {}),
  };

  if (isLayout || isSubform) {
    widget.containerType = isSubform ? 'data' : 'layout';
    widget.isContainer = isLayout;
    widget.isCollection = isSubform;
    const rawChildren = Array.isArray(raw.children) ? raw.children : [];
    const nextDepth = isSubform ? subformDepth + 1 : subformDepth;
    widget.children = rawChildren
      .map(child => normalizeWidgetNode(child, nextDepth))
      .filter((item): item is FormWidget => item !== null);
  }

  return widget;
}

function stripForbiddenFormProps(source: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    const lower = key.trim().toLowerCase();
    if (FORBIDDEN_FORM_KEYS.has(lower) || DANGEROUS_EVENT_KEY_PATTERN.test(key)) {
      continue;
    }
    if (Array.isArray(value)) {
      result[key] = value.map(item =>
        isRecord(item) ? stripForbiddenFormProps(item) : cloneJsonValue(item),
      );
    } else if (isRecord(value)) {
      result[key] = stripForbiddenFormProps(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * 将后端 { widgets } 或前端 { widgetList } 统一归一化为 @atengk/form-designer-vue FormSchema。
 */
export function normalizeToFormSchema(
  rawSchema?: Record<string, unknown> | null,
): FormSchema {
  const rawWidgets = extractRawWidgets(rawSchema);
  const widgetList = rawWidgets
    .map(item => normalizeWidgetNode(item, 0))
    .filter((item): item is FormWidget => item !== null);
  const rawConfig = isRecord(rawSchema?.formConfig) ? rawSchema.formConfig : {};
  const formConfig: FormConfig = {
    labelPosition: (rawConfig.labelPosition as FormConfig['labelPosition']) ?? 'top',
    labelWidth: (rawConfig.labelWidth as FormConfig['labelWidth']) ?? '110px',
    size: (rawConfig.size as FormConfig['size']) ?? 'default',
    ...rawConfig,
  };
  return {
    version: '1.0',
    formConfig,
    widgetList,
    ...(typeof rawSchema?.id === 'string' ? { id: rawSchema.id } : {}),
    ...(typeof rawSchema?.title === 'string' ? { title: rawSchema.title } : {}),
    ...(typeof rawSchema?.description === 'string' ? { description: rawSchema.description } : {}),
  };
}

function serializeWidgetNode(widget: FormWidget, subformDepth: number): Record<string, unknown> | null {
  const normalizedType = normalizeCanonicalWidgetType(widget.type);
  if (
    !CANONICAL_LEAF_WIDGET_SET.has(normalizedType) &&
    !CANONICAL_CONTAINER_WIDGET_SET.has(normalizedType)
  ) {
    return null;
  }
  if (normalizedType === 'subform' && subformDepth >= 1) {
    return null;
  }

  const isLayout = normalizedType === 'grid' || normalizedType === 'card';
  const isSubform = normalizedType === 'subform';
  const cleanProps = isRecord(widget.props) ? stripForbiddenFormProps(widget.props) : {};
  const out: Record<string, unknown> = {
    id: widget.id,
    type: normalizedType,
    label: widget.label || normalizedType,
    props: cleanProps,
  };
  if (!isLayout) {
    out.modelKey = sanitizeModelKey(widget.modelKey || widget.id, isSubform ? 'items' : 'field');
  }
  if (widget.placeholder) {
    out.placeholder = widget.placeholder;
  }
  if (widget.defaultValue !== undefined) {
    out.defaultValue = cloneJsonValue(widget.defaultValue);
  }
  if (Array.isArray(widget.rules) && widget.rules.length > 0) {
    out.rules = widget.rules
      .map(rule => stripForbiddenFormProps(rule as unknown as Record<string, unknown>))
      .filter(rule => Object.keys(rule).length > 0);
  }
  if (isRecord(widget.layout)) {
    out.layout = cloneJsonValue(widget.layout);
  }
  if (Array.isArray(widget.dynamicRules) && widget.dynamicRules.length > 0) {
    out.dynamicRules = cloneJsonValue(widget.dynamicRules);
  }
  if (isLayout || isSubform) {
    const nextDepth = isSubform ? subformDepth + 1 : subformDepth;
    out.children = (widget.children ?? [])
      .map(child => serializeWidgetNode(child, nextDepth))
      .filter((item): item is Record<string, unknown> => item !== null);
  }
  return out;
}

/**
 * 将前端 FormSchema 序列化为后端 WorkflowDefinitionValidator 兼容的规范对象（顶层键严格输出 widgets）。
 */
export function serializeCanonicalFormSchema(schema?: FormSchema | null): Record<string, unknown> {
  const widgetList = schema?.widgetList ?? schema?.widgets ?? [];
  const widgets = widgetList
    .map(widget => serializeWidgetNode(widget, 0))
    .filter((item): item is Record<string, unknown> => item !== null);
  return {
    version: '1.0',
    formConfig: isRecord(schema?.formConfig) ? cloneJsonValue(schema.formConfig) : {},
    widgets,
    ...(schema?.title ? { title: schema.title } : {}),
    ...(schema?.description ? { description: schema.description } : {}),
  };
}

export interface FormFieldPathEntry {
  path: string;
  label: string;
  type: string;
  isSubform: boolean;
  isSubformChild: boolean;
}

/**
 * 递归提取表单 Schema 中全部字段路径（含子表容器与 subformKey.childKey 二级列路径）。
 */
export function collectFormFieldEntries(
  schemaOrRaw?: FormSchema | Record<string, unknown> | null,
): FormFieldPathEntry[] {
  const normalized =
    schemaOrRaw && Array.isArray((schemaOrRaw as FormSchema).widgetList)
      ? (schemaOrRaw as FormSchema)
      : normalizeToFormSchema(schemaOrRaw as Record<string, unknown> | null | undefined);
  const entries: FormFieldPathEntry[] = [];

  function walk(widgets: readonly FormWidget[], parentSubformKey?: string, parentLabel?: string): void {
    for (const widget of widgets) {
      if (widget.type === 'grid' || widget.type === 'card') {
        walk(widget.children ?? [], parentSubformKey, parentLabel);
        continue;
      }
      if (widget.type === 'subform' && widget.modelKey) {
        entries.push({
          path: widget.modelKey,
          label: widget.label || widget.modelKey,
          type: 'subform',
          isSubform: true,
          isSubformChild: false,
        });
        walk(widget.children ?? [], widget.modelKey, widget.label || widget.modelKey);
        continue;
      }
      if (widget.modelKey) {
        const path = parentSubformKey ? `${parentSubformKey}.${widget.modelKey}` : widget.modelKey;
        const label = parentLabel
          ? `${parentLabel} / ${widget.label || widget.modelKey}`
          : widget.label || widget.modelKey;
        entries.push({
          path,
          label,
          type: widget.type,
          isSubform: false,
          isSubformChild: Boolean(parentSubformKey),
        });
      }
    }
  }

  walk(normalized.widgetList);
  return entries;
}

/**
 * 将后端大写字段权限映射转为 @atengk/form-designer-vue 消费的小写 FieldPermissionMatrix。
 */
export function toFrontendFieldPermissions(
  raw?: Record<string, BackendFieldPermission | string> | null,
): FieldPermissionMatrix {
  const matrix: FieldPermissionMatrix = {};
  if (!raw) {
    return matrix;
  }
  for (const [key, value] of Object.entries(raw)) {
    const lower = String(value ?? '').trim().toLowerCase();
    if (lower === 'editable' || lower === 'readonly' || lower === 'hidden' || lower === 'required') {
      matrix[key] = lower as FieldPermission;
    }
  }
  return matrix;
}

/**
 * 将前端小写矩阵转回后端大写字段权限映射。
 */
export function toBackendFieldPermissions(
  matrix?: FieldPermissionMatrix | null,
): Record<string, BackendFieldPermission> {
  const result: Record<string, BackendFieldPermission> = {};
  if (!matrix) {
    return result;
  }
  for (const [key, value] of Object.entries(matrix)) {
    const upper = String(value ?? '').trim().toUpperCase();
    if (upper === 'EDITABLE' || upper === 'READONLY' || upper === 'HIDDEN' || upper === 'REQUIRED') {
      result[key] = upper as BackendFieldPermission;
    }
  }
  return result;
}

/**
 * 构造默认空白三节点审批流程图（发起 -> 审批 -> 结束）。
 */
export function createDefaultProcessGraph(): ProcessGraph {
  return {
    nodes: [
      {
        nodeId: 'start',
        nodeName: '发起申请',
        nodeType: 'START',
        properties: { x: 180, y: 220, width: 120, height: 60, starterScopeType: 'ALL' },
      },
      {
        nodeId: 'approve_1',
        nodeName: '直属主管审批',
        nodeType: 'USER_TASK',
        signType: 'SINGLE',
        assigneeConfig: {
          type: 'DEPT_LEADER',
          params: { skipSelf: true, skipEmptyUpward: true },
        },
        emptyAssigneePolicy: 'FAIL_FAST',
        properties: {
          x: 420,
          y: 220,
          width: 160,
          height: 72,
          allowReject: true,
          allowReturn: true,
          returnScope: 'START',
          allowTransfer: true,
          allowCc: true,
        },
      },
      {
        nodeId: 'end_approved',
        nodeName: '审批通过',
        nodeType: 'END',
        endStatus: 'APPROVED',
        properties: { x: 680, y: 220, width: 120, height: 60 },
      },
    ],
    edges: [
      {
        edgeId: 'e_start_approve',
        sourceNodeId: 'start',
        targetNodeId: 'approve_1',
        edgeName: '提交',
        priority: 0,
        defaultEdge: false,
        properties: {
          pointsList: [
            { x: 240, y: 220 },
            { x: 340, y: 220 },
          ],
        },
      },
      {
        edgeId: 'e_approve_end',
        sourceNodeId: 'approve_1',
        targetNodeId: 'end_approved',
        edgeName: '通过',
        priority: 0,
        defaultEdge: false,
        properties: {
          pointsList: [
            { x: 500, y: 220 },
            { x: 620, y: 220 },
          ],
        },
      },
    ],
  };
}

export function createEmptyWorkflowFormSchema(): FormSchema {
  return {
    version: '1.0',
    formConfig: {
      labelPosition: 'top',
      labelWidth: '110px',
      size: 'default',
    },
    widgetList: [],
  };
}

/**
 * 序列化流程定义草稿为标准跨端可互导 JSON 对象。
 */
export function buildExportDefinitionPayload(def: WorkflowDefinitionVO): WorkflowExportDefinitionPayload {
  return {
    schemaVersion: '1.0',
    processKey: def.processKey,
    name: def.name,
    category: def.category || 'GENERAL',
    graph: def.draftGraph ?? createDefaultProcessGraph(),
    formSchema: def.draftFormSchema ?? { version: '1.0', formConfig: {}, widgets: [] },
    fieldPermissions: def.draftFieldPermissions ?? {},
    policy: def.draftPolicy ?? {
      withdrawPolicy: 'BEFORE_FIRST_APPROVAL',
      preventDuplicateActiveBusinessKey: false,
      fieldPermissionMode: 'REJECT',
    },
  };
}

/**
 * 解析并轻量核验导入的标准定义 JSON 文本（深度语义校验交由后端 POST /definitions/validate 完成）。
 */
export function parseImportedDefinitionJson(rawText: string): {
  processKey: string;
  name: string;
  category: string;
  graph: ProcessGraph;
  formSchema: Record<string, unknown>;
  fieldPermissions: Record<string, Record<string, BackendFieldPermission>>;
  policy?: ProcessPolicy;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('JSON 格式非法，请检查括号与引号后重试');
  }
  if (!isRecord(parsed)) {
    throw new Error('导入内容必须为 JSON 对象');
  }
  const graph = isRecord(parsed.graph)
    ? (parsed.graph as unknown as ProcessGraph)
    : isRecord(parsed.draftGraph)
      ? (parsed.draftGraph as unknown as ProcessGraph)
      : null;
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    throw new Error('缺少合法的 graph.nodes / graph.edges 流程图结构');
  }
  const processKey =
    typeof parsed.processKey === 'string' && parsed.processKey.trim()
      ? parsed.processKey.trim()
      : '';
  const name =
    typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : '';
  const category =
    typeof parsed.category === 'string' && parsed.category.trim()
      ? parsed.category.trim().toUpperCase()
      : 'GENERAL';
  const formSchema = isRecord(parsed.formSchema)
    ? parsed.formSchema
    : isRecord(parsed.draftFormSchema)
      ? parsed.draftFormSchema
      : { version: '1.0', formConfig: {}, widgets: [] };
  const fieldPermissions = (
    isRecord(parsed.fieldPermissions)
      ? parsed.fieldPermissions
      : isRecord(parsed.draftFieldPermissions)
        ? parsed.draftFieldPermissions
        : {}
  ) as Record<string, Record<string, BackendFieldPermission>>;
  const policy = (
    isRecord(parsed.policy)
      ? parsed.policy
      : isRecord(parsed.draftPolicy)
        ? parsed.draftPolicy
        : undefined
  ) as ProcessPolicy | undefined;

  return {
    processKey,
    name,
    category,
    graph,
    formSchema,
    fieldPermissions,
    policy,
  };
}

export function triggerJsonFileDownload(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function resolveDefinitionStatusMeta(status?: ProcessDefinitionStatus | string | null): {
  label: string;
  tagType: 'info' | 'success' | 'warning';
} {
  switch (status) {
    case 'PUBLISHED':
      return { label: '已发布', tagType: 'success' };
    case 'SUSPENDED':
      return { label: '已挂起', tagType: 'warning' };
    default:
      return { label: '草稿', tagType: 'info' };
  }
}

export function resolveInstanceStatusMeta(status?: ProcessInstanceStatus | string | null): {
  label: string;
  tagType: 'primary' | 'success' | 'warning' | 'danger' | 'info';
} {
  switch (status) {
    case 'RUNNING':
      return { label: '审批中', tagType: 'primary' };
    case 'RETURNED':
      return { label: '已退回', tagType: 'warning' };
    case 'APPROVED':
      return { label: '已通过', tagType: 'success' };
    case 'REJECTED':
      return { label: '已驳回', tagType: 'danger' };
    case 'WITHDRAWN':
      return { label: '已撤回', tagType: 'info' };
    case 'TERMINATED':
      return { label: '已终止', tagType: 'danger' };
    default:
      return { label: String(status ?? '-'), tagType: 'info' };
  }
}

export function resolveTaskStatusMeta(status?: WorkflowTaskStatus | string | null): {
  label: string;
  tagType: 'primary' | 'success' | 'warning' | 'danger' | 'info';
} {
  switch (status) {
    case 'PENDING':
      return { label: '待审批', tagType: 'primary' };
    case 'APPROVED':
      return { label: '已同意', tagType: 'success' };
    case 'REJECTED':
      return { label: '已驳回', tagType: 'danger' };
    case 'RETURNED':
      return { label: '已退回', tagType: 'warning' };
    case 'CANCELLED':
      return { label: '已取消', tagType: 'info' };
    default:
      return { label: String(status ?? '-'), tagType: 'info' };
  }
}

export function resolveActionLabel(action?: string | null): string {
  switch ((action ?? '').toUpperCase()) {
    case 'START':
      return '发起申请';
    case 'RESUBMIT':
      return '修改重提';
    case 'APPROVE':
      return '同意通过';
    case 'REJECT':
      return '驳回终止';
    case 'RETURN':
      return '退回修改';
    case 'TRANSFER':
      return '转办';
    case 'CC':
      return '抄送';
    case 'WITHDRAW':
      return '撤回';
    case 'AUTO_PASS':
      return '自动通过';
    case 'AUTO_REJECT':
      return '自动驳回';
    case 'SERVICE_EXEC':
      return '自动服务';
    case 'ADMIN_REASSIGN':
      return '强制改派';
    case 'ADMIN_TERMINATE':
      return '强制终止';
    default:
      return action || '操作';
  }
}

export function resolveCategoryLabel(code?: string | null): string {
  const matched = WORKFLOW_CATEGORY_OPTIONS.find(item => item.value === code);
  return matched?.label ?? (code || '综合行政');
}

export function formatFileSize(bytes?: number | null): string {
  const size = Number(bytes ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return '0 B';
  }
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}
