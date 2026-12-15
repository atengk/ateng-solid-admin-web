import { effectScope, readonly, ref, watch, type EffectScope } from 'vue';
import { useAsyncTask } from '@atengk/vue';
import type { AsyncTaskAttachOptions } from '@/extensions/asyncTaskBridge';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import {
  cancelMyTask,
  getMyRecentTasks,
  rerunMyTask,
  type TaskCreateVO,
  type TaskItemVO,
  type TaskRecentOverviewVO,
} from '../api/task';
import {
  isActiveTaskStatus,
  TASK_POLL_BACKOFF_MS,
  TASK_RECENT_LIMIT,
} from '../taskCenterHelper';

/**
 * 异步任务中心模块级单例状态与 `[U31]` `useAsyncTask` 退避轮询调度器：
 * - 严格按当前工作租户隔离：切租户或登出瞬间立即清空任务清单、角标与未决轮询，稳定后重拉新工作租户个人近期任务；
 * - 仅当存在 PENDING / RUNNING 任务时以 `1s -> 2s -> 5s` 退避轮询（支持失焦暂停与回前台校准）；
 * - 全部任务进入终态后立即自停零空转，并递增 `lastCompletedRevision` 驱动已挂载列表视图同步刷新。
 *
 * @author Ateng
 * @since 2026-12-15
 */

const runningCount = ref<number>(0);
const recentItems = ref<TaskItemVO[]>([]);
const recentLoading = ref<boolean>(false);
const drawerVisible = ref<boolean>(false);
const lastCompletedRevision = ref<number>(0);

type TaskCenterPoller = ReturnType<typeof useAsyncTask<TaskRecentOverviewVO, string>>;

let watcherScope: EffectScope | null = null;
let poller: TaskCenterPoller | null = null;
let activeSessionKey: string | null = null;
let stateGeneration = 0;
let previousActiveIds = new Set<string>();
let recentSyncInFlight: Promise<TaskRecentOverviewVO | null> | null = null;

function overviewHasActiveTasks(overview: TaskRecentOverviewVO): boolean {
  if (overview.runningCount > 0) {
    return true;
  }
  return overview.items.some(item => isActiveTaskStatus(item.status));
}

function applyOverviewSnapshot(overview: TaskRecentOverviewVO): void {
  const nextActiveIds = new Set<string>();
  let anyNewlyFinished = false;

  for (const item of overview.items) {
    if (isActiveTaskStatus(item.status)) {
      nextActiveIds.add(item.id);
    } else if (previousActiveIds.has(item.id)) {
      anyNewlyFinished = true;
    }
  }

  for (const prevId of previousActiveIds) {
    if (!nextActiveIds.has(prevId)) {
      anyNewlyFinished = true;
      break;
    }
  }

  previousActiveIds = nextActiveIds;
  runningCount.value = overview.runningCount;
  recentItems.value = overview.items;

  if (anyNewlyFinished) {
    lastCompletedRevision.value += 1;
  }
}

function clearSessionDataOnly(): void {
  stateGeneration += 1;
  activeSessionKey = null;
  recentSyncInFlight = null;
  poller?.reset();
  previousActiveIds = new Set<string>();
  runningCount.value = 0;
  recentItems.value = [];
  recentLoading.value = false;
}

function teardownAllState(): void {
  clearSessionDataOnly();
  drawerVisible.value = false;
}

function createRecentPoller(): TaskCenterPoller {
  return useAsyncTask<TaskRecentOverviewVO, string, [], string>({
    pollFn: async (_key, signal) => getMyRecentTasks(TASK_RECENT_LIMIT, signal),
    stopWhen: overview => !overviewHasActiveTasks(overview),
    backoff: [...TASK_POLL_BACKOFF_MS],
    immediatePoll: false,
    pauseWhenHidden: true,
    maxConsecutiveErrors: 3,
    onPoll: overview => {
      if (!activeSessionKey) {
        return;
      }
      applyOverviewSnapshot(overview);
    },
    onSuccess: overview => {
      if (!activeSessionKey) {
        return;
      }
      applyOverviewSnapshot(overview);
    },
  });
}

/**
 * 主动拉取当前工作租户下个人近期任务，并在存在未决任务时按需启动退避轮询。
 *
 * @returns 最新近期概览；会话未就绪或请求被失效代次丢弃时返回 null
 */
export async function refreshRecentTasks(): Promise<TaskRecentOverviewVO | null> {
  const sessionKey = activeSessionKey;
  if (!sessionKey) {
    return null;
  }
  if (recentSyncInFlight) {
    return recentSyncInFlight;
  }

  const requestGen = stateGeneration;
  recentLoading.value = true;

  const task = getMyRecentTasks(TASK_RECENT_LIMIT)
    .then(overview => {
      if (requestGen !== stateGeneration || activeSessionKey !== sessionKey) {
        return null;
      }
      applyOverviewSnapshot(overview);

      if (overviewHasActiveTasks(overview)) {
        if (poller && !poller.isRunning.value) {
          void poller.attach(sessionKey);
        }
      } else {
        poller?.reset();
      }
      return overview;
    })
    .catch(() => null)
    .finally(() => {
      if (recentSyncInFlight === task) {
        recentSyncInFlight = null;
      }
      if (requestGen === stateGeneration) {
        recentLoading.value = false;
      }
    });

  recentSyncInFlight = task;
  return task;
}

/**
 * 通知任务中心附着跟踪新提交或重跑的任务：重置退避序列并立即拉取近期概览激活轮询。
 *
 * @param taskId  新建异步任务主键
 * @param options 附着选项（可选自动展开顶栏抽屉）
 */
export async function attachTaskToCenter(
  taskId: string,
  options?: AsyncTaskAttachOptions,
): Promise<void> {
  ensureTaskCenterWatcher();
  if (options?.openDrawer) {
    drawerVisible.value = true;
  }
  const normalizedId = taskId.trim();
  if (normalizedId) {
    previousActiveIds.add(normalizedId);
  }
  if (!activeSessionKey) {
    return;
  }
  poller?.reset();
  recentSyncInFlight = null;
  await refreshRecentTasks();
}

/**
 * 取消本人指定未决任务并同步刷新近期任务概览与列表修订号。
 *
 * @param taskId 任务主键
 */
export async function cancelTaskAndRefresh(taskId: string): Promise<void> {
  await cancelMyTask(taskId);
  await refreshRecentTasks();
  lastCompletedRevision.value += 1;
}

/**
 * 对已达终态的只读任务发起不可变重跑，并附着跟踪新建任务。
 *
 * @param taskId 来源任务主键
 * @returns 新建任务提交回执
 */
export async function rerunTaskAndAttach(taskId: string): Promise<TaskCreateVO> {
  const receipt = await rerunMyTask(taskId);
  await attachTaskToCenter(receipt.taskId);
  return receipt;
}

/**
 * 切换顶栏异步任务中心抽屉显隐状态。
 *
 * @param visible 是否打开抽屉
 */
export function setTaskCenterDrawerVisible(visible: boolean): void {
  drawerVisible.value = visible;
}

function ensureTaskCenterWatcher(): void {
  if (watcherScope) {
    return;
  }

  const authStore = useAuthStore();
  const permissionStore = usePermissionStore();
  const tenantStore = useTenantStore();

  watcherScope = effectScope(true);
  watcherScope.run(() => {
    poller = createRecentPoller();

    watch(
      () => ({
        authenticated: authStore.isAuthenticated,
        initialized: authStore.isInitialized,
        switching: tenantStore.switching,
        routesLoaded: permissionStore.routesLoaded,
        hasMenus: permissionStore.hasAccessibleMenus,
        hasTaskCenter: authStore.hasExtension('task-center'),
        token: authStore.token,
        activeTenantId: tenantStore.activeTenantId,
      }),
      state => {
        if (!state.authenticated || !state.token) {
          teardownAllState();
          return;
        }
        if (state.switching) {
          // 工作租户切换瞬间立即清空旧租户列表、角标与未决轮询，待切换结束后再按新租户重拉
          clearSessionDataOnly();
          return;
        }
        if (!state.initialized || !state.routesLoaded) {
          return;
        }
        if (!state.hasMenus || !state.hasTaskCenter) {
          teardownAllState();
          return;
        }

        const nextKey = `${state.token}::${state.activeTenantId}`;
        if (activeSessionKey !== nextKey) {
          clearSessionDataOnly();
          activeSessionKey = nextKey;
          void refreshRecentTasks();
        }
      },
      { immediate: true },
    );
  });
}

/**
 * 订阅模块级异步任务中心单例状态与操作动作（挂载组件销毁不会切断后台退避轮询状态机）。
 *
 * @returns 只读响应式状态、抽屉开关与任务操作函数
 */
export function useTaskCenter() {
  ensureTaskCenterWatcher();
  const activePoller = poller;
  if (!activePoller) {
    throw new Error('异步任务中心轮询器初始化失败');
  }
  return {
    runningCount: readonly(runningCount),
    recentItems: readonly(recentItems),
    recentLoading: readonly(recentLoading),
    drawerVisible,
    lastCompletedRevision: readonly(lastCompletedRevision),
    isPolling: activePoller.isPolling,
    isPaused: activePoller.isPaused,
    isRunning: activePoller.isRunning,
    refreshRecentTasks,
    attachTaskToCenter,
    cancelTaskAndRefresh,
    rerunTaskAndAttach,
    setTaskCenterDrawerVisible,
  };
}

/**
 * 仅用于 Vitest 单元测试隔离：停止监控作用域、轮询器与定时任务并清空全部状态。
 */
export function resetTaskCenterForTest(): void {
  poller?.reset();
  poller = null;
  if (watcherScope) {
    watcherScope.stop();
    watcherScope = null;
  }
  teardownAllState();
  lastCompletedRevision.value = 0;
}
