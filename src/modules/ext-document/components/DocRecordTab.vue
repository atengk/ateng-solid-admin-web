<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import {
  AtengDateRange,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  DEFAULT_RANGE_PICKER_TIME,
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  resetQueryDateRange,
} from '@/utils/dateRange';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  downloadDocRecordArtifact,
  getDocRecordPage,
  type DocRecordPageItemVO,
  type DocRecordPageQuery,
} from '../api/document';
import {
  ARTIFACT_CLEANED_OPTIONS,
  DOC_PERMS,
  OPERATION_TYPE_OPTIONS,
  RECORD_STATUS_OPTIONS,
  RETENTION_POLICY_OPTIONS,
  formatDocFileSize,
  resolveDocErrorMessage,
  resolveOperationTypeMeta,
  resolveRetentionLabel,
} from '../documentHelper';
import DocRecordDetailDrawer from './DocRecordDetailDrawer.vue';

/**
 * 文档生成与治理只读不可篡改台账页签（Tab 4）：
 * 无 record:list-all 权限时后端强制锁本人记录且前端隐藏操作人列；
 * 支持零凭据同源预览、5m 短链下载、一键带入二次治理与详情审计抽屉。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocRecordTab' });

defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'preview', record: DocRecordPageItemVO): void;
  (e: 'regovern', record: DocRecordPageItemVO): void;
}>();

const STORAGE_KEY = 'ext:table:ext-doc-records';
const DEFAULT_HIDDEN_COLUMNS = [
  'id',
  'templateCode',
  'retentionPolicy',
  'artifactFileSize',
  'pageCount',
  'durationMs',
  'traceId',
] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<DocRecordPageItemVO>>();
const downloadingId = ref<string>('');
const detailVisible = ref<boolean>(false);
const activeRecordId = ref<string | undefined>(undefined);

const canListAll = computed<boolean>(() => authStore.hasPermission(DOC_PERMS.RECORD_LIST_ALL));
const canExecuteGovern = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.GOVERN_EXECUTE),
);

const pagination = usePagination<DocRecordPageItemVO, DocRecordPageQuery>(
  params => getDocRecordPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      recordNo: undefined,
      operationType: undefined,
      keyword: undefined,
      status: undefined,
      retentionPolicy: undefined,
      artifactCleaned: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const dateRangeBinding = createDateTimeRangeBinding(pagination.query);
const timeShortcuts = buildDateTimeShortcuts();

function asRecordRow(row: unknown): DocRecordPageItemVO {
  return row as DocRecordPageItemVO;
}

function handleResetQuery(): void {
  resetQueryDateRange(pagination.query);
}

function openDetailDrawer(row: DocRecordPageItemVO): void {
  activeRecordId.value = row.id;
  detailVisible.value = true;
}

async function handleDownload(row: DocRecordPageItemVO): Promise<void> {
  if (!row.canDownload || row.artifactCleaned || downloadingId.value === row.id) {
    return;
  }
  downloadingId.value = row.id;
  try {
    await downloadDocRecordArtifact(row.id, row.artifactFilename);
    ElMessage.success(`已触发下载：${row.artifactFilename || row.recordNo}`);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '签发下载短链失败，请稍后重试'));
    }
  } finally {
    downloadingId.value = '';
  }
}

async function refresh(): Promise<void> {
  await pagination.refresh();
}

defineExpose({ refresh });
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="doc-record-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无文档处理与治理记录"
      search-empty-description="未检索到匹配的处理记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleResetQuery"
        >
          <el-form-item label="记录编号" prop="recordNo">
            <el-input
              v-model="pagination.query.recordNo"
              clearable
              class="font-mono-data"
              placeholder="请输入记录号"
            />
          </el-form-item>

          <el-form-item label="操作类型" prop="operationType">
            <el-select v-model="pagination.query.operationType" clearable placeholder="全部类型">
              <el-option
                v-for="item in OPERATION_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键词" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              clearable
              placeholder="模板名 / 源或产物文件名"
            />
          </el-form-item>

          <el-form-item label="执行状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in RECORD_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="保留策略" prop="retentionPolicy">
            <el-select v-model="pagination.query.retentionPolicy" clearable placeholder="全部策略">
              <el-option
                v-for="item in RETENTION_POLICY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="产物状态" prop="artifactCleaned">
            <el-select v-model="pagination.query.artifactCleaned" clearable placeholder="全部">
              <el-option
                v-for="item in ARTIFACT_CLEANED_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="创建时间" prop="beginTime">
            <AtengDateRange
              v-model="dateRangeBinding"
              :name="['beginTime', 'endTime']"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="DEFAULT_RANGE_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="记录 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asRecordRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="recordNo" label="记录编号" width="146" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-medium text-ink">
            {{ asRecordRow(row).recordNo }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="operationType"
        label="操作类型"
        width="106"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveOperationTypeMeta(asRecordRow(row).operationType).tagType"
            effect="light"
          >
            {{ resolveOperationTypeMeta(asRecordRow(row).operationType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="artifactFilename"
        label="产物 / 源文件名"
        min-width="136"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span>
            {{ asRecordRow(row).artifactFilename || asRecordRow(row).sourceFilename || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="templateCode" label="模板编码" width="132" show-overflow-tooltip />

      <el-table-column
        v-if="canListAll"
        prop="operatorUsername"
        label="操作人"
        width="92"
        show-overflow-tooltip
      />

      <el-table-column
        prop="retentionPolicy"
        label="保留期"
        width="88"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveRetentionLabel(asRecordRow(row).retentionPolicy) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="artifactCleaned"
        label="产物状态"
        width="84"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asRecordRow(row).artifactCleaned ? 'info' : 'success'"
            effect="plain"
          >
            {{ asRecordRow(row).artifactCleaned ? '已清理' : '有效' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="printCount" label="打印次数" width="78" align="right">
        <template #default="{ row }">
          <span
            :data-testid="`doc-record-print-count-${asRecordRow(row).id}`"
            class="tabular-nums text-xs"
            :class="
              (asRecordRow(row).printCount ?? 0) > 0
                ? 'font-medium text-ink'
                : 'text-ink-secondary'
            "
          >
            {{ asRecordRow(row).printCount ?? 0 }} 次
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="lastPrintedAt" label="末次打印时间" width="144">
        <template #default="{ row }">
          <span
            :data-testid="`doc-record-last-printed-at-${asRecordRow(row).id}`"
            class="tabular-nums text-xs text-ink-secondary"
          >
            {{ asRecordRow(row).lastPrintedAt || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="artifactFileSize" label="大小" width="84" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ formatDocFileSize(asRecordRow(row).artifactFileSize) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="pageCount" label="页数" width="64" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRecordRow(row).pageCount }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="durationMs" label="耗时" width="84" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRecordRow(row).durationMs }}ms
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="traceId" label="追踪号" width="144" show-overflow-tooltip />

      <el-table-column prop="createTime" label="创建时间" width="144">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRecordRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="212" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-doc-rec-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              :data-testid="`doc-record-preview-btn-${asRecordRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :disabled="!asRecordRow(row).canPreview || asRecordRow(row).artifactCleaned"
              @click="emit('preview', asRecordRow(row))"
            >
              预览
            </el-button>
            <el-button
              :data-testid="`doc-record-download-btn-${asRecordRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :loading="downloadingId === asRecordRow(row).id"
              :disabled="!asRecordRow(row).canDownload || asRecordRow(row).artifactCleaned"
              @click="handleDownload(asRecordRow(row))"
            >
              下载
            </el-button>
            <el-button
              v-if="canExecuteGovern && asRecordRow(row).canRegovern"
              :data-testid="`doc-record-regovern-btn-${asRecordRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="emit('regovern', asRecordRow(row))"
            >
              二次治理
            </el-button>
            <el-button
              native-type="button"
              type="info"
              link
              size="small"
              @click="openDetailDrawer(asRecordRow(row))"
            >
              详情
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <DocRecordDetailDrawer v-model="detailVisible" :record-id="activeRecordId" />
  </div>
</template>

<style scoped>
.ext-doc-rec-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
