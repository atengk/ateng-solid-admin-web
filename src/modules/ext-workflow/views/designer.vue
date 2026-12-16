<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import '@atengk/flow-vue/style.css';
import {
  AtengFlowDesigner,
  DEFAULT_STENCIL_GROUPS,
  type AtengFlowDesignerInstance,
  type FlowGraph,
} from '@atengk/flow-vue';
import type { FormSchema } from '@atengk/form-designer-vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
} from 'element-plus';
import { ArrowLeft, Check, Upload } from '@element-plus/icons-vue';
import { useTenantStore } from '@/stores/tenant';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  getDefinitionDetail,
  listServiceHandlers,
  publishDefinition,
  saveDefinitionDraft,
  validateDefinition,
} from '../api/workflow';
import type {
  BackendFieldPermission,
  ProcessGraph,
  ProcessPolicy,
  WorkflowDefinitionVO,
  WorkflowServiceHandlerVO,
  WorkflowValidationIssueVO,
} from '../api/types';
import WorkflowEdgeFieldsPanel from '../components/designer/WorkflowEdgeFieldsPanel.vue';
import WorkflowFormBuilder from '../components/designer/WorkflowFormBuilder.vue';
import WorkflowNodeFieldsPanel from '../components/designer/WorkflowNodeFieldsPanel.vue';
import {
  resetWorkflowRecipientsCache,
  useWorkflowRecipients,
} from '../composables/useWorkflowRecipients';
import {
  collectFormFieldEntries,
  createDefaultProcessGraph,
  createEmptyWorkflowFormSchema,
  fromFlowGraph,
  normalizeToFormSchema,
  resolveDefinitionStatusMeta,
  serializeCanonicalFormSchema,
  toFlowGraph,
  WORKFLOW_CATEGORY_OPTIONS,
  WORKFLOW_PERMS,
} from '../workflowHelper';

/**
 * 全屏独立流程与表单可视化编排设计器（脱壳无布局路由 /ext/workflow/designer/:id）：
 * 仅此异步页面引入 @atengk/flow-vue 与 @atengk/form-designer-vue 根入口，通过 EXT:WORKFLOW_CHUNK 隔离分包；
 * 保存/校验一律调用 getDefinitionGraph() 无损保留节点宽高与边折线 pointsList。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtWorkflowDesigner' });

const route = useRoute();
const router = useRouter();
const tenantStore = useTenantStore();
const { ensureLoaded: ensureRecipientsLoaded } = useWorkflowRecipients();

const flowDesignerRef = ref<AtengFlowDesignerInstance | null>(null);
const loading = ref(true);
const saving = ref(false);
const validating = ref(false);
const publishing = ref(false);
const activeStep = ref<'basic' | 'form' | 'flow'>('flow');

const definition = ref<WorkflowDefinitionVO | null>(null);
const processKey = computed(() => String(route.params.id ?? '').trim());
const processName = ref('');
const category = ref('GENERAL');
const version = ref<number | undefined>(undefined);
const spelEnabled = ref(false);
const policy = ref<ProcessPolicy>({
  withdrawPolicy: 'BEFORE_FIRST_APPROVAL',
  preventDuplicateActiveBusinessKey: false,
  fieldPermissionMode: 'REJECT',
});

const formSchema = ref<FormSchema>(createEmptyWorkflowFormSchema());
const flowGraph = ref<FlowGraph>(toFlowGraph(createDefaultProcessGraph()));
const fieldPermissions = ref<Record<string, Record<string, BackendFieldPermission>>>({});
const serviceHandlers = ref<WorkflowServiceHandlerVO[]>([]);
const validationIssues = ref<WorkflowValidationIssueVO[]>([]);

const formFields = computed(() => collectFormFieldEntries(formSchema.value));
const statusMeta = computed(() => resolveDefinitionStatusMeta(definition.value?.status));

// 严格限定审批节点白名单为 USER_TASK，防止 SERVICE_TASK / CC_TASK 误渲染审批表单
const approvalNodeTypes = ['flow:user-task'] as const;

async function loadDesigner(): Promise<void> {
  if (!processKey.value) {
    return;
  }
  loading.value = true;
  validationIssues.value = [];
  try {
    const [detail, handlers] = await Promise.all([
      getDefinitionDetail(processKey.value),
      listServiceHandlers().catch(() => [] as WorkflowServiceHandlerVO[]),
    ]);
    void ensureRecipientsLoaded().catch(() => {
      // 选人预热失败不阻塞画布打开
    });
    definition.value = detail;
    processName.value = detail.name;
    category.value = detail.category || 'GENERAL';
    version.value = detail.version ?? undefined;
    spelEnabled.value = Boolean(detail.spelEnabled);
    policy.value = detail.draftPolicy
      ? { ...detail.draftPolicy }
      : {
          withdrawPolicy: 'BEFORE_FIRST_APPROVAL',
          preventDuplicateActiveBusinessKey: false,
          fieldPermissionMode: 'REJECT',
        };
    formSchema.value = normalizeToFormSchema(detail.draftFormSchema);
    fieldPermissions.value = { ...(detail.draftFieldPermissions ?? {}) };
    flowGraph.value = toFlowGraph(detail.draftGraph ?? createDefaultProcessGraph());
    serviceHandlers.value = handlers;
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '加载流程定义详情失败'));
  } finally {
    loading.value = false;
  }
}

function captureBackendGraph(): ProcessGraph {
  const exported = flowDesignerRef.value?.getDefinitionGraph();
  const source = exported && exported.nodes.length > 0 ? exported : flowGraph.value;
  return fromFlowGraph(source);
}

function updateNodePermissions(
  nodeId: string,
  perms: Record<string, BackendFieldPermission>,
): void {
  fieldPermissions.value = {
    ...fieldPermissions.value,
    [nodeId]: perms,
  };
}

function cleanFieldPermissionsForGraph(
  graph: ProcessGraph,
): Record<string, Record<string, BackendFieldPermission>> {
  const validNodeIds = new Set(graph.nodes.map(n => n.nodeId));
  const validFieldPaths = new Set(formFields.value.map(f => f.path));
  const cleaned: Record<string, Record<string, BackendFieldPermission>> = {};
  for (const [nodeId, matrix] of Object.entries(fieldPermissions.value)) {
    if (!validNodeIds.has(nodeId)) {
      continue;
    }
    const nextMatrix: Record<string, BackendFieldPermission> = {};
    for (const [fieldKey, perm] of Object.entries(matrix)) {
      if (validFieldPaths.has(fieldKey)) {
        nextMatrix[fieldKey] = perm;
      }
    }
    if (Object.keys(nextMatrix).length > 0) {
      cleaned[nodeId] = nextMatrix;
    }
  }
  return cleaned;
}

async function handleDryValidate(): Promise<boolean> {
  validating.value = true;
  validationIssues.value = [];
  try {
    const backendGraph = captureBackendGraph();
    const res = await validateDefinition({
      processKey: processKey.value,
      graph: backendGraph,
      formSchema: serializeCanonicalFormSchema(formSchema.value),
      fieldPermissions: cleanFieldPermissionsForGraph(backendGraph),
      policy: policy.value,
    });
    validationIssues.value = res.issues ?? [];
    if (res.valid) {
      ElMessage.success('全量干跑校验通过');
    } else {
      ElMessage.warning(`发现 ${validationIssues.value.length} 项校验问题，请按列表修正`);
    }
    return res.valid;
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '干跑校验失败'));
    return false;
  } finally {
    validating.value = false;
  }
}

async function handleSaveDraft(): Promise<boolean> {
  if (!processName.value.trim()) {
    ElMessage.warning('请在基础配置中填写流程名称');
    return false;
  }
  saving.value = true;
  try {
    const backendGraph = captureBackendGraph();
    const saved = await saveDefinitionDraft({
      processKey: processKey.value,
      name: processName.value.trim(),
      category: category.value,
      graph: backendGraph,
      formSchema: serializeCanonicalFormSchema(formSchema.value),
      fieldPermissions: cleanFieldPermissionsForGraph(backendGraph),
      policy: policy.value,
      version: version.value,
    });
    definition.value = saved;
    version.value = saved.version ?? version.value;
    flowGraph.value = toFlowGraph(saved.draftGraph ?? backendGraph);
    ElMessage.success('流程草稿已保存');
    return true;
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '保存流程草稿失败'));
    return false;
  } finally {
    saving.value = false;
  }
}

async function handlePublish(): Promise<void> {
  publishing.value = true;
  try {
    const saved = await handleSaveDraft();
    if (!saved) {
      return;
    }
    const valid = await handleDryValidate();
    if (!valid) {
      return;
    }
    const ver = await publishDefinition(processKey.value);
    ElMessage.success(`已发布新版本 v${ver.versionNo}`);
    await loadDesigner();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '发布流程失败'));
  } finally {
    publishing.value = false;
  }
}

function focusIssue(path?: string): void {
  if (!path || activeStep.value !== 'flow') {
    return;
  }
  flowDesignerRef.value?.focusElement(path);
}

function goBack(): void {
  void router.push('/ext/workflow/definition');
}

onMounted(() => {
  void loadDesigner();
});

watch(
  () => tenantStore.activeTenantId,
  () => {
    resetWorkflowRecipientsCache();
    ElMessage.info('工作租户已切换，已返回流程定义列表');
    goBack();
  },
);
</script>

<template>
  <div class="wf-designer-shell">
    <header class="wf-designer-topbar">
      <div class="flex min-w-0 items-center gap-3">
        <el-button text :icon="ArrowLeft" @click="goBack">返回列表</el-button>
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="m-0 truncate text-base font-semibold text-ink-primary">
              {{ processName || processKey }}
            </h1>
            <el-tag :type="statusMeta.tagType" size="small">{{ statusMeta.label }}</el-tag>
          </div>
          <div class="truncate font-mono text-xs text-ink-muted">{{ processKey }}</div>
        </div>
      </div>

      <nav class="wf-step-nav" aria-label="设计器步骤">
        <button
          type="button"
          :class="['wf-step-btn', activeStep === 'basic' && 'is-active']"
          @click="activeStep = 'basic'"
        >
          1. 基础与策略
        </button>
        <button
          type="button"
          :class="['wf-step-btn', activeStep === 'form' && 'is-active']"
          @click="activeStep = 'form'"
        >
          2. 表单设计
        </button>
        <button
          type="button"
          :class="['wf-step-btn', activeStep === 'flow' && 'is-active']"
          @click="activeStep = 'flow'"
        >
          3. 流程编排
        </button>
      </nav>

      <div class="flex shrink-0 items-center gap-2">
        <el-button :loading="validating" @click="handleDryValidate">干跑校验</el-button>
        <el-button type="primary" plain :icon="Check" :loading="saving" @click="handleSaveDraft">
          保存草稿
        </el-button>
        <el-button
          v-permission="WORKFLOW_PERMS.PUBLISH"
          type="primary"
          :icon="Upload"
          :loading="publishing"
          @click="handlePublish"
        >
          发布版本
        </el-button>
      </div>
    </header>

    <div v-if="validationIssues.length > 0" class="wf-issue-bar" role="alert">
      <div class="mb-1 flex items-center justify-between text-xs font-semibold">
        <span>校验诊断问题（{{ validationIssues.length }}）</span>
        <el-button size="small" link @click="validationIssues = []">收起</el-button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="(issue, idx) in validationIssues"
          :key="`${issue.path}-${idx}`"
          type="button"
          class="wf-issue-chip"
          @click="focusIssue(issue.path)"
        >
          <span v-if="issue.path" class="font-mono">[{{ issue.path }}]</span>
          {{ issue.message }}
        </button>
      </div>
    </div>

    <main class="wf-designer-body">
      <div v-if="loading" class="p-8">
        <el-skeleton :rows="10" animated />
      </div>

      <!-- Step 1: 基础与策略 -->
      <div v-else-if="activeStep === 'basic'" class="mx-auto max-w-2xl p-6">
        <div class="rounded-lg border border-border bg-surface p-6 space-y-4">
          <el-alert
            v-if="!spelEnabled"
            type="info"
            title="当前服务端已关闭 SpEL 表达式求值，连线分支统一使用结构化条件树 DSL 配置。"
            :closable="false"
            show-icon
          />
          <el-form label-position="top">
            <el-form-item label="流程编码（只读）">
              <el-input :model-value="processKey" disabled />
            </el-form-item>
            <el-form-item label="流程名称" required>
              <el-input v-model="processName" maxlength="128" show-word-limit />
            </el-form-item>
            <el-form-item label="流程分类">
              <el-select v-model="category" class="w-full">
                <el-option
                  v-for="cat in WORKFLOW_CATEGORY_OPTIONS"
                  :key="cat.value"
                  :label="cat.label"
                  :value="cat.value"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="发起人撤回策略">
              <el-select v-model="policy.withdrawPolicy" class="w-full">
                <el-option label="首次审批前允许撤回" value="BEFORE_FIRST_APPROVAL" />
                <el-option label="全程允许撤回" value="ANYTIME_RUNNING" />
                <el-option label="禁止撤回" value="DISABLED" />
              </el-select>
            </el-form-item>
            <el-form-item label="防重复活跃业务键">
              <el-switch v-model="policy.preventDuplicateActiveBusinessKey" />
            </el-form-item>
          </el-form>
        </div>
      </div>

      <!-- Step 2: 14+3 规范表单设计器 -->
      <WorkflowFormBuilder
        v-else-if="activeStep === 'form'"
        v-model:schema="formSchema"
      />

      <!-- Step 3: 流程编排设计器（保留 v-show 以维持实例与撤销栈） -->
      <div v-show="activeStep === 'flow' && !loading" class="h-full w-full">
        <AtengFlowDesigner
          ref="flowDesignerRef"
          v-model="flowGraph"
          :stencil-groups="DEFAULT_STENCIL_GROUPS"
          :approval-node-types="approvalNodeTypes"
          :show-toolbar="true"
          :show-panel="true"
          panel-width="350px"
          height="100%"
        >
          <template #node-fields="scope">
            <WorkflowNodeFieldsPanel
              :element="scope.element"
              :disabled="scope.disabled"
              :update-property="scope.updateProperty"
              :form-fields="formFields"
              :service-handlers="serviceHandlers"
              :node-permissions="fieldPermissions[scope.element.id] ?? {}"
              @update:node-permissions="updateNodePermissions"
            />
          </template>
          <template #edge-fields="scope">
            <WorkflowEdgeFieldsPanel
              :element="scope.element"
              :disabled="scope.disabled"
              :update-property="scope.updateProperty"
              :form-fields="formFields"
              :spel-enabled="spelEnabled"
            />
          </template>
        </AtengFlowDesigner>
      </div>
    </main>
  </div>
</template>

<style scoped>
.wf-designer-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background-color: var(--solid-bg-canvas);
}

.wf-designer-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 56px;
  padding: 0 16px;
  border-bottom: 1px solid var(--solid-border);
  background-color: var(--solid-bg-surface);
  flex-shrink: 0;
}

.wf-step-nav {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-subtle);
}

.wf-step-btn {
  padding: 6px 14px;
  border: 0;
  border-radius: var(--solid-radius-sm);
  background-color: transparent;
  font-size: 13px;
  color: var(--solid-text-secondary);
  cursor: pointer;
}

.wf-step-btn.is-active {
  background-color: var(--solid-bg-surface);
  color: var(--solid-primary);
  font-weight: 600;
}

.wf-issue-bar {
  padding: 8px 16px;
  border-bottom: 1px solid var(--solid-danger-border);
  background-color: var(--solid-danger-soft);
  color: var(--solid-danger);
  flex-shrink: 0;
}

.wf-issue-chip {
  padding: 3px 8px;
  border: 1px solid var(--solid-danger-border);
  border-radius: var(--solid-radius-sm);
  background-color: var(--solid-bg-surface);
  color: var(--solid-danger);
  font-size: 12px;
  cursor: pointer;
}

.wf-designer-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
</style>
