<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElTableColumn,
  ElTag,
  type FormInstance,
} from 'element-plus';
import { Delete } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDialog,
  AtengDictSelect,
  AtengDrawer,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { withDictPreload } from '@/utils/dict';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  cleanJobLogs,
  getJobLogPage,
  type JobLogPageQuery,
  type JobLogVO,
} from '../api/jobLocal';
import {
  LOG_QUERY_PICKER_TIME,
  buildLogTimeShortcuts,
  createLogTimeRangeBinding,
  formatDurationMs,
  resetLogDateRange,
  resolveJobLogStatusMeta,
  resolveTriggerTypeLabel,
} from '../jobLocalHelper';
import JobLogDetailDialog from './JobLogDetailDialog.vue';

/**
 * 定时任务执行历史日志抽屉（880px）：
 * - 支持预填锁定任务名或一键清除切回平台全局视角检索；
 * - 列表不含大文本堆栈/日志，点击行或详情按钮按需加载；
 * - 集成受权限与 1~365 天保留约束的手工清理过期日志弹窗。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'JobLogDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 可选预填任务唯一名称（传空进入全局执行日志视图）。 */
  initialJobName?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const STORAGE_KEY = 'ext:table:ext-job-local-log';
const QUERY_COLS = { xs: 1, sm: 2, md: 3, lg: 3, xl: 3 } as const;
const authStore = useAuthStore();
const showTenantFilter = computed<boolean>(() => Boolean(authStore.tenantEnabled));
const tableRef = ref<AtengTableInstance<JobLogVO>>();

const pagination = usePagination<JobLogVO, JobLogPageQuery>(
  params => withDictPreload(['jobLogStatus', 'localJobTriggerType'], () => getJobLogPage(params)),
  {
    manual: true,
    defaultSize: 10,
    defaultParams: {
      jobName: undefined,
      status: undefined,
      triggerType: undefined,
      traceId: undefined,
      nodeId: undefined,
      executionTenantId: undefined,
      fireTimeStart: undefined,
      fireTimeEnd: undefined,
    },
  },
);

const timeRange = createLogTimeRangeBinding(pagination.query);
const timeShortcuts = buildLogTimeShortcuts();

const detailDialogVisible = ref<boolean>(false);
const activeLogId = ref<string | undefined>(undefined);

const cleanDialogVisible = ref<boolean>(false);
const cleanFormRef = ref<FormInstance>();
const cleanSubmitError = ref<string>('');
const cleanForm = reactive<{ retentionDays: number }>({
  retentionDays: 30,
});

function asLogRow(row: unknown): JobLogVO {
  return row as JobLogVO;
}

function handleQueryReset(): void {
  resetLogDateRange(pagination.query);
}

function clearJobNameFilter(): void {
  pagination.query.jobName = undefined;
  void pagination.refresh();
}

function openLogDetail(row: JobLogVO): void {
  activeLogId.value = row.id;
  detailDialogVisible.value = true;
}

function openCleanDialog(): void {
  cleanSubmitError.value = '';
  cleanForm.retentionDays = 30;
  cleanDialogVisible.value = true;
}

async function handleBeforeCleanConfirm(): Promise<boolean> {
  cleanSubmitError.value = '';
  const days = Number(cleanForm.retentionDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    cleanSubmitError.value = '保留天数必须为 1 ~ 365 之间的整数';
    return false;
  }
  try {
    const result = await cleanJobLogs(days);
    ElMessage.success(
      result.batchLimitReached
        ? `本轮已分批物理删除 ${result.deletedCount} 条过期日志（已达单轮批数上限，可再次执行）`
        : `已完成清理，共物理删除 ${result.deletedCount} 条过期日志`,
    );
    await pagination.refresh();
    return true;
  } catch (error) {
    const message = resolveContextualErrorMessage(error, '清理历史日志失败，请稍后重试');
    cleanSubmitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
    }
    return false;
  }
}

watch(
  () => [props.modelValue, props.initialJobName] as const,
  ([opened, initialJobName]) => {
    if (!opened) {
      return;
    }
    pagination.query.jobName = initialJobName?.trim() || undefined;
    pagination.query.status = undefined;
    pagination.query.triggerType = undefined;
    pagination.query.traceId = undefined;
    pagination.query.nodeId = undefined;
    pagination.query.executionTenantId = undefined;
    resetLogDateRange(pagination.query);
    void pagination.refresh();
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="定时任务执行日志"
    size="880px"
    :show-confirm="false"
    cancel-text="关闭"
  >
    <div data-testid="job-local-log-drawer" class="flex flex-col gap-3">
      <div
        v-if="pagination.query.jobName"
        data-testid="job-local-log-scope-banner"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs"
      >
        <span class="text-ink-secondary">
          当前仅查看任务 <strong class="text-ink">{{ pagination.query.jobName }}</strong> 的执行历史
        </span>
        <el-button link type="primary" size="small" @click="clearJobNameFilter">
          查看全部任务日志
        </el-button>
      </div>

      <AtengTable
        ref="tableRef"
        :pagination="pagination"
        data-testid="job-local-log-table"
        row-key="id"
        :storage-key="STORAGE_KEY"
        :auto-height="false"
        empty-description="暂无定时任务执行记录"
        search-empty-description="未检索到匹配的执行日志"
        @row-click="(row: unknown) => openLogDetail(asLogRow(row))"
      >
        <template #query>
          <AtengQueryForm
            :model="pagination.query"
            :cols="QUERY_COLS"
            :default-collapsed="false"
            :loading-delay="QUERY_FORM_LOADING_DELAY"
            @reset="handleQueryReset"
          >
            <el-form-item label="任务名称" prop="jobName">
              <el-input
                v-model="pagination.query.jobName"
                data-testid="job-local-log-query-job-name"
                clearable
                placeholder="任务名关键字"
              />
            </el-form-item>

            <el-form-item label="执行终态" prop="status">
              <AtengDictSelect
                v-model="pagination.query.status"
                data-testid="job-local-log-query-status"
                dict-code="jobLogStatus"
                value-type="string"
                placeholder="全部终态"
              />
            </el-form-item>

            <el-form-item label="触发来源" prop="triggerType">
              <AtengDictSelect
                v-model="pagination.query.triggerType"
                data-testid="job-local-log-query-trigger-type"
                dict-code="localJobTriggerType"
                value-type="string"
                placeholder="全部来源"
              />
            </el-form-item>

            <el-form-item label="TraceId" prop="traceId">
              <el-input
                v-model="pagination.query.traceId"
                data-testid="job-local-log-query-trace-id"
                clearable
                placeholder="精确链路追踪 ID"
              />
            </el-form-item>

            <el-form-item label="执行节点" prop="nodeId">
              <el-input
                v-model="pagination.query.nodeId"
                data-testid="job-local-log-query-node-id"
                clearable
                placeholder="执行节点标识关键字"
              />
            </el-form-item>

            <el-form-item v-if="showTenantFilter" label="执行租户" prop="executionTenantId">
              <el-input
                v-model="pagination.query.executionTenantId"
                data-testid="job-local-log-query-tenant-id"
                clearable
                placeholder="精确目标租户 ID"
              />
            </el-form-item>

            <el-form-item label="触发时间" prop="fireTimeStart">
              <AtengDateRange
                v-model="timeRange"
                :name="['fireTimeStart', 'fireTimeEnd']"
                data-testid="job-local-log-query-time"
                type="datetimerange"
                range-separator="至"
                start-placeholder="开始时刻"
                end-placeholder="结束时刻"
                value-format="YYYY-MM-DD HH:mm:ss"
                format="YYYY-MM-DD HH:mm:ss"
                :default-time="LOG_QUERY_PICKER_TIME"
                :shortcuts="timeShortcuts"
                clearable
              />
            </el-form-item>
          </AtengQueryForm>
        </template>

        <template #toolbar-left>
          <el-button
            v-permission="'ext:job-local:delete'"
            data-testid="job-local-log-clean-btn"
            type="danger"
            plain
            :icon="Delete"
            @click="openCleanDialog"
          >
            清理过期日志
          </el-button>
        </template>

        <el-table-column prop="jobName" label="任务名称" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-medium text-ink">{{ asLogRow(row).jobName }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="status" label="终态" width="104" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="resolveJobLogStatusMeta(asLogRow(row).status).tagType"
              :effect="resolveJobLogStatusMeta(asLogRow(row).status).effect"
            >
              {{ resolveJobLogStatusMeta(asLogRow(row).status).label }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column prop="triggerType" label="触发来源" width="104" align="center">
          <template #default="{ row }">
            <span class="text-xs text-ink-secondary">
              {{ resolveTriggerTypeLabel(asLogRow(row).triggerType) }}
            </span>
          </template>
        </el-table-column>

        <el-table-column prop="fireTime" label="触发时间" width="164">
          <template #default="{ row }">
            <span class="tabular-nums">{{ asLogRow(row).fireTime || '--' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="durationMs" label="耗时" width="90" align="right">
          <template #default="{ row }">
            <span class="tabular-nums">{{ formatDurationMs(asLogRow(row).durationMs) }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="traceId" label="TraceId" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono text-xs text-ink-secondary">{{ asLogRow(row).traceId }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="nodeId" label="执行节点" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono text-xs text-ink-secondary">{{ asLogRow(row).nodeId || '--' }}</span>
          </template>
        </el-table-column>

        <el-table-column
          v-if="showTenantFilter"
          prop="executionTenantId"
          label="执行租户"
          width="96"
          align="center"
        >
          <template #default="{ row }">
            <span class="font-mono text-xs text-ink-secondary">
              {{ asLogRow(row).executionTenantId || '--' }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="84" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              :data-testid="`job-local-log-detail-btn-${asLogRow(row).id}`"
              type="primary"
              link
              size="small"
              @click.stop="openLogDetail(asLogRow(row))"
            >
              详情
            </el-button>
          </template>
        </el-table-column>
      </AtengTable>
    </div>

    <JobLogDetailDialog v-model="detailDialogVisible" :log-id="activeLogId" />

    <AtengDialog
      v-model="cleanDialogVisible"
      title="分批清理过期执行日志"
      width="440px"
      confirm-text="执行清理"
      :form-ref="cleanFormRef"
      :before-confirm="handleBeforeCleanConfirm"
    >
      <div class="flex flex-col gap-3">
        <FormErrorBanner :message="cleanSubmitError" test-id="job-local-log-clean-error" />

        <p class="text-xs leading-relaxed text-ink-secondary">
          物理清理早于指定保留天数的历史记录（受单轮有界分批限制，不支持传入 0 天清空全表）。
        </p>

        <el-form ref="cleanFormRef" :model="cleanForm" label-width="104px">
          <el-form-item label="保留最近天数">
            <div class="flex items-center gap-2">
              <el-input-number
                v-model="cleanForm.retentionDays"
                data-testid="job-local-log-clean-days-input"
                :min="1"
                :max="365"
                :precision="0"
              />
              <span class="text-xs text-ink-secondary">天（1 ~ 365）</span>
            </div>
          </el-form-item>
        </el-form>
      </div>
    </AtengDialog>
  </AtengDrawer>
</template>

<style scoped></style>
