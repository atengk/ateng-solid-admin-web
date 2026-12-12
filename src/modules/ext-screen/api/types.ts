import type { PageQuery } from '@atengk/core';
import type { GridLayoutItem } from '@atengk/grid-layout-vue/readonly';

/**
 * 实时数据大屏管理端与公开投屏端强类型契约定义（1:1 对齐后端 ext-screen 控制器与 ScreenSchema v1）。
 *
 * @author Ateng
 * @since 2026-12-12
 */

/** 大屏生命周期状态。 */
export type ScreenStatus = 'DRAFT' | 'PUBLISHED' | 'OFFLINE';

/** 大屏标准卡片视觉形态（小写枚举）。 */
export type ScreenCardType = 'kpi' | 'line' | 'bar' | 'pie' | 'gauge' | 'rank';

/** 指标数据规范形态（对齐后端 MetricDataShape）。 */
export type MetricDataShape = 'KPI' | 'TIME_SERIES' | 'CATEGORY_PROPORTION' | 'GAUGE' | 'RANK';

/** 指标白名单参数类型。 */
export type MetricParamType = 'STRING' | 'INTEGER' | 'DECIMAL' | 'BOOLEAN' | 'ENUM';

/** 大屏自适应缩放模式。 */
export type ScreenScaleMode = 'fit' | 'width' | 'fill';

/** 大屏画布主题编码。 */
export type ScreenThemeCode = 'ateng-screen-dark' | 'ateng-dark' | 'ateng-light';

/** 大屏运行态视角模式。 */
export type ScreenRuntimeMode = 'published' | 'draft';

/** KPI 数字指标载荷。 */
export interface KpiMetricData {
  value: number | string;
  unit?: string | null;
  trend?: string | null;
  delta?: number | string | null;
  target?: number | string | null;
  subtitle?: string | null;
}

/** 时序折线/柱状图单个序列。 */
export interface TimeSeriesItem {
  name: string;
  values: Array<number | string>;
}

/** 时序指标载荷。 */
export interface TimeSeriesMetricData {
  categories: string[];
  series: TimeSeriesItem[];
  unit?: string | null;
}

/** 分类占比单个条目。 */
export interface CategoryProportionItem {
  name: string;
  value: number | string;
}

/** 分类占比指标载荷。 */
export interface CategoryProportionMetricData {
  items: CategoryProportionItem[];
  unit?: string | null;
}

/** 仪表盘进度指标载荷。 */
export interface GaugeMetricData {
  value: number | string;
  min?: number | string | null;
  max?: number | string | null;
  unit?: string | null;
}

/** 排行榜单个条目。 */
export interface RankMetricItem {
  label: string;
  value: number | string;
  unit?: string | null;
  extra?: string | null;
}

/** 排行榜指标载荷。 */
export interface RankMetricData {
  items: RankMetricItem[];
  unit?: string | null;
}

/** 指标白名单参数定义。 */
export interface MetricParamDefinition {
  name: string;
  label: string;
  type: MetricParamType;
  required: boolean;
  defaultValue?: string | number | boolean | null;
  enumValues?: string[];
  description?: string | null;
}

/** 服务端白名单指标定义。 */
export interface ScreenMetricDefinition {
  metricCode: string;
  name: string;
  group: string;
  description?: string | null;
  dataShape: MetricDataShape;
  supportedCardTypes: string[];
  minIntervalSeconds: number;
  params: MetricParamDefinition[];
}

/** 分组指标目录响应视图。 */
export interface ScreenMetricGroupVO {
  group: string;
  metrics: ScreenMetricDefinition[];
}

/** 卡片白名单视觉配置（严格禁止透传裸 option 或脚本字符串）。 */
export interface ScreenWidgetVisualConfig {
  unit?: string | null;
  decimals?: number | null;
  accentColor?: string | null;
  colors?: string[] | null;
  smooth?: boolean | null;
  areaStyle?: boolean | null;
  showLegend?: boolean | null;
  maxPoints?: number | null;
  thresholdWarn?: number | null;
  thresholdDanger?: number | null;
  showTrend?: boolean | null;
  showSubtitle?: boolean | null;
  topN?: number | null;
}

/** 大屏卡片业务与指标绑定载荷。 */
export interface ScreenWidgetData {
  title: string;
  cardType: ScreenCardType;
  metricCode: string;
  params: Record<string, string | number | boolean>;
  refreshIntervalSec: number;
  visualConfig: ScreenWidgetVisualConfig;
}

/** 大屏网格卡片配置节点（兼容 GridLayoutItem<ScreenWidgetData>）。 */
export interface ScreenWidgetConfig extends GridLayoutItem<ScreenWidgetData> {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  locked?: boolean;
  data: ScreenWidgetData;
}

/** 大屏画布几何与主题配置。 */
export interface ScreenCanvasConfig {
  width: number;
  height: number;
  columns: 24;
  rowHeight: number;
  gap: number;
  scaleMode: ScreenScaleMode;
  theme: ScreenThemeCode;
  backgroundColor: string;
  showHeader: boolean;
  subtitle?: string | null;
}

/** ScreenSchema v1 画布顶层结构。 */
export interface ScreenSchema {
  version: 1;
  canvas: ScreenCanvasConfig;
  widgets: ScreenWidgetConfig[];
}

/** 大屏分页筛选参数。 */
export interface ScreenPageQuery extends PageQuery {
  screenName?: string;
  screenCode?: string;
  status?: ScreenStatus;
}

/** 大屏列表分页条目视图。 */
export interface ScreenPageItemVO {
  id: string;
  screenName: string;
  screenCode: string;
  description?: string | null;
  status: ScreenStatus;
  canvasWidth: number;
  canvasHeight: number;
  themeCode: ScreenThemeCode;
  draftVersion: number;
  publishedVersion: number;
  version: number;
  hasUnpublishedChanges: boolean;
  activeShareCount: number;
  onlineViewerCount: number;
  publishedTime?: string | null;
  createTime: string;
  updateTime: string;
}

/** 大屏详情视图（含物理隔离的草稿与已发布双画布）。 */
export interface ScreenDetailVO extends ScreenPageItemVO {
  draftSchema: ScreenSchema | null;
  publishedSchema: ScreenSchema | null;
}

/** 新建大屏请求体。 */
export interface ScreenCreateRequest {
  screenName: string;
  screenCode: string;
  description?: string;
  canvasWidth?: number;
  canvasHeight?: number;
  themeCode?: ScreenThemeCode;
  applyDefaultTemplate?: boolean;
  draftSchema?: ScreenSchema;
}

/** 编辑大屏元信息请求体。 */
export interface ScreenUpdateRequest {
  screenName: string;
  description?: string;
  canvasWidth?: number;
  canvasHeight?: number;
  themeCode?: ScreenThemeCode;
  version?: number;
}

/** 保存设计器草稿请求体。 */
export interface ScreenDraftSaveRequest {
  draftSchema: ScreenSchema;
  version?: number;
}

/** 发布/下线/放弃草稿版本动作请求体。 */
export interface ScreenVersionActionRequest {
  version?: number;
}

/** 导入脱敏大屏 JSON 请求体。 */
export interface ScreenImportRequest {
  format?: string;
  screenName?: string;
  screenCode?: string;
  description?: string;
  mode: 'CREATE' | 'OVERWRITE_DRAFT';
  targetScreenId?: string;
  version?: number;
  schema: ScreenSchema;
}

/** 脱敏可移植大屏 JSON 导出视图。 */
export interface ScreenExportVO {
  format: string;
  schemaVersion: number;
  screenName: string;
  screenCode: string;
  description?: string | null;
  exportedAt: string;
  schema: ScreenSchema;
}

/** 设计器按需指标预览单项入参。 */
export interface ScreenMetricPreviewItem {
  widgetKey?: string;
  metricCode: string;
  params?: Record<string, string | number | boolean>;
}

/** 设计器按需指标预览请求体。 */
export interface ScreenMetricPreviewRequest {
  widgetKey?: string;
  metricCode?: string;
  params?: Record<string, string | number | boolean>;
  items?: ScreenMetricPreviewItem[];
}

/** 单张大屏卡片指标采样结果项。 */
export interface ScreenWidgetMetricResultVO {
  widgetKey: string;
  metricCode: string;
  dataShape?: MetricDataShape | null;
  data?: unknown;
  sampledAt?: string | null;
  errorMsg?: string | null;
}

/** 管理端运行态元信息与画布响应视图。 */
export interface ScreenRuntimeVO {
  screenId: string;
  screenName: string;
  status: ScreenStatus;
  mode: ScreenRuntimeMode;
  version: number;
  groupId: string;
  schema: ScreenSchema;
  realtimeEnabled: boolean;
  wsPath: string;
}

/** 整屏指标快照响应视图。 */
export interface ScreenSnapshotVO {
  screenId: string;
  mode: ScreenRuntimeMode;
  version: number;
  sampledAt: string;
  items: ScreenWidgetMetricResultVO[];
}

/** 管理端签发 WS 短票据请求体。 */
export interface ScreenWsTicketRequest {
  screenId?: string;
  mode?: ScreenRuntimeMode;
}

/** 一次性 WS 握手短票据响应视图。 */
export interface ScreenWsTicketVO {
  ticket: string;
  wsPath: string;
  endpointId: string;
  expiresInSeconds: number;
}

/** 大屏投屏分享脱敏列表项视图。 */
export interface ScreenShareVO {
  id: string;
  screenId: string;
  shareName: string;
  tokenPrefix: string;
  passcodeRequired: boolean;
  expireTime?: string | null;
  revoked: boolean;
  lastAccessTime?: string | null;
  onlineCount: number;
  createTime: string;
}

/** 新建投屏分享请求体。 */
export interface ScreenShareCreateRequest {
  shareName: string;
  passcode?: string;
  expireTime?: string | null;
}

/** 新建投屏分享一次性明文响应视图。 */
export interface ScreenShareCreatedVO extends ScreenShareVO {
  shareToken: string;
  sharePath: string;
}

/** 公开免登录投屏前置元数据视图（未解锁前不含画布与指标）。 */
export interface PublicScreenMetaVO {
  shareName: string;
  screenName: string;
  passcodeRequired: boolean;
  canvasWidth: number;
  canvasHeight: number;
  themeCode: ScreenThemeCode;
}

/** 公开免登录投屏解锁请求体。 */
export interface PublicScreenUnlockRequest {
  passcode?: string;
}

/** 公开免登录投屏解锁响应视图。 */
export interface PublicScreenUnlockVO {
  screenId: string;
  screenName: string;
  publishedVersion: number;
  groupId: string;
  schema: ScreenSchema;
  shareAccessToken: string;
  accessExpiresInSeconds: number;
  realtimeEnabled: boolean;
  wsTicket?: string | null;
  wsPath: string;
}

/** WS 下行指标帧载荷（event: screen:metrics）。 */
export interface ScreenMetricsFramePayload {
  screenId: string;
  mode: ScreenRuntimeMode;
  items: ScreenWidgetMetricResultVO[];
}

/** WS 下行大屏发布刷新帧载荷（event: screen:published）。 */
export interface ScreenPublishedFramePayload {
  screenId: string;
  status: string;
  publishedVersion?: number;
  publishedAt?: string;
}

/** WS 下行大屏下线帧载荷（event: screen:offline）。 */
export interface ScreenOfflineFramePayload {
  screenId: string;
  status: string;
  offlineAt?: string;
}
