<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElProgress,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import { AtengDialog, AtengDrawer } from '@atengk/element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_KB_DOC_STATUS_META,
  AI_PERMS,
  formatAiFileSize,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  createAiKbManualDoc,
  deleteAiKbDoc,
  getAiKbChunkPage,
  getAiKbDocPage,
  getAiModelOptions,
  retryAiKbDoc,
  searchTestAiKb,
  updateAiKbChunk,
  type AiKbChunkVO,
  type AiKbDocVO,
  type AiKbPageItemVO,
  type AiKbSearchTestVO,
  type AiModelOptionVO,
} from '../api/ai';
import { useAiKbUpload } from '../composables/useAiKbUpload';

/**
 * 知识库详情三 Tab 管理抽屉：
 * 承载文档管理（三模自适应上传 <= 20MB / 手工纯文本 FAQ / 重试删档）、
 * 切片检视与在线微调重算以及单库混合召回对比测试。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiKbDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 当前查看的知识库记录。 */
  kb: AiKbPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const authStore = useAuthStore();
const kbUpload = useAiKbUpload();
const canManageKb = computed<boolean>(() => authStore.hasPermission(AI_PERMS.KB_MANAGE));
const isRebuilding = computed<boolean>(() => props.kb?.rebuildStatus === 'REBUILDING');

const activeTab = ref<'docs' | 'chunks' | 'search'>('docs');
const fileInputRef = ref<HTMLInputElement | null>(null);

const docsLoading = ref<boolean>(false);
const docs = ref<AiKbDocVO[]>([]);

const manualDialogVisible = ref<boolean>(false);
const manualSubmitting = ref<boolean>(false);
const manualForm = reactive<{ docName: string; fileFormat: 'TXT' | 'MD'; content: string }>({
  docName: '',
  fileFormat: 'MD',
  content: '',
});

const selectedDocId = ref<string>('');
const chunksLoading = ref<boolean>(false);
const chunks = ref<AiKbChunkVO[]>([]);
const chunkEditVisible = ref<boolean>(false);
const chunkEditing = ref<AiKbChunkVO | null>(null);
const chunkContentDraft = ref<string>('');
const chunkSaving = ref<boolean>(false);

const rerankModels = ref<AiModelOptionVO[]>([]);
const searchQuery = ref<string>('');
const searchTopK = ref<number>(5);
const searchRerankModelId = ref<string | undefined>(undefined);
const searchLoading = ref<boolean>(false);
const searchResult = ref<AiKbSearchTestVO | null>(null);

async function loadDocs(): Promise<void> {
  if (!props.kb) {
    docs.value = [];
    return;
  }
  docsLoading.value = true;
  try {
    const page = await getAiKbDocPage(props.kb.id, { current: 1, size: 50 });
    docs.value = page.records;
    if (!selectedDocId.value && page.records[0]) {
      selectedDocId.value = page.records[0].id;
    }
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载知识库文档列表失败'));
    }
  } finally {
    docsLoading.value = false;
  }
}

async function loadChunks(): Promise<void> {
  if (!selectedDocId.value) {
    chunks.value = [];
    return;
  }
  chunksLoading.value = true;
  try {
    const page = await getAiKbChunkPage(selectedDocId.value, { current: 1, size: 50 });
    chunks.value = page.records;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载知识切片失败'));
    }
  } finally {
    chunksLoading.value = false;
  }
}

function asDocRow(row: unknown): AiKbDocVO {
  return row as AiKbDocVO;
}

function asChunkRow(row: unknown): AiKbChunkVO {
  return row as AiKbChunkVO;
}

async function loadRerankOptions(): Promise<void> {
  try {
    rerankModels.value = await getAiModelOptions('RERANK');
  } catch {
    rerankModels.value = [];
  }
}

function triggerFilePicker(): void {
  if (!canManageKb.value || isRebuilding.value || kbUpload.uploading.value) {
    return;
  }
  fileInputRef.value?.click();
}

async function handleFileSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !props.kb) {
    return;
  }
  const created = await kbUpload.uploadDocument(props.kb.id, file);
  if (created) {
    ElMessage.success(`文档「${created.docName}」已提交异步解析`);
    await loadDocs();
    emit('changed');
  } else if (kbUpload.errorMessage.value) {
    ElMessage.error(kbUpload.errorMessage.value);
  }
}

function openManualDocDialog(): void {
  manualForm.docName = '';
  manualForm.fileFormat = 'MD';
  manualForm.content = '';
  manualDialogVisible.value = true;
}

async function submitManualDoc(): Promise<void> {
  if (!props.kb) {
    return;
  }
  if (!manualForm.docName.trim() || !manualForm.content.trim()) {
    ElMessage.warning('请填写文档标题与正文内容');
    return;
  }
  manualSubmitting.value = true;
  try {
    await createAiKbManualDoc(props.kb.id, {
      docName: manualForm.docName.trim(),
      fileFormat: manualForm.fileFormat,
      content: manualForm.content,
    });
    ElMessage.success('已录入纯文本文档并触发切片');
    manualDialogVisible.value = false;
    await loadDocs();
    emit('changed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '录入手工文档失败'));
    }
  } finally {
    manualSubmitting.value = false;
  }
}

async function handleRetryDoc(doc: AiKbDocVO): Promise<void> {
  try {
    await retryAiKbDoc(doc.id);
    ElMessage.success('已重新提交解析任务');
    await loadDocs();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '重试文档摄取失败'));
    }
  }
}

async function handleDeleteDoc(doc: AiKbDocVO): Promise<void> {
  await runConfirmedAction({
    title: '删除知识库文档',
    message: `确认删除文档「${doc.docName}」及其关联切片与向量吗？`,
    confirmButtonText: '确认删除',
    successMessage: '已删除文档',
    errorFallback: '删除文档失败',
    execute: () => deleteAiKbDoc(doc.id),
    onSuccess: async () => {
      if (selectedDocId.value === doc.id) {
        selectedDocId.value = '';
        chunks.value = [];
      }
      await loadDocs();
      emit('changed');
    },
  });
}

function viewDocChunks(doc: AiKbDocVO): void {
  selectedDocId.value = doc.id;
  activeTab.value = 'chunks';
  void loadChunks();
}

async function handleToggleChunkEnabled(chunk: AiKbChunkVO, nextEnabled: boolean): Promise<void> {
  try {
    await updateAiKbChunk(chunk.id, { enabled: nextEnabled });
    chunk.enabled = nextEnabled;
    ElMessage.success(nextEnabled ? '切片已启用' : '切片已禁用');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '更新切片状态失败'));
    }
  }
}

function openChunkEdit(chunk: AiKbChunkVO): void {
  chunkEditing.value = chunk;
  chunkContentDraft.value = chunk.content;
  chunkEditVisible.value = true;
}

async function saveChunkEdit(): Promise<void> {
  if (!chunkEditing.value || !chunkContentDraft.value.trim()) {
    ElMessage.warning('切片正文不能为空');
    return;
  }
  chunkSaving.value = true;
  try {
    await updateAiKbChunk(chunkEditing.value.id, {
      content: chunkContentDraft.value,
      enabled: chunkEditing.value.enabled,
    });
    ElMessage.success('切片正文已更新并重算索引');
    chunkEditVisible.value = false;
    await loadChunks();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '更新切片正文失败'));
    }
  } finally {
    chunkSaving.value = false;
  }
}

async function runSearchTest(): Promise<void> {
  if (!props.kb || !searchQuery.value.trim()) {
    ElMessage.warning('请输入测试检索问题');
    return;
  }
  searchLoading.value = true;
  try {
    searchResult.value = await searchTestAiKb(props.kb.id, {
      query: searchQuery.value.trim(),
      topK: searchTopK.value,
      rerankModelId: searchRerankModelId.value || null,
    });
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '执行召回命中测试失败'));
    }
  } finally {
    searchLoading.value = false;
  }
}

watch(
  () => [props.modelValue, props.kb?.id] as const,
  ([opened]) => {
    if (opened && props.kb) {
      activeTab.value = 'docs';
      selectedDocId.value = '';
      searchResult.value = null;
      kbUpload.reset();
      void loadDocs();
      void loadRerankOptions();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="kb ? `知识库管理 — ${kb.kbName} (v${kb.activeIndexVersion})` : '知识库管理'"
    size="880px"
    :show-footer="false"
  >
    <div v-if="kb" data-testid="ai-kb-detail-drawer" class="flex flex-col gap-3">
      <el-tabs v-model="activeTab" @tab-change="name => name === 'chunks' && loadChunks()">
        <el-tab-pane label="文档管理" name="docs">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <input
                ref="fileInputRef"
                data-testid="ai-kb-doc-upload"
                type="file"
                accept=".pdf,.docx,.xlsx,.txt,.md"
                class="hidden"
                @change="handleFileSelected"
              />
              <el-button
                v-if="canManageKb"
                type="primary"
                :icon="UploadFilled"
                :loading="kbUpload.uploading.value"
                :disabled="isRebuilding"
                @click="triggerFilePicker"
              >
                上传文档（&lt;= 20MB）
              </el-button>
              <el-button
                v-if="canManageKb"
                data-testid="ai-kb-doc-manual-btn"
                :disabled="isRebuilding"
                @click="openManualDocDialog"
              >
                录入手工 FAQ
              </el-button>
            </div>
            <el-button size="small" @click="loadDocs">刷新列表</el-button>
          </div>

          <el-progress
            v-if="kbUpload.uploading.value"
            :percentage="kbUpload.progress.value"
            class="mb-3"
          />

          <el-table
            v-loading="docsLoading"
            data-testid="ai-kb-doc-table"
            :data="docs"
            border
            size="small"
          >
            <el-table-column prop="docName" label="文档名称" min-width="200" show-overflow-tooltip />
            <el-table-column prop="fileFormat" label="格式" width="72" />
            <el-table-column label="体积" width="90">
              <template #default="{ row }">
                <span class="tabular-nums">{{ formatAiFileSize(row.fileSize) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="解析状态" width="116">
              <template #default="{ row }">
                <el-tooltip
                  v-if="asDocRow(row).parseStatus === 'FAILED' && asDocRow(row).errorMessage"
                  placement="top"
                  :content="asDocRow(row).errorMessage ?? ''"
                  popper-style="max-width: 460px; word-break: break-word;"
                >
                  <el-tag
                    size="small"
                    type="danger"
                    class="cursor-help"
                  >
                    {{ AI_KB_DOC_STATUS_META.FAILED?.label ?? '解析失败' }} ?
                  </el-tag>
                </el-tooltip>
                <el-tag
                  v-else
                  size="small"
                  :type="AI_KB_DOC_STATUS_META[row.parseStatus as keyof typeof AI_KB_DOC_STATUS_META]?.tagType ?? 'info'"
                >
                  {{ AI_KB_DOC_STATUS_META[row.parseStatus as keyof typeof AI_KB_DOC_STATUS_META]?.label ?? row.parseStatus }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="chunkCount" label="切片" width="68" align="right" />
            <el-table-column label="操作" width="190" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="viewDocChunks(asDocRow(row))">切片</el-button>
                <el-button
                  v-if="canManageKb && asDocRow(row).parseStatus === 'FAILED'"
                  link
                  type="warning"
                  size="small"
                  :disabled="isRebuilding"
                  @click="handleRetryDoc(asDocRow(row))"
                >
                  重试
                </el-button>
                <el-button
                  v-if="canManageKb"
                  link
                  type="danger"
                  size="small"
                  :disabled="isRebuilding"
                  @click="handleDeleteDoc(asDocRow(row))"
                >
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="切片检视" name="chunks">
          <div class="mb-3 flex items-center gap-2">
            <label for="ai-kb-chunk-doc-select" class="text-xs text-ink-secondary">文档</label>
            <el-select
              id="ai-kb-chunk-doc-select"
              v-model="selectedDocId"
              class="w-72"
              placeholder="选择文档检视切片"
              @change="loadChunks"
            >
              <el-option
                v-for="doc in docs"
                :key="doc.id"
                :label="`${doc.docName} (${doc.chunkCount})`"
                :value="doc.id"
              />
            </el-select>
            <el-button size="small" @click="loadChunks">刷新切片</el-button>
          </div>

          <el-table
            v-loading="chunksLoading"
            data-testid="ai-kb-chunk-table"
            :data="chunks"
            border
            size="small"
          >
            <el-table-column prop="chunkNo" label="#" width="56" />
            <el-table-column prop="content" label="切片正文" min-width="320" show-overflow-tooltip />
            <el-table-column prop="tokenCount" label="Tokens" width="76" align="right" />
            <el-table-column label="启用" width="80">
              <template #default="{ row }">
                <el-switch
                  :model-value="asChunkRow(row).enabled"
                  size="small"
                  :disabled="!canManageKb || isRebuilding"
                  @update:model-value="(val: string | number | boolean) => handleToggleChunkEnabled(asChunkRow(row), Boolean(val))"
                />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="80">
              <template #default="{ row }">
                <el-button
                  v-if="canManageKb"
                  link
                  type="primary"
                  size="small"
                  :disabled="isRebuilding"
                  @click="openChunkEdit(asChunkRow(row))"
                >
                  编辑
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="召回命中测试" name="search">
          <div class="mb-3 flex flex-wrap items-center gap-2">
            <el-input
              v-model="searchQuery"
              data-testid="ai-kb-search-test-input"
              class="min-w-[260px] flex-1"
              placeholder="输入测试问题验证混合召回与重排效果"
              @keyup.enter="runSearchTest"
            />
            <el-select
              v-model="searchRerankModelId"
              clearable
              class="w-48"
              placeholder="可选 Rerank 重排模型"
            >
              <el-option
                v-for="m in rerankModels"
                :key="m.id"
                :label="m.modelName"
                :value="m.id"
              />
            </el-select>
            <el-input-number v-model="searchTopK" :min="1" :max="20" class="w-24" />
            <el-button
              data-testid="ai-kb-search-test-btn"
              type="primary"
              :loading="searchLoading"
              @click="runSearchTest"
            >
              测试召回
            </el-button>
          </div>

          <el-empty v-if="!searchResult" description="输入问题并点击「测试召回」查看命中片段" />
          <div v-else class="flex flex-col gap-2">
            <div class="text-xs text-ink-secondary tabular-nums">
              耗时 {{ searchResult.elapsedMs }} ms · 索引版本 v{{ searchResult.activeIndexVersion }} ·
              {{ searchResult.reranked ? '已启用重排精排' : '基础融合召回' }} · 命中
              {{ searchResult.hits.length }} 条
            </div>
            <div
              v-for="(hit, idx) in searchResult.hits"
              :key="hit.chunkId"
              class="rounded-[var(--solid-radius-md)] border border-border bg-canvas/50 p-3"
            >
              <div class="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span class="font-medium text-ink">
                  [{{ idx + 1 }}] {{ hit.docName }}（切片 #{{ hit.chunkNo }}）
                </span>
                <span class="tabular-nums text-brand">
                  综合分 {{ typeof hit.score === 'number' ? hit.score.toFixed(4) : '-' }}
                </span>
              </div>
              <p class="m-0 whitespace-pre-wrap break-words text-xs leading-5 text-ink-regular">
                {{ hit.content }}
              </p>
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>
  </AtengDrawer>

  <AtengDialog
    v-model="manualDialogVisible"
    title="录入纯文本 / Markdown FAQ 文档"
    width="560px"
    :confirm-loading="manualSubmitting"
    @confirm="submitManualDoc"
  >
    <el-form :model="manualForm" label-width="90px">
      <el-form-item label="文档标题">
        <el-input v-model="manualForm.docName" maxlength="200" placeholder="例如：请假审批 FAQ" />
      </el-form-item>
      <el-form-item label="内容格式">
        <el-select v-model="manualForm.fileFormat" class="w-40">
          <el-option label="Markdown (.md)" value="MD" />
          <el-option label="纯文本 (.txt)" value="TXT" />
        </el-select>
      </el-form-item>
      <el-form-item label="正文内容">
        <el-input
          v-model="manualForm.content"
          type="textarea"
          :rows="8"
          placeholder="请输入 FAQ 或业务说明正文..."
        />
      </el-form-item>
    </el-form>
  </AtengDialog>

  <AtengDialog
    v-model="chunkEditVisible"
    title="编辑切片正文（保存后重算向量）"
    width="560px"
    :confirm-loading="chunkSaving"
    @confirm="saveChunkEdit"
  >
    <el-input v-model="chunkContentDraft" type="textarea" :rows="10" />
  </AtengDialog>
</template>

<style scoped></style>
