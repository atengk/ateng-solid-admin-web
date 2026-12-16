<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ElAlert,
  ElBadge,
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTabPane,
  ElTabs,
  ElTag,
} from 'element-plus';
import { AtengQueryForm, AtengTable } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_COLS_TWO_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useTenantStore } from '@/stores/tenant';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  getCcPage,
  getDoneTaskPage,
  getMyStartedInstancePage,
  getTodoTaskPage,
  getWorkbenchCounts,
  markCcRead,
  markCcReadBatch,
} from '../../api/workflow';
import type {
  WorkflowCcPageQuery,
  WorkflowCcRecordVO,
  WorkflowInstancePageQuery,
  WorkflowInstanceVO,
  WorkflowTaskPageQuery,
  WorkflowTaskVO,
  WorkflowWorkbenchCountsVO,
} from '../../api/types';
import WorkflowInstanceDrawer from '../../components/WorkflowInstanceDrawer.vue';
import { resetWorkflowRecipientsCache } from '../../composables/useWorkflowRecipients';
import {
  resolveInstanceStatusMeta,
  resolveTaskStatusMeta,
  WORKFLOW_OBSERVATION_BLOCKED_TIP,
} from '../../workflowHelper';

/**
 * 我的审批工作台（菜单 59200）：
 * 聚合「待我审批 / 我已审批 / 抄送给我 / 我发起的」四 Tab 与实时徽标计数，
 * 监听路由 Query 深链（tab / instanceId / taskId）无缝承接顶栏通知中心跳转。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtWorkflowWorkbench' });

type WorkbenchTab = 'todo' | 'done' | 'cc' | 'started';

const route = useRoute();
const tenantStore = useTenantStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const isObserving = computed(() => tenantStore.isObservingTenant);
const activeTab = ref<WorkbenchTab>('todo');
const counts = ref<WorkflowWorkbenchCountsVO>({
  todoCount: 0,
  unreadCcCount: 0,
  returnedCount: 0,
});
const selectedCcRows = ref<WorkflowCcRecordVO[]>([]);

const drawerVisible = ref(false);
const drawerMode = ref<'task' | 'personal'>('task');
const drawerInstanceId = ref<string | null>(null);
const drawerTaskId = ref<string | null>(null);

const todoPagination = usePagination<WorkflowTaskVO, WorkflowTaskPageQuery>(
  params => getTodoTaskPage(params),
  { defaultSize: 10, defaultParams: { nodeId: undefined }, manual: true },
);

const donePagination = usePagination<WorkflowTaskVO, WorkflowTaskPageQuery>(
  params => getDoneTaskPage(params),
  { defaultSize: 10, defaultParams: { status: undefined }, manual: true },
);

const ccPagination = usePagination<WorkflowCcRecordVO, WorkflowCcPageQuery>(
  params => getCcPage(params),
  { defaultSize: 10, defaultParams: { readStatus: undefined }, manual: true },
);

const startedPagination = usePagination<WorkflowInstanceVO, WorkflowInstancePageQuery>(
  params => getMyStartedInstancePage(params),
  { defaultSize: 10, defaultParams: { titleKeyword: undefined, status: undefined }, manual: true },
);

function asTaskRow(row: unknown): WorkflowTaskVO {
  return row as WorkflowTaskVO;
}

function asCcRow(row: unknown): WorkflowCcRecordVO {
  return row as WorkflowCcRecordVO;
}

function asInstanceRow(row: unknown): WorkflowInstanceVO {
  return row as WorkflowInstanceVO;
}

async function refreshCounts(): Promise<void> {
  if (isObserving.value) {
    counts.value = { todoCount: 0, unreadCcCount: 0, returnedCount: 0 };
    return;
  }
  try {
    counts.value = await getWorkbenchCounts();
  } catch {
    // 徽标统计失败不阻塞主体列表
  }
}

async function refreshActiveTab(): Promise<void> {
  if (isObserving.value) {
    return;
  }
  await refreshCounts();
  if (activeTab.value === 'todo') {
    await todoPagination.refresh();
  } else if (activeTab.value === 'done') {
    await donePagination.refresh();
  } else if (activeTab.value === 'cc') {
    await ccPagination.refresh();
  } else {
    await startedPagination.refresh();
  }
}

function openTaskDrawer(row: WorkflowTaskVO): void {
  drawerMode.value = 'task';
  drawerTaskId.value = row.id;
  drawerInstanceId.value = row.instanceId;
  drawerVisible.value = true;
}

function openPersonalDrawer(instanceId: string): void {
  drawerMode.value = 'personal';
  drawerTaskId.value = null;
  drawerInstanceId.value = instanceId;
  drawerVisible.value = true;
}

async function handleCcOpen(row: WorkflowCcRecordVO): Promise<void> {
  if (row.readStatus === 'UNREAD') {
    try {
      await markCcRead(row.id);
      row.readStatus = 'READ';
      void refreshCounts();
    } catch {
      // 已读标记失败不阻塞打开详情
    }
  }
  openPersonalDrawer(row.instanceId);
}

async function handleBatchRead(): Promise<void> {
  const unreadIds = selectedCcRows.value
    .filter(item => item.readStatus === 'UNREAD')
    .map(item => item.id);
  if (unreadIds.length === 0) {
    ElMessage.info('请先勾选未读抄送记录');
    return;
  }
  try {
    const updated = await markCcReadBatch(unreadIds);
    ElMessage.success(`已标记 ${updated} 条抄送为已读`);
    selectedCcRows.value = [];
    await refreshActiveTab();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '批量标记已读失败'));
  }
}

function handleCcSelectionChange(rows: unknown[]): void {
  selectedCcRows.value = rows as WorkflowCcRecordVO[];
}

function applyDeepLinkFromQuery(): void {
  const rawTab = String(route.query.tab ?? '').toLowerCase();
  if (rawTab === 'todo' || rawTab === 'done' || rawTab === 'cc' || rawTab === 'started') {
    activeTab.value = rawTab;
  }
  const taskId = typeof route.query.taskId === 'string' ? route.query.taskId.trim() : '';
  const instanceId = typeof route.query.instanceId === 'string' ? route.query.instanceId.trim() : '';
  if (taskId) {
    drawerMode.value = 'task';
    drawerTaskId.value = taskId;
    drawerInstanceId.value = instanceId || null;
    drawerVisible.value = true;
  } else if (instanceId) {
    drawerMode.value = 'personal';
    drawerTaskId.value = null;
    drawerInstanceId.value = instanceId;
    drawerVisible.value = true;
  }
}

watch(activeTab, () => {
  void refreshActiveTab();
});

watch(
  () => [route.query.tab, route.query.instanceId, route.query.taskId],
  () => {
    applyDeepLinkFromQuery();
  },
);

watch(
  () => tenantStore.activeTenantId,
  () => {
    resetWorkflowRecipientsCache();
    drawerVisible.value = false;
    void refreshActiveTab();
  },
);

onMounted(() => {
  applyDeepLinkFromQuery();
  void refreshActiveTab();
});
</script>

<template>
  <div :class="pageContainerClass">
    <el-alert
      v-if="isObserving"
      type="warning"
      :title="WORKFLOW_OBSERVATION_BLOCKED_TIP"
      :closable="false"
      show-icon
      class="shrink-0"
    />

    <div class="wf-tabs-header shrink-0">
      <el-tabs v-model="activeTab">
        <el-tab-pane name="todo">
          <template #label>
            <span class="inline-flex items-center gap-1.5">
              待我审批
              <el-badge v-if="counts.todoCount > 0" :value="counts.todoCount" :max="99" />
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane label="我已审批" name="done" />
        <el-tab-pane name="cc">
          <template #label>
            <span class="inline-flex items-center gap-1.5">
              抄送给我
              <el-badge
                v-if="counts.unreadCcCount > 0"
                :value="counts.unreadCcCount"
                :max="99"
                type="warning"
              />
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane name="started">
          <template #label>
            <span class="inline-flex items-center gap-1.5">
              我发起的
              <el-badge
                v-if="counts.returnedCount > 0"
                :value="counts.returnedCount"
                :max="99"
                type="danger"
              />
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- Tab 1: 待我审批 -->
    <AtengTable
      v-if="activeTab === 'todo'"
      :pagination="todoPagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-todo"
      row-key="id"
      border
      class="min-h-0 flex-1"
    >
      <template #query>
        <AtengQueryForm
          :model="todoPagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_TWO_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="节点标识">
            <el-input v-model="todoPagination.query.nodeId" clearable placeholder="如 dept_approve" />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="title" label="流程标题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="processKey" label="流程编码" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono text-xs">{{ asTaskRow(row).processKey }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="nodeName" label="当前节点" width="150" show-overflow-tooltip />
      <el-table-column prop="starterName" label="发起人" width="136" show-overflow-tooltip />
      <el-table-column prop="createTime" label="到达时间" width="170">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asTaskRow(row).createTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" fixed="right">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click="openTaskDrawer(asTaskRow(row))">
            办理
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <!-- Tab 2: 我已审批 -->
    <AtengTable
      v-else-if="activeTab === 'done'"
      :pagination="donePagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-done"
      row-key="id"
      border
      class="min-h-0 flex-1"
    >
      <template #query>
        <AtengQueryForm
          :model="donePagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_TWO_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="办理结果">
            <el-select v-model="donePagination.query.status" clearable placeholder="全部">
              <el-option label="已同意" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
              <el-option label="已退回" value="RETURNED" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="title" label="流程标题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="nodeName" label="办理节点" width="150" show-overflow-tooltip />
      <el-table-column prop="status" label="结果" width="104" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag :type="resolveTaskStatusMeta(asTaskRow(row).status).tagType" size="small">
            {{ asTaskRow(row).statusLabel || resolveTaskStatusMeta(asTaskRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="starterName" label="发起人" width="136" show-overflow-tooltip />
      <el-table-column prop="finishTime" label="办结时间" width="170">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asTaskRow(row).finishTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" fixed="right">
        <template #default="{ row }">
          <el-button
            type="primary"
            link
            size="small"
            @click="openPersonalDrawer(asTaskRow(row).instanceId)"
          >
            查看
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <!-- Tab 3: 抄送给我 -->
    <AtengTable
      v-else-if="activeTab === 'cc'"
      :pagination="ccPagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-cc"
      row-key="id"
      border
      class="min-h-0 flex-1"
      @selection-change="handleCcSelectionChange"
    >
      <template #query>
        <AtengQueryForm
          :model="ccPagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_TWO_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="阅读状态">
            <el-select v-model="ccPagination.query.readStatus" clearable placeholder="全部">
              <el-option label="未读" value="UNREAD" />
              <el-option label="已读" value="READ" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          size="small"
          type="primary"
          plain
          :disabled="selectedCcRows.length === 0"
          @click="handleBatchRead"
        >
          批量标记已读
        </el-button>
      </template>

      <el-table-column type="selection" width="48" />
      <el-table-column prop="title" label="流程标题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="senderName" label="抄送人" width="136" show-overflow-tooltip />
      <el-table-column prop="readStatus" label="状态" width="96" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            :type="asCcRow(row).readStatus === 'UNREAD' ? 'warning' : 'info'"
            size="small"
          >
            {{ asCcRow(row).readStatus === 'UNREAD' ? '未读' : '已读' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="comment" label="附言" min-width="180" show-overflow-tooltip />
      <el-table-column prop="createTime" label="抄送时间" width="170">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asCcRow(row).createTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" fixed="right">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click="handleCcOpen(asCcRow(row))">
            查阅
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <!-- Tab 4: 我发起的 -->
    <AtengTable
      v-else
      :pagination="startedPagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-started"
      row-key="id"
      border
      class="min-h-0 flex-1"
    >
      <template #query>
        <AtengQueryForm
          :model="startedPagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_TWO_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="标题">
            <el-input v-model="startedPagination.query.titleKeyword" clearable placeholder="标题关键字" />
          </el-form-item>
          <el-form-item label="状态">
            <el-select v-model="startedPagination.query.status" clearable placeholder="全部状态">
              <el-option label="审批中" value="RUNNING" />
              <el-option label="已退回" value="RETURNED" />
              <el-option label="已通过" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
              <el-option label="已撤回" value="WITHDRAWN" />
              <el-option label="已终止" value="TERMINATED" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="title" label="申请标题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="processName" label="流程名称" width="160" show-overflow-tooltip />
      <el-table-column prop="status" label="状态" width="124" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag :type="resolveInstanceStatusMeta(asInstanceRow(row).status).tagType" size="small">
            {{
              asInstanceRow(row).statusLabel ||
              resolveInstanceStatusMeta(asInstanceRow(row).status).label
            }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="startTime" label="发起时间" width="170">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asInstanceRow(row).startTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button
            type="primary"
            link
            size="small"
            @click="openPersonalDrawer(asInstanceRow(row).id)"
          >
            {{ asInstanceRow(row).status === 'RETURNED' ? '修订重提' : '查看详情' }}
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <WorkflowInstanceDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :instance-id="drawerInstanceId"
      :task-id="drawerTaskId"
      :read-only-observation="isObserving"
      @changed="refreshActiveTab"
    />
  </div>
</template>

<style scoped>
.wf-tabs-header {
  padding: 0 16px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
}

.wf-tabs-header :deep(.el-tabs__header) {
  margin-bottom: 0;
}
</style>
