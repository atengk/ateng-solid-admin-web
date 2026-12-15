<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElMessage,
  ElMessageBox,
  ElSkeleton,
  ElTag,
} from 'element-plus';
import { CircleClose, Download, RefreshRight, Warning } from '@element-plus/icons-vue';
import {
  AtengDrawer,
  AtengExcelFeedback,
  type ExcelFeedbackItem,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  forceCancelManageTask,
  getManageTaskDetail,
  getMyTaskDetail,
  type TaskDetailVO,
} from '../api/task';
import { cancelTaskAndRefresh, rerunTaskAndAttach } from '../composables/useTaskCenter';
import {
  clampTaskProgress,
  downloadTaskArtifactSafely,
  formatParamsDisplayEntries,
  formatTaskDuration,
  formatTaskFileSize,
  isActiveTaskStatus,
  resolveCommitModeLabel,
  resolveTaskStatusMeta,
  resolveTaskTypeMeta,
} from '../taskCenterHelper';

/**
 * 异步任务详情抽屉与导入纠错预览弹窗：
 * - `scope === 'my'` 展示本人任务详情、可操作下载（经 U32 安全直链）、取消与只读重跑；
 * - `scope === 'manage'` 为全租户只读治理视角，仅展示脱敏摘要与可选强制取消，物理不渲染下载与重跑入口；
 * - 导入存在失败行预览时对接 `AtengExcelFeedback`（传入 `totalFailCount` 激活截断引导文案）。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'TaskDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标异步任务主键 ID。 */
  taskId?: string;
  /** 视图作用域：my=个人自服务，manage=全租户只读治理。 */
  scope: 'my' | 'manage';
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

const detail = ref<TaskDetailVO | null>(null);
const actionLoading = ref<boolean>(false);
const feedbackModalVisible = ref<boolean>(false);

const drawerTitle = computed<string>(() =>
  props.scope === 'manage' ? '全租户任务治理详情（脱敏只读）' : '异步任务详情',
);

const paramEntries = computed(() => formatParamsDisplayEntries(detail.value?.paramsDisplay));

const feedbackErrors = computed<ExcelFeedbackItem[]>(() =>
  (detail.value?.resultSummary?.previewErrors ?? []).map(item => ({
    rowNum: item.rowNum,
    columnName: item.columnName ?? undefined,
    errorMessage: item.errorMessage,
    rawValue: item.rawValue ?? undefined,
  })),
);

const hasFeedbackPreview = computed<boolean>(() => feedbackErrors.value.length > 0);

const feedbackTitle = computed<string>(() => {
  const current = detail.value;
  if (!current) {
    return '导入纠错明细预览';
  }
  return `导入纠错明细（总计失败 ${current.failCount} 条，当前预览 ${feedbackErrors.value.length} 条）`;
});

const allowMyDownload = computed<boolean>(
  () => props.scope === 'my' && Boolean(detail.value?.canDownload),
);

const allowMyRerun = computed<boolean>(
  () => props.scope === 'my' && Boolean(detail.value?.canRerun),
);

const allowCancel = computed<boolean>(() => Boolean(detail.value?.canCancel));

function clearDetailState(): void {
  detail.value = null;
  feedbackModalVisible.value = false;
  resetDialogState();
}

async function loadDetail(): Promise<void> {
  detail.value = null;
  resetDialogState();
  const targetId = props.taskId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () =>
      props.scope === 'manage' ? getManageTaskDetail(targetId) : getMyTaskDetail(targetId),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载异步任务详情失败，请关闭后重试',
  });
}

async function handleDownloadArtifact(): Promise<void> {
  if (!detail.value || props.scope !== 'my' || !detail.value.canDownload || actionLoading.value) {
    return;
  }
  actionLoading.value = true;
  try {
    await downloadTaskArtifactSafely(detail.value.id);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发任务产物下载链接失败，请稍后重试'));
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleFeedbackDownloadAction(): Promise<void> {
  if (!detail.value || props.scope !== 'my' || !detail.value.canDownload) {
    return;
  }
  await downloadTaskArtifactSafely(detail.value.id);
}

function handleFeedbackDownloadError(error: unknown): void {
  const message = resolveContextualErrorMessage(
    error,
    '纠错文件已过期或无权下载，请重新发起导入',
  );
  if (!isGlobalHandledHttpError(error)) {
    ElMessage.error(message);
  }
}

async function handleCancelMyTask(): Promise<void> {
  const current = detail.value;
  if (!current || props.scope !== 'my' || !current.canCancel || actionLoading.value) {
    return;
  }
  const confirmed = await runConfirmedAction({
    title: '取消异步任务确认',
    message: `确认取消任务【${current.taskName}】吗？已提交批次数据不会回滚，未处理阶段将立即终止。`,
    confirmButtonText: '确认取消',
    successMessage: '已提交任务取消指令',
    errorFallback: '取消异步任务失败，请稍后重试',
    execute: () => cancelTaskAndRefresh(current.id),
    onSuccess: async () => {
      emit('changed');
      await loadDetail();
    },
  });
  void confirmed;
}

async function handleForceCancelManageTask(): Promise<void> {
  const current = detail.value;
  if (!current || props.scope !== 'manage' || !current.canCancel || actionLoading.value) {
    return;
  }
  let reason: string | undefined;
  try {
    const promptResult = await ElMessageBox.prompt(
      `确认强制取消【${current.operatorUsername}】提交的任务【${current.taskName}】吗？`,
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

  actionLoading.value = true;
  try {
    await forceCancelManageTask(current.id, reason);
    ElMessage.success('已向目标任务发送强制取消指令');
    emit('changed');
    await loadDetail();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '强制取消异步任务失败，请稍后重试'));
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleRerun(): Promise<void> {
  const current = detail.value;
  if (!current || props.scope !== 'my' || !current.canRerun || actionLoading.value) {
    return;
  }
  await runConfirmedAction({
    title: '不可变重跑确认',
    message: `确认按任务【${current.taskName}】的原始参数新建一条独立重跑任务吗？历史台账不会被覆盖。`,
    confirmButtonText: '确认新建重跑',
    successMessage: '已提交重跑任务并加入后台执行队列',
    errorFallback: '重跑异步任务失败，请稍后重试',
    execute: async () => {
      await rerunTaskAndAttach(current.id);
    },
    onSuccess: () => {
      emit('changed');
    },
  });
}

watch(
  () => [props.modelValue, props.taskId, props.scope] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    data-testid="task-center-detail-drawer"
    :title="drawerTitle"
    size="680px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="clearDetailState"
  >
    <div class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="task-center-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <div v-else-if="detail" class="flex flex-col gap-3">
        <div
          v-if="allowMyDownload || allowMyRerun || allowCancel"
          class="flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2"
        >
          <el-button
            v-if="allowMyDownload"
            :data-testid="`task-center-detail-download-btn-${detail.id}`"
            type="primary"
            size="small"
            :icon="Download"
            :loading="actionLoading"
            @click="handleDownloadArtifact"
          >
            下载产物文件
          </el-button>

          <el-button
            v-if="allowMyRerun"
            :data-testid="`task-center-detail-rerun-btn-${detail.id}`"
            type="primary"
            plain
            size="small"
            :icon="RefreshRight"
            :loading="actionLoading"
            @click="handleRerun"
          >
            新建重跑
          </el-button>

          <el-button
            v-if="scope === 'my' && allowCancel"
            :data-testid="`task-center-detail-cancel-btn-${detail.id}`"
            type="danger"
            plain
            size="small"
            :icon="CircleClose"
            :loading="actionLoading"
            @click="handleCancelMyTask"
          >
            取消任务
          </el-button>

          <el-button
            v-if="scope === 'manage' && allowCancel"
            :data-testid="`task-center-detail-force-cancel-btn-${detail.id}`"
            type="danger"
            plain
            size="small"
            :icon="CircleClose"
            :loading="actionLoading"
            @click="handleForceCancelManageTask"
          >
            强制取消
          </el-button>
        </div>

        <div
          v-if="isActiveTaskStatus(detail.status)"
          class="flex flex-col gap-1.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
        >
          <div class="flex items-center justify-between gap-2 text-xs">
            <span role="status" aria-live="polite" class="font-medium text-ink">
              {{ detail.stageMessage || '任务正在排队或执行中...' }}
            </span>
            <span class="tabular-nums font-mono-data text-ink-secondary">
              {{ clampTaskProgress(detail.progress) }}%
            </span>
          </div>
          <progress
            class="task-native-progress"
            :data-status="detail.status"
            max="100"
            :value="detail.status === 'PENDING' ? undefined : clampTaskProgress(detail.progress)"
            :aria-label="`${detail.taskName} 执行进度 ${clampTaskProgress(detail.progress)}%`"
          />
        </div>

        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="任务 ID">
            <span class="font-mono-data text-xs">{{ detail.id }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="任务编码">
            <span class="font-mono-data text-xs">{{ detail.taskCode }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="任务名称" :span="2">
            <span class="font-medium text-ink">{{ detail.taskName }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="任务类型">
            <el-tag size="small" :type="resolveTaskTypeMeta(detail.taskType).tagType">
              {{ resolveTaskTypeMeta(detail.taskType).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="执行状态">
            <el-tag size="small" :type="resolveTaskStatusMeta(detail.status).tagType">
              {{ resolveTaskStatusMeta(detail.status).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="提交模式">
            <span class="text-xs">{{ resolveCommitModeLabel(detail.commitMode) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="操作人">
            <span class="font-mono-data text-xs">{{ detail.operatorUsername || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="计数统计（总/成/败）">
            <span class="tabular-nums text-xs">
              {{ detail.totalCount }} /
              <span class="text-[var(--solid-success)]">{{ detail.successCount }}</span> /
              <span :class="detail.failCount > 0 ? 'text-[var(--solid-danger)] font-medium' : ''">
                {{ detail.failCount }}
              </span>
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="执行耗时">
            <span class="tabular-nums text-xs">
              {{ formatTaskDuration(detail.startedAt, detail.finishedAt) }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="开始时间">
            <span class="tabular-nums text-xs">{{ detail.startedAt || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="完成时间">
            <span class="tabular-nums text-xs">{{ detail.finishedAt || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.rerunFromTaskId" label="重跑来源 ID">
            <span class="font-mono-data text-xs">{{ detail.rerunFromTaskId }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="TraceId">
            <span class="font-mono-data text-xs">{{ detail.traceId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.sourceFilename" label="导入源文件" :span="2">
            <span class="text-xs">
              {{ detail.sourceFilename }}
              <span class="tabular-nums text-ink-muted">
                （{{ formatTaskFileSize(detail.sourceFileSize) }}）
              </span>
            </span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.hasArtifact" label="产物文件" :span="2">
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span>{{ detail.artifactFilename || '结果文件' }}</span>
              <span class="tabular-nums text-ink-muted">
                （{{ formatTaskFileSize(detail.artifactFileSize) }}）
              </span>
              <el-tag v-if="detail.artifactCleaned" size="small" type="info">
                产物已过期清理
              </el-tag>
              <span v-else-if="detail.artifactExpireTime" class="tabular-nums text-ink-muted">
                保留至 {{ detail.artifactExpireTime }}
              </span>
            </div>
          </el-descriptions-item>
        </el-descriptions>

        <div
          v-if="detail.errorMessage || detail.errorCode"
          class="rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] p-3 text-xs"
        >
          <div class="mb-1 flex items-center gap-1.5 font-semibold text-[var(--solid-danger)]">
            <Warning class="h-3.5 w-3.5 shrink-0" />
            <span>异常/中断摘要{{ detail.errorCode ? ` [${detail.errorCode}]` : '' }}</span>
          </div>
          <pre class="m-0 whitespace-pre-wrap break-words font-sans text-ink">{{
            detail.errorMessage || '任务执行异常'
          }}</pre>
        </div>

        <div
          v-if="hasFeedbackPreview"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2.5 text-xs"
        >
          <span class="text-ink">
            发现
            <strong class="tabular-nums text-[var(--solid-danger)]">{{ detail.failCount }}</strong>
            条错误记录（当前预览前 {{ feedbackErrors.length }} 条脱敏明细）
          </span>
          <el-button
            data-testid="task-center-detail-feedback-btn"
            type="warning"
            plain
            size="small"
            @click="feedbackModalVisible = true"
          >
            查看纠错明细
          </el-button>
        </div>

        <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
          <div class="mb-2 text-xs font-medium text-ink-secondary">
            提交参数摘要（已脱敏 · 只读）
          </div>
          <div v-if="paramEntries.length === 0" class="text-xs text-ink-muted">无额外业务参数</div>
          <div v-else class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <div
              v-for="entry in paramEntries"
              :key="entry.key"
              class="flex items-baseline justify-between gap-2 rounded border border-border bg-surface px-2.5 py-1.5 text-xs"
            >
              <span class="font-mono-data text-ink-secondary">{{ entry.key }}</span>
              <span class="truncate text-right font-medium text-ink">{{ entry.value }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <AtengExcelFeedback
      v-model="feedbackModalVisible"
      data-testid="task-center-feedback-modal"
      :title="feedbackTitle"
      width="740px"
      :errors="feedbackErrors"
      :total-fail-count="detail?.failCount"
      :download-action="allowMyDownload ? handleFeedbackDownloadAction : undefined"
      :file-name="detail?.artifactFilename || undefined"
      :allow-csv-fallback="scope === 'my'"
      download-text="下载纠错清单 Excel"
      csv-file-name="异步导入纠错预览.csv"
      :page-size="10"
      @download-error="handleFeedbackDownloadError"
    />
  </AtengDrawer>
</template>

<style scoped>
.task-native-progress {
  --task-progress-fill: var(--solid-primary);
  --task-indeterminate-size: 32%;
  --task-indeterminate-duration: 1.5s;
  --task-progress-animation: revert-rule;
  appearance: none;
  border: 0 solid;
  border-radius: 9999px;
  inline-size: 100%;
  block-size: 6px;
  overflow: clip;
  background-color: var(--solid-border);
  box-shadow: inset 0 1px 1px rgb(15 23 42 / 0.06);
  container-type: inline-size;
}

.task-native-progress[data-status='SUCCESS'] {
  --task-progress-fill: var(--solid-success);
}

.task-native-progress[data-status='PARTIAL_SUCCESS'] {
  --task-progress-fill: var(--solid-warning);
}

.task-native-progress[data-status='FAILED'] {
  --task-progress-fill: var(--solid-danger);
}

.task-native-progress[data-status='CANCELLED'] {
  --task-progress-fill: var(--solid-info);
}

.task-native-progress:indeterminate {
  --task-progress-animation: task-progress-indeterminate var(--task-indeterminate-duration) infinite linear;
}

.task-native-progress:indeterminate:dir(rtl) {
  --task-progress-animation: task-progress-indeterminate var(--task-indeterminate-duration) infinite linear reverse;
}

@media (prefers-reduced-motion: reduce) {
  .task-native-progress {
    --task-indeterminate-duration: 10s;
  }
}

.task-native-progress::-webkit-progress-bar {
  background: transparent;
}

.task-native-progress::-webkit-progress-value {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

.task-native-progress::-moz-progress-bar {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

@keyframes task-progress-indeterminate {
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
