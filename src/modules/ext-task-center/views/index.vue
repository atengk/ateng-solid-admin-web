<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { getMyTaskHandlers, type TaskHandlerMetaVO } from '../api/task';
import ManageTaskTab from '../components/ManageTaskTab.vue';
import MyTaskTab from '../components/MyTaskTab.vue';
import TaskDetailDrawer from '../components/TaskDetailDrawer.vue';
import { TASK_CENTER_PERMS } from '../taskCenterHelper';

/**
 * 异步任务中心双视角控制台（ext/task-center/index · 菜单 58000）：
 * - Tab 1「我的任务」（ext:task-center:list 或具 manage 权限自动降级兜底可见）；
 * - Tab 2「全租户任务」（仅 ext:task-center:manage 可见），严禁跨人下载产物。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtTaskCenter' });

type TaskCenterTabKey = 'my' | 'manage';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canViewMy = computed<boolean>(() => authStore.hasPermission(TASK_CENTER_PERMS.LIST));
const canViewManage = computed<boolean>(() => authStore.hasPermission(TASK_CENTER_PERMS.MANAGE));

const availableTabs = computed<TaskCenterTabKey[]>(() => {
  const tabs: TaskCenterTabKey[] = [];
  if (canViewMy.value) {
    tabs.push('my');
  }
  if (canViewManage.value) {
    tabs.push('manage');
  }
  return tabs;
});

const activeTab = ref<TaskCenterTabKey>('my');
const visitedTabs = reactive<Set<TaskCenterTabKey>>(new Set());
const handlerOptions = ref<TaskHandlerMetaVO[]>([]);

const detailDrawerVisible = ref<boolean>(false);
const activeDetailScope = ref<'my' | 'manage'>('my');
const activeDetailTaskId = ref<string | undefined>(undefined);

const myTabRef = ref<InstanceType<typeof MyTaskTab>>();
const manageTabRef = ref<InstanceType<typeof ManageTaskTab>>();

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'my';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as TaskCenterTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function loadHandlerOptions(): Promise<void> {
  try {
    handlerOptions.value = await getMyTaskHandlers();
  } catch {
    handlerOptions.value = [];
  }
}

function handleOpenDetail(scope: 'my' | 'manage', taskId: string): void {
  activeDetailScope.value = scope;
  activeDetailTaskId.value = taskId;
  detailDrawerVisible.value = true;
}

async function handleDetailChanged(): Promise<void> {
  if (activeDetailScope.value === 'my' && myTabRef.value) {
    await myTabRef.value.refresh();
  } else if (activeDetailScope.value === 'manage' && manageTabRef.value) {
    await manageTabRef.value.refresh();
  }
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
  if (availableTabs.value.length > 0) {
    void loadHandlerOptions();
  }
});
</script>

<template>
  <section data-testid="task-center-page" :class="pageContainerClass">
    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无任务中心查询或管理权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="task-center-tabs"
      class="ext-task-center-tabs"
      :class="{ 'ext-task-center-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canViewMy" name="my" class="ext-task-center-tab-pane">
        <template #label>
          <span data-testid="task-center-tab-my">我的任务</span>
        </template>
        <MyTaskTab
          v-if="visitedTabs.has('my')"
          ref="myTabRef"
          :handler-options="handlerOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @open-detail="id => handleOpenDetail('my', id)"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewManage" name="manage" class="ext-task-center-tab-pane">
        <template #label>
          <span data-testid="task-center-tab-manage">全租户任务</span>
        </template>
        <ManageTaskTab
          v-if="visitedTabs.has('manage')"
          ref="manageTabRef"
          :handler-options="handlerOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @open-detail="id => handleOpenDetail('manage', id)"
        />
      </el-tab-pane>
    </el-tabs>

    <TaskDetailDrawer
      v-model="detailDrawerVisible"
      :scope="activeDetailScope"
      :task-id="activeDetailTaskId"
      @changed="handleDetailChanged"
    />
  </section>
</template>

<style scoped>
.ext-task-center-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-task-center-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-task-center-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-task-center-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-task-center-tabs--stacked,
.ext-task-center-tabs--stacked :deep(.el-tabs__content),
.ext-task-center-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
