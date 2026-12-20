<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { AtengQueryForm, AtengTable } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_MODEL_TYPE_OPTIONS,
  AI_PERMS,
  AI_SOURCE_SCOPE_OPTIONS,
  resolveAiErrorMessage,
  resolveModelTypeMeta,
} from '../../aiHelper';
import {
  deleteAiModels,
  getAiModelPage,
  testAiModel,
  updateAiModelStatus,
  type AiModelPageItemVO,
  type AiModelPageQuery,
} from '../../api/ai';
import AiModelFormDrawer from '../../components/AiModelFormDrawer.vue';

/**
 * AI 模型加密托管管理页（ext/ai/model/index · 菜单 62400）：
 * 区分本租户自建与平台只读共享徽标、展示掩码快照，仅面向已落库模型提供受限连通性探活。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtAiModel' });

const STORAGE_KEY = 'ext:table:ext-ai-models';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'baseUrl', 'updateTime'] as const;
const QUERY_COLS = { xs: 1, sm: 2, md: 4, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('ai') && authStore.hasPermission(AI_PERMS.MODEL_LIST),
);
const canManage = computed<boolean>(() => authStore.hasPermission(AI_PERMS.MODEL_MANAGE));

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeModelId = ref<string | undefined>(undefined);
const testingModelId = ref<string>('');

const pagination = usePagination<AiModelPageItemVO, AiModelPageQuery>(
  params =>
    extensionReady.value ? getAiModelPage(params) : Promise.resolve({ records: [], total: 0 }),
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      modelName: undefined,
      modelType: undefined,
      sourceScope: undefined,
    },
  },
);

function asRow(row: unknown): AiModelPageItemVO {
  return row as AiModelPageItemVO;
}

function openCreate(): void {
  drawerMode.value = 'create';
  activeModelId.value = undefined;
  drawerVisible.value = true;
}

function openEdit(row: AiModelPageItemVO): void {
  drawerMode.value = 'edit';
  activeModelId.value = row.id;
  drawerVisible.value = true;
}

async function handleToggleStatus(row: AiModelPageItemVO, enabled: boolean): Promise<void> {
  try {
    await updateAiModelStatus(row.id, { enabled });
    row.enabled = enabled;
    row.status = enabled ? 0 : 1;
    ElMessage.success(enabled ? '已启用模型' : '已停用模型');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '切换模型状态失败'));
    }
  }
}

async function handleTestModel(row: AiModelPageItemVO): Promise<void> {
  testingModelId.value = row.id;
  try {
    const res = await testAiModel(row.id);
    if (res.reachable) {
      const dimText = res.detectedDimension ? `，维度 ${res.detectedDimension}` : '';
      ElMessage.success(`探活成功（${res.latencyMs}ms${dimText}）：${res.message}`);
    } else {
      ElMessage.warning(`探活未通过：${res.message}`);
    }
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '模型连通性探活失败'));
    }
  } finally {
    testingModelId.value = '';
  }
}

async function handleDelete(row: AiModelPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除 AI 模型',
    message: `确认删除模型「${row.modelName}」吗？若仍被知识库、助手或配额引用将被拦截。`,
    confirmButtonText: '确认删除',
    successMessage: '已删除模型',
    errorFallback: '删除模型失败',
    execute: () => deleteAiModels(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-ai-model-page" :class="pageContainerClass">
    <AtengTable
      data-testid="ai-model-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :pagination="pagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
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
          <el-input v-model="pagination.query.modelName" placeholder="模型名称" clearable />
          <el-select v-model="pagination.query.modelType" placeholder="模型类型" clearable>
            <el-option
              v-for="opt in AI_MODEL_TYPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
          <el-select v-model="pagination.query.sourceScope" placeholder="来源" clearable>
            <el-option
              v-for="opt in AI_SOURCE_SCOPE_OPTIONS"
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
          data-testid="ai-model-add-btn"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新建模型
        </el-button>
      </template>

      <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
      <el-table-column prop="modelCode" label="编码" min-width="150" show-overflow-tooltip />
      <el-table-column label="名称" min-width="184" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate">{{ asRow(row).modelName }}</span>
            <el-tag v-if="asRow(row).shared" size="small" type="info" class="shrink-0">
              平台只读
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="124" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveModelTypeMeta(asRow(row).modelType).tagType">
            {{ asRow(row).modelType }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="providerCode" label="厂商协议" min-width="140" show-overflow-tooltip />
      <el-table-column prop="modelIdentifier" label="上游标识" min-width="160" show-overflow-tooltip />
      <el-table-column prop="baseUrl" label="服务地址" min-width="220" show-overflow-tooltip />
      <el-table-column label="凭据掩码" width="136" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <span class="font-mono text-xs tabular-nums">
            {{ asRow(row).apiKeyMasked || (asRow(row).hasApiKey ? '已加密' : '-') }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="82" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-switch
            :model-value="asRow(row).enabled"
            size="small"
            :disabled="!canManage || !asRow(row).canManage"
            @update:model-value="(val: string | number | boolean) => handleToggleStatus(asRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>
      <el-table-column prop="updateTime" label="更新时间" width="168" />
      <el-table-column label="操作" width="168" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-ai-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canManage && asRow(row).canManage"
              :data-testid="`ai-model-test-btn-${asRow(row).id}`"
              link
              type="success"
              size="small"
              :loading="testingModelId === asRow(row).id"
              @click="handleTestModel(asRow(row))"
            >
              探活
            </el-button>
            <el-button
              v-if="canManage && asRow(row).canManage"
              link
              type="primary"
              size="small"
              @click="openEdit(asRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManage && asRow(row).canManage"
              link
              type="danger"
              size="small"
              @click="handleDelete(asRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AiModelFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :model-id="activeModelId"
      @saved="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-ai-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
