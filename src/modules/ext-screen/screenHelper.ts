import { BusinessException } from '@atengk/core';
import type { EChartsOption } from '@atengk/echarts-vue';
import { findFirstAvailableSlot, type GridLayoutItem } from '@atengk/grid-layout-vue/readonly';
import { ElMessage } from 'element-plus';
import type {
  CategoryProportionMetricData,
  GaugeMetricData,
  KpiMetricData,
  MetricParamDefinition,
  RankMetricData,
  ScreenCanvasConfig,
  ScreenCardType,
  ScreenMetricDefinition,
  ScreenScaleMode,
  ScreenSchema,
  ScreenStatus,
  ScreenThemeCode,
  ScreenWidgetConfig,
  ScreenWidgetData,
  ScreenWidgetMetricResultVO,
  ScreenWidgetVisualConfig,
  TimeSeriesMetricData,
} from './api/types';

/**
 * 实时数据大屏权限编码、错误码映射、白名单 Schema 清洗、ECharts 选项装配与辅助纯函数。
 *
 * @author Ateng
 * @since 2026-12-12
 */

/** 大屏菜单与按钮权限编码（对齐服务端 sys_menu 56000 ~ 56007）。 */
export const SCREEN_PERMS = {
  LIST: 'ext:screen:list',
  CREATE: 'ext:screen:create',
  UPDATE: 'ext:screen:update',
  DESIGN: 'ext:screen:design',
  PUBLISH: 'ext:screen:publish',
  DELETE: 'ext:screen:delete',
  SHARE: 'ext:screen:share',
} as const;

/** 大屏后端业务错误码分段（117001 ~ 117020）。 */
export const SCREEN_ERROR_CODES = {
  EXTENSION_DISABLED: 117001,
  SCREEN_NOT_FOUND: 117002,
  NOT_PUBLISHED: 117003,
  OFFLINE: 117004,
  CODE_EXISTS: 117005,
  SCHEMA_INVALID: 117006,
  METRIC_NOT_ALLOWED: 117007,
  METRIC_QUERY_FAILED: 117008,
  SHARE_LIMIT_EXCEEDED: 117009,
  SHARE_NOT_FOUND: 117010,
  SHARE_REVOKED: 117011,
  SHARE_EXPIRED: 117012,
  PASSCODE_INVALID: 117013,
  PASSCODE_LOCKED: 117014,
  ACCESS_TOKEN_INVALID: 117015,
  TENANT_UNAVAILABLE: 117016,
  REALTIME_DISABLED: 117017,
  DRAFT_DISCARD_FORBIDDEN: 117018,
  IMPORT_INVALID: 117019,
  VERSION_CONFLICT: 117020,
} as const;

/** WebSocket 服务端主动踢断关闭码（分享撤销 / 大屏下线 / 删除）。 */
export const WS_CLOSE_KICKED_OUT = 4002;
export const DEFAULT_PASSCODE_LOCK_SECONDS = 900;
export const FIXED_GRID_COLUMNS = 24;

export interface TagVisualMeta {
  label: string;
  tagType: 'success' | 'warning' | 'danger' | 'info' | 'primary';
  effect: 'light' | 'plain' | 'dark';
}

export const SCREEN_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: ScreenStatus }> = [
  { label: '草稿', value: 'DRAFT' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '已下线', value: 'OFFLINE' },
];

export const SCREEN_THEME_OPTIONS: ReadonlyArray<{ label: string; value: ScreenThemeCode }> = [
  { label: '深空看板暗色 (ateng-screen-dark)', value: 'ateng-screen-dark' },
  { label: '标准暗色 (ateng-dark)', value: 'ateng-dark' },
  { label: '标准浅色 (ateng-light)', value: 'ateng-light' },
];

export const SCREEN_SCALE_MODE_OPTIONS: ReadonlyArray<{ label: string; value: ScreenScaleMode }> = [
  { label: '等比居中留边 (fit)', value: 'fit' },
  { label: '按宽度铺满可滚动 (width)', value: 'width' },
  { label: '双向拉伸铺满 (fill)', value: 'fill' },
];

export const SCREEN_CARD_TYPE_LABELS: Record<ScreenCardType, string> = {
  kpi: 'KPI 指标卡',
  line: '折线趋势图',
  bar: '柱状对比图',
  pie: '分类环形图',
  gauge: '仪表盘',
  rank: '排行榜',
};

const UNAVAILABLE_CODES = new Set<number>([
  SCREEN_ERROR_CODES.EXTENSION_DISABLED,
  SCREEN_ERROR_CODES.SCREEN_NOT_FOUND,
  SCREEN_ERROR_CODES.NOT_PUBLISHED,
  SCREEN_ERROR_CODES.OFFLINE,
  SCREEN_ERROR_CODES.SHARE_NOT_FOUND,
  SCREEN_ERROR_CODES.SHARE_REVOKED,
  SCREEN_ERROR_CODES.SHARE_EXPIRED,
  SCREEN_ERROR_CODES.ACCESS_TOKEN_INVALID,
  SCREEN_ERROR_CODES.TENANT_UNAVAILABLE,
]);

const UNAVAILABLE_MESSAGES: Record<number, string> = {
  [SCREEN_ERROR_CODES.EXTENSION_DISABLED]: '实时大屏功能尚未启用',
  [SCREEN_ERROR_CODES.SCREEN_NOT_FOUND]: '目标大屏不存在或已被删除',
  [SCREEN_ERROR_CODES.NOT_PUBLISHED]: '该大屏尚未发布，暂不可公开或只读预览',
  [SCREEN_ERROR_CODES.OFFLINE]: '当前大屏已下线停播，请联系管理员重新发布',
  [SCREEN_ERROR_CODES.SHARE_NOT_FOUND]: '投屏分享链接不存在或已被删除',
  [SCREEN_ERROR_CODES.SHARE_REVOKED]: '当前投屏链接已被管理员手动撤销',
  [SCREEN_ERROR_CODES.SHARE_EXPIRED]: '当前投屏链接已超过有效期',
  [SCREEN_ERROR_CODES.ACCESS_TOKEN_INVALID]: '投屏访问凭证已失效，请重新解锁',
  [SCREEN_ERROR_CODES.TENANT_UNAVAILABLE]: '所属租户当前已停用或不可访问',
};

const DEFAULT_PALETTE = ['#38bdf8', '#22c55e', '#a855f7', '#f59e0b', '#f43f5e', '#2dd4bf'];

/**
 * 解析大屏生命周期状态展示元信息。
 */
export function resolveScreenStatusMeta(status?: ScreenStatus | string | null): TagVisualMeta {
  if (status === 'PUBLISHED') {
    return { label: '已发布', tagType: 'success', effect: 'light' };
  }
  if (status === 'OFFLINE') {
    return { label: '已下线', tagType: 'warning', effect: 'plain' };
  }
  return { label: '草稿', tagType: 'info', effect: 'light' };
}

/**
 * 从未知异常中提取数字业务错误码（兼容 BusinessException、Axios/Fetch 包装对象）。
 */
export function extractErrorCode(error: unknown): number | undefined {
  if (error instanceof BusinessException) {
    return error.code;
  }
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; status?: unknown; response?: { status?: unknown } };
    if (typeof record.code === 'number' && Number.isFinite(record.code)) {
      return record.code;
    }
    if (typeof record.status === 'number' && Number.isFinite(record.status)) {
      return record.status;
    }
    if (typeof record.response?.status === 'number') {
      return record.response.status;
    }
  }
  return undefined;
}

/**
 * 判断错误码是否属于大屏停播、撤销、过期或不可访问终态。
 */
export function isScreenUnavailableCode(code?: number): boolean {
  return typeof code === 'number' && UNAVAILABLE_CODES.has(code);
}

/**
 * 根据停播/失效错误码解析面向观众的清晰提示文案。
 */
export function resolveScreenUnavailableMessage(code?: number, fallback?: string): string {
  if (typeof code === 'number' && UNAVAILABLE_MESSAGES[code]) {
    return UNAVAILABLE_MESSAGES[code];
  }
  return fallback?.trim() || '当前大屏暂不可访问';
}

/**
 * 从防爆破锁定异常中提取倒计时秒数（默认回落 900 秒）。
 */
export function extractLockoutSeconds(
  error: unknown,
  defaultSeconds = DEFAULT_PASSCODE_LOCK_SECONDS,
): number {
  const message =
    error instanceof BusinessException
      ? error.msg
      : error instanceof Error
        ? error.message
        : String(error ?? '');
  const secMatch = message.match(/(\d+)\s*秒/);
  if (secMatch?.[1]) {
    const parsed = Number(secMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const minMatch = message.match(/(\d+)\s*分钟/);
  if (minMatch?.[1]) {
    const parsed = Number(minMatch[1]) * 60;
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return defaultSeconds;
}

/**
 * 归一化后端/表单卡片形态标识为小写合法枚举。
 */
export function normalizeCardType(raw?: string | null): ScreenCardType {
  const lower = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (
    lower === 'kpi' ||
    lower === 'line' ||
    lower === 'bar' ||
    lower === 'pie' ||
    lower === 'gauge' ||
    lower === 'rank'
  ) {
    return lower;
  }
  return 'kpi';
}

/**
 * 构造合法的空白 24 列 ScreenSchema v1。
 */
export function createEmptyScreenSchema(
  width = 1920,
  height = 1080,
  theme: ScreenThemeCode = 'ateng-screen-dark',
): ScreenSchema {
  return {
    version: 1,
    canvas: {
      width,
      height,
      columns: FIXED_GRID_COLUMNS,
      rowHeight: 40,
      gap: 12,
      scaleMode: 'fit',
      theme,
      backgroundColor: theme === 'ateng-light' ? '#f8fafc' : '#070b14',
      showHeader: true,
      subtitle: null,
    },
    widgets: [],
  };
}

/**
 * 归一化后端或导入 JSON 的画布结构，补全缺失默认值并克隆隔离引用。
 */
export function normalizeScreenSchema(raw?: Partial<ScreenSchema> | null): ScreenSchema {
  const base = createEmptyScreenSchema();
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const canvasRaw = (raw.canvas ?? {}) as Partial<ScreenCanvasConfig>;
  const theme: ScreenThemeCode =
    canvasRaw.theme === 'ateng-dark' || canvasRaw.theme === 'ateng-light'
      ? canvasRaw.theme
      : 'ateng-screen-dark';
  const scaleMode: ScreenScaleMode =
    canvasRaw.scaleMode === 'width' || canvasRaw.scaleMode === 'fill' ? canvasRaw.scaleMode : 'fit';
  const defaultBg = theme === 'ateng-light' ? '#f8fafc' : '#070b14';
  const rawBg = canvasRaw.backgroundColor?.trim() ?? '';
  const resolvedBg =
    !rawBg || (theme === 'ateng-light' && rawBg.toLowerCase() === '#070b14') ? defaultBg : rawBg;

  const canvas: ScreenCanvasConfig = {
    width: clampInt(canvasRaw.width, 640, 7680, base.canvas.width),
    height: clampInt(canvasRaw.height, 480, 4320, base.canvas.height),
    columns: FIXED_GRID_COLUMNS,
    rowHeight: clampInt(canvasRaw.rowHeight, 20, 200, base.canvas.rowHeight),
    gap: clampInt(canvasRaw.gap, 0, 48, base.canvas.gap),
    scaleMode,
    theme,
    backgroundColor: resolvedBg,
    showHeader: canvasRaw.showHeader !== false,
    subtitle: canvasRaw.subtitle ?? null,
  };

  const widgetsRaw = Array.isArray(raw.widgets) ? raw.widgets : [];
  const widgets: ScreenWidgetConfig[] = widgetsRaw
    .filter(item => item && typeof item === 'object' && item.id)
    .map(item => normalizeWidgetConfig(item));

  return {
    version: 1,
    canvas,
    widgets,
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.round(num)));
}

function normalizeWidgetConfig(raw: Partial<ScreenWidgetConfig>): ScreenWidgetConfig {
  const dataRaw = (raw.data ?? {}) as Partial<ScreenWidgetData>;
  const visualRaw = (dataRaw.visualConfig ?? {}) as ScreenWidgetVisualConfig;
  const w = clampInt(raw.w, 1, FIXED_GRID_COLUMNS, 6);
  const x = clampInt(raw.x, 0, Math.max(0, FIXED_GRID_COLUMNS - w), 0);

  return {
    id: String(raw.id),
    x,
    y: clampInt(raw.y, 0, 2000, 0),
    w,
    h: clampInt(raw.h, 1, 60, 4),
    minW: raw.minW !== undefined ? clampInt(raw.minW, 1, FIXED_GRID_COLUMNS, 2) : 2,
    minH: raw.minH !== undefined ? clampInt(raw.minH, 1, 60, 2) : 2,
    locked: Boolean(raw.locked),
    data: {
      title: String(dataRaw.title ?? '未命名指标卡片').trim() || '未命名指标卡片',
      cardType: normalizeCardType(dataRaw.cardType),
      metricCode: String(dataRaw.metricCode ?? '').trim(),
      params: normalizeParamsMap(dataRaw.params),
      refreshIntervalSec: clampInt(dataRaw.refreshIntervalSec, 1, 3600, 5),
      visualConfig: cleanVisualConfig(visualRaw),
    },
  };
}

function normalizeParamsMap(
  raw?: Record<string, unknown> | null,
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const next: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      next[key] = value;
    }
  }
  return next;
}

function cleanVisualConfig(visual?: ScreenWidgetVisualConfig | null): ScreenWidgetVisualConfig {
  if (!visual || typeof visual !== 'object') {
    return {};
  }
  const cleaned: ScreenWidgetVisualConfig = {};
  if (visual.unit && visual.unit.trim()) cleaned.unit = visual.unit.trim();
  if (typeof visual.decimals === 'number' && Number.isFinite(visual.decimals)) {
    cleaned.decimals = clampInt(visual.decimals, 0, 6, 0);
  }
  if (visual.accentColor && visual.accentColor.trim()) cleaned.accentColor = visual.accentColor.trim();
  if (Array.isArray(visual.colors) && visual.colors.length > 0) {
    cleaned.colors = visual.colors.map(item => item.trim()).filter(Boolean).slice(0, 16);
  }
  if (typeof visual.smooth === 'boolean') cleaned.smooth = visual.smooth;
  if (typeof visual.areaStyle === 'boolean') cleaned.areaStyle = visual.areaStyle;
  if (typeof visual.showLegend === 'boolean') cleaned.showLegend = visual.showLegend;
  if (typeof visual.maxPoints === 'number' && Number.isFinite(visual.maxPoints)) {
    cleaned.maxPoints = clampInt(visual.maxPoints, 1, 500, 24);
  }
  if (typeof visual.thresholdWarn === 'number' && Number.isFinite(visual.thresholdWarn)) {
    cleaned.thresholdWarn = visual.thresholdWarn;
  }
  if (typeof visual.thresholdDanger === 'number' && Number.isFinite(visual.thresholdDanger)) {
    cleaned.thresholdDanger = visual.thresholdDanger;
  }
  if (typeof visual.showTrend === 'boolean') cleaned.showTrend = visual.showTrend;
  if (typeof visual.showSubtitle === 'boolean') cleaned.showSubtitle = visual.showSubtitle;
  if (typeof visual.topN === 'number' && Number.isFinite(visual.topN)) {
    cleaned.topN = clampInt(visual.topN, 1, 50, 5);
  }
  return cleaned;
}

/**
 * 严格按后端 ScreenSchemaValidator 白名单逐字段提取载荷，剔除 autoPosition/static 等运行时附加字段。
 */
export function sanitizeSchemaForSubmit(schema: ScreenSchema): ScreenSchema {
  const normalized = normalizeScreenSchema(schema);
  return {
    version: 1,
    canvas: {
      width: normalized.canvas.width,
      height: normalized.canvas.height,
      columns: FIXED_GRID_COLUMNS,
      rowHeight: normalized.canvas.rowHeight,
      gap: normalized.canvas.gap,
      scaleMode: normalized.canvas.scaleMode,
      theme: normalized.canvas.theme,
      backgroundColor: normalized.canvas.backgroundColor,
      showHeader: normalized.canvas.showHeader,
      subtitle: normalized.canvas.subtitle?.trim() || null,
    },
    widgets: normalized.widgets.map(item => ({
      id: item.id,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      minW: item.minW,
      minH: item.minH,
      locked: Boolean(item.locked),
      data: {
        title: item.data.title,
        cardType: normalizeCardType(item.data.cardType),
        metricCode: item.data.metricCode,
        params: normalizeParamsMap(item.data.params),
        refreshIntervalSec: Math.max(1, item.data.refreshIntervalSec),
        visualConfig: cleanVisualConfig(item.data.visualConfig),
      },
    })),
  };
}

/**
 * 解析指标定义支持的合法小写卡片形态列表。
 */
export function resolveSupportedCardTypes(def: ScreenMetricDefinition): ScreenCardType[] {
  const mapped = (def.supportedCardTypes ?? []).map(item => normalizeCardType(item));
  const unique = Array.from(new Set(mapped));
  return unique.length > 0 ? unique : ['kpi'];
}

/**
 * 根据白名单参数定义构建默认参数对象。
 */
export function buildDefaultMetricParams(
  params?: readonly MetricParamDefinition[],
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const param of params ?? []) {
    if (param.defaultValue !== undefined && param.defaultValue !== null) {
      if (
        typeof param.defaultValue === 'string' ||
        typeof param.defaultValue === 'number' ||
        typeof param.defaultValue === 'boolean'
      ) {
        result[param.name] = param.defaultValue;
      }
    } else if (param.type === 'ENUM' && param.enumValues && param.enumValues.length > 0) {
      result[param.name] = param.enumValues[0]!;
    } else if (param.type === 'BOOLEAN') {
      result[param.name] = false;
    }
  }
  return result;
}

/**
 * 按指标定义与当前画布占位情况生成新卡片并自动寻空安置（零 gridstack 依赖）。
 */
export function buildDefaultWidgetFromMetric(
  def: ScreenMetricDefinition,
  existingWidgets: readonly ScreenWidgetConfig[],
  preferredCardType?: ScreenCardType,
): ScreenWidgetConfig {
  const supported = resolveSupportedCardTypes(def);
  const cardType =
    preferredCardType && supported.includes(preferredCardType) ? preferredCardType : supported[0]!;
  const w = cardType === 'kpi' ? 6 : cardType === 'line' || cardType === 'bar' ? 12 : 8;
  const h = cardType === 'kpi' ? 4 : 8;
  const occupiedSlots: GridLayoutItem[] = existingWidgets.map(widget => ({
    id: widget.id,
    x: widget.x,
    y: widget.y,
    w: widget.w,
    h: widget.h,
  }));
  const slot = findFirstAvailableSlot(occupiedSlots, w, h, FIXED_GRID_COLUMNS);
  const uniqueId = `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    id: uniqueId,
    x: slot.x,
    y: slot.y,
    w,
    h,
    minW: 4,
    minH: 4,
    locked: false,
    data: {
      title: def.name,
      cardType,
      metricCode: def.metricCode,
      params: buildDefaultMetricParams(def.params),
      refreshIntervalSec: Math.max(2, def.minIntervalSeconds || 1),
      visualConfig: {
        showLegend: cardType === 'line' || cardType === 'bar' || cardType === 'pie',
        smooth: cardType === 'line',
        areaStyle: cardType === 'line',
        showTrend: cardType === 'kpi',
        showSubtitle: cardType === 'kpi',
        maxPoints: 12,
        topN: 5,
      },
    },
  };
}

/**
 * 依据画布卡片刷新周期计算降级轮询间隔（夹紧在 2s ~ 15s）。
 */
export function computeScreenPollIntervalMs(schema?: ScreenSchema | null): number {
  const widgets = schema?.widgets ?? [];
  if (widgets.length === 0) {
    return 5000;
  }
  let minSec = 15;
  for (const widget of widgets) {
    const sec = widget.data?.refreshIntervalSec;
    if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) {
      minSec = Math.min(minSec, sec);
    }
  }
  return Math.max(2000, Math.min(15000, minSec * 1000));
}

/**
 * 拼装带一次性 rtkt_ 短票据的 WebSocket 绝对地址（严禁附带 satoken-admin 或 tenantId）。
 */
export function resolveWebSocketUrl(wsPath: string, ticket: string): string {
  const cleanPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const encodedTicket = encodeURIComponent(ticket);
  if (typeof window === 'undefined' || !window.location?.host) {
    return `ws://127.0.0.1${cleanPath}?ticket=${encodedTicket}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${cleanPath}?ticket=${encodedTicket}`;
}

/**
 * 将后端返回的相对投屏路径拼接为完整浏览器绝对 URL。
 */
export function buildAbsoluteShareUrl(sharePath: string): string {
  const cleanPath = sharePath.startsWith('/') ? sharePath : `/${sharePath}`;
  if (typeof window === 'undefined' || !window.location?.origin) {
    return cleanPath;
  }
  return `${window.location.origin}${cleanPath}`;
}

/**
 * 触发浏览器下载脱敏 JSON 文件。
 */
export function downloadJsonFile(filename: string, data: unknown): void {
  const content = JSON.stringify(data, null, 2);
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.click();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ParsedImportedScreen {
  format?: string;
  screenName?: string;
  screenCode?: string;
  description?: string;
  schema: ScreenSchema;
}

/**
 * 解析导入的大屏脱敏 JSON 文本，校验基本版本与结构完整性。
 */
export function parseImportedScreenJson(rawText: string): ParsedImportedScreen {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('请先粘贴或选择大屏 JSON 内容');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('JSON 语法解析失败，请检查文件完整性');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('导入文件顶层必须为 JSON 对象');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== undefined && obj.format !== 'ateng-solid-screen') {
    throw new Error(`不支持的导入格式标识: ${String(obj.format)}`);
  }
  const rawSchema = (obj.schema ?? (obj.version === 1 ? obj : null)) as Partial<ScreenSchema> | null;
  if (!rawSchema || typeof rawSchema !== 'object' || rawSchema.version !== 1) {
    throw new Error('缺少合法的 ScreenSchema v1 画布结构');
  }
  return {
    format: typeof obj.format === 'string' ? obj.format : undefined,
    screenName: typeof obj.screenName === 'string' ? obj.screenName : undefined,
    screenCode: typeof obj.screenCode === 'string' ? obj.screenCode : undefined,
    description: typeof obj.description === 'string' ? obj.description : undefined,
    schema: normalizeScreenSchema(rawSchema),
  };
}

/**
 * 安全写入剪贴板并弹出一致反馈提示。
 */
export async function copyPlainText(text: string, successMessage: string): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(trimmed);
      ElMessage.success(successMessage);
      return true;
    }
    ElMessage.warning('当前环境不支持自动复制，请手动选择复制');
    return false;
  } catch {
    ElMessage.warning('剪贴板写入被拒绝，请手动选择复制');
    return false;
  }
}

/**
 * 格式化数字指标展示（支持千分位与小数位）。
 */
export function formatMetricNumber(value: unknown, decimals?: number | null): string {
  if (value === null || value === undefined || value === '') {
    return '--';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return String(value);
  }
  const digits = typeof decimals === 'number' && Number.isFinite(decimals) ? clampInt(decimals, 0, 6, 0) : undefined;
  return num.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits ?? 2,
  });
}

/**
 * 将后端 ISO/时间字符串统一格式化为本地 `HH:mm:ss` 短时间展示。
 */
export function formatScreenTimestamp(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const ss = String(dt.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return trimmed.length >= 19 ? trimmed.slice(11, 19) : trimmed;
}

/**
 * 从采样载荷中提取排行榜条目（原生兼容 RANK 与 CATEGORY_PROPORTION 并按降序截取 topN）。
 */
export function extractRankRows(
  result?: ScreenWidgetMetricResultVO | null,
  visualConfig?: ScreenWidgetVisualConfig | null,
): Array<{ label: string; value: number; unit: string; extra?: string | null; ratio: number }> {
  const payload = result?.data;
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const topN = clampInt(visualConfig?.topN, 1, 50, 5);
  const rawRecord = payload as Record<string, unknown>;
  const defaultUnit = visualConfig?.unit?.trim() || (typeof rawRecord.unit === 'string' ? rawRecord.unit : '');
  let entries: Array<{ label: string; value: number; unit: string; extra?: string | null }> = [];

  if (result?.dataShape === 'RANK' || (Array.isArray(rawRecord.items) && rawRecord.items[0] && 'label' in (rawRecord.items[0] as object))) {
    const rankData = payload as RankMetricData;
    entries = (rankData.items ?? []).map(item => ({
      label: item.label,
      value: Number(item.value) || 0,
      unit: item.unit?.trim() || defaultUnit,
      extra: item.extra ?? null,
    }));
  } else if (Array.isArray(rawRecord.items)) {
    const propData = payload as CategoryProportionMetricData;
    entries = (propData.items ?? []).map(item => ({
      label: item.name,
      value: Number(item.value) || 0,
      unit: defaultUnit,
    }));
  }

  const sorted = entries.sort((a, b) => b.value - a.value).slice(0, topN);
  const maxVal = sorted.reduce((max, item) => Math.max(max, Math.abs(item.value)), 0);
  return sorted.map(item => ({
    ...item,
    ratio: maxVal > 0 ? Math.max(4, Math.min(100, Math.round((Math.abs(item.value) / maxVal) * 100))) : 0,
  }));
}

/**
 * 提取 KPI 指标结构（仅当形状匹配或存在 value 字段时返回）。
 */
export function extractKpiData(result?: ScreenWidgetMetricResultVO | null): KpiMetricData | null {
  const data = result?.data;
  if (!data || typeof data !== 'object' || !('value' in data)) {
    return null;
  }
  return data as KpiMetricData;
}

/**
 * 按白名单视觉配置与指标结果构造 ECharts Option（严格零裸 option 注入）。
 */
export function buildWidgetChartOption(
  cardType: ScreenCardType,
  visual: ScreenWidgetVisualConfig,
  result?: ScreenWidgetMetricResultVO | null,
  theme: ScreenThemeCode = 'ateng-screen-dark',
  streamingData?: TimeSeriesMetricData | null,
): EChartsOption {
  const palette = visual.colors?.length
    ? visual.colors
    : visual.accentColor
      ? [visual.accentColor, ...DEFAULT_PALETTE.filter(c => c !== visual.accentColor)]
      : DEFAULT_PALETTE;
  const isLight = theme === 'ateng-light';
  const textColor = isLight ? '#334155' : '#cbd5e1';
  const splitColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.14)';

  if (cardType === 'pie') {
    const prop = (result?.data ?? {}) as Partial<CategoryProportionMetricData>;
    const items = Array.isArray(prop.items) ? prop.items : [];
    const unit = visual.unit?.trim() || prop.unit || '';
    const pieLabelColor = isLight ? '#0f172a' : '#f1f5f9';
    return {
      animationDuration: 400,
      animationDurationUpdate: 320,
      animationEasingUpdate: 'cubicOut',
      color: palette,
      tooltip: {
        trigger: 'item',
        formatter: unit ? `{b}: {c}${unit} ({d}%)` : '{b}: {c} ({d}%)',
      },
      legend: visual.showLegend === false ? undefined : { bottom: 4, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['44%', '72%'],
          center: ['50%', visual.showLegend === false ? '52%' : '45%'],
          itemStyle: {
            borderColor: isLight ? '#ffffff' : '#0f172a',
            borderRadius: 5,
            borderWidth: 2,
          },
          label: { color: pieLabelColor, fontSize: 11, formatter: '{b}: {d}%' },
          data: items.map(item => ({ name: item.name, value: Number(item.value) || 0 })),
        },
      ],
    };
  }

  if (cardType === 'gauge') {
    const gauge = (result?.data ?? {}) as Partial<GaugeMetricData>;
    const val = Number(gauge.value ?? 0) || 0;
    const min = Number(gauge.min ?? 0) || 0;
    const max = Number(gauge.max ?? 100) || 100;
    const unit = visual.unit?.trim() || gauge.unit || '%';
    const warn = typeof visual.thresholdWarn === 'number' ? visual.thresholdWarn : 70;
    const danger = typeof visual.thresholdDanger === 'number' ? visual.thresholdDanger : 90;
    const activeColor =
      val >= danger ? '#f43f5e' : val >= warn ? '#f59e0b' : (visual.accentColor || '#38bdf8');
    return {
      animationDuration: 400,
      animationDurationUpdate: 320,
      animationEasingUpdate: 'cubicOut',
      series: [
        {
          type: 'gauge',
          min,
          max,
          progress: { show: true, width: 12, itemStyle: { color: activeColor } },
          axisLine: { lineStyle: { width: 12, color: [[1, splitColor]] } },
          axisTick: { show: false },
          splitLine: { length: 8, lineStyle: { width: 1.5, color: textColor } },
          axisLabel: { distance: 16, color: textColor, fontSize: 10 },
          pointer: { show: false },
          detail: {
            valueAnimation: true,
            fontSize: 22,
            fontWeight: 600,
            color: isLight ? '#0f172a' : '#f8fafc',
            offsetCenter: [0, '8%'],
            formatter: `{value}${unit}`,
          },
          data: [{ value: Number(val.toFixed(clampInt(visual.decimals, 0, 6, 1))) }],
        },
      ],
    };
  }

  if (cardType === 'bar' && result?.dataShape === 'CATEGORY_PROPORTION') {
    const prop = (result.data ?? {}) as Partial<CategoryProportionMetricData>;
    const items = Array.isArray(prop.items) ? prop.items : [];
    const unit = visual.unit?.trim() || prop.unit || '';
    return {
      animationDuration: 400,
      animationDurationUpdate: 320,
      animationEasingUpdate: 'cubicOut',
      color: palette,
      tooltip: { trigger: 'axis' },
      grid: { top: 18, right: 20, bottom: 26, left: 16, containLabel: true },
      xAxis: { type: 'category', data: items.map(i => i.name), axisLabel: { color: textColor, fontSize: 11 } },
      yAxis: { type: 'value', name: unit, nameTextStyle: { color: textColor }, axisLabel: { color: textColor, fontSize: 11 }, splitLine: { lineStyle: { color: splitColor } } },
      series: [{ type: 'bar', barMaxWidth: 28, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: items.map(i => Number(i.value) || 0) }],
    };
  }

  const ts = streamingData ?? ((result?.data ?? {}) as Partial<TimeSeriesMetricData>);
  const categories = Array.isArray(ts.categories) ? ts.categories : [];
  const seriesList = Array.isArray(ts.series) ? ts.series : [];
  const unit = visual.unit?.trim() || ts.unit || '';
  const isBar = cardType === 'bar';

  return {
    animationDuration: streamingData ? 320 : 400,
    animationDurationUpdate: 320,
    animationEasingUpdate: 'cubicOut',
    color: palette,
    tooltip: { trigger: 'axis' },
    legend:
      visual.showLegend === false || seriesList.length <= 1
        ? undefined
        : { top: 0, right: 8, textStyle: { color: textColor, fontSize: 11 } },
    grid: { top: seriesList.length > 1 && visual.showLegend !== false ? 30 : 18, right: 24, bottom: 22, left: 16, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: isBar,
      data: categories,
      axisLabel: { color: textColor, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: unit,
      nameTextStyle: { color: textColor, fontSize: 11 },
      axisLabel: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor } },
    },
    series: seriesList.map(item => ({
      name: item.name,
      type: isBar ? 'bar' : 'line',
      smooth: isBar ? undefined : visual.smooth !== false,
      showSymbol: false,
      barMaxWidth: isBar ? 22 : undefined,
      itemStyle: isBar ? { borderRadius: [4, 4, 0, 0] } : undefined,
      areaStyle: !isBar && visual.areaStyle ? { opacity: 0.18 } : undefined,
      // 实时推流时 X 轴时间刻度会整体平移，为柱状图绑定稳定槽位 id 让 ECharts 走高度平滑过渡而非从 0 重建
      data: isBar && streamingData
        ? (item.values ?? []).map((v, idx) => ({ id: `slot-${idx}`, value: Number(v) || 0 }))
        : (item.values ?? []).map(v => Number(v) || 0),
    })),
  };
}
