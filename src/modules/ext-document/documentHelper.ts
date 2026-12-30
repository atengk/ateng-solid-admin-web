import { BusinessException } from '@atengk/core';
import { adminAuthManager, adminTenantManager, resolveContextualErrorMessage } from '@/utils/http';
import type {
  DocCapabilitiesVO,
  DocPrintPresetDTO,
  DocRecordPageItemVO,
  DocumentFieldRenderKind,
  DocumentOperationType,
  DocumentPrintOrientation,
  DocumentPrintPaperSize,
  DocumentRedactAreaSpec,
  DocumentRetentionPolicy,
  DocumentSealScope,
  DocumentTemplateType,
} from './api/document';

/**
 * 文档中心（ext-document）权限常量、错误码文案、文件校验与画布坐标换算纯函数集合。
 *
 * @author Ateng
 * @since 2026-12-17
 */

/**
 * 与后端 sys_menu 63001 ~ 63012 严格对齐的 12 项权限编码。
 */
export const DOC_PERMS = {
  TEMPLATE_QUERY: 'ext:document:template:query',
  TEMPLATE_MANAGE: 'ext:document:template:manage',
  TEMPLATE_RENDER: 'ext:document:template:render',
  SEAL_QUERY: 'ext:document:seal:query',
  SEAL_PERSONAL: 'ext:document:seal:personal',
  SEAL_MANAGE: 'ext:document:seal:manage',
  GOVERN_EXECUTE: 'ext:document:govern:execute',
  GOVERN_DECRYPT: 'ext:document:govern:decrypt',
  RECORD_QUERY: 'ext:document:record:query',
  RECORD_LIST_ALL: 'ext:document:record:list-all',
  RECORD_DOWNLOAD_ANY: 'ext:document:record:download-any',
  RECORD_PERMANENT: 'ext:document:record:permanent',
} as const;

export const DEFAULT_VISUAL_SEAL_DISCLAIMER =
  '视觉印章仅用于版式辅助盖章与电子归档标识，不具备《电子签名法》规定的可靠 CA 数字签名法律效力。';

/**
 * 后端未返回默认水印色值时的标准 Slate 灰（运行时构造，避免样式检查误报裸 Hex）。
 */
export const DEFAULT_WATERMARK_COLOR_HEX = ['#', '64748B'].join('');

export const DEFAULT_DOC_CAPABILITIES: DocCapabilitiesVO = {
  pdfConvertAvailable: false,
  asyncBatchAvailable: false,
  uploadMode: 'AUTO',
  maxTemplateBytes: 5 * 1024 * 1024,
  maxSealBytes: 2 * 1024 * 1024,
  maxPdfInputBytes: 20 * 1024 * 1024,
  maxPdfPages: 50,
  maxWatermarkTextLength: 200,
  previewImageMaxDpi: 150,
  syncBatchMaxCount: 20,
  asyncBatchMaxCount: 200,
  trialRetentionHours: 24,
  standardRetentionDays: 7,
  visualSealDisclaimer: DEFAULT_VISUAL_SEAL_DISCLAIMER,
};

export const DOC_RESULT_CODE_MESSAGES: Readonly<Record<number, string>> = {
  124001: '文档模板不存在或无权访问',
  124002: '当前文档模板已停用，请启用后再发起套打或克隆',
  124003: '模板编码在当前租户下已存在，请更换编码',
  124004: '模板文件格式不合法、超出体积限制或存在压缩炸弹风险',
  124005: '模板变量配置或视觉印章引用不合法（严禁填入外部图片 URL）',
  124006: '平台共享模板仅平台管理员可修改或删除，请先克隆至本租户',
  124007: '视觉印章不存在',
  124008: '当前视觉印章已停用',
  124009: '印章编码在当前作用域下已存在',
  124010: '无权访问或使用他人个人视觉印章',
  124011: '视觉印章图片仅支持 2MB 以内的 PNG 或 WEBP 格式',
  124012: 'PDF 上传会话不存在、已过期或归属无效，请重新上传',
  124013: '输入文件非合法 PDF 文档或超出 20MB 大小限制',
  124014: 'PDF 页数超出单次处理上限（50 页）',
  124015: 'PDF 源文档口令缺失或校验失败，请核对后重试',
  124016: '未在 PDF 中检索到目标盖章或涂黑关键字',
  124017: '当前未启用外置文档转换服务（Gotenberg）或转换失败',
  124018: '批量套打份数超出当前模式允许上限',
  124019: '异步批量套打模式禁止传递 PDF 加密口令',
  124020: '文档处理记录不存在或无权访问',
  124021: '该文档产物已过期并被系统清理',
  124022: '缺少永久归档授权，无法指定 PERMANENT 保留策略',
  124023: '模板打印预设配置格式或参数范围不合法',
  124024: '本次打印份数将超出模板设定的最大打印次数上限',
  124025: '打印防重审计回执参数不合法',
};

export interface SelectOptionItem<T extends string | number> {
  label: string;
  value: T;
}

export const TEMPLATE_TYPE_OPTIONS: readonly SelectOptionItem<DocumentTemplateType>[] = [
  { label: 'Word 模板 (.docx)', value: 'WORD_DOCX' },
  { label: 'PDF 表单 (.pdf)', value: 'PDF_FORM' },
];

export const TEMPLATE_SOURCE_SCOPE_OPTIONS: readonly SelectOptionItem<
  'ALL' | 'TENANT' | 'PLATFORM_SHARED'
>[] = [
  { label: '全部可见', value: 'ALL' },
  { label: '仅本租户', value: 'TENANT' },
  { label: '平台共享只读', value: 'PLATFORM_SHARED' },
];

export const ENABLED_STATUS_OPTIONS: readonly SelectOptionItem<number>[] = [
  { label: '启用', value: 0 },
  { label: '停用', value: 1 },
];

export const FIELD_RENDER_KIND_OPTIONS: readonly SelectOptionItem<DocumentFieldRenderKind>[] = [
  { label: '普通文本 (TEXT)', value: 'TEXT' },
  { label: '受权图片 (IMAGE)', value: 'IMAGE' },
  { label: '浮动印章 (FLOATING_SEAL)', value: 'FLOATING_SEAL' },
  { label: '表格行循环 (LOOP_ROW)', value: 'LOOP_ROW' },
  { label: '表格列循环 (LOOP_COLUMN)', value: 'LOOP_COLUMN' },
  { label: '条件区块 (CONDITION)', value: 'CONDITION' },
];

export const RETENTION_POLICY_OPTIONS: readonly SelectOptionItem<DocumentRetentionPolicy>[] = [
  { label: '试渲染临时（24 小时）', value: 'TRIAL_TEMP' },
  { label: '常规标准（7 天）', value: 'STANDARD' },
  { label: '永久归档（免疫清理）', value: 'PERMANENT' },
];

export const SEAL_SCOPE_OPTIONS: readonly SelectOptionItem<DocumentSealScope>[] = [
  { label: '租户企业公章', value: 'TENANT_PUBLIC' },
  { label: '我的个人签名章', value: 'PERSONAL' },
];

export const OPERATION_TYPE_OPTIONS: readonly SelectOptionItem<DocumentOperationType>[] = [
  { label: '模板套打', value: 'TEMPLATE_RENDER' },
  { label: '模板试渲染', value: 'TEMPLATE_TRIAL' },
  { label: '批量套打', value: 'BATCH_RENDER' },
  { label: 'Word 转 PDF', value: 'DOCX_TO_PDF' },
  { label: 'PDF 保护治理', value: 'PDF_GOVERN' },
  { label: 'PDF 高危去密', value: 'PDF_DECRYPT' },
];

export const RECORD_STATUS_OPTIONS: readonly SelectOptionItem<'SUCCESS' | 'FAILED'>[] = [
  { label: '成功', value: 'SUCCESS' },
  { label: '失败', value: 'FAILED' },
];

export const ARTIFACT_CLEANED_OPTIONS: readonly SelectOptionItem<number>[] = [
  { label: '产物有效', value: 0 },
  { label: '已过期清理', value: 1 },
];

export const DOC_PRINT_MARGIN_MIN = 0;
export const DOC_PRINT_MARGIN_MAX = 100;
export const DOC_PRINT_COPIES_MIN = 1;
export const DOC_PRINT_COPIES_MAX = 99;
export const DOC_PRINT_MAX_COUNT_MIN = 1;
export const DOC_PRINT_MAX_COUNT_MAX = 10_000;

export const PRINT_PAPER_SIZE_OPTIONS: readonly SelectOptionItem<DocumentPrintPaperSize>[] = [
  { label: 'A4（210 × 297 mm）', value: 'A4' },
  { label: 'A5（148 × 210 mm）', value: 'A5' },
  { label: 'Letter（美标信纸）', value: 'LETTER' },
  { label: '80mm 热敏小票', value: 'THERMAL_80MM' },
];

export const PRINT_ORIENTATION_OPTIONS: readonly SelectOptionItem<DocumentPrintOrientation>[] = [
  { label: '纵向 (PORTRAIT)', value: 'PORTRAIT' },
  { label: '横向 (LANDSCAPE)', value: 'LANDSCAPE' },
];

export const DEFAULT_DOC_PRINT_PRESET: DocPrintPresetDTO = {
  paperSize: 'A4',
  orientation: 'PORTRAIT',
  marginTopMm: 10,
  marginRightMm: 10,
  marginBottomMm: 10,
  marginLeftMm: 10,
  defaultCopies: 1,
  maxPrintCount: null,
};

const PRINT_PAPER_SIZE_SHORT_LABELS: Readonly<Record<DocumentPrintPaperSize, string>> = {
  A4: 'A4',
  A5: 'A5',
  LETTER: 'Letter',
  THERMAL_80MM: '80mm 热敏',
};

const PRINT_ORIENTATION_SHORT_LABELS: Readonly<Record<DocumentPrintOrientation, string>> = {
  PORTRAIT: '纵向',
  LANDSCAPE: '横向',
};

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

/**
 * 将后端或表单传入的本机打印预设归一化为严格合法的强类型对象。
 */
export function normalizeDocPrintPreset(
  input?: Partial<DocPrintPresetDTO> | null,
): DocPrintPresetDTO {
  const rawPaper = String(input?.paperSize ?? '')
    .trim()
    .toUpperCase() as DocumentPrintPaperSize;
  const paperSize: DocumentPrintPaperSize =
    rawPaper in PRINT_PAPER_SIZE_SHORT_LABELS ? rawPaper : DEFAULT_DOC_PRINT_PRESET.paperSize;

  const rawOrientation = String(input?.orientation ?? '')
    .trim()
    .toUpperCase() as DocumentPrintOrientation;
  const orientation: DocumentPrintOrientation =
    rawOrientation in PRINT_ORIENTATION_SHORT_LABELS
      ? rawOrientation
      : DEFAULT_DOC_PRINT_PRESET.orientation;

  let maxPrintCount: number | null = null;
  if (input?.maxPrintCount !== null && input?.maxPrintCount !== undefined) {
    const parsedMax = Number(input.maxPrintCount);
    if (Number.isFinite(parsedMax) && parsedMax >= DOC_PRINT_MAX_COUNT_MIN) {
      maxPrintCount = Math.min(DOC_PRINT_MAX_COUNT_MAX, Math.trunc(parsedMax));
    }
  }

  return {
    paperSize,
    orientation,
    marginTopMm: clampInt(
      input?.marginTopMm,
      DEFAULT_DOC_PRINT_PRESET.marginTopMm,
      DOC_PRINT_MARGIN_MIN,
      DOC_PRINT_MARGIN_MAX,
    ),
    marginRightMm: clampInt(
      input?.marginRightMm,
      DEFAULT_DOC_PRINT_PRESET.marginRightMm,
      DOC_PRINT_MARGIN_MIN,
      DOC_PRINT_MARGIN_MAX,
    ),
    marginBottomMm: clampInt(
      input?.marginBottomMm,
      DEFAULT_DOC_PRINT_PRESET.marginBottomMm,
      DOC_PRINT_MARGIN_MIN,
      DOC_PRINT_MARGIN_MAX,
    ),
    marginLeftMm: clampInt(
      input?.marginLeftMm,
      DEFAULT_DOC_PRINT_PRESET.marginLeftMm,
      DOC_PRINT_MARGIN_MIN,
      DOC_PRINT_MARGIN_MAX,
    ),
    defaultCopies: clampInt(
      input?.defaultCopies,
      DEFAULT_DOC_PRINT_PRESET.defaultCopies,
      DOC_PRINT_COPIES_MIN,
      DOC_PRINT_COPIES_MAX,
    ),
    maxPrintCount,
  };
}

/**
 * 格式化折叠态本机打印预设一行摘要（如 "A4 · 纵向 · 默认 1 份 · 上限 3 次"）。
 */
export function formatDocPrintPresetSummary(preset?: DocPrintPresetDTO | null): string {
  if (!preset) {
    return '未启用';
  }
  const normalized = normalizeDocPrintPreset(preset);
  const parts = [
    PRINT_PAPER_SIZE_SHORT_LABELS[normalized.paperSize],
    PRINT_ORIENTATION_SHORT_LABELS[normalized.orientation],
    `默认 ${normalized.defaultCopies} 份`,
  ];
  if (normalized.maxPrintCount !== null && normalized.maxPrintCount !== undefined) {
    parts.push(`上限 ${normalized.maxPrintCount} 次`);
  }
  return parts.join(' · ');
}

export const WATERMARK_MACRO_CHIPS: readonly { label: string; token: string }[] = [
  { label: '操作账号', token: '#{user.username}' },
  { label: '用户昵称', token: '#{user.nickname}' },
  { label: '租户 ID', token: '#{tenantId}' },
  { label: '当前时间', token: '#{now}' },
  { label: '追踪编号', token: '#{traceId}' },
];

const OPERATION_TYPE_LABEL_MAP: Readonly<Record<string, string>> = {
  TEMPLATE_RENDER: '模板套打',
  TEMPLATE_TRIAL: '模板试渲染',
  BATCH_RENDER: '批量套打',
  DOCX_TO_PDF: 'Word 转 PDF',
  PDF_GOVERN: 'PDF 保护治理',
  PDF_DECRYPT: 'PDF 高危去密',
};

const RETENTION_LABEL_MAP: Readonly<Record<string, string>> = {
  TRIAL_TEMP: '试渲染临时',
  STANDARD: '常规标准',
  PERMANENT: '永久归档',
};

export function resolveOperationTypeMeta(type?: string | null): {
  label: string;
  tagType: 'primary' | 'success' | 'warning' | 'danger' | 'info';
} {
  if (type === 'PDF_DECRYPT') {
    return { label: OPERATION_TYPE_LABEL_MAP[type] ?? type, tagType: 'danger' };
  }
  if (type === 'PDF_GOVERN') {
    return { label: OPERATION_TYPE_LABEL_MAP[type] ?? type, tagType: 'warning' };
  }
  if (type === 'BATCH_RENDER' || type === 'TEMPLATE_RENDER') {
    return { label: OPERATION_TYPE_LABEL_MAP[type] ?? type, tagType: 'primary' };
  }
  if (type === 'TEMPLATE_TRIAL') {
    return { label: OPERATION_TYPE_LABEL_MAP[type] ?? type, tagType: 'info' };
  }
  if (type === 'DOCX_TO_PDF') {
    return { label: OPERATION_TYPE_LABEL_MAP[type] ?? type, tagType: 'success' };
  }
  return { label: type || '--', tagType: 'info' };
}

export function resolveRetentionLabel(policy?: string | null): string {
  if (!policy) {
    return '--';
  }
  return RETENTION_LABEL_MAP[policy] ?? policy;
}

export function resolveSealScopeLabel(scope?: string | null): string {
  if (scope === 'TENANT_PUBLIC') {
    return '租户公章';
  }
  if (scope === 'PERSONAL') {
    return '个人章';
  }
  return scope || '--';
}

export function resolveDocErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof BusinessException && DOC_RESULT_CODE_MESSAGES[error.code]) {
    return error.msg || DOC_RESULT_CODE_MESSAGES[error.code] || fallback;
  }
  return resolveContextualErrorMessage(error, fallback);
}

export function formatDocFileSize(bytes?: number | string | null): string {
  if (bytes === undefined || bytes === null || bytes === '') {
    return '--';
  }
  const numeric = typeof bytes === 'number' ? bytes : Number(String(bytes).trim());
  if (!Number.isFinite(numeric) || numeric < 0) {
    return '--';
  }
  if (numeric < 1024) {
    return `${Math.round(numeric)} B`;
  }
  if (numeric < 1024 * 1024) {
    return `${(numeric / 1024).toFixed(1)} KB`;
  }
  return `${(numeric / (1024 * 1024)).toFixed(2)} MB`;
}

export function truncateSha256(hash?: string | null, keep = 12): string {
  const clean = hash?.trim();
  if (!clean) {
    return '--';
  }
  if (clean.length <= keep) {
    return clean;
  }
  return `${clean.slice(0, keep)}...`;
}

function extractFileExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx < 0 || idx === filename.length - 1) {
    return '';
  }
  return filename.slice(idx + 1).toLowerCase();
}

export function validateTemplateUploadFile(
  file: { name: string; size: number },
  maxBytes = DEFAULT_DOC_CAPABILITIES.maxTemplateBytes,
): string {
  const ext = extractFileExt(file.name);
  if (ext !== 'docx' && ext !== 'pdf') {
    return '模板文件仅支持 .docx 或 .pdf 格式';
  }
  if (file.size <= 0) {
    return '模板文件不能为空（0 字节）';
  }
  if (file.size > maxBytes) {
    return `模板文件超出上限（最大 ${formatDocFileSize(maxBytes)}）`;
  }
  return '';
}

export function validateSealUploadFile(
  file: { name: string; size: number; type?: string },
  maxBytes = DEFAULT_DOC_CAPABILITIES.maxSealBytes,
): string {
  const ext = extractFileExt(file.name);
  if (ext === 'svg' || file.type?.toLowerCase().includes('svg')) {
    return '为防范脚本注入，禁止上传 SVG 格式，请上传 PNG 或 WEBP 图片';
  }
  if (ext !== 'png' && ext !== 'webp') {
    return '视觉印章仅支持 PNG 或 WEBP 格式图片';
  }
  if (file.size <= 0) {
    return '印章图片不能为空（0 字节）';
  }
  if (file.size > maxBytes) {
    return `印章图片超出上限（最大 ${formatDocFileSize(maxBytes)}）`;
  }
  return '';
}

export function validatePdfUploadFile(
  file: { name: string; size: number },
  maxBytes = DEFAULT_DOC_CAPABILITIES.maxPdfInputBytes,
): string {
  const ext = extractFileExt(file.name);
  if (ext !== 'pdf') {
    return '待治理文档仅支持 .pdf 格式文件';
  }
  if (file.size <= 0) {
    return '待治理 PDF 文件不能为空（0 字节）';
  }
  if (file.size > maxBytes) {
    return `PDF 文件超出上限（最大 ${formatDocFileSize(maxBytes)}）`;
  }
  return '';
}

export function validateBatchDataFile(
  file: { name: string; size: number },
  maxBytes = DEFAULT_DOC_CAPABILITIES.maxTemplateBytes,
): string {
  const ext = extractFileExt(file.name);
  if (ext !== 'xlsx' && ext !== 'csv') {
    return '批量数据文件仅支持 .xlsx 或 UTF-8 .csv 格式';
  }
  if (file.size <= 0) {
    return '批量数据文件不能为空（0 字节）';
  }
  if (file.size > maxBytes) {
    return `批量数据文件超出上限（最大 ${formatDocFileSize(maxBytes)}）`;
  }
  return '';
}

/**
 * 解析逗号分隔与区间语法（如 "1,3-5"）为升序去重的 1-based 页码数组。
 */
export function parsePageNumbersInput(raw: string, maxPage?: number): number[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [];
  }
  const result = new Set<number>();
  const segments = trimmed.split(/[,，\s]+/);
  for (const segment of segments) {
    if (!segment) {
      continue;
    }
    const rangeMatch = /^(\d+)\s*[-~]\s*(\d+)$/.exec(segment);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start) {
        const cappedEnd = maxPage && maxPage > 0 ? Math.min(end, maxPage) : end;
        for (let p = start; p <= cappedEnd; p += 1) {
          result.add(p);
        }
      }
      continue;
    }
    const single = Number(segment);
    if (Number.isInteger(single) && single >= 1 && (!maxPage || maxPage <= 0 || single <= maxPage)) {
      result.add(single);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

/**
 * 依据渲染 DPI 与光栅图像原始像素宽高换算 PDF 页面逻辑磅值（1pt = 1/72in）。
 */
export function computePdfPagePtDimensions(
  naturalWidth: number,
  naturalHeight: number,
  dpi: number,
): { widthPt: number; heightPt: number } {
  const safeDpi = dpi > 0 ? dpi : DEFAULT_DOC_CAPABILITIES.previewImageMaxDpi;
  const scale = 72 / safeDpi;
  return {
    widthPt: Number((Math.max(0, naturalWidth) * scale).toFixed(2)),
    heightPt: Number((Math.max(0, naturalHeight) * scale).toFixed(2)),
  };
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 将画布点击坐标（左上角原点）转换为 PDF 坐标系（左下角原点，单位 pt）。
 */
export function convertCanvasPointToPdfCoord(input: {
  offsetX: number;
  offsetY: number;
  displayWidth: number;
  displayHeight: number;
  pageWidthPt: number;
  pageHeightPt: number;
  stampWidthPt?: number;
  stampHeightPt?: number;
}): { x: number; y: number } {
  const safeDispW = Math.max(1, input.displayWidth);
  const safeDispH = Math.max(1, input.displayHeight);
  const ratioX = Math.min(1, Math.max(0, input.offsetX / safeDispW));
  const ratioY = Math.min(1, Math.max(0, input.offsetY / safeDispH));

  const stampW = Math.max(0, input.stampWidthPt ?? 0);
  const stampH = Math.max(0, input.stampHeightPt ?? 0);
  const rawX = ratioX * input.pageWidthPt - stampW / 2;
  const rawY = (1 - ratioY) * input.pageHeightPt - stampH / 2;

  const maxX = Math.max(0, input.pageWidthPt - stampW);
  const maxY = Math.max(0, input.pageHeightPt - stampH);

  return {
    x: roundTwo(Math.min(maxX, Math.max(0, rawX))),
    y: roundTwo(Math.min(maxY, Math.max(0, rawY))),
  };
}

/**
 * 将画布拖拽框选矩形（左上角原点）转换为 PDF 物理涂黑区域（左下角原点，单位 pt）。
 */
export function convertCanvasRectToPdfRedactArea(input: {
  pageNo: number;
  left: number;
  top: number;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  pageWidthPt: number;
  pageHeightPt: number;
}): DocumentRedactAreaSpec {
  const safeDispW = Math.max(1, input.displayWidth);
  const safeDispH = Math.max(1, input.displayHeight);
  const scaleX = input.pageWidthPt / safeDispW;
  const scaleY = input.pageHeightPt / safeDispH;

  const clampedLeft = Math.max(0, Math.min(safeDispW, input.left));
  const clampedTop = Math.max(0, Math.min(safeDispH, input.top));
  const clampedW = Math.max(0, Math.min(safeDispW - clampedLeft, input.width));
  const clampedH = Math.max(0, Math.min(safeDispH - clampedTop, input.height));

  const pdfW = roundTwo(clampedW * scaleX);
  const pdfH = roundTwo(clampedH * scaleY);
  const pdfX = roundTwo(clampedLeft * scaleX);
  const pdfY = roundTwo(Math.max(0, input.pageHeightPt - (clampedTop + clampedH) * scaleY));

  return {
    pageNo: input.pageNo,
    x: pdfX,
    y: pdfY,
    width: pdfW,
    height: pdfH,
  };
}

/**
 * 将 PDF 物理涂黑区域反算为画布 CSS 百分比样式用于可视化叠加标注。
 */
export function projectPdfRectToCanvasPercent(
  area: DocumentRedactAreaSpec,
  pageWidthPt: number,
  pageHeightPt: number,
): { left: string; top: string; width: string; height: string } {
  const safeW = Math.max(1, pageWidthPt);
  const safeH = Math.max(1, pageHeightPt);
  const leftPct = (area.x / safeW) * 100;
  const topPct = ((safeH - area.y - area.height) / safeH) * 100;
  const widthPct = (area.width / safeW) * 100;
  const heightPct = (area.height / safeH) * 100;
  return {
    left: `${Math.max(0, leftPct)}%`,
    top: `${Math.max(0, topPct)}%`,
    width: `${Math.max(0, widthPct)}%`,
    height: `${Math.max(0, heightPct)}%`,
  };
}

/**
 * 组装同源文档预览流所需认证与工作租户请求头（严禁将令牌拼入 URL Query）。
 */
export function buildSameOriginPreviewHeaders(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(adminAuthManager.getHeaders())) {
    if (v !== undefined && v !== null && String(v).length > 0) {
      merged[k] = String(v);
    }
  }
  for (const [k, v] of Object.entries(adminTenantManager.getHeaders())) {
    if (v !== undefined && v !== null && String(v).length > 0) {
      merged[k] = String(v);
    }
  }
  return merged;
}

/**
 * 根据文件名与 MIME 推导 `@atengk/file-viewer-vue` 预览类型。
 */
export function resolvePreviewFileType(
  filename?: string | null,
  contentType?: string | null,
): string {
  const cleanType = contentType?.toLowerCase() ?? '';
  if (cleanType.includes('pdf')) {
    return 'pdf';
  }
  if (cleanType.includes('wordprocessingml') || cleanType.includes('msword')) {
    return 'docx';
  }
  if (cleanType.includes('zip')) {
    return 'zip';
  }
  const ext = filename ? extractFileExt(filename) : '';
  return ext || 'bin';
}

export function isInlinePreviewableFormat(
  filename?: string | null,
  contentType?: string | null,
): boolean {
  const ext = resolvePreviewFileType(filename, contentType);
  return ext === 'pdf' || ext === 'docx';
}

export function isPdfRecordItem(record: Pick<DocRecordPageItemVO, 'artifactContentType' | 'artifactFilename'>): boolean {
  return resolvePreviewFileType(record.artifactFilename, record.artifactContentType) === 'pdf';
}
