<script setup lang="ts">
import { watch } from 'vue';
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
import { Refresh } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getMyTaskPage,
  type MyTaskPageQuery,
  type TaskHandlerMetaVO,
  type TaskItemVO,
} from '../api/task';
import {
  cancelTaskAndRefresh,
  rerunTaskAndAttach,
  useTaskCenter,
} from '../composables/useTaskCenter';
import {
  buildTaskTimeShortcuts,
  clampTaskProgress,
  createTaskTimeRangeBinding,
  downloadTaskArtifactSafely,
  formatTaskDuration,
  isActiveTaskStatus,
  resetTaskDateRange,
  resolveTaskStatusMeta,
  resolveTaskTypeMeta,
  TASK_QUERY_PICKER_TIME,
  TASK_STATUS_OPTIONS,
  TASK_TYPE_OPTIONS,
} from '../taskCenterHelper';

/**
 * 异步任务中心「我的任务」页签（Tab 1）：
 * 严格隔离本人当前工作租户任务台账，支持编码/类型/状态/关键字/时间筛选及详情、取消、安全直链下载与不可变重跑。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'MyTaskTab' });

defineProps<{
  /** 当前用户有权发起的处理器列表（用于任务编码下拉筛选）。 */
  handlerOptions: readonly TaskHandlerMetaVO[];
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'open-detail', taskId: string): void;
}>();

const STORAGE_KEY = 'ext:table:ext-task-center-my';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'taskCode', 'createTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const tenantStore = useTenantStore();
const { lastCompletedRevision } = useTaskCenter();

const pagination = usePagination<TaskItemVO, MyTaskPageQuery>(params => getMyTaskPage(params), {
  defaultSize: 10,
  defaultParams: {
    taskCode: undefined,
    taskType: undefined,
    status: undefined,
    keyword: undefined,
    beginTime: undefined,
    endTime: undefined,
  },
});

const timeRange = createTaskTimeRangeBinding(pagination.query);
const timeShortcuts = buildTaskTimeShortcuts();

function asTaskRow(row: unknown): TaskItemVO {
  return row as TaskItemVO;
}

function handleQueryReset(): void {
  resetTaskDateRange(pagination.query);
}

async function handleDownload(row: TaskItemVO): Promise<void> {
  if (!row.canDownload) {
    return;
  }
  try {
    await downloadTaskArtifactSafely(row.id);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发下载链接失败，请稍后重试'));
    }
  }
}

async function handleCancel(row: TaskItemVO): Promise<void> {
  if (!row.canCancel) {
    return;
  }
  await runConfirmedAction({
    title: '取消异步任务确认',
    message: `确认取消任务【${row.taskName}】吗？`,
    confirmButtonText: '确认取消',
    successMessage: '已提交任务取消指令',
    errorFallback: '取消异步任务失败，请稍后重试',
    execute: () => cancelTaskAndRefresh(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleRerun(row: TaskItemVO): Promise<void> {
  if (!row.canRerun) {
    return;
  }
  await runConfirmedAction({
    title: '不可变重跑确认',
    message: `确认按任务【${row.taskName}】原参数新建一条重跑任务吗？`,
    confirmButtonText: '确认重跑',
    successMessage: '已创建重跑任务并开始执行',
    errorFallback: '重跑异步任务失败，请稍后重试',
    execute: async () => {
      await rerunTaskAndAttach(row.id);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

watch(lastCompletedRevision, () => {
  void pagination.refresh();
});

watch(
  () => tenantStore.activeTenantId,
  () => {
    if (!tenantStore.switching) {
      void pagination.refresh();
    }
  },
);

defineExpose({
  refresh: () => pagination.refresh(),
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      data-testid="task-center-my-table"
      :pagination="pagination"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无个人异步任务记录"
      search-empty-description="未检索到匹配的个人任务"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item label="任务编码" prop="taskCode">
            <el-select v-model="pagination.query.taskCode" clearable placeholder="全部任务编码">
              <el-option
                v-for="item in handlerOptions"
                :key="item.taskCode"
                :label="`${item.displayName} (${item.taskCode})`"
                :value="item.taskCode"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="任务类型" prop="taskType">
            <el-select v-model="pagination.query.taskType" clearable placeholder="全部类型">
              <el-option
                v-for="item in TASK_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="执行状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in TASK_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键字" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              clearable
              placeholder="任务名称或源文件名"
            />
          </el-form-item>

          <el-form-item label="创建时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="TASK_QUERY_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="任务 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asTaskRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="taskCode" label="任务编码" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asTaskRow(row).taskCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="taskName" label="任务名称" min-width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asTaskRow(row).taskName }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="taskType" label="类型" width="120" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveTaskTypeMeta(asTaskRow(row).taskType).tagType">
            {{ resolveTaskTypeMeta(asTaskRow(row).taskType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="progress" label="进度" width="148">
        <template #default="{ row }">
          <div class="flex items-center gap-2">
            <progress
              class="table-task-progress"
              :data-status="asTaskRow(row).status"
              max="100"
              :value="
                asTaskRow(row).status === 'PENDING'
                  ? undefined
                  : clampTaskProgress(asTaskRow(row).progress)
              "
              :aria-label="`${asTaskRow(row).taskName} 进度 ${clampTaskProgress(asTaskRow(row).progress)}%`"
            />
            <span class="w-9 shrink-0 text-right tabular-nums font-mono-data text-xs text-ink-secondary">
              {{ clampTaskProgress(asTaskRow(row).progress) }}%
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="totalCount" label="计数(总/成/败)" width="156" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">
            {{ asTaskRow(row).totalCount }} /
            <span class="text-[var(--solid-success)]">{{ asTaskRow(row).successCount }}</span> /
            <span :class="asTaskRow(row).failCount > 0 ? 'text-[var(--solid-danger)] font-medium' : ''">
              {{ asTaskRow(row).failCount }}
            </span>
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="104" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveTaskStatusMeta(asTaskRow(row).status).tagType">
            {{ resolveTaskStatusMeta(asTaskRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="startedAt" label="耗时" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{
              isActiveTaskStatus(asTaskRow(row).status)
                ? '进行中'
                : formatTaskDuration(asTaskRow(row).startedAt, asTaskRow(row).finishedAt)
            }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="finishedAt" label="完成时间" width="158">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asTaskRow(row).finishedAt || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="160">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asTaskRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="216" fixed="right" align="center">
        <template #default="{ row }">
          <div class="task-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              :data-testid="`task-center-detail-btn-${asTaskRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="emit('open-detail', asTaskRow(row).id)"
            >
              详情
            </el-button>
            <el-button
              v-if="asTaskRow(row).canDownload"
              :data-testid="`task-center-download-btn-${asTaskRow(row).id}`"
              type="success"
              link
              size="small"
              @click="handleDownload(asTaskRow(row))"
            >
              下载
            </el-button>
            <el-button
              v-if="asTaskRow(row).canRerun"
              :data-testid="`task-center-rerun-btn-${asTaskRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="handleRerun(asTaskRow(row))"
            >
              重跑
            </el-button>
            <el-button
              v-if="asTaskRow(row).canCancel"
              :data-testid="`task-center-cancel-btn-${asTaskRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleCancel(asTaskRow(row))"
            >
              取消
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>
  </div>
</template>

<style scoped>
.task-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.table-task-progress {
  --task-progress-fill: var(--solid-primary);
  --task-indeterminate-size: 32%;
  --task-indeterminate-duration: 1.5s;
  --task-progress-animation: revert-rule;
  appearance: none;
  border: 0 solid;
  border-radius: 9999px;
  flex: 1 1 0%;
  min-inline-size: 0;
  inline-size: 100%;
  block-size: 6px;
  overflow: clip;
  background-color: var(--solid-border);
  box-shadow: inset 0 1px 1px rgb(15 23 42 / 0.06);
  container-type: inline-size;
}

.table-task-progress[data-status='SUCCESS'] {
  --task-progress-fill: var(--solid-success);
}

.table-task-progress[data-status='PARTIAL_SUCCESS'] {
  --task-progress-fill: var(--solid-warning);
}

.table-task-progress[data-status='FAILED'] {
  --task-progress-fill: var(--solid-danger);
}

.table-task-progress[data-status='CANCELLED'] {
  --task-progress-fill: var(--solid-info);
}

.table-task-progress:indeterminate {
  --task-progress-animation: table-progress-indeterminate var(--task-indeterminate-duration) infinite linear;
}

.table-task-progress:indeterminate:dir(rtl) {
  --task-progress-animation: table-progress-indeterminate var(--task-indeterminate-duration) infinite linear reverse;
}

@media (prefers-reduced-motion: reduce) {
  .table-task-progress {
    --task-indeterminate-duration: 10s;
  }
}

.table-task-progress::-webkit-progress-bar {
  background: transparent;
}

.table-task-progress::-webkit-progress-value {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

.table-task-progress::-moz-progress-bar {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

@keyframes table-progress-indeterminate {
  from,
  to {
    inline-size: var(--task-indeterminate-size);
    margin-right: auto;
  }
  from {
    translate: -100%;
  }
  to {
    translate: 100cqi;
  }
}
</style>
