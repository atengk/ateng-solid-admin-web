<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElButton, ElEmpty, ElTabPane, ElTabs, ElTag, type TabPaneName } from 'element-plus';
import { CircleCheck, Warning } from '@element-plus/icons-vue';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  getDocCapabilities,
  type DocCapabilitiesVO,
  type DocOperationResultVO,
  type DocRecordPageItemVO,
} from '../api/document';
import { DEFAULT_DOC_CAPABILITIES, DOC_PERMS } from '../documentHelper';
import DocGovernWorkbenchTab from '../components/DocGovernWorkbenchTab.vue';
import DocRecordPreviewDialog from '../components/DocRecordPreviewDialog.vue';
import DocRecordTab from '../components/DocRecordTab.vue';
import DocSealTab from '../components/DocSealTab.vue';
import DocTemplateTab from '../components/DocTemplateTab.vue';

/**
 * 文档中心单页四 Tab 控制台（ext/document/index · 菜单 63000）：
 * 统一承载文档模板管理、视觉印章库、PDF 治理工作台与生成/治理只读台账，
 * 启动时探测运行时 Gotenberg 与异步批量能力，支持跨 Tab 二次治理联动与同源零凭据预览。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtDocument' });

type DocumentTabKey = 'templates' | 'seals' | 'govern' | 'records';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canQueryTemplate = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.TEMPLATE_QUERY),
);
const canQuerySeal = computed<boolean>(() => authStore.hasPermission(DOC_PERMS.SEAL_QUERY));
const canAccessGovern = computed<boolean>(
  () =>
    authStore.hasPermission(DOC_PERMS.GOVERN_EXECUTE) ||
    authStore.hasPermission(DOC_PERMS.GOVERN_DECRYPT),
);
const canQueryRecord = computed<boolean>(() => authStore.hasPermission(DOC_PERMS.RECORD_QUERY));
const canProbeCapabilities = computed<boolean>(
  () => canQueryTemplate.value || authStore.hasPermission(DOC_PERMS.GOVERN_EXECUTE),
);

const availableTabs = computed<DocumentTabKey[]>(() => {
  const tabs: DocumentTabKey[] = [];
  if (canQueryTemplate.value) {
    tabs.push('templates');
  }
  if (canQuerySeal.value) {
    tabs.push('seals');
  }
  if (canAccessGovern.value) {
    tabs.push('govern');
  }
  if (canQueryRecord.value) {
    tabs.push('records');
  }
  return tabs;
});

const activeTab = ref<DocumentTabKey>('templates');
const visitedTabs = reactive<Set<DocumentTabKey>>(new Set());
const capabilities = ref<DocCapabilitiesVO>({ ...DEFAULT_DOC_CAPABILITIES });
const capabilitiesLoaded = ref<boolean>(false);

const recordTabRef = ref<InstanceType<typeof DocRecordTab>>();
const pendingRegovernRecord = ref<DocRecordPageItemVO | null>(null);

const previewVisible = ref<boolean>(false);
const previewRecord = ref<DocRecordPageItemVO | null>(null);

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'templates';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as DocumentTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function loadCapabilities(): Promise<void> {
  if (!canProbeCapabilities.value) {
    capabilitiesLoaded.value = true;
    return;
  }
  try {
    const data = await getDocCapabilities();
    if (data) {
      capabilities.value = { ...DEFAULT_DOC_CAPABILITIES, ...data };
    }
  } catch {
    capabilities.value = { ...DEFAULT_DOC_CAPABILITIES };
  } finally {
    capabilitiesLoaded.value = true;
  }
}

function buildPreviewRecordFromResult(result: DocOperationResultVO): DocRecordPageItemVO {
  return {
    id: result.recordId,
    recordNo: result.recordNo,
    operationType: result.operationType,
    operatorUserId: authStore.user?.userId ?? '0',
    operatorUsername: authStore.user?.username ?? '',
    artifactFilename: result.filename,
    artifactContentType: result.contentType,
    artifactFileSize: result.fileSize,
    artifactSha256: result.sha256,
    pageCount: result.pageCount,
    retentionPolicy: result.retentionPolicy,
    artifactExpireTime: result.artifactExpireTime ?? null,
    artifactCleaned: false,
    status: 'SUCCESS',
    durationMs: 0,
    createTime: '',
    canPreview: true,
    canDownload: true,
    canRegovern: result.contentType.toLowerCase().includes('pdf'),
  };
}

function openPreviewForRecord(record: DocRecordPageItemVO): void {
  previewRecord.value = record;
  previewVisible.value = true;
}

function openPreviewForResult(result: DocOperationResultVO): void {
  openPreviewForRecord(buildPreviewRecordFromResult(result));
}

async function handleRecordCreated(): Promise<void> {
  if (visitedTabs.has('records') && recordTabRef.value) {
    await recordTabRef.value.refresh();
  }
}

function handleRegovernFromRecord(record: DocRecordPageItemVO): void {
  if (!canAccessGovern.value) {
    return;
  }
  pendingRegovernRecord.value = record;
  activeTab.value = 'govern';
  visitedTabs.add('govern');
}

function handleRegovernConsumed(): void {
  pendingRegovernRecord.value = null;
}

watch(
  availableTabs,
  () => {
    syncActiveTabWithPermissions();
  },
  { immediate: true },
);

onMounted(() => {
  syncActiveTabWithPermissions();
  void loadCapabilities();
});
</script>

<template>
  <section data-testid="ext-document-page" :class="pageContainerClass">
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-3"
    >
      <div class="flex flex-col gap-0.5">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="m-0 text-base font-semibold text-ink">文档中心</h1>
          <el-tag
            data-testid="ext-document-gotenberg-badge"
            size="small"
            :type="capabilities.pdfConvertAvailable ? 'success' : 'warning'"
            effect="light"
          >
            <span class="inline-flex items-center gap-1">
              <CircleCheck v-if="capabilities.pdfConvertAvailable" class="h-3.5 w-3.5" aria-hidden="true" />
              <Warning v-else class="h-3.5 w-3.5" aria-hidden="true" />
              {{ capabilities.pdfConvertAvailable ? '转 PDF 服务已就绪' : '未连接 Gotenberg' }}
            </span>
          </el-tag>
        </div>
        <p class="m-0 text-xs text-ink-secondary">
          <template v-if="capabilitiesLoaded && !capabilities.pdfConvertAvailable">
            当前未连接外置文档转换器，Word 套打仅输出 .docx，纯 PDF 治理不受影响。
          </template>
          <template v-else>
            安全禁用表达式套打、双域视觉印章、固定六步 PDF 保护治理与三档正交归档台账。
          </template>
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
        <el-tag size="small" type="info" effect="plain">
          {{
            capabilities.asyncBatchAvailable
              ? `异步批量上限 ${capabilities.asyncBatchMaxCount} 份`
              : `同步批量上限 ${capabilities.syncBatchMaxCount} 份`
          }}
        </el-tag>
        <el-button
          v-if="canProbeCapabilities"
          native-type="button"
          size="small"
          plain
          @click="loadCapabilities"
        >
          刷新能力状态
        </el-button>
      </div>
    </header>

    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无文档中心访问权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="ext-document-tabs"
      class="ext-document-tabs"
      :class="{ 'ext-document-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canQueryTemplate" name="templates">
        <template #label>
          <span data-testid="ext-document-tab-templates">文档模板管理</span>
        </template>
        <DocTemplateTab
          v-if="visitedTabs.has('templates')"
          :capabilities="capabilities"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @record-created="handleRecordCreated"
          @preview-result="openPreviewForResult"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQuerySeal" name="seals">
        <template #label>
          <span data-testid="ext-document-tab-seals">视觉印章库</span>
        </template>
        <DocSealTab
          v-if="visitedTabs.has('seals')"
          :capabilities="capabilities"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canAccessGovern" name="govern">
        <template #label>
          <span data-testid="ext-document-tab-govern">PDF 治理工作台</span>
        </template>
        <DocGovernWorkbenchTab
          v-if="visitedTabs.has('govern')"
          :capabilities="capabilities"
          :initial-source-record="pendingRegovernRecord"
          @initial-source-consumed="handleRegovernConsumed"
          @record-created="handleRecordCreated"
          @preview-result="openPreviewForResult"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQueryRecord" name="records">
        <template #label>
          <span data-testid="ext-document-tab-records">生成与治理台账</span>
        </template>
        <DocRecordTab
          v-if="visitedTabs.has('records')"
          ref="recordTabRef"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @preview="openPreviewForRecord"
          @regovern="handleRegovernFromRecord"
        />
      </el-tab-pane>
    </el-tabs>

    <DocRecordPreviewDialog
      v-model="previewVisible"
      :record="previewRecord"
      :max-preview-bytes="capabilities.maxPdfInputBytes"
    />
  </section>
</template>

<style scoped>
.ext-document-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-document-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-document-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-document-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-document-tabs--stacked,
.ext-document-tabs--stacked :deep(.el-tabs__content),
.ext-document-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
