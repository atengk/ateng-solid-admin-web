<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElNotification,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
  ElTooltip,
  type NotificationHandle,
} from 'element-plus';
import { Delete, Document, Plus } from '@element-plus/icons-vue';
import {
  AtengDictSelect,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { withDictPreload } from '@/utils/dict';
import { isGlobalHandledHttpError, resolveErrorMessage } from '@/utils/http';
import {
  deleteJobs,
  getJobClusterStatus,
  getJobPage,
  updateJobStatus,
  type JobClusterStatusVO,
  type JobInfoVO,
  type JobPageQuery,
  type JobTriggerAcceptedVO,
  type LocalJobStatus,
} from '../api/jobLocal';
import JobFormDrawer from '../components/JobFormDrawer.vue';
import JobLogDrawer from '../components/JobLogDrawer.vue';
import JobTriggerDialog from '../components/JobTriggerDialog.vue';
import {
  EDITABLE_TRIGGER_TYPE_OPTIONS,
  JOB_LOCAL_ENUM_CODES,
  MAX_BATCH_DELETE_COUNT,
  canDeleteJob,
  canEditJob,
  canToggleJobStatus,
  canTriggerJob,
  formatDurationMs,
  formatTriggerRule,
  isJobRuntimeUnavailable,
  resolveClusterLockTypeLabel,
  resolveJobLogStatusMeta,
  resolveJobSourceMeta,
  resolveRuntimeStateMeta,
  resolveSyncProviderLabel,
  resolveTenantModeLabel,
  resolveWorkerModeLabel,
} from '../jobLocalHelper';

/**
 * 平台轻量定时任务台账主视图（ext/job-local/index）：
 * - 顶部只读集群与异步微批日志队列监控条；
 * - 主台账支持 STATIC/DYNAMIC 来源区分、运行态异常警示、失败回滚启停开关及三弹层联动。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'ExtJobLocal' });

const STORAGE_KEY = 'ext:table:ext-job-local';
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;
const DEFAULT_HIDDEN_COLUMNS = ['id', 'tenantMode', 'createTime'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<JobInfoVO>>();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const clusterStatus = ref<JobClusterStatusVO | null>(null);
const clusterLoading = ref<boolean>(false);
const selectedRows = ref<JobInfoVO[]>([]);
const statusUpdatingId = ref<string>('');

const formDrawerVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeFormJobId = ref<string | undefined>(undefined);

const triggerDialogVisible = ref<boolean>(false);
const triggerTarget = ref<JobInfoVO | null>(null);

const logDrawerVisible = ref<boolean>(false);
const logDrawerJobName = ref<string | undefined>(undefined);

const notificationHandles: NotificationHandle[] = [];

const canUpdateJob = computed<boolean>(() => authStore.hasPermission('ext:job-local:update'));
const clusterDetailsTooltip = computed<string>(() => {
  if (!clusterStatus.value) {
    return '';
  }
  const ns = clusterStatus.value.namespace?.trim() || '默认(未隔离)';
  const topic = clusterStatus.value.clusterSyncTopic?.trim() || '--';
  const lockEnabled = clusterStatus.value.clusterLockEnabled ? '开启' : '关闭';
  return `命名空间: ${ns} | 同步频道: ${topic} | 全局锁开关: ${lockEnabled}`;
});
const hasRowActions = computed<boolean>(() =>
  authStore.hasPermission([
    'ext:job-local:trigger',
    'ext:job-local:log',
    'ext:job-local:update',
    'ext:job-local:delete',
  ]),
);

const pagination = usePagination<JobInfoVO, JobPageQuery>(
  params => withDictPreload(JOB_LOCAL_ENUM_CODES, () => getJobPage(params)),
  {
    defaultSize: 10,
    defaultParams: {
      jobName: undefined,
      jobSource: undefined,
      status: undefined,
      triggerType: undefined,
    },
  },
);

function asJobRow(row: unknown): JobInfoVO {
  return row as JobInfoVO;
}

function clearTableSelection(): void {
  selectedRows.value = [];
  tableRef.value?.clearSelection?.();
}

async function loadClusterStatus(): Promise<void> {
  clusterLoading.value = true;
  try {
    clusterStatus.value = await getJobClusterStatus();
  } catch {
    clusterStatus.value = null;
  } finally {
    clusterLoading.value = false;
  }
}

async function handleManualRefresh(): Promise<void> {
  await Promise.all([loadClusterStatus(), pagination.refresh()]);
}

function openCreateDrawer(): void {
  formMode.value = 'create';
  activeFormJobId.value = undefined;
  formDrawerVisible.value = true;
}

function openEditDrawer(row: JobInfoVO): void {
  if (!canEditJob(row)) {
    return;
  }
  formMode.value = 'edit';
  activeFormJobId.value = row.id;
  formDrawerVisible.value = true;
}

function openTriggerDialog(row: JobInfoVO): void {
  if (!canTriggerJob(row)) {
    return;
  }
  triggerTarget.value = row;
  triggerDialogVisible.value = true;
}

function openLogDrawerForJob(jobName?: string): void {
  logDrawerJobName.value = jobName?.trim() || undefined;
  logDrawerVisible.value = true;
}

async function handleToggleStatus(row: JobInfoVO, checked: boolean): Promise<void> {
  if (!canUpdateJob.value || !canToggleJobStatus(row) || statusUpdatingId.value === row.id) {
    return;
  }
  const previousStatus = row.status;
  const nextStatus: LocalJobStatus = checked ? 'RUNNING' : 'PAUSED';
  if (previousStatus === nextStatus) {
    return;
  }

  row.status = nextStatus;
  statusUpdatingId.value = row.id;
  try {
    await updateJobStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 'RUNNING' ? `已恢复任务【${row.jobName}】` : `已暂停任务【${row.jobName}】`,
    );
    await handleManualRefresh();
  } catch (error) {
    row.status = previousStatus;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveErrorMessage(error, '切换任务运行状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

function confirmAndDelete(
  targetIds: string | string[],
  confirmMessage: string,
  successMessage: string,
): void {
  void runConfirmedAction({
    title: '删除定时任务确认',
    message: confirmMessage,
    confirmButtonText: '确认删除',
    successMessage,
    errorFallback: '删除定时任务失败，请稍后重试',
    execute: () => deleteJobs(targetIds),
    onSuccess: async () => {
      clearTableSelection();
      await handleManualRefresh();
    },
  });
}

function handleDeleteSingle(row: JobInfoVO): void {
  if (!canDeleteJob(row)) {
    return;
  }
  confirmAndDelete(
    row.id,
    `确认软删除定时任务【${row.jobName}】吗？删除后调度节点将注销该任务且不再执行。`,
    `已删除定时任务【${row.jobName}】`,
  );
}

function handleBatchDelete(): void {
  if (selectedRows.value.length === 0) {
    return;
  }
  if (selectedRows.value.length > MAX_BATCH_DELETE_COUNT) {
    ElMessage.warning(
      `单次批量删除最多支持 ${MAX_BATCH_DELETE_COUNT} 条任务，当前已勾选 ${selectedRows.value.length} 条`,
    );
    return;
  }
  const activeStaticRows = selectedRows.value.filter(row => !canDeleteJob(row));
  if (activeStaticRows.length > 0) {
    ElMessage.warning('仍在运行纳管的静态注解任务禁止删除，请取消勾选后再试');
    return;
  }
  const ids = selectedRows.value.map(row => row.id);
  confirmAndDelete(
    ids,
    `确认批量删除已选中的 ${ids.length} 条定时任务吗？`,
    `已删除选中的 ${ids.length} 条定时任务`,
  );
}

function handleTriggered(accepted: JobTriggerAcceptedVO): void {
  void handleManualRefresh();
  let handle: NotificationHandle | undefined;
  handle = ElNotification.success({
    title: '手动触发已受理',
    duration: 5000,
    message: h('div', { class: 'flex flex-col gap-1.5 text-xs' }, [
      h('span', `任务【${accepted.jobName}】已投递至异步执行池`),
      h(
        ElButton,
        {
          type: 'primary',
          link: true,
          size: 'small',
          class: 'self-start px-0',
          'data-testid': 'job-local-trigger-goto-logs-btn',
          onClick: () => {
            handle?.close();
            openLogDrawerForJob(accepted.jobName);
          },
        },
        () => '前往查看执行日志 →',
      ),
    ]),
  });
  notificationHandles.push(handle);
}

function handleDrawerSaved(): void {
  void handleManualRefresh();
}

onMounted(() => {
  void loadClusterStatus();
});

onBeforeUnmount(() => {
  while (notificationHandles.length > 0) {
    notificationHandles.pop()?.close();
  }
});
</script>

<template>
  <section data-testid="job-local-page" :class="pageContainerClass">
    <div
      v-loading="clusterLoading"
      data-testid="job-local-cluster-bar"
      class="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-2.5 text-xs text-ink-secondary"
    >
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <el-tooltip
          v-if="clusterDetailsTooltip"
          :content="clusterDetailsTooltip"
          placement="bottom"
        >
          <span class="inline-flex cursor-help items-center gap-1.5">
            <span>节点：</span>
            <strong class="font-mono text-ink">{{ clusterStatus?.nodeId || '--' }}</strong>
          </span>
        </el-tooltip>
        <span v-else class="inline-flex items-center gap-1.5">
          <span>节点：</span>
          <strong class="font-mono text-ink">{{ clusterStatus?.nodeId || '--' }}</strong>
        </span>

        <span class="inline-flex items-center gap-1.5">
          <span>集群锁：</span>
          <strong class="text-ink">{{
            resolveClusterLockTypeLabel(clusterStatus?.clusterLockType)
          }}</strong>
          <el-tag
            v-if="clusterStatus?.clusterLockEnabled"
            size="small"
            :type="clusterStatus?.clusterLockAutoRenew ? 'success' : 'info'"
            effect="plain"
          >
            {{ clusterStatus?.clusterLockAutoRenew ? '自动续期' : '固定租约' }}
          </el-tag>
        </span>

        <span class="inline-flex items-center gap-1.5">
          <span>同步：</span>
          <el-tag
            size="small"
            :type="clusterStatus?.clusterSyncEnabled ? 'success' : 'info'"
            effect="plain"
          >
            {{ clusterStatus?.clusterSyncEnabled ? '开启' : '关闭' }}
          </el-tag>
          <span class="text-ink">
            {{ resolveSyncProviderLabel(clusterStatus?.clusterSyncProvider) }}
          </span>
        </span>

        <span class="inline-flex items-center gap-1.5 tabular-nums">
          <span>Worker：</span>
          <strong class="text-ink">{{ resolveWorkerModeLabel(clusterStatus?.workerMode) }}</strong>
          <span class="text-ink-secondary">
            ({{ clusterStatus?.activeExecutionCount ?? 0 }} 活跃 /
            {{ clusterStatus?.registeredJobCount ?? 0 }} 纳管)
          </span>
        </span>

        <span class="inline-flex items-center gap-1.5">
          <span>默认时区：</span>
          <strong class="font-mono text-ink">{{ clusterStatus?.zone || '--' }}</strong>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <span class="inline-flex items-center gap-1.5 tabular-nums">
          <span>异步日志队列：</span>
          <strong class="text-ink">
            {{ clusterStatus?.asyncLogQueueSize ?? 0 }} /
            {{ clusterStatus?.asyncLogQueueCapacity ?? 0 }}
          </strong>
        </span>
        <el-tag
          v-if="(clusterStatus?.asyncLogDroppedCount ?? 0) > 0"
          data-testid="job-local-cluster-dropped-warning"
          size="small"
          type="warning"
          effect="light"
        >
          队列溢出已丢弃 {{ clusterStatus?.asyncLogDroppedCount }} 条
        </el-tag>
      </div>
    </div>

    <AtengTable
      ref="tableRef"
      v-model:selected-rows="selectedRows"
      :pagination="pagination"
      data-testid="job-local-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无轻量定时任务"
      search-empty-description="未检索到匹配的定时任务"
      @refresh="loadClusterStatus"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="任务名称" prop="jobName">
            <el-input
              v-model="pagination.query.jobName"
              data-testid="job-local-query-name"
              clearable
              placeholder="请输入任务名称关键字"
            />
          </el-form-item>

          <el-form-item label="任务来源" prop="jobSource">
            <AtengDictSelect
              v-model="pagination.query.jobSource"
              data-testid="job-local-query-source"
              dict-code="jobSource"
              value-type="string"
              placeholder="全部来源"
            />
          </el-form-item>

          <el-form-item label="运行状态" prop="status">
            <AtengDictSelect
              v-model="pagination.query.status"
              data-testid="job-local-query-status"
              dict-code="localJobStatus"
              value-type="string"
              placeholder="全部状态"
            />
          </el-form-item>

          <el-form-item label="触发类型" prop="triggerType">
            <el-select
              v-model="pagination.query.triggerType"
              data-testid="job-local-query-trigger-type"
              clearable
              placeholder="全部触发类型"
            >
              <el-option
                v-for="item in EDITABLE_TRIGGER_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="'ext:job-local:create'"
          data-testid="job-local-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增动态任务
        </el-button>
        <el-button
          v-permission="'ext:job-local:log'"
          data-testid="job-local-logs-btn"
          :icon="Document"
          @click="openLogDrawerForJob()"
        >
          全部执行日志
        </el-button>
        <el-button
          v-permission="'ext:job-local:delete'"
          data-testid="job-local-batch-delete-btn"
          type="danger"
          plain
          :disabled="selectedRows.length === 0"
          :icon="Delete"
          @click="handleBatchDelete"
        >
          批量删除{{ selectedRows.length > 0 ? ` (${selectedRows.length})` : '' }}
        </el-button>
      </template>

      <el-table-column type="selection" width="46" align="center" />

      <el-table-column prop="id" label="任务 ID" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asJobRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="jobName" label="任务名称" min-width="190" show-overflow-tooltip>
        <template #default="{ row }">
          <div
            :data-testid="`job-local-row-${asJobRow(row).jobName}`"
            class="flex flex-wrap items-center gap-1.5"
          >
            <span class="font-medium text-ink">{{ asJobRow(row).jobName }}</span>
            <el-tag
              size="small"
              :type="resolveJobSourceMeta(asJobRow(row).jobSource).tagType"
              :effect="resolveJobSourceMeta(asJobRow(row).jobSource).effect"
            >
              {{ resolveJobSourceMeta(asJobRow(row).jobSource).label }}
            </el-tag>
            <el-tag
              v-if="isJobRuntimeUnavailable(asJobRow(row))"
              size="small"
              :type="resolveRuntimeStateMeta(asJobRow(row).runtimeState).tagType"
              :effect="resolveRuntimeStateMeta(asJobRow(row).runtimeState).effect"
            >
              {{ resolveRuntimeStateMeta(asJobRow(row).runtimeState).label }}
            </el-tag>
            <el-tag v-if="asJobRow(row).executing" size="small" type="primary" effect="plain">
              执行中
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="handlerDisplayName"
        label="处理器 / 描述"
        min-width="140"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <div class="flex flex-col text-xs leading-tight">
            <span v-if="asJobRow(row).handlerCode" class="font-medium text-ink">
              {{ asJobRow(row).handlerDisplayName || asJobRow(row).handlerCode }}
            </span>
            <span class="truncate text-ink-secondary">
              {{ asJobRow(row).description || '--' }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="triggerType" label="触发规则" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col text-xs leading-tight">
            <span class="font-mono text-ink">{{ formatTriggerRule(asJobRow(row)) }}</span>
            <span
              v-if="asJobRow(row).effectiveZone || asJobRow(row).zone"
              class="text-ink-secondary"
            >
              {{ asJobRow(row).effectiveZone || asJobRow(row).zone }}
              <span v-if="asJobRow(row).zone" class="text-[var(--solid-primary)]"> · 覆盖</span>
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="tenantMode" label="租户模态" width="120" align="center">
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveTenantModeLabel(asJobRow(row).tenantMode) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="88" align="center">
        <template #default="{ row }">
          <el-tag
            v-if="asJobRow(row).triggerType === 'MANUAL'"
            :data-testid="`job-local-manual-status-${asJobRow(row).jobName}`"
            size="small"
            type="info"
            effect="plain"
          >
            仅手动
          </el-tag>
          <el-switch
            v-else
            :data-testid="`job-local-status-switch-${asJobRow(row).jobName}`"
            :model-value="asJobRow(row).status === 'RUNNING'"
            :loading="statusUpdatingId === asJobRow(row).id"
            :disabled="!canUpdateJob || !canToggleJobStatus(asJobRow(row))"
            inline-prompt
            active-text="开"
            inactive-text="停"
            @change="val => handleToggleStatus(asJobRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="lastStatus" label="集群最近执行" min-width="176">
        <template #default="{ row }">
          <div v-if="asJobRow(row).lastFireTime" class="flex flex-col gap-0.5 text-xs">
            <div class="flex items-center gap-1.5">
              <el-tag
                v-if="asJobRow(row).lastStatus"
                size="small"
                :type="resolveJobLogStatusMeta(asJobRow(row).lastStatus).tagType"
                :effect="resolveJobLogStatusMeta(asJobRow(row).lastStatus).effect"
              >
                {{ resolveJobLogStatusMeta(asJobRow(row).lastStatus).label }}
              </el-tag>
              <span class="tabular-nums text-ink-secondary">
                {{ formatDurationMs(asJobRow(row).lastDurationMs) }}
              </span>
            </div>
            <span class="tabular-nums text-ink-secondary">{{ asJobRow(row).lastFireTime }}</span>
          </div>
          <span v-else class="text-xs text-ink-secondary">暂无执行记录</span>
        </template>
      </el-table-column>

      <el-table-column prop="nextExecutionTime" label="下次触发时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asJobRow(row).nextExecutionTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asJobRow(row).createTime || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="188" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-job-local-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              v-permission="'ext:job-local:trigger'"
              :data-testid="`job-local-trigger-btn-${asJobRow(row).jobName}`"
              type="primary"
              link
              size="small"
              :disabled="!canTriggerJob(asJobRow(row))"
              @click="openTriggerDialog(asJobRow(row))"
            >
              触发
            </el-button>

            <el-button
              v-permission="'ext:job-local:log'"
              :data-testid="`job-local-log-btn-${asJobRow(row).jobName}`"
              type="primary"
              link
              size="small"
              @click="openLogDrawerForJob(asJobRow(row).jobName)"
            >
              日志
            </el-button>

            <el-button
              v-permission="'ext:job-local:update'"
              :data-testid="`job-local-edit-btn-${asJobRow(row).jobName}`"
              type="primary"
              link
              size="small"
              :disabled="!canEditJob(asJobRow(row))"
              @click="openEditDrawer(asJobRow(row))"
            >
              编辑
            </el-button>

            <el-tooltip
              :disabled="canDeleteJob(asJobRow(row))"
              content="仍在调度纳管的静态注解任务不允许删除"
              placement="top"
            >
              <span class="inline-flex">
                <el-button
                  v-permission="'ext:job-local:delete'"
                  :data-testid="`job-local-delete-btn-${asJobRow(row).jobName}`"
                  type="danger"
                  link
                  size="small"
                  :disabled="!canDeleteJob(asJobRow(row))"
                  @click="handleDeleteSingle(asJobRow(row))"
                >
                  删除
                </el-button>
              </span>
            </el-tooltip>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <JobFormDrawer
      v-model="formDrawerVisible"
      :mode="formMode"
      :job-id="activeFormJobId"
      @saved="handleDrawerSaved"
    />

    <JobTriggerDialog
      v-model="triggerDialogVisible"
      :job="triggerTarget"
      @triggered="handleTriggered"
    />

    <JobLogDrawer v-model="logDrawerVisible" :initial-job-name="logDrawerJobName" />
  </section>
</template>

<style scoped>
.ext-job-local-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
