<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElInput,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
  ElMessage,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_ENABLED_STATUS_OPTIONS,
  AI_PERMS,
  resolveAiErrorMessage,
  resolveVisibilityMeta,
} from '../aiHelper';
import {
  deleteAiAssistants,
  getAiAssistantPage,
  updateAiAssistantStatus,
  type AiAssistantPageItemVO,
  type AiAssistantPageQuery,
} from '../api/ai';
import AiAssistantFormDrawer from './AiAssistantFormDrawer.vue';

/**
 * 企业 AI 助手管理页签（Tab A）：
 * 承载助手分页、内置 `default` 助手删改保护、启停切换与配置抽屉调度。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiAssistantTab' });

const props = defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-ai-assistants';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'promptCode', 'updateTime'] as const;
const QUERY_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const canManage = computed<boolean>(() => authStore.hasPermission(AI_PERMS.ASSISTANT_MANAGE));

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeAssistantId = ref<string | undefined>(undefined);

const pagination = usePagination<AiAssistantPageItemVO, AiAssistantPageQuery>(
  params => getAiAssistantPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      assistantName: undefined,
      status: undefined,
    },
  },
);

function asRow(row: unknown): AiAssistantPageItemVO {
  return row as AiAssistantPageItemVO;
}

function openCreate(): void {
  drawerMode.value = 'create';
  activeAssistantId.value = undefined;
  drawerVisible.value = true;
}

function openEdit(row: AiAssistantPageItemVO): void {
  drawerMode.value = 'edit';
  activeAssistantId.value = row.id;
  drawerVisible.value = true;
}

async function handleToggleStatus(row: AiAssistantPageItemVO, enabled: boolean): Promise<void> {
  try {
    await updateAiAssistantStatus(row.id, { enabled });
    row.status = enabled ? 0 : 1;
    ElMessage.success(enabled ? '已启用助手' : '已停用助手');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '切换助手状态失败'));
    }
  }
}

async function handleDelete(row: AiAssistantPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除企业助手',
    message: `确认删除助手「${row.assistantName}」吗？`,
    confirmButtonText: '确认删除',
    successMessage: '已删除企业助手',
    errorFallback: '删除企业助手失败',
    execute: () => deleteAiAssistants(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      data-testid="ai-assistant-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :pagination="pagination"
      :auto-height="props.tableAutoHeight"
      :auto-height-mode="props.tableAutoHeightMode"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          :default-collapsed="false"
          :show-collapse="false"
          @search="pagination.search"
          @reset="pagination.reset"
        >
          <el-input v-model="pagination.query.assistantName" placeholder="助手名称" clearable />
          <el-select v-model="pagination.query.status" placeholder="状态" clearable>
            <el-option
              v-for="opt in AI_ENABLED_STATUS_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canManage"
          data-testid="ai-assistant-add-btn"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新建助手
        </el-button>
      </template>

      <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
      <el-table-column prop="assistantCode" label="编码" min-width="150" show-overflow-tooltip />
      <el-table-column label="名称" min-width="190" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate">{{ asRow(row).assistantName }}</span>
            <el-tag v-if="asRow(row).builtIn" size="small" type="info" class="shrink-0">
              内置
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="chatModelName" label="默认对话模型" min-width="180" show-overflow-tooltip />
      <el-table-column prop="promptCode" label="提示词编码" min-width="150" show-overflow-tooltip />
      <el-table-column label="绑定库数" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asRow(row).kbIds?.length ?? 0 }}</span>
        </template>
      </el-table-column>
      <el-table-column label="可见范围" width="128" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveVisibilityMeta(asRow(row).visibilityScope).tagType">
            {{ resolveVisibilityMeta(asRow(row).visibilityScope).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="轮数" width="76" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asRow(row).historyTurns }}</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="84" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-switch
            :model-value="asRow(row).status === 0"
            size="small"
            :disabled="!canManage"
            @update:model-value="(val: string | number | boolean) => handleToggleStatus(asRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>
      <el-table-column prop="updateTime" label="更新时间" width="168" />
      <el-table-column label="操作" width="124" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-ai-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canManage"
              link
              type="primary"
              size="small"
              @click="openEdit(asRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManage"
              link
              type="danger"
              size="small"
              :disabled="asRow(row).builtIn"
              @click="handleDelete(asRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AiAssistantFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :assistant-id="activeAssistantId"
      @saved="pagination.refresh"
    />
  </div>
</template>

<style scoped>
.ext-ai-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
