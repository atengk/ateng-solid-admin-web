<script setup lang="ts">
import { watch } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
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
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  forceCancelManageTask,
  getManageTaskPage,
  type ManageTaskPageQuery,
  type TaskHandlerMetaVO,
  type TaskItemVO,
} from '../api/task';
import { refreshRecentTasks, useTaskCenter } from '../composables/useTaskCenter';
import {
  buildTaskTimeShortcuts,
  clampTaskProgress,
  createTaskTimeRangeBinding,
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
 * 异步任务中心「全租户任务」只读治理页签（Tab 2 · 仅 ext:task-center:manage 可见）：
 * 支持按操作人/编码/类型/状态检索租户全员任务、查看脱敏详情与带原因强制取消，
 * 物理不渲染任何产物下载或重跑按钮，防止跨人越权下载业务导出或纠错文件。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ManageTaskTab' });

defineProps<{
  /** 当前可见任务处理器列表（用于编码筛选）。 */
  handlerOptions: readonly TaskHandlerMetaVO[];
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'open-detail', taskId: string): void;
}>();

const STORAGE_KEY = 'ext:table:ext-task-center-manage';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'taskCode', 'createTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const tenantStore = useTenantStore();
const { lastCompletedRevision } = useTaskCenter();

const pagination = usePagination<TaskItemVO, ManageTaskPageQuery>(
  params => getManageTaskPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      taskCode: undefined,
      taskType: undefined,
      status: undefined,
      operatorUsername: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createTaskTimeRangeBinding(pagination.query);
const timeShortcuts = buildTaskTimeShortcuts();

function asTaskRow(row: unknown): TaskItemVO {
  return row as TaskItemVO;
}

function handleQueryReset(): void {
  resetTaskDateRange(pagination.query);
}

async function handleForceCancel(row: TaskItemVO): Promise<void> {
  if (!row.canCancel) {
    return;
  }
  let reason: string | undefined;
  try {
    const promptResult = await ElMessageBox.prompt(
      `确认强制取消【${row.operatorUsername}】提交的任务【${row.taskName}】吗？`,
      '管理员强制取消任务',
      {
        type: 'warning',
        confirmButtonText: '确认强制取消',
        cancelButtonText: '返回',
        inputPlaceholder: '可选：填写强制取消原因（不超过 255 字）',
        inputValidator: val =>
          !val || val.trim().length <= 255 || '取消原因长度不能超过 255 个字符',
      },
    );
    reason = promptResult.value;
  } catch {
    return;
  }

  try {
    await forceCancelManageTask(row.id, reason);
    ElMessage.success('已向目标任务发送强制取消指令');
    await Promise.allSettled([pagination.refresh(), refreshRecentTasks()]);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '强制取消任务失败，请稍后重试'));
    }
  }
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
      data-testid="task-center-manage-table"
      :pagination="pagination"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="当前工作租户暂无异步任务记录"
      search-empty-description="未检索到匹配的租户任务"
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
          <el-form-item label="提交人账号" prop="operatorUsername">
            <el-input
              v-model="pagination.query.operatorUsername"
              clearable
              placeholder="请输入提交人账号"
            />
          </el-form-item>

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

      <el-table-column prop="taskName" label="任务名称" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asTaskRow(row).taskName }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="operatorUsername"
        label="提交人"
        width="116"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">
            {{ asTaskRow(row).operatorUsername || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="taskType" label="类型" width="120" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveTaskTypeMeta(asTaskRow(row).taskType).tagType">
            {{ resolveTaskTypeMeta(asTaskRow(row).taskType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="progress" label="进度" width="136">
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

      <el-table-column prop="totalCount" label="计数(总/成/败)" width="148" align="right">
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

      <el-table-column prop="startedAt" label="耗时" width="88" align="right">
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

      <el-table-column prop="finishedAt" label="完成时间" width="156">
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

      <el-table-column label="操作" width="152" fixed="right" align="center">
        <template #default="{ row }">
          <div class="task-manage-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              :data-testid="`task-center-detail-btn-${asTaskRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="emit('open-detail', asTaskRow(row).id)"
            >
              脱敏详情
            </el-button>
            <el-button
              v-if="asTaskRow(row).canCancel"
              :data-testid="`task-center-force-cancel-btn-${asTaskRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleForceCancel(asTaskRow(row))"
            >
              强制取消
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>
  </div>
</template>

<style scoped>
.task-manage-row-actions :deep(.el-button + .el-button) {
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
  --task-progress-animation: manage-progress-indeterminate var(--task-indeterminate-duration) infinite linear;
}

.table-task-progress:indeterminate:dir(rtl) {
  --task-progress-animation: manage-progress-indeterminate var(--task-indeterminate-duration) infinite linear reverse;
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

@keyframes manage-progress-indeterminate {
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
