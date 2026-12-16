<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Download, MagicStick, Plus, Upload } from '@element-plus/icons-vue';
import { AtengQueryForm, AtengTable } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useTenantStore } from '@/stores/tenant';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteDefinition,
  getDefinitionPage,
  publishDefinition,
  resumeDefinition,
  saveDefinitionDraft,
  suspendDefinition,
} from '../../api/workflow';
import type { WorkflowDefinitionPageQuery, WorkflowDefinitionVO } from '../../api/types';
import WorkflowJsonImportDialog from '../../components/WorkflowJsonImportDialog.vue';
import WorkflowPresetDialog from '../../components/WorkflowPresetDialog.vue';
import WorkflowVersionDrawer from '../../components/WorkflowVersionDrawer.vue';
import { resetWorkflowRecipientsCache } from '../../composables/useWorkflowRecipients';
import {
  buildExportDefinitionPayload,
  createDefaultProcessGraph,
  resolveDefinitionStatusMeta,
  triggerJsonFileDownload,
  WORKFLOW_CATEGORY_OPTIONS,
  WORKFLOW_PERMS,
} from '../../workflowHelper';

/**
 * 流程定义治理页（菜单 59300）：
 * 支持分页筛选、新建空白草稿、内置预设创建、JSON 导入导出、历史版本预览、发布启停与跳转全屏设计器。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtWorkflowDefinition' });

const router = useRouter();
const tenantStore = useTenantStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const pagination = usePagination<WorkflowDefinitionVO, WorkflowDefinitionPageQuery>(
  params => getDefinitionPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      nameKeyword: undefined,
      category: undefined,
      status: undefined,
    },
  },
);

const createDialogVisible = ref(false);
const creating = ref(false);
const createForm = ref({ processKey: '', name: '', category: 'GENERAL' });

const presetDialogVisible = ref(false);
const importDialogVisible = ref(false);
const versionDrawerVisible = ref(false);
const versionTarget = ref<{ processKey: string; name: string }>({ processKey: '', name: '' });

function asDefRow(row: unknown): WorkflowDefinitionVO {
  return row as WorkflowDefinitionVO;
}

function openDesigner(processKey: string): void {
  void router.push(`/ext/workflow/designer/${encodeURIComponent(processKey)}`);
}

function openVersionDrawer(row: WorkflowDefinitionVO): void {
  versionTarget.value = { processKey: row.processKey, name: row.name };
  versionDrawerVisible.value = true;
}

function handleExport(row: WorkflowDefinitionVO): void {
  triggerJsonFileDownload(
    `workflow-${row.processKey}.json`,
    buildExportDefinitionPayload(row),
  );
  ElMessage.success(`已导出流程「${row.name}」标准定义 JSON`);
}

async function handleCreateBlank(): Promise<void> {
  const key = createForm.value.processKey.trim();
  const name = createForm.value.name.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9_]{1,63}$/.test(key)) {
    ElMessage.warning('流程编码须以字母开头，仅含字母、数字与下划线（2~64 位）');
    return;
  }
  if (!name) {
    ElMessage.warning('请输入流程名称');
    return;
  }
  creating.value = true;
  try {
    await saveDefinitionDraft({
      processKey: key,
      name,
      category: createForm.value.category,
      graph: createDefaultProcessGraph(),
      formSchema: { version: '1.0', formConfig: { labelPosition: 'top' }, widgets: [] },
      fieldPermissions: {},
      policy: {
        withdrawPolicy: 'BEFORE_FIRST_APPROVAL',
        preventDuplicateActiveBusinessKey: false,
        fieldPermissionMode: 'REJECT',
      },
    });
    ElMessage.success(`已创建流程草稿「${name}」`);
    createDialogVisible.value = false;
    createForm.value = { processKey: '', name: '', category: 'GENERAL' };
    openDesigner(key);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '新建流程草稿失败'));
  } finally {
    creating.value = false;
  }
}

async function handlePresetCreated(processKey: string, shouldOpenDesigner: boolean): Promise<void> {
  await pagination.refresh();
  if (shouldOpenDesigner) {
    openDesigner(processKey);
  }
}

async function handlePublish(row: WorkflowDefinitionVO): Promise<void> {
  await runConfirmedAction({
    title: '发布流程版本',
    message: `确认发布流程「${row.name}」吗？发布前将执行拓扑、14+3 规范表单与处理器白名单强校验。`,
    confirmButtonText: '确认发布',
    successMessage: `已发布流程「${row.name}」新版本`,
    errorFallback: '发布流程失败',
    execute: async () => {
      await publishDefinition(row.processKey);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleSuspend(row: WorkflowDefinitionVO): Promise<void> {
  await runConfirmedAction({
    title: '挂起流程',
    message: `挂起后「${row.name}」将暂停新发起申请，已发起实例不受影响。`,
    confirmButtonText: '确认挂起',
    successMessage: `已挂起流程「${row.name}」`,
    errorFallback: '挂起流程失败',
    execute: async () => {
      await suspendDefinition(row.processKey);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleResume(row: WorkflowDefinitionVO): Promise<void> {
  await runConfirmedAction({
    title: '恢复流程',
    message: `确认恢复流程「${row.name}」并允许发起新申请吗？`,
    confirmButtonText: '确认恢复',
    successMessage: `已恢复流程「${row.name}」`,
    errorFallback: '恢复流程失败',
    execute: async () => {
      await resumeDefinition(row.processKey);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleDelete(row: WorkflowDefinitionVO): Promise<void> {
  await runConfirmedAction({
    title: '删除流程确认',
    message: `确认删除流程「${row.name}」吗？若存在在途实例，服务端将阻断删除。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除流程「${row.name}」`,
    errorFallback: '删除流程失败',
    execute: async () => {
      await deleteDefinition(row.processKey);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

watch(
  () => tenantStore.activeTenantId,
  () => {
    resetWorkflowRecipientsCache();
    void pagination.refresh();
  },
);
</script>

<template>
  <div :class="pageContainerClass">
    <AtengTable
      :pagination="pagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-definition"
      row-key="id"
      border
      class="min-h-0 flex-1"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_THREE_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="名称">
            <el-input v-model="pagination.query.nameKeyword" clearable placeholder="流程名称关键字" />
          </el-form-item>
          <el-form-item label="分类">
            <el-select v-model="pagination.query.category" clearable placeholder="全部分类">
              <el-option
                v-for="cat in WORKFLOW_CATEGORY_OPTIONS"
                :key="cat.value"
                :label="cat.label"
                :value="cat.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="状态">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option label="草稿" value="DRAFT" />
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="已挂起" value="SUSPENDED" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <div class="flex flex-wrap items-center gap-2">
          <el-button type="primary" :icon="Plus" @click="createDialogVisible = true">
            新建流程
          </el-button>
          <el-button :icon="MagicStick" @click="presetDialogVisible = true">
            从预设模板新建
          </el-button>
          <el-button :icon="Upload" @click="importDialogVisible = true">
            导入标准 JSON
          </el-button>
        </div>
      </template>

      <el-table-column prop="name" label="流程名称" min-width="160" show-overflow-tooltip />
      <el-table-column prop="processKey" label="流程编码" min-width="220" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono text-xs">{{ asDefRow(row).processKey }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="categoryLabel" label="分类" width="92" align="center" />
      <el-table-column prop="status" label="状态" width="100" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag :type="resolveDefinitionStatusMeta(asDefRow(row).status).tagType" size="small">
            {{
              asDefRow(row).statusLabel ||
              resolveDefinitionStatusMeta(asDefRow(row).status).label
            }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="publishedVersion" label="生效版本" width="88" align="center">
        <template #default="{ row }">
          <span class="font-mono text-xs tabular-nums">
            {{ asDefRow(row).publishedVersion ? `v${asDefRow(row).publishedVersion}` : '-' }}
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="updateTime" label="更新时间" width="164">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asDefRow(row).updateTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="320" fixed="right">
        <template #default="{ row }">
          <div class="wf-action-links">
            <el-button type="primary" link size="small" @click="openDesigner(asDefRow(row).processKey)">
              编排设计
            </el-button>
            <el-button type="primary" link size="small" @click="openVersionDrawer(asDefRow(row))">
              历史版本
            </el-button>
            <el-button
              type="info"
              link
              size="small"
              :icon="Download"
              @click="handleExport(asDefRow(row))"
            >
              导出
            </el-button>
            <el-button
              v-permission="WORKFLOW_PERMS.PUBLISH"
              type="success"
              link
              size="small"
              @click="handlePublish(asDefRow(row))"
            >
              发布
            </el-button>
            <el-button
              v-if="asDefRow(row).status === 'PUBLISHED'"
              v-permission="WORKFLOW_PERMS.PUBLISH"
              type="warning"
              link
              size="small"
              @click="handleSuspend(asDefRow(row))"
            >
              挂起
            </el-button>
            <el-button
              v-else-if="asDefRow(row).status === 'SUSPENDED'"
              v-permission="WORKFLOW_PERMS.PUBLISH"
              type="success"
              link
              size="small"
              @click="handleResume(asDefRow(row))"
            >
              恢复
            </el-button>
            <el-button type="danger" link size="small" @click="handleDelete(asDefRow(row))">
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <!-- 新建空白流程弹窗 -->
    <el-dialog v-model="createDialogVisible" title="新建流程草稿" width="460px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="流程编码（processKey）" required>
          <el-input v-model="createForm.processKey" placeholder="如 purchase_request" />
        </el-form-item>
        <el-form-item label="流程名称" required>
          <el-input v-model="createForm.name" placeholder="请输入中文流程名称" />
        </el-form-item>
        <el-form-item label="流程分类">
          <el-select v-model="createForm.category" class="w-full">
            <el-option
              v-for="cat in WORKFLOW_CATEGORY_OPTIONS"
              :key="cat.value"
              :label="cat.label"
              :value="cat.value"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreateBlank">
          创建并进入设计器
        </el-button>
      </template>
    </el-dialog>

    <WorkflowPresetDialog v-model="presetDialogVisible" @created="handlePresetCreated" />
    <WorkflowJsonImportDialog v-model="importDialogVisible" @imported="() => pagination.refresh()" />
    <WorkflowVersionDrawer
      v-model="versionDrawerVisible"
      :process-key="versionTarget.processKey"
      :process-name="versionTarget.name"
    />
  </div>
</template>

<style scoped>
.wf-action-links {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
}

.wf-action-links :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
