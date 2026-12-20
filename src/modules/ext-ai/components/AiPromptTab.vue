<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_PERMS,
  AI_SOURCE_SCOPE_OPTIONS,
  resolveAiErrorMessage,
  resolvePromptLabelMeta,
} from '../aiHelper';
import {
  cloneAiPrompt,
  getAiPromptPage,
  promoteAiPrompt,
  type AiPromptPageItemVO,
  type AiPromptPageQuery,
  type AiPromptVersionVO,
} from '../api/ai';
import AiPromptFormDrawer from './AiPromptFormDrawer.vue';
import AiPromptVersionsDrawer from './AiPromptVersionsDrawer.vue';

/**
 * 单表多行版本化提示词库页签（Tab B）：
 * 承载聚合分页、新建/追加版本、历史版本抽屉、发版切换及平台共享模板一键克隆。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiPromptTab' });

const props = defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-ai-prompts';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'category', 'updateTime'] as const;
const QUERY_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const canManage = computed<boolean>(() => authStore.hasPermission(AI_PERMS.PROMPT_MANAGE));

const formVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const targetVersion = ref<AiPromptVersionVO | null>(null);
const presetCode = ref<string>('');
const presetName = ref<string>('');

const versionsDrawerVisible = ref<boolean>(false);
const activePrompt = ref<AiPromptPageItemVO | null>(null);

const pagination = usePagination<AiPromptPageItemVO, AiPromptPageQuery>(
  params => getAiPromptPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      promptName: undefined,
      sourceScope: undefined,
    },
  },
);

function asRow(row: unknown): AiPromptPageItemVO {
  return row as AiPromptPageItemVO;
}

function openCreate(): void {
  formMode.value = 'create';
  targetVersion.value = null;
  presetCode.value = '';
  presetName.value = '';
  formVisible.value = true;
}

function openAppendVersion(row: AiPromptPageItemVO): void {
  formMode.value = 'create';
  targetVersion.value = null;
  presetCode.value = row.promptCode;
  presetName.value = row.promptName;
  formVisible.value = true;
}

function openEditVersion(ver: AiPromptVersionVO): void {
  formMode.value = 'edit';
  targetVersion.value = ver;
  presetCode.value = ver.promptCode;
  presetName.value = ver.promptName;
  formVisible.value = true;
}

function openVersionsDrawer(row: AiPromptPageItemVO): void {
  activePrompt.value = row;
  versionsDrawerVisible.value = true;
}

async function handlePromoteRow(row: AiPromptPageItemVO): Promise<void> {
  try {
    await promoteAiPrompt(row.id, { targetLabel: 'PROD' });
    ElMessage.success(`已发布「${row.promptName}」为生产版本`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '发布生产版本失败'));
    }
  }
}

async function handleCloneRow(row: AiPromptPageItemVO): Promise<void> {
  try {
    await cloneAiPrompt(row.id);
    ElMessage.success(`已克隆「${row.promptName}」至本租户`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '克隆平台提示词失败'));
    }
  }
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      data-testid="ai-prompt-table"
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
          <el-input v-model="pagination.query.promptName" placeholder="提示词名称" clearable />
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
          data-testid="ai-prompt-add-btn"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新建提示词
        </el-button>
      </template>

      <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
      <el-table-column prop="promptCode" label="编码" min-width="160" show-overflow-tooltip />
      <el-table-column label="名称" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate">{{ asRow(row).promptName }}</span>
            <el-tag v-if="asRow(row).shared" size="small" type="info" class="shrink-0">
              平台只读
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="category" label="分类" min-width="120" show-overflow-tooltip />
      <el-table-column label="生效版本" width="160" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="tabular-nums text-xs">v{{ asRow(row).activeVersionNo }}</span>
            <el-tag size="small" :type="resolvePromptLabelMeta(asRow(row).activeLabel).tagType">
              {{ resolvePromptLabelMeta(asRow(row).activeLabel).label }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="版本数" width="84" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asRow(row).totalVersions }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="contentPreview" label="摘要" min-width="220" show-overflow-tooltip />
      <el-table-column prop="updateTime" label="更新时间" width="168" />
      <el-table-column label="操作" width="210" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-ai-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button link type="primary" size="small" @click="openVersionsDrawer(asRow(row))">
              历史版本
            </el-button>
            <el-button
              v-if="canManage && asRow(row).canManage"
              link
              type="primary"
              size="small"
              @click="openAppendVersion(asRow(row))"
            >
              追加版本
            </el-button>
            <el-button
              v-if="canManage && asRow(row).canManage && asRow(row).activeLabel !== 'PROD' && !versionsDrawerVisible"
              :data-testid="`ai-prompt-promote-btn-${asRow(row).id}`"
              link
              type="success"
              size="small"
              @click="handlePromoteRow(asRow(row))"
            >
              发版
            </el-button>
            <el-button
              v-if="canManage && asRow(row).shared && !versionsDrawerVisible"
              :data-testid="`ai-prompt-clone-btn-${asRow(row).id}`"
              link
              type="warning"
              size="small"
              @click="handleCloneRow(asRow(row))"
            >
              克隆
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AiPromptFormDrawer
      v-model="formVisible"
      :mode="formMode"
      :target-version="targetVersion"
      :preset-code="presetCode"
      :preset-name="presetName"
      @saved="pagination.refresh"
    />
    <AiPromptVersionsDrawer
      v-model="versionsDrawerVisible"
      :prompt="activePrompt"
      @changed="pagination.refresh"
      @edit-version="openEditVersion"
    />
  </div>
</template>

<style scoped>
.ext-ai-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
