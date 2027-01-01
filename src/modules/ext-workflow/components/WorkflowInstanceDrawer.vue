<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElTabPane,
  ElTabs,
  ElTag,
} from 'element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  approveTask,
  ccWorkflowInstance,
  getManageInstanceDetail,
  getPersonalInstanceDetail,
  getReturnableNodes,
  getTaskDetail,
  reassignManageTask,
  rejectTask,
  resubmitWorkflowInstance,
  returnTask,
  terminateManageInstance,
  transferTask,
  withdrawWorkflowInstance,
} from '../api/workflow';
import type {
  BackendFieldPermission,
  ProcessGraph,
  StarterSelectableNodeVO,
  TaskAvailableActionsVO,
  WorkflowInstanceDetailVO,
  WorkflowInstanceVO,
  WorkflowReturnableNodeVO,
  WorkflowTaskDetailVO,
  WorkflowTaskHistoryVO,
  WorkflowTaskVO,
} from '../api/types';
import { useWorkflowRecipients } from '../composables/useWorkflowRecipients';
import WorkflowRuntimeForm from '../form/WorkflowRuntimeForm.vue';
import { resolveInstanceStatusMeta, WORKFLOW_PERMS } from '../workflowHelper';
import WorkflowFlowViewerCard from './WorkflowFlowViewerCard.vue';
import WorkflowHistoryTimeline from './WorkflowHistoryTimeline.vue';

/**
 * 一体化左右双栏流程办理、个人详情与实例监控抽屉：
 * 左栏渲染轻量表单（按视角剥离 HIDDEN）与动作操作区；右栏渲染 ./viewer 五态流转图与历史时间线。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowInstanceDrawer' });

const props = defineProps<{
  modelValue: boolean;
  mode: 'task' | 'personal' | 'monitor';
  instanceId?: string | null;
  taskId?: string | null;
  readOnlyObservation?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const authStore = useAuthStore();
const { users, ensureLoaded, searchUsers, filterStarterCandidates } = useWorkflowRecipients();

const runtimeFormRef = ref<InstanceType<typeof WorkflowRuntimeForm> | null>(null);
const loading = ref(false);
const acting = ref(false);
const rightTab = ref<'diagram' | 'history'>('diagram');
const loadError = ref('');

const taskDetail = ref<WorkflowTaskDetailVO | null>(null);
const instanceDetail = ref<WorkflowInstanceDetailVO | null>(null);
const formData = ref<Record<string, unknown>>({});
const actionComment = ref('');
const resubmitMode = ref(false);
const starterSelected = ref<Record<string, string[]>>({});
const searchingUsers = ref(false);

// 退回弹窗状态
const returnDialogVisible = ref(false);
const returnableLoading = ref(false);
const returnableNodes = ref<WorkflowReturnableNodeVO[]>([]);
const selectedReturnNodeId = ref('');
const returnComment = ref('');

// 转办 / 人工抄送 / 强制改派 / 强制终止弹窗状态
const transferDialogVisible = ref(false);
const transferTargetUserId = ref('');
const transferComment = ref('');

const ccDialogVisible = ref(false);
const ccReceiverIds = ref<string[]>([]);
const ccComment = ref('');

const reassignDialogVisible = ref(false);
const reassignTaskTarget = ref<WorkflowTaskVO | null>(null);
const reassignTargetUserId = ref('');
const reassignReason = ref('');

const terminateDialogVisible = ref(false);
const terminateReason = ref('');

const activeInstance = computed<WorkflowInstanceVO | null>(() =>
  props.mode === 'task' ? taskDetail.value?.instance ?? null : instanceDetail.value?.instance ?? null,
);

const activeGraph = computed<ProcessGraph | null>(() =>
  props.mode === 'task' ? taskDetail.value?.graph ?? null : instanceDetail.value?.graph ?? null,
);

const activeFormSchema = computed<Record<string, unknown>>(() =>
  props.mode === 'task'
    ? taskDetail.value?.formSchema ?? {}
    : instanceDetail.value?.formSchema ?? {},
);

const activeFieldPermissions = computed<Record<string, BackendFieldPermission>>(() =>
  props.mode === 'task'
    ? taskDetail.value?.fieldPermissions ?? {}
    : instanceDetail.value?.effectiveFieldPermissions ?? {},
);

const activeNodeStatusMap = computed<Record<string, string>>(() =>
  props.mode === 'task'
    ? taskDetail.value?.nodeStatusMap ?? {}
    : instanceDetail.value?.nodeStatusMap ?? {},
);

const activeHistories = computed<WorkflowTaskHistoryVO[]>(() =>
  props.mode === 'task'
    ? taskDetail.value?.histories ?? []
    : instanceDetail.value?.histories ?? [],
);

const availableActions = computed<TaskAvailableActionsVO | null>(() =>
  props.mode === 'task' ? taskDetail.value?.availableActions ?? null : null,
);

const pendingTasks = computed<WorkflowTaskVO[]>(() => instanceDetail.value?.pendingTasks ?? []);

const canIntervene = computed<boolean>(
  () =>
    props.mode === 'monitor' &&
    Boolean(instanceDetail.value?.canIntervene || authStore.hasPermission(WORKFLOW_PERMS.INTERVENE)),
);

const isInstanceActive = computed<boolean>(() => {
  const status = activeInstance.value?.status;
  return status === 'RUNNING' || status === 'RETURNED';
});

const isFormReadonly = computed<boolean>(() => {
  if (props.mode === 'monitor') {
    return true;
  }
  if (props.mode === 'task') {
    return Boolean(props.readOnlyObservation);
  }
  return !resubmitMode.value;
});

const starterSelectableNodes = computed<StarterSelectableNodeVO[]>(
  () => instanceDetail.value?.starterSelectableNodes ?? [],
);

const statusMeta = computed(() => resolveInstanceStatusMeta(activeInstance.value?.status));

const drawerTitle = computed<string>(() => {
  if (props.mode === 'task') {
    return taskDetail.value?.task.nodeName
      ? `审批办理 · ${taskDetail.value.task.nodeName}`
      : '审批办理';
  }
  if (props.mode === 'monitor') {
    return '实例监控详情';
  }
  return '流程实例详情';
});

async function loadDrawerData(): Promise<void> {
  if (!props.modelValue) {
    return;
  }
  loading.value = true;
  loadError.value = '';
  actionComment.value = '';
  resubmitMode.value = false;
  rightTab.value = 'diagram';
  taskDetail.value = null;
  instanceDetail.value = null;
  formData.value = {};
  starterSelected.value = {};

  try {
    void ensureLoaded().catch(() => {
      // 选人预热失败不阻塞主体详情展示
    });
    if (props.mode === 'task' && props.taskId) {
      const detail = await getTaskDetail(props.taskId);
      taskDetail.value = detail;
      formData.value = { ...(detail.instance.formData ?? {}) };
    } else if (props.mode === 'monitor' && props.instanceId) {
      const detail = await getManageInstanceDetail(props.instanceId);
      instanceDetail.value = detail;
      formData.value = { ...(detail.instance.formData ?? {}) };
    } else if (props.instanceId) {
      const detail = await getPersonalInstanceDetail(props.instanceId);
      instanceDetail.value = detail;
      formData.value = { ...(detail.instance.formData ?? {}) };
      const map: Record<string, string[]> = {};
      for (const node of detail.starterSelectableNodes ?? []) {
        map[node.nodeId] = [];
      }
      starterSelected.value = map;
    }
  } catch (error) {
    loadError.value = resolveContextualErrorMessage(error, '加载流程详情失败');
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.instanceId, props.taskId] as const,
  ([visible]) => {
    if (visible) {
      void loadDrawerData();
    }
  },
  { immediate: true },
);

async function handleSearchUsers(keyword: string): Promise<void> {
  searchingUsers.value = true;
  try {
    await searchUsers(keyword);
  } catch {
    // 忽略瞬时检索错误
  } finally {
    searchingUsers.value = false;
  }
}

function closeAndRefresh(): void {
  emit('update:modelValue', false);
  emit('changed');
}

async function handleApprove(): Promise<void> {
  if (!taskDetail.value || acting.value) {
    return;
  }
  const check = (await runtimeFormRef.value?.validate()) ?? { valid: true, errors: {} };
  if (!check.valid) {
    ElMessage.warning('请完善当前节点可编辑必填字段后再同意通过');
    return;
  }
  acting.value = true;
  try {
    const editableData = runtimeFormRef.value?.getFormData() ?? formData.value;
    await approveTask(taskDetail.value.task.id, {
      comment: actionComment.value.trim() || undefined,
      formData: editableData,
    });
    ElMessage.success('已同意并通过当前审批任务');
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '同意审批操作失败'));
  } finally {
    acting.value = false;
  }
}

async function handleReject(): Promise<void> {
  if (!taskDetail.value || acting.value) {
    return;
  }
  acting.value = true;
  try {
    await rejectTask(taskDetail.value.task.id, {
      comment: actionComment.value.trim() || undefined,
    });
    ElMessage.success('已驳回并终止该流程实例');
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '驳回操作失败'));
  } finally {
    acting.value = false;
  }
}

async function openReturnDialog(): Promise<void> {
  if (!taskDetail.value) {
    return;
  }
  returnDialogVisible.value = true;
  returnableLoading.value = true;
  selectedReturnNodeId.value = '';
  returnComment.value = actionComment.value;
  try {
    const list = await getReturnableNodes(taskDetail.value.task.id);
    returnableNodes.value = list;
    selectedReturnNodeId.value = list[0]?.nodeId ?? '';
  } catch (error) {
    returnableNodes.value = [];
    ElMessage.error(resolveContextualErrorMessage(error, '获取可退回节点列表失败'));
  } finally {
    returnableLoading.value = false;
  }
}

async function confirmReturn(): Promise<void> {
  if (!taskDetail.value) {
    return;
  }
  if (!selectedReturnNodeId.value) {
    ElMessage.warning('请选择退回目标节点');
    return;
  }
  acting.value = true;
  try {
    await returnTask(taskDetail.value.task.id, {
      targetNodeId: selectedReturnNodeId.value,
      comment: returnComment.value.trim() || undefined,
    });
    ElMessage.success('已退回至指定节点');
    returnDialogVisible.value = false;
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '退回节点操作失败'));
  } finally {
    acting.value = false;
  }
}

async function confirmTransfer(): Promise<void> {
  if (!taskDetail.value) {
    return;
  }
  if (!transferTargetUserId.value) {
    ElMessage.warning('请选择转办目标成员');
    return;
  }
  acting.value = true;
  try {
    await transferTask(taskDetail.value.task.id, {
      targetUserId: transferTargetUserId.value,
      comment: transferComment.value.trim() || undefined,
    });
    ElMessage.success('已成功转办当前待办');
    transferDialogVisible.value = false;
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '转办任务失败'));
  } finally {
    acting.value = false;
  }
}

async function confirmCc(): Promise<void> {
  const targetInstanceId = activeInstance.value?.id;
  if (!targetInstanceId) {
    return;
  }
  if (ccReceiverIds.value.length === 0) {
    ElMessage.warning('请至少选择一名抄送接收人');
    return;
  }
  acting.value = true;
  try {
    await ccWorkflowInstance(targetInstanceId, {
      taskId: taskDetail.value?.task.id,
      receiverIds: ccReceiverIds.value,
      comment: ccComment.value.trim() || undefined,
    });
    ElMessage.success('已完成抄送');
    ccDialogVisible.value = false;
    await loadDrawerData();
    emit('changed');
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '人工抄送失败'));
  } finally {
    acting.value = false;
  }
}

async function handleWithdraw(): Promise<void> {
  const instance = activeInstance.value;
  if (!instance) {
    return;
  }
  const ok = await runConfirmedAction({
    title: '撤回确认',
    message: `确认撤回流程「${instance.title}」吗？撤回后相关未决待办将自动取消。`,
    confirmButtonText: '确认撤回',
    successMessage: '已撤回该流程申请',
    errorFallback: '撤回流程失败',
    execute: async () => {
      await withdrawWorkflowInstance(instance.id, {
        comment: actionComment.value.trim() || undefined,
      });
    },
    onSuccess: closeAndRefresh,
  });
  if (!ok) {
    return;
  }
}

async function handleResubmit(): Promise<void> {
  const instance = activeInstance.value;
  if (!instance || acting.value) {
    return;
  }
  const check = (await runtimeFormRef.value?.validate()) ?? { valid: true, errors: {} };
  if (!check.valid) {
    ElMessage.warning('请完善表单必填项后再重新提交');
    return;
  }
  acting.value = true;
  try {
    const updatedData = runtimeFormRef.value?.getFormData() ?? formData.value;
    await resubmitWorkflowInstance(instance.id, {
      formData: updatedData,
      starterSelectedAssignees: starterSelected.value,
      comment: actionComment.value.trim() || undefined,
    });
    ElMessage.success('已修订并重新提交审批');
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '重新提交失败'));
  } finally {
    acting.value = false;
  }
}

function openReassignDialog(task: WorkflowTaskVO): void {
  reassignTaskTarget.value = task;
  reassignTargetUserId.value = '';
  reassignReason.value = '';
  reassignDialogVisible.value = true;
}

async function confirmReassign(): Promise<void> {
  if (!reassignTaskTarget.value) {
    return;
  }
  if (!reassignTargetUserId.value) {
    ElMessage.warning('请选择新的在职受派人');
    return;
  }
  if (!reassignReason.value.trim()) {
    ElMessage.warning('管理员强制改派必须填写原因说明');
    return;
  }
  acting.value = true;
  try {
    await reassignManageTask(reassignTaskTarget.value.id, {
      targetUserId: reassignTargetUserId.value,
      reason: reassignReason.value.trim(),
    });
    ElMessage.success('已强制改派该待办任务');
    reassignDialogVisible.value = false;
    await loadDrawerData();
    emit('changed');
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '强制改派失败'));
  } finally {
    acting.value = false;
  }
}

async function confirmTerminate(): Promise<void> {
  const instance = activeInstance.value;
  if (!instance) {
    return;
  }
  if (!terminateReason.value.trim()) {
    ElMessage.warning('管理员强制终止必须填写原因说明');
    return;
  }
  acting.value = true;
  try {
    await terminateManageInstance(instance.id, {
      reason: terminateReason.value.trim(),
    });
    ElMessage.success('已强制终止该流程实例');
    terminateDialogVisible.value = false;
    closeAndRefresh();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '强制终止流程失败'));
  } finally {
    acting.value = false;
  }
}
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="drawerTitle"
    size="1120px"
    destroy-on-close
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <el-skeleton v-if="loading" :rows="10" animated />
    <el-alert v-else-if="loadError" type="error" :title="loadError" show-icon :closable="false" />

    <div v-else-if="activeInstance" class="wf-detail-layout">
      <!-- 左栏：实例摘要 + 规范表单 + 动作区 -->
      <div class="wf-detail-left">
        <div class="wf-meta-card">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="m-0 text-base font-semibold text-ink-primary">
              {{ activeInstance.title }}
            </h3>
            <el-tag :type="statusMeta.tagType" size="small">
              {{ activeInstance.statusLabel || statusMeta.label }}
            </el-tag>
          </div>
          <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary tabular-nums">
            <span>流程：{{ activeInstance.processName || activeInstance.processKey }} (v{{ activeInstance.versionNo }})</span>
            <span>发起人：{{ activeInstance.starterName || `#${activeInstance.starterId}` }}</span>
            <span>发起时间：{{ activeInstance.startTime || '-' }}</span>
            <span v-if="activeInstance.endTime">结束时间：{{ activeInstance.endTime }}</span>
          </div>
        </div>

        <el-alert
          v-if="mode === 'task' && readOnlyObservation"
          type="warning"
          title="当前处于跨租户观察态，禁止提交审批动作"
          :closable="false"
          show-icon
        />

        <!-- 监控视角在途待办与离职失效告警 -->
        <div v-if="mode === 'monitor' && pendingTasks.length > 0" class="wf-pending-box">
          <div class="mb-2 text-xs font-semibold text-ink-secondary">当前未决待办任务</div>
          <div class="space-y-2">
            <div
              v-for="task in pendingTasks"
              :key="task.id"
              :class="['wf-pending-row', task.assigneeInactive && 'is-inactive']"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2 text-sm text-ink-primary">
                  <span>{{ task.nodeName || task.nodeId }}</span>
                  <span class="text-xs text-ink-secondary">
                    受派人：{{ task.assigneeName || `#${task.assigneeId}` }}
                  </span>
                  <el-tag
                    v-if="task.assigneeInactive"
                    type="danger"
                    size="small"
                    effect="dark"
                    :data-testid="`inactive-assignee-badge-${task.id}`"
                  >
                    受派人已停用/离职，请改派
                  </el-tag>
                </div>
              </div>
              <el-button
                v-if="canIntervene"
                type="warning"
                size="small"
                plain
                :data-testid="`reassign-task-btn-${task.id}`"
                @click="openReassignDialog(task)"
              >
                强制改派
              </el-button>
            </div>
          </div>
        </div>

        <div class="wf-form-card">
          <div class="mb-3 flex items-center justify-between">
            <span class="text-sm font-semibold text-ink-primary">申请表单</span>
            <span v-if="mode === 'personal'" class="text-xs text-ink-muted">
              已按当前参与节点权限隐藏不可见字段
            </span>
          </div>
          <WorkflowRuntimeForm
            ref="runtimeFormRef"
            v-model:form-data="formData"
            :schema="activeFormSchema"
            :field-permissions="activeFieldPermissions"
            :readonly="isFormReadonly"
          />

          <template v-if="resubmitMode && starterSelectableNodes.length > 0">
            <el-form label-position="top" class="mt-4 border-t border-border-subtle pt-3">
              <el-form-item
                v-for="node in starterSelectableNodes"
                :key="node.nodeId"
                :label="`重选审批人 · ${node.nodeName}`"
              >
                <el-select
                  :model-value="starterSelected[node.nodeId] ?? []"
                  multiple
                  filterable
                  clearable
                  placeholder="留空则沿用原选人"
                  class="w-full"
                  @update:model-value="val => { starterSelected = { ...starterSelected, [node.nodeId]: val }; }"
                >
                  <el-option
                    v-for="u in filterStarterCandidates(node)"
                    :key="u.userId"
                    :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
                    :value="u.userId"
                  />
                </el-select>
              </el-form-item>
            </el-form>
          </template>
        </div>

        <!-- 待办办理意见与动态工具栏 -->
        <div v-if="mode === 'task' && availableActions && !readOnlyObservation" class="wf-action-card">
          <el-input
            v-model="actionComment"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="请输入审批意见或说明（可选）"
          />
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <el-button
              v-if="availableActions.cc"
              type="info"
              plain
              size="small"
              :disabled="acting"
              @click="ccReceiverIds = []; ccComment = actionComment; ccDialogVisible = true"
            >
              抄送
            </el-button>
            <el-button
              v-if="availableActions.transfer"
              plain
              size="small"
              :disabled="acting"
              @click="transferTargetUserId = ''; transferComment = actionComment; transferDialogVisible = true"
            >
              转办
            </el-button>
            <el-button
              v-if="availableActions.returnTask"
              type="warning"
              plain
              size="small"
              :disabled="acting"
              @click="openReturnDialog"
            >
              退回节点
            </el-button>
            <el-button
              v-if="availableActions.reject"
              type="danger"
              plain
              size="small"
              :loading="acting"
              @click="handleReject"
            >
              驳回终止
            </el-button>
            <el-button
              v-if="availableActions.approve"
              type="primary"
              size="small"
              :loading="acting"
              @click="handleApprove"
            >
              同意通过
            </el-button>
          </div>
        </div>

        <!-- 个人视角撤回与退回重提 -->
        <div
          v-else-if="mode === 'personal' && !readOnlyObservation && (instanceDetail?.canWithdraw || instanceDetail?.canResubmit)"
          class="wf-action-card"
        >
          <el-input
            v-model="actionComment"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="输入撤回或重提说明（可选）"
          />
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <el-button
              v-if="instanceDetail?.canWithdraw && !resubmitMode"
              type="warning"
              plain
              size="small"
              @click="handleWithdraw"
            >
              撤回申请
            </el-button>
            <template v-if="instanceDetail?.canResubmit">
              <el-button
                v-if="!resubmitMode"
                type="primary"
                size="small"
                @click="resubmitMode = true"
              >
                修订并重新提交
              </el-button>
              <template v-else>
                <el-button size="small" @click="resubmitMode = false">取消修订</el-button>
                <el-button type="primary" size="small" :loading="acting" @click="handleResubmit">
                  提交重审
                </el-button>
              </template>
            </template>
          </div>
        </div>

        <!-- 监控特权终止 -->
        <div
          v-else-if="mode === 'monitor' && canIntervene && isInstanceActive"
          class="flex items-center justify-end gap-2"
        >
          <el-button
            type="danger"
            plain
            data-testid="terminate-instance-btn"
            @click="terminateReason = ''; terminateDialogVisible = true"
          >
            强制终止实例
          </el-button>
        </div>
      </div>

      <!-- 右栏：轻量流程图追踪 + 流转历史 -->
      <div class="wf-detail-right">
        <el-tabs v-model="rightTab">
          <el-tab-pane label="流程追踪图" name="diagram">
            <WorkflowFlowViewerCard
              :graph="activeGraph"
              :node-status-map="activeNodeStatusMap"
              :histories="activeHistories"
              height="480px"
            />
          </el-tab-pane>
          <el-tab-pane label="审批流水" name="history">
            <WorkflowHistoryTimeline :histories="activeHistories" />
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </el-drawer>

  <!-- 退回前置节点弹窗 -->
  <el-dialog v-model="returnDialogVisible" title="退回前置节点" width="460px" append-to-body>
    <el-skeleton v-if="returnableLoading" :rows="3" animated />
    <el-form v-else label-position="top">
      <el-form-item label="目标退回节点" required>
        <el-select
          v-if="returnableNodes.length > 0"
          v-model="selectedReturnNodeId"
          placeholder="请选择退回目标"
          class="w-full"
        >
          <el-option
            v-for="node in returnableNodes"
            :key="node.nodeId"
            :label="`${node.nodeName} (${node.nodeId})`"
            :value="node.nodeId"
          />
        </el-select>
        <el-alert
          v-else
          type="info"
          title="当前节点策略限制下没有可用的前置退回节点"
          :closable="false"
          show-icon
        />
      </el-form-item>
      <el-form-item label="退回意见">
        <el-input v-model="returnComment" type="textarea" :rows="3" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="returnDialogVisible = false">取消</el-button>
      <el-button
        type="warning"
        :loading="acting"
        :disabled="returnableNodes.length === 0"
        @click="confirmReturn"
      >
        确认退回
      </el-button>
    </template>
  </el-dialog>

  <!-- 转办弹窗 -->
  <el-dialog v-model="transferDialogVisible" title="转办待办" width="460px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="转办给" required>
        <el-select
          v-model="transferTargetUserId"
          filterable
          remote
          :loading="searchingUsers"
          :remote-method="handleSearchUsers"
          placeholder="搜索同租户在职同事"
          class="w-full"
        >
          <el-option
            v-for="u in users"
            :key="u.userId"
            :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
            :value="u.userId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="转办说明">
        <el-input v-model="transferComment" type="textarea" :rows="3" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="transferDialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="acting" @click="confirmTransfer">确认转办</el-button>
    </template>
  </el-dialog>

  <!-- 人工抄送弹窗 -->
  <el-dialog v-model="ccDialogVisible" title="人工抄送" width="460px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="抄送接收人" required>
        <el-select
          v-model="ccReceiverIds"
          multiple
          filterable
          remote
          :loading="searchingUsers"
          :remote-method="handleSearchUsers"
          placeholder="选择需要知会的同事"
          class="w-full"
        >
          <el-option
            v-for="u in users"
            :key="u.userId"
            :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
            :value="u.userId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="抄送附言">
        <el-input v-model="ccComment" type="textarea" :rows="3" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="ccDialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="acting" @click="confirmCc">发送抄送</el-button>
    </template>
  </el-dialog>

  <!-- 管理员强制改派弹窗 -->
  <el-dialog v-model="reassignDialogVisible" title="管理员强制改派" width="480px" append-to-body>
    <el-form label-position="top">
      <el-form-item label="新受派人" required>
        <el-select
          v-model="reassignTargetUserId"
          filterable
          remote
          :loading="searchingUsers"
          :remote-method="handleSearchUsers"
          placeholder="搜索同租户在职成员"
          class="w-full"
        >
          <el-option
            v-for="u in users"
            :key="u.userId"
            :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
            :value="u.userId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="改派原因（审计必填）" required>
        <el-input
          v-model="reassignReason"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          placeholder="请填写强制改派原因（如原审批人离职）"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="reassignDialogVisible = false">取消</el-button>
      <el-button type="warning" :loading="acting" @click="confirmReassign">确认改派</el-button>
    </template>
  </el-dialog>

  <!-- 管理员强制终止弹窗 -->
  <el-dialog v-model="terminateDialogVisible" title="管理员强制终止实例" width="480px" append-to-body>
    <el-alert
      type="warning"
      title="强制终止后将关闭该实例全部未决待办且不可恢复，操作将写入审计日志。"
      :closable="false"
      show-icon
      class="mb-3"
    />
    <el-form label-position="top">
      <el-form-item label="终止原因（审计必填）" required>
        <el-input
          v-model="terminateReason"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          placeholder="请填写强制终止原因"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="terminateDialogVisible = false">取消</el-button>
      <el-button type="danger" :loading="acting" @click="confirmTerminate">确认终止</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.wf-detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(360px, 0.85fr);
  gap: 16px;
  align-items: start;
}

@media (max-width: 960px) {
  .wf-detail-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.wf-detail-left {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.wf-detail-right {
  min-width: 0;
}

.wf-meta-card,
.wf-form-card,
.wf-action-card,
.wf-pending-box {
  padding: 14px 16px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
}

.wf-pending-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--solid-border-light);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-subtle);
}

.wf-pending-row.is-inactive {
  border-color: var(--solid-danger-border);
  background-color: var(--solid-danger-soft);
}
</style>
