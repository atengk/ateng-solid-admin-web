<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElInput,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  AI_KB_REBUILD_STATUS_META,
  AI_KB_RETRIEVAL_MODE_OPTIONS,
  AI_PERMS,
  AI_VISIBILITY_SCOPE_OPTIONS,
  resolveVisibilityMeta,
} from '../../aiHelper';
import {
  deleteAiKbs,
  getAiKbPage,
  type AiKbPageItemVO,
  type AiKbPageQuery,
} from '../../api/ai';
import AiKbDetailDrawer from '../../components/AiKbDetailDrawer.vue';
import AiKbFormDialog from '../../components/AiKbFormDialog.vue';
import AiKbRebuildDialog from '../../components/AiKbRebuildDialog.vue';

/**
 * 知识库管理页面（ext/ai/kb/index · 菜单 62200）：
 * 承载双模 RAG 知识库分页列表、新建/编辑、异步换模重建触发及详情三 Tab 抽屉。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtAiKb' });

const STORAGE_KEY = 'ext:table:ext-ai-kbs';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'embeddingModelName', 'updateTime'] as const;
const QUERY_COLS = { xs: 1, sm: 2, md: 4, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('ai') && authStore.hasPermission(AI_PERMS.KB_LIST),
);
const canManageKb = computed<boolean>(() => authStore.hasPermission(AI_PERMS.KB_MANAGE));

const tableRef = ref<AtengTableInstance<AiKbPageItemVO>>();
const formVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeKbId = ref<string | undefined>(undefined);

const detailVisible = ref<boolean>(false);
const activeKb = ref<AiKbPageItemVO | null>(null);

const rebuildVisible = ref<boolean>(false);
const rebuildTarget = ref<AiKbPageItemVO | null>(null);

const pagination = usePagination<AiKbPageItemVO, AiKbPageQuery>(
  params => (extensionReady.value ? getAiKbPage(params) : Promise.resolve({ records: [], total: 0 })),
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      kbName: undefined,
      retrievalMode: undefined,
      visibilityScope: undefined,
    },
  },
);

function asKbRow(row: unknown): AiKbPageItemVO {
  return row as AiKbPageItemVO;
}

function openCreate(): void {
  formMode.value = 'create';
  activeKbId.value = undefined;
  formVisible.value = true;
}

function openEdit(row: AiKbPageItemVO): void {
  formMode.value = 'edit';
  activeKbId.value = row.id;
  formVisible.value = true;
}

function openDetail(row: AiKbPageItemVO): void {
  activeKb.value = row;
  detailVisible.value = true;
}

function openRebuild(row: AiKbPageItemVO): void {
  rebuildTarget.value = row;
  rebuildVisible.value = true;
}

async function handleDelete(row: AiKbPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除知识库',
    message: `确认删除知识库「${row.kbName}」及其全部文档切片与向量数据吗？`,
    confirmButtonText: '确认删除',
    successMessage: '已删除知识库',
    errorFallback: '删除知识库失败',
    execute: () => deleteAiKbs(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-ai-kb-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      data-testid="ai-kb-table"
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
          <el-input v-model="pagination.query.kbName" placeholder="知识库名称" clearable />
          <el-select v-model="pagination.query.retrievalMode" placeholder="检索模式" clearable>
            <el-option
              v-for="opt in AI_KB_RETRIEVAL_MODE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
          <el-select v-model="pagination.query.visibilityScope" placeholder="可见范围" clearable>
            <el-option
              v-for="opt in AI_VISIBILITY_SCOPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canManageKb"
          data-testid="ai-kb-add-btn"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新建知识库
        </el-button>
      </template>

      <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
      <el-table-column prop="kbCode" label="编码" min-width="148" show-overflow-tooltip />
      <el-table-column prop="kbName" label="名称" min-width="190" show-overflow-tooltip />
      <el-table-column label="检索模式" width="108" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asKbRow(row).retrievalMode === 'HYBRID' ? 'primary' : 'info'"
          >
            {{ asKbRow(row).retrievalMode === 'HYBRID' ? '混合' : 'BM25' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="embeddingModelName" label="嵌入模型" min-width="160" show-overflow-tooltip />
      <el-table-column label="维度" width="84" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">
            {{ asKbRow(row).embeddingDimension > 0 ? asKbRow(row).embeddingDimension : '-' }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="可见范围" width="128" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag size="small" :type="resolveVisibilityMeta(asKbRow(row).visibilityScope).tagType">
            {{ resolveVisibilityMeta(asKbRow(row).visibilityScope).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="索引版本" min-width="148" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="tabular-nums text-xs">v{{ asKbRow(row).activeIndexVersion }}</span>
            <el-tag
              size="small"
              :type="AI_KB_REBUILD_STATUS_META[asKbRow(row).rebuildStatus]?.tagType ?? 'info'"
            >
              {{ AI_KB_REBUILD_STATUS_META[asKbRow(row).rebuildStatus]?.label ?? asKbRow(row).rebuildStatus }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="文档/切片" width="112" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asKbRow(row).docCount }} / {{ asKbRow(row).chunkCount }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="updateTime" label="更新时间" width="168" />
      <el-table-column label="操作" width="224" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-ai-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button link type="primary" size="small" @click="openDetail(asKbRow(row))">
              管理内容
            </el-button>
            <el-button
              v-if="canManageKb"
              link
              type="primary"
              size="small"
              :disabled="asKbRow(row).rebuildStatus === 'REBUILDING'"
              @click="openEdit(asKbRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManageKb"
              :data-testid="`ai-kb-rebuild-btn-${asKbRow(row).id}`"
              link
              type="warning"
              size="small"
              :disabled="asKbRow(row).rebuildStatus === 'REBUILDING'"
              @click="openRebuild(asKbRow(row))"
            >
              重建
            </el-button>
            <el-button
              v-if="canManageKb"
              link
              type="danger"
              size="small"
              :disabled="asKbRow(row).rebuildStatus === 'REBUILDING'"
              @click="handleDelete(asKbRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AiKbFormDialog
      v-model="formVisible"
      :mode="formMode"
      :kb-id="activeKbId"
      @saved="pagination.refresh"
    />
    <AiKbRebuildDialog
      v-model="rebuildVisible"
      :kb="rebuildTarget"
      @rebuilt="pagination.refresh"
    />
    <AiKbDetailDrawer
      v-model="detailVisible"
      :kb="activeKb"
      @changed="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-ai-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
