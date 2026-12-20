<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElProgress,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  downloadDocRecordArtifact,
  executeDocGovernance,
  fetchRecordPageImageBlob,
  fetchUploadSessionPageImageBlob,
  getAvailableDocSeals,
  getDocRecordPage,
  type DocCapabilitiesVO,
  type DocOperationResultVO,
  type DocRecordPageItemVO,
  type DocSealOptionVO,
  type DocumentGovernanceSpec,
  type DocumentRedactAreaSpec,
  type DocumentRetentionPolicy,
  type DocumentSealMatchMode,
  type DocumentSealPositionMode,
  type DocumentSealSpec,
  type DocumentWatermarkLayer,
} from '../api/document';
import { useDocPdfUpload } from '../composables/useDocPdfUpload';
import {
  DEFAULT_WATERMARK_COLOR_HEX,
  DOC_PERMS,
  RETENTION_POLICY_OPTIONS,
  WATERMARK_MACRO_CHIPS,
  computePdfPagePtDimensions,
  convertCanvasPointToPdfCoord,
  convertCanvasRectToPdfRedactArea,
  formatDocFileSize,
  isPdfRecordItem,
  parsePageNumbersInput,
  projectPdfRectToCanvasPercent,
  resolveDocErrorMessage,
  resolveSealScopeLabel,
  truncateSha256,
} from '../documentHelper';
import DocGovernDecryptDialog from './DocGovernDecryptDialog.vue';

/**
 * PDF 六步固定安全治理工作台（Tab 3）：
 * 左侧拉取单页栅格定位底图（口令仅走 X-Pdf-Password 请求头），支持点击拾取盖章 (x, y) 坐标与拖拽框选物理涂黑区域；
 * 右侧按不可打乱的安全拓扑序编排保护动作，并将高危去密隔离为独立授权弹层。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocGovernWorkbenchTab' });

const props = defineProps<{
  /** 文档中心能力快照。 */
  capabilities: DocCapabilitiesVO;
  /** 从台账一键带入的二次治理源 PDF 记录。 */
  initialSourceRecord: DocRecordPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'initial-source-consumed'): void;
  (e: 'record-created'): void;
  (e: 'preview-result', result: DocOperationResultVO): void;
}>();

interface EditableSealRule {
  localId: number;
  sealId: string;
  positionMode: DocumentSealPositionMode;
  pageNo: number;
  x: number;
  y: number;
  widthPt: number;
  heightPt: number;
  keyword: string;
  ignoreCase: boolean;
  matchMode: DocumentSealMatchMode;
  offsetX: number;
  offsetY: number;
  targetPagesText: string;
}

const authStore = useAuthStore();
const pdfUpload = useDocPdfUpload();

const canExecuteGovern = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.GOVERN_EXECUTE),
);
const canDecrypt = computed<boolean>(() => authStore.hasPermission(DOC_PERMS.GOVERN_DECRYPT));
const canUsePermanent = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.RECORD_PERMANENT),
);

const sourceMode = ref<'upload' | 'record'>('upload');
const selectedRecordId = ref<string>('');
const pdfRecords = ref<DocRecordPageItemVO[]>([]);
const fileInputRef = ref<HTMLInputElement | null>(null);
const availableSeals = ref<DocSealOptionVO[]>([]);

const pageNo = ref<number>(1);
const pageImageUrl = ref<string>('');
const pageImageLoading = ref<boolean>(false);
const pageImageError = ref<string>('');
const pageWidthPt = ref<number>(595.28);
const pageHeightPt = ref<number>(841.89);
const canvasMode = ref<'seal' | 'redact'>('seal');
const imageElRef = ref<HTMLImageElement | null>(null);
const overlayRef = ref<HTMLDivElement | null>(null);

const dragging = ref<boolean>(false);
const dragStart = reactive({ x: 0, y: 0 });
const dragCurrent = reactive({ x: 0, y: 0 });
const lastPickedSealPoint = ref<{ x: number; y: number } | null>(null);
const activeSealTargetId = ref<number | null>(null);

let sealRuleSeq = 0;
let pageImageController: AbortController | null = null;

// 固定 6 步安全治理管线状态
const sourcePassword = ref<string>('');
const flattenForms = ref<boolean>(false);

const enableRedact = ref<boolean>(false);
const redactKeywordsText = ref<string>('');
const redactIgnoreCase = ref<boolean>(true);
const redactStripMetadata = ref<boolean>(true);
const redactAreas = ref<DocumentRedactAreaSpec[]>([]);

const sealRules = ref<EditableSealRule[]>([]);

const enableWatermark = ref<boolean>(false);
const watermarkText = ref<string>('');
const watermarkImageSealId = ref<string>('');
const watermarkLayer = ref<DocumentWatermarkLayer>('OVERLAY');
const watermarkOpacity = ref<number>(0.22);
const watermarkRotation = ref<number>(-30);
const watermarkFontSize = ref<number>(22);
const watermarkTargetPagesText = ref<string>('');
const watermarkSkipPagesText = ref<string>('');

const enableEncrypt = ref<boolean>(false);
const ownerPassword = ref<string>('');
const userPassword = ref<string>('');
const allowPrint = ref<boolean>(true);
const allowCopy = ref<boolean>(false);
const allowModify = ref<boolean>(false);

const retentionPolicy = ref<DocumentRetentionPolicy>('STANDARD');
const bizNo = ref<string>('');
const submitting = ref<boolean>(false);
const formError = ref<string>('');
const latestResult = ref<DocOperationResultVO | null>(null);
const decryptDialogVisible = ref<boolean>(false);

const activeUploadToken = computed<string>(() =>
  sourceMode.value === 'upload' ? pdfUpload.uploadToken.value : '',
);
const activeSourceRecordId = computed<string>(() =>
  sourceMode.value === 'record' ? selectedRecordId.value : '',
);
const hasActiveSource = computed<boolean>(() =>
  Boolean(activeUploadToken.value || activeSourceRecordId.value),
);
const activeSourceLabel = computed<string>(() => {
  if (sourceMode.value === 'upload') {
    return pdfUpload.uploadedFileName.value || '';
  }
  const matched = pdfRecords.value.find(item => item.id === selectedRecordId.value);
  return matched?.artifactFilename || matched?.recordNo || selectedRecordId.value;
});
const currentPageRedactAreas = computed<DocumentRedactAreaSpec[]>(() =>
  redactAreas.value.filter(area => area.pageNo === pageNo.value),
);
const dragPreviewStyle = computed<Record<string, string> | null>(() => {
  if (!dragging.value) {
    return null;
  }
  const left = Math.min(dragStart.x, dragCurrent.x);
  const top = Math.min(dragStart.y, dragCurrent.y);
  const width = Math.abs(dragCurrent.x - dragStart.x);
  const height = Math.abs(dragCurrent.y - dragStart.y);
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  };
});

function revokePageImageUrl(): void {
  pageImageController?.abort();
  pageImageController = null;
  if (
    pageImageUrl.value &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(pageImageUrl.value);
  }
  pageImageUrl.value = '';
}

async function loadReferenceData(): Promise<void> {
  const tasks: Promise<unknown>[] = [
    getAvailableDocSeals()
      .then(list => {
        availableSeals.value = list;
      })
      .catch(() => {
        availableSeals.value = [];
      }),
  ];
  if (authStore.hasPermission(DOC_PERMS.RECORD_QUERY)) {
    tasks.push(
      getDocRecordPage({ current: 1, size: 50, status: 'SUCCESS', artifactCleaned: 0 })
        .then(page => {
          pdfRecords.value = (page.records ?? []).filter(isPdfRecordItem);
        })
        .catch(() => {
          pdfRecords.value = [];
        }),
    );
  }
  await Promise.allSettled(tasks);
}

async function loadPageImage(): Promise<void> {
  revokePageImageUrl();
  pageImageError.value = '';
  if (!hasActiveSource.value || !canExecuteGovern.value) {
    return;
  }
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const controller = new AbortController();
  pageImageController = controller;
  pageImageLoading.value = true;
  try {
    const dpi = props.capabilities.previewImageMaxDpi || 150;
    const opts = {
      dpi,
      sourcePassword: sourcePassword.value.trim() || undefined,
      signal: controller.signal,
    };
    const blob = activeUploadToken.value
      ? await fetchUploadSessionPageImageBlob(activeUploadToken.value, pageNo.value, opts)
      : await fetchRecordPageImageBlob(activeSourceRecordId.value, pageNo.value, opts);
    if (pageImageController !== controller || controller.signal.aborted) {
      return;
    }
    pageImageUrl.value = URL.createObjectURL(blob);
  } catch (error) {
    if (pageImageController !== controller || controller.signal.aborted) {
      return;
    }
    pageImageError.value = resolveDocErrorMessage(
      error,
      '加载单页定位底图失败（若为加密 PDF 请先在第 1 步填入源口令后重试）',
    );
  } finally {
    if (pageImageController === controller) {
      pageImageLoading.value = false;
    }
  }
}

function handlePageImageLoaded(): void {
  const img = imageElRef.value;
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return;
  }
  const dims = computePdfPagePtDimensions(
    img.naturalWidth,
    img.naturalHeight,
    props.capabilities.previewImageMaxDpi || 150,
  );
  pageWidthPt.value = dims.widthPt;
  pageHeightPt.value = dims.heightPt;
}

function triggerFilePick(): void {
  fileInputRef.value?.click();
}

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  latestResult.value = null;
  formError.value = '';
  const token = await pdfUpload.uploadFile(file, props.capabilities.maxPdfInputBytes);
  if (token) {
    pageNo.value = 1;
    await loadPageImage();
  }
}

function changePage(delta: number): void {
  const next = Math.min(props.capabilities.maxPdfPages || 50, Math.max(1, pageNo.value + delta));
  if (next !== pageNo.value) {
    pageNo.value = next;
    void loadPageImage();
  }
}

function addSealRule(): EditableSealRule {
  sealRuleSeq += 1;
  const firstSeal = availableSeals.value[0];
  const rule: EditableSealRule = {
    localId: sealRuleSeq,
    sealId: firstSeal?.id ?? '',
    positionMode: 'COORDINATE',
    pageNo: pageNo.value,
    x: 120,
    y: 120,
    widthPt: Number(firstSeal?.defaultWidthPt) || 119,
    heightPt: Number(firstSeal?.defaultHeightPt) || 119,
    keyword: '',
    ignoreCase: true,
    matchMode: 'LAST',
    offsetX: 0,
    offsetY: 0,
    targetPagesText: '',
  };
  sealRules.value.push(rule);
  activeSealTargetId.value = rule.localId;
  return rule;
}

function removeSealRule(localId: number): void {
  const idx = sealRules.value.findIndex(item => item.localId === localId);
  if (idx >= 0) {
    sealRules.value.splice(idx, 1);
  }
  if (activeSealTargetId.value === localId) {
    activeSealTargetId.value = sealRules.value[0]?.localId ?? null;
  }
}

function syncSealDefaultDimensions(rule: EditableSealRule): void {
  const matched = availableSeals.value.find(item => item.id === rule.sealId);
  if (matched) {
    rule.widthPt = Number(matched.defaultWidthPt) || rule.widthPt;
    rule.heightPt = Number(matched.defaultHeightPt) || rule.heightPt;
  }
}

function resolveOverlayPoint(event: PointerEvent): { x: number; y: number; width: number; height: number } | null {
  const el = overlayRef.value;
  if (!el) {
    return null;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
    y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
    width: rect.width,
    height: rect.height,
  };
}

function handleOverlayPointerDown(event: PointerEvent): void {
  if (!pageImageUrl.value) {
    return;
  }
  const pos = resolveOverlayPoint(event);
  if (!pos) {
    return;
  }
  if (canvasMode.value === 'seal') {
    const targetRule =
      sealRules.value.find(
        item => item.localId === activeSealTargetId.value && item.positionMode === 'COORDINATE',
      ) ?? addSealRule();
    const coord = convertCanvasPointToPdfCoord({
      offsetX: pos.x,
      offsetY: pos.y,
      displayWidth: pos.width,
      displayHeight: pos.height,
      pageWidthPt: pageWidthPt.value,
      pageHeightPt: pageHeightPt.value,
      stampWidthPt: targetRule.widthPt,
      stampHeightPt: targetRule.heightPt,
    });
    targetRule.pageNo = pageNo.value;
    targetRule.x = coord.x;
    targetRule.y = coord.y;
    lastPickedSealPoint.value = coord;
    ElMessage.success(`已拾取第 ${pageNo.value} 页坐标：(${coord.x}, ${coord.y}) pt`);
    return;
  }

  dragging.value = true;
  dragStart.x = pos.x;
  dragStart.y = pos.y;
  dragCurrent.x = pos.x;
  dragCurrent.y = pos.y;
  overlayRef.value?.setPointerCapture?.(event.pointerId);
}

function handleOverlayPointerMove(event: PointerEvent): void {
  if (!dragging.value) {
    return;
  }
  const pos = resolveOverlayPoint(event);
  if (!pos) {
    return;
  }
  dragCurrent.x = pos.x;
  dragCurrent.y = pos.y;
}

function handleOverlayPointerUp(event: PointerEvent): void {
  if (!dragging.value) {
    return;
  }
  dragging.value = false;
  overlayRef.value?.releasePointerCapture?.(event.pointerId);
  const pos = resolveOverlayPoint(event);
  if (!pos) {
    return;
  }
  const left = Math.min(dragStart.x, pos.x);
  const top = Math.min(dragStart.y, pos.y);
  const width = Math.abs(pos.x - dragStart.x);
  const height = Math.abs(pos.y - dragStart.y);
  if (width < 6 || height < 6) {
    return;
  }
  const area = convertCanvasRectToPdfRedactArea({
    pageNo: pageNo.value,
    left,
    top,
    width,
    height,
    displayWidth: pos.width,
    displayHeight: pos.height,
    pageWidthPt: pageWidthPt.value,
    pageHeightPt: pageHeightPt.value,
  });
  enableRedact.value = true;
  redactAreas.value.push(area);
  ElMessage.success(`已添加第 ${pageNo.value} 页物理涂黑区域`);
}

function appendWatermarkMacro(token: string): void {
  watermarkText.value = `${watermarkText.value}${watermarkText.value ? ' ' : ''}${token}`.slice(
    0,
    props.capabilities.maxWatermarkTextLength,
  );
}

function buildGovernanceSpec(): DocumentGovernanceSpec | null {
  const keywords = redactKeywordsText.value
    .split(/[,，\n]/)
    .map(item => item.trim())
    .filter(Boolean);
  const hasRedact =
    enableRedact.value &&
    (keywords.length > 0 || redactAreas.value.length > 0 || redactStripMetadata.value);
  const seals: DocumentSealSpec[] = sealRules.value
    .filter(rule => Boolean(rule.sealId))
    .map(rule => ({
      sealId: rule.sealId,
      positionMode: rule.positionMode,
      pageNo: rule.positionMode === 'COORDINATE' ? rule.pageNo : undefined,
      x: rule.positionMode === 'COORDINATE' ? rule.x : undefined,
      y: rule.positionMode === 'COORDINATE' ? rule.y : undefined,
      widthPt: rule.widthPt,
      heightPt: rule.heightPt,
      keyword: rule.positionMode === 'KEYWORD' ? rule.keyword.trim() : undefined,
      ignoreCase: rule.positionMode === 'KEYWORD' ? rule.ignoreCase : undefined,
      matchMode: rule.positionMode === 'KEYWORD' ? rule.matchMode : undefined,
      offsetX: rule.positionMode === 'KEYWORD' ? rule.offsetX : undefined,
      offsetY: rule.positionMode === 'KEYWORD' ? rule.offsetY : undefined,
      targetPages:
        rule.positionMode !== 'COORDINATE'
          ? parsePageNumbersInput(rule.targetPagesText, props.capabilities.maxPdfPages)
          : undefined,
    }));
  const hasWatermark =
    enableWatermark.value && (Boolean(watermarkText.value.trim()) || Boolean(watermarkImageSealId.value));
  const hasSecurity =
    enableEncrypt.value && Boolean(ownerPassword.value.trim() || userPassword.value.trim());

  if (!flattenForms.value && !hasRedact && seals.length === 0 && !hasWatermark && !hasSecurity) {
    return null;
  }

  return {
    sourcePassword: sourcePassword.value.trim() || undefined,
    flattenForms: flattenForms.value,
    redact: hasRedact
      ? {
          keywords,
          ignoreCase: redactIgnoreCase.value,
          areas: redactAreas.value,
          stripMetadata: redactStripMetadata.value,
        }
      : undefined,
    seals: seals.length > 0 ? seals : undefined,
    watermark: hasWatermark
      ? {
          text: watermarkText.value.trim() || undefined,
          imageSealId: watermarkImageSealId.value || undefined,
          layer: watermarkLayer.value,
          opacity: watermarkOpacity.value,
          rotation: watermarkRotation.value,
          fontSize: watermarkFontSize.value,
          colorHex: DEFAULT_WATERMARK_COLOR_HEX,
          targetPages: parsePageNumbersInput(
            watermarkTargetPagesText.value,
            props.capabilities.maxPdfPages,
          ),
          skipPages: parsePageNumbersInput(
            watermarkSkipPagesText.value,
            props.capabilities.maxPdfPages,
          ),
        }
      : undefined,
    security: hasSecurity
      ? {
          ownerPassword: ownerPassword.value.trim() || undefined,
          userPassword: userPassword.value.trim() || undefined,
          allowPrint: allowPrint.value,
          allowCopy: allowCopy.value,
          allowModify: allowModify.value,
        }
      : undefined,
  };
}

async function handleExecuteGovernance(): Promise<void> {
  if (submitting.value) {
    return;
  }
  formError.value = '';
  if (!hasActiveSource.value) {
    formError.value = '请先上传待治理 PDF 文件或选择已有有效 PDF 归档记录';
    return;
  }
  const spec = buildGovernanceSpec();
  if (!spec) {
    formError.value = '请至少启用一项保护治理步骤（展平、涂黑、盖章、水印或加密）';
    return;
  }

  submitting.value = true;
  try {
    const result = await executeDocGovernance({
      uploadToken: activeUploadToken.value || undefined,
      sourceRecordId: !activeUploadToken.value ? activeSourceRecordId.value || undefined : undefined,
      governance: spec,
      retentionPolicy: retentionPolicy.value,
      bizNo: bizNo.value.trim() || undefined,
    });
    latestResult.value = result;
    if (sourceMode.value === 'upload') {
      // uploadToken 已一步原子消费，清理当前令牌防止重复提交触发 124012
      pdfUpload.reset();
      revokePageImageUrl();
    }
    ElMessage.success(`PDF 六步安全治理已完成，新归档记录号：${result.recordNo}`);
    emit('record-created');
    await loadReferenceData();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      formError.value = resolveDocErrorMessage(error, '执行 PDF 安全治理失败，请核对口令与参数');
    }
  } finally {
    submitting.value = false;
  }
}

async function handleDecrypted(result: DocOperationResultVO): Promise<void> {
  latestResult.value = result;
  if (sourceMode.value === 'upload') {
    pdfUpload.reset();
    revokePageImageUrl();
  }
  emit('record-created');
  await loadReferenceData();
}

async function handleDownloadLatest(): Promise<void> {
  if (!latestResult.value) {
    return;
  }
  try {
    await downloadDocRecordArtifact(latestResult.value.recordId, latestResult.value.filename);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '下载产物失败，请稍后在台账页重试'));
    }
  }
}

watch(
  () => props.initialSourceRecord,
  record => {
    if (!record) {
      return;
    }
    sourceMode.value = 'record';
    selectedRecordId.value = record.id;
    pageNo.value = 1;
    if (!pdfRecords.value.some(item => item.id === record.id)) {
      pdfRecords.value = [record, ...pdfRecords.value];
    }
    emit('initial-source-consumed');
    void loadPageImage();
  },
  { immediate: true },
);

watch(selectedRecordId, nextId => {
  if (sourceMode.value === 'record' && nextId) {
    pageNo.value = 1;
    void loadPageImage();
  }
});

onMounted(() => {
  void loadReferenceData();
});

onBeforeUnmount(() => {
  revokePageImageUrl();
});
</script>

<template>
  <div
    data-testid="doc-govern-workbench"
    class="flex h-full min-h-0 flex-col gap-3 overflow-y-auto rounded-[var(--solid-radius-lg)] border border-border bg-surface p-4 pb-6"
  >
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
      <el-radio-group v-model="sourceMode" data-testid="doc-govern-source-tabs" size="small">
        <el-radio-button value="upload">上传新 PDF（≤ 20MB）</el-radio-button>
        <el-radio-button value="record">选取已有 PDF 记录</el-radio-button>
      </el-radio-group>

      <div class="flex flex-wrap items-center gap-2">
        <el-button
          v-if="canDecrypt"
          data-testid="doc-govern-open-decrypt-btn"
          native-type="button"
          type="danger"
          plain
          size="small"
          @click="decryptDialogVisible = true"
        >
          高危：PDF 去密导出
        </el-button>
      </div>
    </div>

    <div v-if="sourceMode === 'upload'" class="flex flex-col gap-2">
      <input
        ref="fileInputRef"
        data-testid="doc-govern-upload-input"
        type="file"
        accept=".pdf,application/pdf"
        class="sr-only"
        aria-label="选择待治理 PDF 文件"
        @change="handleFileChange"
      />
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="flex min-w-[260px] flex-1 cursor-pointer items-center gap-3 rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle px-4 py-3 text-left transition-colors hover:border-primary"
          @click="triggerFilePick"
        >
          <UploadFilled class="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <div class="flex min-w-0 flex-col">
            <span class="truncate text-sm font-medium text-ink">
              {{ pdfUpload.uploadedFileName.value || '点击上传待治理 PDF（自适应三模分片）' }}
            </span>
            <span class="text-xs text-ink-secondary">
              <template v-if="pdfUpload.uploadToken.value">
                {{ formatDocFileSize(pdfUpload.uploadedFileSize.value) }} · 通道：{{
                  pdfUpload.uploadMode.value
                }}
                · 已就绪待执行
              </template>
              <template v-else>
                上限 {{ formatDocFileSize(capabilities.maxPdfInputBytes) }}，支持不超过
                {{ capabilities.maxPdfPages }} 页
              </template>
            </span>
          </div>
        </button>
        <el-button
          v-if="pdfUpload.uploading.value"
          native-type="button"
          size="small"
          @click="pdfUpload.cancel()"
        >
          取消上传
        </el-button>
      </div>
      <el-progress v-if="pdfUpload.uploading.value" :percentage="pdfUpload.progress.value" />
      <FormErrorBanner :message="pdfUpload.errorMessage.value" />
    </div>

    <div v-else class="flex flex-wrap items-center gap-2">
      <el-select
        v-model="selectedRecordId"
        clearable
        filterable
        class="min-w-[320px] flex-1"
        placeholder="请选择未清理的 PDF 归档记录进行二次治理"
      >
        <el-option
          v-for="item in pdfRecords"
          :key="item.id"
          :label="`${item.artifactFilename || item.recordNo}（${item.recordNo} · ${item.pageCount} 页）`"
          :value="item.id"
        />
      </el-select>
      <el-button native-type="button" size="small" plain @click="loadReferenceData">
        刷新可选记录
      </el-button>
    </div>

    <div
      v-if="latestResult"
      class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs"
    >
      <div class="flex flex-wrap items-center gap-2">
        <el-tag size="small" type="success">处理完成</el-tag>
        <span class="font-medium text-ink">{{ latestResult.filename }}</span>
        <span class="font-mono-data text-ink-secondary">{{ latestResult.recordNo }}</span>
        <span class="font-mono-data text-ink-muted">
          SHA-256: {{ truncateSha256(latestResult.sha256) }}
        </span>
      </div>
      <div class="flex items-center gap-2">
        <el-button
          native-type="button"
          link
          type="primary"
          size="small"
          @click="emit('preview-result', latestResult)"
        >
          在线预览
        </el-button>
        <el-button
          native-type="button"
          link
          type="primary"
          size="small"
          @click="handleDownloadLatest"
        >
          下载产物
        </el-button>
      </div>
    </div>

    <FormErrorBanner :message="formError" />

    <div class="grid shrink-0 grid-cols-1 gap-4 pb-4 lg:grid-cols-12">
      <!-- 左侧：单页栅格定位底图与坐标/框选画布 -->
      <div
        class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 lg:col-span-6"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <el-button
              native-type="button"
              size="small"
              :disabled="pageNo <= 1 || !hasActiveSource"
              @click="changePage(-1)"
            >
              上一页
            </el-button>
            <el-input-number
              v-model="pageNo"
              size="small"
              :min="1"
              :max="capabilities.maxPdfPages || 50"
              controls-position="right"
              class="!w-20"
              @change="loadPageImage"
            />
            <el-button
              native-type="button"
              size="small"
              :disabled="!hasActiveSource"
              @click="changePage(1)"
            >
              下一页
            </el-button>
          </div>

          <el-radio-group v-model="canvasMode" size="small">
            <el-radio-button value="seal">点选盖章坐标</el-radio-button>
            <el-radio-button value="redact">框选涂黑区</el-radio-button>
          </el-radio-group>

          <el-button
            native-type="button"
            size="small"
            plain
            :loading="pageImageLoading"
            :disabled="!hasActiveSource"
            @click="loadPageImage"
          >
            加载底图
          </el-button>
        </div>

        <FormErrorBanner :message="pageImageError" />

        <div
          data-testid="doc-govern-page-canvas"
          class="relative flex min-h-[380px] items-center justify-center overflow-auto rounded-[var(--solid-radius-sm)] border border-border bg-surface p-2"
        >
          <div
            v-if="pageImageUrl"
            ref="overlayRef"
            class="relative inline-block cursor-crosshair select-none touch-none"
            @pointerdown="handleOverlayPointerDown"
            @pointermove="handleOverlayPointerMove"
            @pointerup="handleOverlayPointerUp"
          >
            <img
              ref="imageElRef"
              :src="pageImageUrl"
              :alt="`第 ${pageNo} 页 PDF 定位底图`"
              class="block max-h-[540px] w-auto max-w-full"
              draggable="false"
              @load="handlePageImageLoaded"
            />

            <div
              v-for="(area, idx) in currentPageRedactAreas"
              :key="idx"
              class="pointer-events-none absolute border border-danger bg-danger/20"
              :style="projectPdfRectToCanvasPercent(area, pageWidthPt, pageHeightPt)"
            />

            <div
              v-if="dragPreviewStyle"
              class="pointer-events-none absolute border border-dashed border-danger bg-danger/15"
              :style="dragPreviewStyle"
            />
          </div>

          <p v-else class="m-0 px-4 text-center text-xs text-ink-secondary">
            {{
              hasActiveSource
                ? '点击右上角“加载底图”拉取当前页 PNG 栅格定位图（支持带 X-Pdf-Password 请求头加载加密 PDF）'
                : '请先上传 PDF 或选择已有记录以启用可视化底图坐标拾取'
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <span class="font-mono-data">
            逻辑尺寸：{{ pageWidthPt }} × {{ pageHeightPt }} pt（{{
              capabilities.previewImageMaxDpi
            }}
            DPI）
          </span>
          <span v-if="lastPickedSealPoint" class="font-mono-data text-primary">
            最近拾取：({{ lastPickedSealPoint.x }}, {{ lastPickedSealPoint.y }}) pt
          </span>
        </div>
      </div>

      <!-- 右侧：不可打乱顺序的 6 步固定安全治理管道 -->
      <el-form label-position="top" class="flex flex-col gap-3 lg:col-span-6">
        <el-alert
          type="info"
          :closable="false"
          title="服务端固定执行序：1. 源口令解开 ➔ 2. 表单展平 ➔ 3. 物理涂黑 ➔ 4. 视觉盖章 ➔ 5. 防泄密水印 ➔ 6. 256-AES 加密"
        />

        <!-- 步骤 1 -->
        <div class="rounded-[var(--solid-radius-md)] border border-border p-3">
          <div class="mb-2 text-xs font-semibold text-ink">1. 源口令解开（可选）</div>
          <el-input
            v-model="sourcePassword"
            type="password"
            show-password
            autocomplete="current-password"
            placeholder="仅源 PDF 已加密时填写（加载底图时走 X-Pdf-Password 头）"
          />
        </div>

        <!-- 步骤 2 -->
        <div
          class="flex items-center justify-between rounded-[var(--solid-radius-md)] border border-border p-3"
        >
          <span class="text-xs font-semibold text-ink">2. AcroForm 表单展平固化</span>
          <el-switch v-model="flattenForms" />
        </div>

        <!-- 步骤 3 -->
        <div class="rounded-[var(--solid-radius-md)] border border-border p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-ink">3. 物理涂黑脱敏与元数据剥离</span>
            <el-switch v-model="enableRedact" />
          </div>
          <div v-if="enableRedact" class="flex flex-col gap-2">
            <el-input
              v-model="redactKeywordsText"
              placeholder="敏感关键字（逗号分隔，如 身份证,银行卡）"
            />
            <div class="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
              <el-checkbox v-model="redactIgnoreCase">关键字忽略大小写</el-checkbox>
              <el-checkbox v-model="redactStripMetadata">剥离 Info/XMP 元数据</el-checkbox>
            </div>
            <div v-if="redactAreas.length > 0" class="flex flex-col gap-1">
              <span class="text-xs text-ink-secondary">
                已框选区域（{{ redactAreas.length }} 处）：
              </span>
              <div
                v-for="(area, idx) in redactAreas"
                :key="idx"
                class="flex items-center justify-between rounded-[var(--solid-radius-sm)] bg-surface-subtle px-2 py-1 text-xs"
              >
                <span class="font-mono-data">
                  P{{ area.pageNo }} ({{ area.x }}, {{ area.y }}) {{ area.width }}×{{ area.height }}
                  pt
                </span>
                <el-button
                  native-type="button"
                  link
                  type="danger"
                  size="small"
                  @click="redactAreas.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- 步骤 4 -->
        <div class="rounded-[var(--solid-radius-md)] border border-border p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-ink">4. 视觉盖章（非法定数字签名）</span>
            <el-button native-type="button" size="small" plain @click="addSealRule">
              + 添加盖章
            </el-button>
          </div>
          <div
            v-for="rule in sealRules"
            :key="rule.localId"
            class="mb-2 flex flex-col gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-2"
          >
            <div class="flex items-center gap-2">
              <el-select
                v-model="rule.sealId"
                size="small"
                class="flex-1"
                placeholder="选择受权视觉印章"
                @change="syncSealDefaultDimensions(rule)"
              >
                <el-option
                  v-for="seal in availableSeals"
                  :key="seal.id"
                  :label="`${seal.sealName}（${resolveSealScopeLabel(seal.sealScope)}）`"
                  :value="seal.id"
                />
              </el-select>
              <el-select v-model="rule.positionMode" size="small" class="!w-28">
                <el-option label="坐标" value="COORDINATE" />
                <el-option label="关键字" value="KEYWORD" />
                <el-option label="骑缝章" value="CROSS_PAGE" />
              </el-select>
              <el-button
                native-type="button"
                link
                type="danger"
                size="small"
                @click="removeSealRule(rule.localId)"
              >
                删
              </el-button>
            </div>
            <div v-if="rule.positionMode === 'COORDINATE'" class="grid grid-cols-3 gap-2">
              <el-input-number v-model="rule.pageNo" size="small" :min="1" :max="50" />
              <el-input-number v-model="rule.x" size="small" :min="0" :precision="1" />
              <el-input-number v-model="rule.y" size="small" :min="0" :precision="1" />
            </div>
            <div v-else-if="rule.positionMode === 'KEYWORD'" class="grid grid-cols-2 gap-2">
              <el-input v-model="rule.keyword" size="small" placeholder="目标关键字" />
              <el-select v-model="rule.matchMode" size="small">
                <el-option label="首次命中" value="FIRST" />
                <el-option label="末次命中" value="LAST" />
                <el-option label="全部命中" value="ALL" />
              </el-select>
            </div>
            <el-input
              v-if="rule.positionMode !== 'COORDINATE'"
              v-model="rule.targetPagesText"
              size="small"
              placeholder="目标页码（如 1,3-5，留空全部）"
            />
          </div>
        </div>

        <!-- 步骤 5 -->
        <div class="rounded-[var(--solid-radius-md)] border border-border p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-ink">5. 防泄密物理水印</span>
            <el-switch v-model="enableWatermark" />
          </div>
          <div v-if="enableWatermark" class="flex flex-col gap-2">
            <el-input
              v-model="watermarkText"
              :maxlength="capabilities.maxWatermarkTextLength"
              show-word-limit
              placeholder="水印文本（支持宏变量）"
            />
            <div class="flex flex-wrap gap-1.5">
              <el-button
                v-for="chip in WATERMARK_MACRO_CHIPS"
                :key="chip.token"
                native-type="button"
                size="small"
                plain
                @click="appendWatermarkMacro(chip.token)"
              >
                + {{ chip.label }}
              </el-button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <el-select v-model="watermarkLayer" size="small">
                <el-option label="顶层覆盖 (OVERLAY)" value="OVERLAY" />
                <el-option label="底层衬印 (UNDERLAY)" value="UNDERLAY" />
              </el-select>
              <el-select v-model="watermarkImageSealId" size="small" clearable placeholder="可选 Logo 印章">
                <el-option
                  v-for="seal in availableSeals"
                  :key="seal.id"
                  :label="seal.sealName"
                  :value="seal.id"
                />
              </el-select>
              <el-input-number v-model="watermarkOpacity" size="small" :min="0.05" :max="1" :step="0.05" />
              <el-input-number v-model="watermarkFontSize" size="small" :min="10" :max="72" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <el-input v-model="watermarkTargetPagesText" size="small" placeholder="应用页（如 1-3）" />
              <el-input v-model="watermarkSkipPagesText" size="small" placeholder="跳过页（如 1）" />
            </div>
          </div>
        </div>

        <!-- 步骤 6 -->
        <div class="rounded-[var(--solid-radius-md)] border border-border p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-ink">6. 256-AES 权限与口令加密封口</span>
            <el-switch v-model="enableEncrypt" />
          </div>
          <div v-if="enableEncrypt" class="flex flex-col gap-2">
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <el-input
                v-model="ownerPassword"
                type="password"
                show-password
                autocomplete="new-password"
                placeholder="管理口令（可选）"
              />
              <el-input
                v-model="userPassword"
                type="password"
                show-password
                autocomplete="new-password"
                placeholder="打开口令（可选）"
              />
            </div>
            <div class="flex flex-wrap gap-4 text-xs text-ink-secondary">
              <el-checkbox v-model="allowPrint">允许打印</el-checkbox>
              <el-checkbox v-model="allowCopy">允许复制</el-checkbox>
              <el-checkbox v-model="allowModify">允许修改</el-checkbox>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <el-form-item label="输出保留策略" class="!mb-0">
            <el-select v-model="retentionPolicy" class="w-full">
              <el-option
                v-for="item in RETENTION_POLICY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.value === 'PERMANENT' && !canUsePermanent"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="关联业务单据号（可选）" class="!mb-0">
            <el-input v-model="bizNo" maxlength="64" placeholder="如归档工单号" />
          </el-form-item>
        </div>

        <el-button
          v-permission="DOC_PERMS.GOVERN_EXECUTE"
          data-testid="doc-govern-execute-btn"
          native-type="button"
          type="primary"
          size="large"
          :loading="submitting"
          :disabled="!hasActiveSource"
          @click="handleExecuteGovernance"
        >
          按固定安全管道执行治理
        </el-button>
      </el-form>
    </div>

    <DocGovernDecryptDialog
      v-model="decryptDialogVisible"
      :upload-token="activeUploadToken"
      :source-record-id="activeSourceRecordId"
      :source-label="activeSourceLabel"
      @decrypted="handleDecrypted"
    />
  </div>
</template>

<style scoped></style>
