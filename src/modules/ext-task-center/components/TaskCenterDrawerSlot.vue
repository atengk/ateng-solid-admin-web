<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElBadge, ElButton, ElDrawer, ElEmpty, ElIcon, ElMessage, ElSkeleton, ElTag } from 'element-plus';
import { Download, Refresh, RefreshRight, Right, TakeawayBox } from '@element-plus/icons-vue';
import type { SolidSlotContext } from '@/extensions/types';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import type { TaskItemVO } from '../api/task';
import {
  cancelTaskAndRefresh,
  refreshRecentTasks,
  rerunTaskAndAttach,
  useTaskCenter,
} from '../composables/useTaskCenter';
import {
  clampTaskProgress,
  downloadTaskArtifactSafely,
  isActiveTaskStatus,
  resolveTaskStatusMeta,
  resolveTaskTypeMeta,
  TASK_CENTER_PERMS,
} from '../taskCenterHelper';
import TaskDetailDrawer from './TaskDetailDrawer.vue';

/**
 * 顶栏 `header-right` 异步任务中心图标入口与轻量近期任务抽屉（order: 15）：
 * 订阅模块级单例 Store 与 `[U31]` 退避轮询状态，切换工作租户瞬间自动清空旧租户角标与任务列表。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'TaskCenterDrawerSlot' });

defineProps<{
  /** 由核心插槽宿主透传的只读能力上下文。 */
  context?: SolidSlotContext;
}>();

const router = useRouter();
const authStore = useAuthStore();
const { runningCount, recentItems, recentLoading, drawerVisible } = useTaskCenter();

const detailDrawerVisible = ref<boolean>(false);
const activeDetailTaskId = ref<string | undefined>(undefined);
const busyTaskId = ref<string>('');

const canEnterConsole = computed<boolean>(() => authStore.hasPermission(TASK_CENTER_PERMS.LIST));

const triggerAriaLabel = computed<string>(() =>
  runningCount.value > 0
    ? `异步任务中心，当前有 ${runningCount.value} 个进行中任务`
    : '异步任务中心',
);

function handleToggleDrawer(): void {
  drawerVisible.value = !drawerVisible.value;
}

function handleOpenDetail(item: TaskItemVO): void {
  activeDetailTaskId.value = item.id;
  detailDrawerVisible.value = true;
}

async function handleManualRefresh(): Promise<void> {
  await refreshRecentTasks();
}

async function handleDownload(item: TaskItemVO): Promise<void> {
  if (!item.canDownload || busyTaskId.value) {
    return;
  }
  busyTaskId.value = item.id;
  try {
    await downloadTaskArtifactSafely(item.id);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发下载链接失败，请稍后重试'));
    }
  } finally {
    busyTaskId.value = '';
  }
}

async function handleCancel(item: TaskItemVO): Promise<void> {
  if (!item.canCancel || busyTaskId.value) {
    return;
  }
  busyTaskId.value = item.id;
  try {
    await runConfirmedAction({
      title: '取消任务确认',
      message: `确认取消后台任务【${item.taskName}】吗？`,
      confirmButtonText: '确认取消',
      successMessage: '已提交任务取消指令',
      errorFallback: '取消任务失败，请稍后重试',
      execute: () => cancelTaskAndRefresh(item.id),
    });
  } finally {
    busyTaskId.value = '';
  }
}

async function handleRerun(item: TaskItemVO): Promise<void> {
  if (!item.canRerun || busyTaskId.value) {
    return;
  }
  busyTaskId.value = item.id;
  try {
    await runConfirmedAction({
      title: '不可变重跑确认',
      message: `确认按任务【${item.taskName}】原参数新建一条重跑任务吗？`,
      confirmButtonText: '确认重跑',
      successMessage: '已创建重跑任务并开始跟踪',
      errorFallback: '重跑任务失败，请稍后重试',
      execute: async () => {
        await rerunTaskAndAttach(item.id);
      },
    });
  } finally {
    busyTaskId.value = '';
  }
}

async function handleEnterConsole(): Promise<void> {
  if (!canEnterConsole.value) {
    return;
  }
  drawerVisible.value = false;
  await router.push('/ext/task-center');
}

watch(drawerVisible, opened => {
  if (opened) {
    void refreshRecentTasks();
  }
});
</script>

<template>
  <div class="inline-flex items-center">
    <button
      type="button"
      data-testid="task-center-header-trigger"
      :aria-label="triggerAriaLabel"
      title="异步任务中心"
      class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--solid-radius-md)] border border-transparent bg-transparent text-ink-regular transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]"
      @click="handleToggleDrawer"
    >
      <el-badge
        data-testid="task-center-header-badge"
        :value="runningCount"
        :max="99"
        :hidden="runningCount <= 0"
      >
        <el-icon :size="17"><TakeawayBox /></el-icon>
      </el-badge>
    </button>

    <el-drawer
      v-model="drawerVisible"
      data-testid="task-center-drawer"
      title="异步任务中心"
      direction="rtl"
      size="min(440px, 100vw)"
      append-to-body
      destroy-on-close
    >
      <template #header>
        <div class="flex items-center justify-between gap-2 pr-2">
          <div class="flex items-center gap-2">
            <span class="text-base font-semibold text-ink">异步任务中心</span>
            <el-tag
              v-if="runningCount > 0"
              size="small"
              type="primary"
              class="tabular-nums"
            >
              进行中 {{ runningCount }}
            </el-tag>
          </div>
          <el-button
            data-testid="task-center-drawer-refresh-btn"
            type="primary"
            link
            size="small"
            :icon="Refresh"
            :loading="recentLoading"
            @click="handleManualRefresh"
          >
            刷新
          </el-button>
        </div>
      </template>

      <div class="flex flex-col gap-2.5">
        <div role="status" aria-live="polite" class="sr-only">
          {{ runningCount > 0 ? `当前有 ${runningCount} 个异步任务运行中` : '当前无运行中的异步任务' }}
        </div>

        <el-skeleton v-if="recentLoading && recentItems.length === 0" :rows="6" animated />

        <el-empty
          v-else-if="recentItems.length === 0"
          description="当前工作租户暂无近期异步任务"
          :image-size="64"
        />

        <div
          v-for="item in recentItems"
          v-else
          :key="item.id"
          :data-testid="`task-center-drawer-item-${item.id}`"
          class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface p-3 transition-colors hover:bg-surface-subtle"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex min-w-0 flex-col gap-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <el-tag size="small" :type="resolveTaskTypeMeta(item.taskType).tagType">
                  {{ resolveTaskTypeMeta(item.taskType).label }}
                </el-tag>
                <el-tag size="small" :type="resolveTaskStatusMeta(item.status).tagType">
                  {{ resolveTaskStatusMeta(item.status).label }}
                </el-tag>
              </div>
              <span class="truncate text-[13px] font-semibold text-ink">{{ item.taskName }}</span>
            </div>
            <span class="shrink-0 tabular-nums text-[11px] text-ink-muted">
              {{ item.createTime || '--' }}
            </span>
          </div>

          <div v-if="isActiveTaskStatus(item.status)" class="flex flex-col gap-1">
            <div class="flex items-center justify-between gap-2 text-xs text-ink-secondary">
              <span class="truncate">{{ item.stageMessage || '处理中...' }}</span>
              <span class="shrink-0 tabular-nums font-mono-data">
                {{ clampTaskProgress(item.progress) }}%
              </span>
            </div>
            <progress
              class="drawer-task-progress"
              :data-status="item.status"
              max="100"
              :value="item.status === 'PENDING' ? undefined : clampTaskProgress(item.progress)"
              :aria-label="`${item.taskName} 进度 ${clampTaskProgress(item.progress)}%`"
            />
          </div>

          <div
            v-else-if="item.errorMessage"
            class="line-clamp-2 text-xs text-[var(--solid-danger)]"
          >
            {{ item.errorMessage }}
          </div>

          <div class="flex items-center justify-between gap-2 pt-0.5 text-xs">
            <span class="tabular-nums text-ink-muted">
              总 {{ item.totalCount }} · 成 {{ item.successCount }} · 败 {{ item.failCount }}
            </span>

            <div class="task-drawer-actions inline-flex items-center gap-2 whitespace-nowrap">
              <el-button
                :data-testid="`task-center-detail-btn-${item.id}`"
                type="primary"
                link
                size="small"
                @click="handleOpenDetail(item)"
              >
                详情
              </el-button>
              <el-button
                v-if="item.canDownload"
                :data-testid="`task-center-download-btn-${item.id}`"
                type="success"
                link
                size="small"
                :icon="Download"
                :loading="busyTaskId === item.id"
                @click="handleDownload(item)"
              >
                下载
              </el-button>
              <el-button
                v-if="item.canRerun"
                :data-testid="`task-center-rerun-btn-${item.id}`"
                type="primary"
                link
                size="small"
                :icon="RefreshRight"
                :loading="busyTaskId === item.id"
                @click="handleRerun(item)"
              >
                重跑
              </el-button>
              <el-button
                v-if="item.canCancel"
                :data-testid="`task-center-cancel-btn-${item.id}`"
                type="danger"
                link
                size="small"
                :loading="busyTaskId === item.id"
                @click="handleCancel(item)"
              >
                取消
              </el-button>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-between border-t border-border pt-3">
          <span class="text-xs text-ink-muted">仅展示最近 20 条个人任务</span>
          <el-button
            v-if="canEnterConsole"
            data-testid="task-center-drawer-enter-btn"
            type="primary"
            plain
            size="small"
            :icon="Right"
            @click="handleEnterConsole"
          >
            进入任务中心
          </el-button>
        </div>
      </template>
    </el-drawer>

    <TaskDetailDrawer
      v-model="detailDrawerVisible"
      scope="my"
      :task-id="activeDetailTaskId"
      @changed="handleManualRefresh"
    />
  </div>
</template>

<style scoped>
.task-drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.drawer-task-progress {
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

.drawer-task-progress[data-status='SUCCESS'] {
  --task-progress-fill: var(--solid-success);
}

.drawer-task-progress[data-status='PARTIAL_SUCCESS'] {
  --task-progress-fill: var(--solid-warning);
}

.drawer-task-progress[data-status='FAILED'] {
  --task-progress-fill: var(--solid-danger);
}

.drawer-task-progress[data-status='CANCELLED'] {
  --task-progress-fill: var(--solid-info);
}

.drawer-task-progress:indeterminate {
  --task-progress-animation: drawer-progress-indeterminate var(--task-indeterminate-duration) infinite linear;
}

.drawer-task-progress:indeterminate:dir(rtl) {
  --task-progress-animation: drawer-progress-indeterminate var(--task-indeterminate-duration) infinite linear reverse;
}

@media (prefers-reduced-motion: reduce) {
  .drawer-task-progress {
    --task-indeterminate-duration: 10s;
  }
}

.drawer-task-progress::-webkit-progress-bar {
  background: transparent;
}

.drawer-task-progress::-webkit-progress-value {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

.drawer-task-progress::-moz-progress-bar {
  background-color: var(--task-progress-fill);
  border-radius: 9999px;
  transition: inline-size 0.25s ease;
  animation: var(--task-progress-animation, revert-rule);
}

@keyframes drawer-progress-indeterminate {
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
