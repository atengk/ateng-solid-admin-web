<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  cloneDocTemplate,
  deleteDocTemplates,
  getDocTemplatePage,
  overwriteDocTemplateFile,
  updateDocTemplateStatus,
  type DocCapabilitiesVO,
  type DocOperationResultVO,
  type DocTemplatePageItemVO,
  type DocTemplatePageQuery,
} from '../api/document';
import {
  DOC_PERMS,
  ENABLED_STATUS_OPTIONS,
  TEMPLATE_SOURCE_SCOPE_OPTIONS,
  TEMPLATE_TYPE_OPTIONS,
  resolveDocErrorMessage,
  resolveRetentionLabel,
  validateTemplateUploadFile,
} from '../documentHelper';
import DocTemplateBatchDialog from './DocTemplateBatchDialog.vue';
import DocTemplateFormDrawer from './DocTemplateFormDrawer.vue';
import DocTemplateRenderDialog from './DocTemplateRenderDialog.vue';

/**
 * 文档模板管理页签（Tab 1）：
 * 承载本租户与平台共享只读模板查询、<=5MB 上传新建、Schema 元数据配置、
 * 覆写递增修订号、一键克隆平台模板、启停删及套打/批量弹窗调度。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocTemplateTab' });

const props = defineProps<{
  /** 运行时文档中心能力探测快照。 */
  capabilities: DocCapabilitiesVO;
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'record-created'): void;
  (e: 'preview-result', result: DocOperationResultVO): void;
}>();

const STORAGE_KEY = 'ext:table:ext-doc-templates';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'originalFilename', 'category', 'updateTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<DocTemplatePageItemVO>>();
const statusUpdatingId = ref<string>('');
const overwriteInputRef = ref<HTMLInputElement | null>(null);
const overwriteTargetRow = ref<DocTemplatePageItemVO | null>(null);
const overwritingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeTemplateId = ref<string | undefined>(undefined);

const renderDialogVisible = ref<boolean>(false);
const renderTargetTemplate = ref<DocTemplatePageItemVO | null>(null);

const batchDialogVisible = ref<boolean>(false);
const batchTargetTemplate = ref<DocTemplatePageItemVO | null>(null);

const cloneDialogVisible = ref<boolean>(false);
const cloneTargetTemplate = ref<DocTemplatePageItemVO | null>(null);
const cloneSubmitting = ref<boolean>(false);
const cloneForm = ref<{ templateCode: string; templateName: string; category: string }>({
  templateCode: '',
  templateName: '',
  category: '',
});

const canManageTemplate = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.TEMPLATE_MANAGE),
);
const canRenderTemplate = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.TEMPLATE_RENDER),
);
const hasRowActions = computed<boolean>(() => canManageTemplate.value || canRenderTemplate.value);

const pagination = usePagination<DocTemplatePageItemVO, DocTemplatePageQuery>(
  params => getDocTemplatePage(params),
  {
    defaultSize: 10,
    defaultParams: {
      templateCode: undefined,
      templateName: undefined,
      templateType: undefined,
      sourceScope: undefined,
      status: undefined,
    },
  },
);

function asTemplateRow(row: unknown): DocTemplatePageItemVO {
  return row as DocTemplatePageItemVO;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeTemplateId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: DocTemplatePageItemVO): void {
  drawerMode.value = 'edit';
  activeTemplateId.value = row.id;
  drawerVisible.value = true;
}

function openRenderDialog(row: DocTemplatePageItemVO): void {
  renderTargetTemplate.value = row;
  renderDialogVisible.value = true;
}

function openBatchDialog(row: DocTemplatePageItemVO): void {
  batchTargetTemplate.value = row;
  batchDialogVisible.value = true;
}

function openCloneDialog(row: DocTemplatePageItemVO): void {
  cloneTargetTemplate.value = row;
  cloneForm.value = {
    templateCode: `${row.templateCode}_copy`.slice(0, 64),
    templateName: `${row.templateName}（本租户副本）`.slice(0, 120),
    category: row.category ?? '',
  };
  cloneDialogVisible.value = true;
}

async function handleCloneSubmit(): Promise<void> {
  const target = cloneTargetTemplate.value;
  if (!target || cloneSubmitting.value) {
    return;
  }
  const nextCode = cloneForm.value.templateCode.trim();
  const nextName = cloneForm.value.templateName.trim();
  if (!nextCode || !nextName) {
    ElMessage.warning('请填写克隆后的模板编码与模板名称');
    return;
  }
  cloneSubmitting.value = true;
  try {
    await cloneDocTemplate(target.id, {
      templateCode: nextCode,
      templateName: nextName,
      category: cloneForm.value.category.trim() || undefined,
    });
    ElMessage.success(`已克隆生成本租户模板【${nextName}】`);
    cloneDialogVisible.value = false;
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '克隆模板失败，请检查编码是否冲突'));
    }
  } finally {
    cloneSubmitting.value = false;
  }
}

function triggerOverwriteFile(row: DocTemplatePageItemVO): void {
  if (!row.canManage || !canManageTemplate.value) {
    return;
  }
  overwriteTargetRow.value = row;
  if (overwriteInputRef.value) {
    overwriteInputRef.value.value = '';
    overwriteInputRef.value.accept = row.templateType === 'PDF_FORM' ? '.pdf' : '.docx';
    overwriteInputRef.value.click();
  }
}

async function handleOverwriteFileSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  const target = overwriteTargetRow.value;
  input.value = '';
  if (!file || !target) {
    return;
  }
  const validationMsg = validateTemplateUploadFile(file, props.capabilities.maxTemplateBytes);
  if (validationMsg) {
    ElMessage.warning(validationMsg);
    return;
  }
  overwritingId.value = target.id;
  try {
    const updated = await overwriteDocTemplateFile(target.id, file);
    ElMessage.success(
      `已覆写模板【${target.templateName}】文件并升至 v${updated.templateRevision}，既有变量配置已保留`,
    );
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '覆写模板文件失败，请核对文件格式与体积'));
    }
  } finally {
    overwritingId.value = '';
    overwriteTargetRow.value = null;
  }
}

async function handleToggleStatus(
  row: DocTemplatePageItemVO,
  nextEnabled: boolean,
): Promise<void> {
  if (!row.canManage || !canManageTemplate.value || statusUpdatingId.value === row.id) {
    return;
  }
  const previousEnabled = row.enabled;
  if (previousEnabled === nextEnabled) {
    return;
  }
  row.enabled = nextEnabled;
  statusUpdatingId.value = row.id;
  try {
    await updateDocTemplateStatus(row.id, nextEnabled);
    ElMessage.success(
      nextEnabled ? `已启用模板【${row.templateName}】` : `已停用模板【${row.templateName}】`,
    );
    await pagination.refresh();
  } catch (error) {
    row.enabled = previousEnabled;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '切换模板状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteTemplate(row: DocTemplatePageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除文档模板确认',
    message: `确认删除文档模板【${row.templateName}】（${row.templateCode}）吗？删除后将无法发起新套打，历史生成记录不受影响。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除文档模板【${row.templateName}】`,
    errorFallback: '删除文档模板失败，请稍后重试',
    execute: () => deleteDocTemplates(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleRenderOrBatchCompleted(): Promise<void> {
  emit('record-created');
  await pagination.refresh();
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <input
      ref="overwriteInputRef"
      type="file"
      class="sr-only"
      aria-label="选择覆写模板文件"
      @change="handleOverwriteFileSelected"
    />

    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="doc-tpl-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无文档模板"
      search-empty-description="未检索到匹配的文档模板"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="模板编码" prop="templateCode">
            <el-input
              v-model="pagination.query.templateCode"
              clearable
              class="font-mono-data"
              placeholder="请输入编码关键字"
            />
          </el-form-item>

          <el-form-item label="模板名称" prop="templateName">
            <el-input
              v-model="pagination.query.templateName"
              clearable
              placeholder="请输入名称关键字"
            />
          </el-form-item>

          <el-form-item label="模板类型" prop="templateType">
            <el-select v-model="pagination.query.templateType" clearable placeholder="全部类型">
              <el-option
                v-for="item in TEMPLATE_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="来源范围" prop="sourceScope">
            <el-select v-model="pagination.query.sourceScope" clearable placeholder="全部来源">
              <el-option
                v-for="item in TEMPLATE_SOURCE_SCOPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in ENABLED_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="DOC_PERMS.TEMPLATE_MANAGE"
          data-testid="doc-tpl-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建模板
        </el-button>
      </template>

      <el-table-column prop="id" label="模板 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asTemplateRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="templateName" label="模板名称" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate font-medium text-ink">{{ asTemplateRow(row).templateName }}</span>
            <el-tag size="small" type="info" effect="plain" class="font-mono-data shrink-0">
              v{{ asTemplateRow(row).templateRevision }}
            </el-tag>
            <el-tag
              v-if="asTemplateRow(row).isShared || asTemplateRow(row).platformShared"
              size="small"
              type="primary"
              effect="light"
              class="shrink-0"
            >
              平台共享
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="templateCode" label="模板编码" min-width="136" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-regular">
            {{ asTemplateRow(row).templateCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="templateType"
        label="格式类型"
        width="104"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asTemplateRow(row).templateType === 'PDF_FORM' ? 'warning' : 'primary'"
            effect="plain"
          >
            {{ asTemplateRow(row).templateType === 'PDF_FORM' ? 'PDF 表单' : 'Word 文档' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="category" label="分类" width="108" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">{{ asTemplateRow(row).category || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="originalFilename"
        label="源文件名"
        min-width="150"
        show-overflow-tooltip
      />

      <el-table-column
        prop="defaultRetentionPolicy"
        label="默认保留策略"
        width="108"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveRetentionLabel(asTemplateRow(row).defaultRetentionPolicy) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="enabled"
        label="状态"
        width="86"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-switch
            :model-value="asTemplateRow(row).enabled"
            :aria-label="`切换模板 ${asTemplateRow(row).templateName} 状态`"
            :loading="statusUpdatingId === asTemplateRow(row).id"
            :disabled="
              !canManageTemplate ||
              !asTemplateRow(row).canManage ||
              statusUpdatingId === asTemplateRow(row).id
            "
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asTemplateRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="152">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asTemplateRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="268"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div
            class="ext-doc-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              v-if="canRenderTemplate"
              :data-testid="`doc-tpl-render-btn-${asTemplateRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :disabled="!asTemplateRow(row).enabled"
              @click="openRenderDialog(asTemplateRow(row))"
            >
              套打
            </el-button>
            <el-button
              v-if="canRenderTemplate"
              :data-testid="`doc-tpl-batch-btn-${asTemplateRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :disabled="!asTemplateRow(row).enabled"
              @click="openBatchDialog(asTemplateRow(row))"
            >
              批量
            </el-button>
            <el-button
              v-if="canManageTemplate"
              :data-testid="`doc-tpl-clone-btn-${asTemplateRow(row).id}`"
              native-type="button"
              type="success"
              link
              size="small"
              :disabled="!asTemplateRow(row).enabled"
              @click="openCloneDialog(asTemplateRow(row))"
            >
              克隆
            </el-button>
            <el-button
              v-if="canManageTemplate && asTemplateRow(row).canManage"
              :data-testid="`doc-tpl-overwrite-btn-${asTemplateRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              :loading="overwritingId === asTemplateRow(row).id"
              @click="triggerOverwriteFile(asTemplateRow(row))"
            >
              覆写
            </el-button>
            <el-button
              v-if="canManageTemplate && asTemplateRow(row).canManage"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asTemplateRow(row))"
            >
              配置
            </el-button>
            <el-button
              v-if="canManageTemplate && asTemplateRow(row).canManage"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDeleteTemplate(asTemplateRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <DocTemplateFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :template-id="activeTemplateId"
      :capabilities="capabilities"
      @saved="pagination.refresh"
    />

    <DocTemplateRenderDialog
      v-model="renderDialogVisible"
      :template-item="renderTargetTemplate"
      :capabilities="capabilities"
      @completed="handleRenderOrBatchCompleted"
      @preview="emit('preview-result', $event)"
    />

    <DocTemplateBatchDialog
      v-model="batchDialogVisible"
      :template-item="batchTargetTemplate"
      :capabilities="capabilities"
      @completed="handleRenderOrBatchCompleted"
      @preview="emit('preview-result', $event)"
    />

    <el-dialog
      v-model="cloneDialogVisible"
      title="克隆文档模板至本租户"
      width="460px"
      destroy-on-close
    >
      <el-form label-position="top">
        <el-form-item label="新模板编码" required>
          <el-input
            v-model="cloneForm.templateCode"
            maxlength="64"
            class="font-mono-data"
            placeholder="租户内唯一编码（创建后不可变）"
          />
        </el-form-item>
        <el-form-item label="新模板名称" required>
          <el-input v-model="cloneForm.templateName" maxlength="120" placeholder="请输入模板名称" />
        </el-form-item>
        <el-form-item label="业务分类">
          <el-input v-model="cloneForm.category" maxlength="64" placeholder="可选，留空继承原分类" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button native-type="button" @click="cloneDialogVisible = false">取消</el-button>
        <el-button
          native-type="button"
          type="primary"
          :loading="cloneSubmitting"
          @click="handleCloneSubmit"
        >
          确认克隆
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.ext-doc-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
