<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  ElButton,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { ArrowDown, Plus, Refresh, Upload } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteScreen,
  discardScreenDraft,
  exportScreen,
  getScreenPage,
  offlineScreen,
  publishScreen,
} from '../api/screenAdmin';
import type { ScreenPageItemVO, ScreenPageQuery } from '../api/types';
import ScreenFormDialog from '../components/ScreenFormDialog.vue';
import ScreenImportDialog from '../components/ScreenImportDialog.vue';
import ScreenShareDrawer from '../components/ScreenShareDrawer.vue';
import {
  downloadJsonFile,
  resolveScreenStatusMeta,
  SCREEN_PERMS,
  SCREEN_STATUS_OPTIONS,
} from '../screenHelper';

/**
 * 实时数据大屏管理列表视图（ext/screen/index · 菜单 56000）：
 * 承载检索、新建（含一键套用开箱示例模板）、JSON 导入导出、进入全屏设计器、
 * 打开运行态、发布/下线/放弃草稿及免登录投屏分享治理。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ExtScreen' });

const STORAGE_KEY = 'solid:table:ext-screen';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'publishedTime', 'updateTime'] as const;

const router = useRouter();
const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<ScreenPageItemVO>>();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const formDialogVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeScreenId = ref<string | undefined>(undefined);

const importDialogVisible = ref<boolean>(false);
const shareDrawerVisible = ref<boolean>(false);
const activeShareScreen = ref<ScreenPageItemVO | null>(null);

const canCreate = computed(() => authStore.hasPermission(SCREEN_PERMS.CREATE));
const canDesign = computed(() => authStore.hasPermission(SCREEN_PERMS.DESIGN));
const hasRowActions = computed(() =>
  authStore.hasPermission([
    SCREEN_PERMS.LIST,
    SCREEN_PERMS.UPDATE,
    SCREEN_PERMS.DESIGN,
    SCREEN_PERMS.PUBLISH,
    SCREEN_PERMS.SHARE,
    SCREEN_PERMS.DELETE,
  ]),
);

const pagination = usePagination<ScreenPageItemVO, ScreenPageQuery>(
  params => getScreenPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      screenName: undefined,
      screenCode: undefined,
      status: undefined,
    },
  },
);

function asScreenRow(row: unknown): ScreenPageItemVO {
  return row as ScreenPageItemVO;
}

function openCreateDialog(): void {
  formMode.value = 'create';
  activeScreenId.value = undefined;
  formDialogVisible.value = true;
}

function openEditDialog(row: ScreenPageItemVO): void {
  formMode.value = 'edit';
  activeScreenId.value = row.id;
  formDialogVisible.value = true;
}

function openShareDrawer(row: ScreenPageItemVO): void {
  activeShareScreen.value = row;
  shareDrawerVisible.value = true;
}

function enterDesigner(row: ScreenPageItemVO): void {
  void router.push(`/ext/screen/designer/${row.id}`);
}

function enterViewer(row: ScreenPageItemVO, mode: 'published' | 'draft' = 'published'): void {
  if (mode === 'draft') {
    void router.push({ path: `/ext/screen/view/${row.id}`, query: { mode: 'draft' } });
    return;
  }
  void router.push(`/ext/screen/view/${row.id}`);
}

function canOpenRuntimeView(row: ScreenPageItemVO): boolean {
  return row.status === 'PUBLISHED' || (canDesign.value && row.draftVersion > 0);
}

function handleViewAction(row: ScreenPageItemVO): void {
  if (row.status === 'PUBLISHED') {
    enterViewer(row, 'published');
  } else if (canDesign.value) {
    enterViewer(row, 'draft');
  }
}

async function handlePublish(row: ScreenPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '发布大屏确认',
    message: `确认将大屏【${row.screenName}】当前草稿快照（v${row.draftVersion}）发布上线吗？`,
    confirmButtonText: '确认发布',
    successMessage: `已发布大屏【${row.screenName}】`,
    errorFallback: '发布大屏失败，请检查画布配置',
    execute: async () => {
      await publishScreen(row.id, { version: row.version });
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleOffline(row: ScreenPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '下线大屏确认',
    message: `确认下线大屏【${row.screenName}】吗？所有关联的公开投屏在线连接将被即时踢断。`,
    confirmButtonText: '确认下线',
    successMessage: `已下线大屏【${row.screenName}】`,
    errorFallback: '下线大屏失败，请稍后重试',
    execute: async () => {
      await offlineScreen(row.id, { version: row.version });
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleDiscardDraft(row: ScreenPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '放弃草稿修改确认',
    message: `确认放弃大屏【${row.screenName}】未发布的草稿改动并还原为已发布快照（v${row.publishedVersion}）吗？`,
    confirmButtonText: '确认还原',
    successMessage: `已还原大屏【${row.screenName}】草稿`,
    errorFallback: '放弃草稿失败，请稍后重试',
    execute: async () => {
      await discardScreenDraft(row.id, { version: row.version });
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleExport(row: ScreenPageItemVO): Promise<void> {
  try {
    const exported = await exportScreen(row.id);
    downloadJsonFile(`${row.screenCode || 'screen'}.screen.json`, exported);
    ElMessage.success(`已导出大屏【${row.screenName}】配置 JSON`);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '导出大屏失败'));
    }
  }
}

async function handleDelete(row: ScreenPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除大屏确认',
    message: `确认删除大屏【${row.screenName}】吗？关联的投屏分享将同步级联删除并即时踢断全部在线观众。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除大屏【${row.screenName}】`,
    errorFallback: '删除大屏失败，请稍后重试',
    execute: () => deleteScreen(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

function handleMoreCommand(row: ScreenPageItemVO, command: string | number | Record<string, unknown>): void {
  if (command === 'preview-draft') {
    enterViewer(row, 'draft');
    return;
  }
  if (command === 'edit') {
    openEditDialog(row);
    return;
  }
  if (command === 'discard') {
    void handleDiscardDraft(row);
    return;
  }
  if (command === 'export') {
    void handleExport(row);
    return;
  }
  if (command === 'delete') {
    void handleDelete(row);
  }
}

function handleMutated(): void {
  void pagination.refresh();
}
</script>

<template>
  <section data-testid="ext-screen-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="screen-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无实时数据大屏，点击“新建大屏”快速创建"
      search-empty-description="未检索到匹配的大屏配置"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="大屏名称" prop="screenName">
            <el-input
              v-model="pagination.query.screenName"
              data-testid="screen-query-name"
              clearable
              placeholder="请输入大屏名称"
            />
          </el-form-item>

          <el-form-item label="大屏编码" prop="screenCode">
            <el-input
              v-model="pagination.query.screenCode"
              data-testid="screen-query-code"
              clearable
              class="font-mono-data"
              placeholder="请输入大屏编码"
            />
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="screen-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in SCREEN_STATUS_OPTIONS"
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
          v-permission="SCREEN_PERMS.CREATE"
          data-testid="screen-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDialog"
        >
          新建大屏
        </el-button>
        <el-button
          v-if="canCreate || canDesign"
          data-testid="screen-import-btn"
          :icon="Upload"
          @click="importDialogVisible = true"
        >
          导入 JSON
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="大屏 ID" min-width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asScreenRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="screenName" label="大屏名称" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate font-medium text-ink">{{ asScreenRow(row).screenName }}</span>
            <el-tag
              v-if="asScreenRow(row).hasUnpublishedChanges"
              size="small"
              type="warning"
              effect="light"
            >
              未发布改动
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="screenCode" label="大屏编码" width="148" show-overflow-tooltip>
        <template #default="{ row }">
          <code class="font-mono-data text-xs text-ink-secondary">{{ asScreenRow(row).screenCode }}</code>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="92" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveScreenStatusMeta(asScreenRow(row).status).tagType"
            :effect="resolveScreenStatusMeta(asScreenRow(row).status).effect"
          >
            {{ resolveScreenStatusMeta(asScreenRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="themeCode" label="画布与版本" width="156">
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asScreenRow(row).canvasWidth }}×{{ asScreenRow(row).canvasHeight }} · v{{
              asScreenRow(row).publishedVersion
            }}/{{ asScreenRow(row).draftVersion }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="activeShareCount" label="活跃分享" width="90" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-ink">{{ asScreenRow(row).activeShareCount }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="onlineViewerCount" label="在线观众" width="90" align="center">
        <template #default="{ row }">
          <span class="tabular-nums font-medium text-ink">{{ asScreenRow(row).onlineViewerCount }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="publishedTime" label="最近发布时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asScreenRow(row).publishedTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asScreenRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="290" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-screen-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-permission="SCREEN_PERMS.DESIGN"
              :data-testid="`screen-design-btn-${asScreenRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="enterDesigner(asScreenRow(row))"
            >
              设计
            </el-button>

            <el-button
              v-permission="SCREEN_PERMS.LIST"
              :data-testid="`screen-view-btn-${asScreenRow(row).id}`"
              type="primary"
              link
              size="small"
              :disabled="!canOpenRuntimeView(asScreenRow(row))"
              @click="handleViewAction(asScreenRow(row))"
            >
              {{ asScreenRow(row).status === 'PUBLISHED' ? '运行态' : '草稿预览' }}
            </el-button>

            <el-button
              v-if="asScreenRow(row).status !== 'PUBLISHED' || asScreenRow(row).hasUnpublishedChanges"
              v-permission="SCREEN_PERMS.PUBLISH"
              :data-testid="`screen-publish-btn-${asScreenRow(row).id}`"
              type="success"
              link
              size="small"
              @click="handlePublish(asScreenRow(row))"
            >
              发布
            </el-button>

            <el-button
              v-if="asScreenRow(row).status === 'PUBLISHED'"
              v-permission="SCREEN_PERMS.PUBLISH"
              :data-testid="`screen-offline-btn-${asScreenRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="handleOffline(asScreenRow(row))"
            >
              下线
            </el-button>

            <el-button
              v-permission="SCREEN_PERMS.SHARE"
              :data-testid="`screen-share-btn-${asScreenRow(row).id}`"
              type="primary"
              link
              size="small"
              :disabled="asScreenRow(row).publishedVersion <= 0"
              @click="openShareDrawer(asScreenRow(row))"
            >
              分享
            </el-button>

            <el-dropdown trigger="click" @command="cmd => handleMoreCommand(asScreenRow(row), cmd)">
              <el-button
                :data-testid="`screen-more-btn-${asScreenRow(row).id}`"
                type="primary"
                link
                size="small"
              >
                更多
                <el-icon class="ml-0.5"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-if="authStore.hasPermission(SCREEN_PERMS.DESIGN)"
                    command="preview-draft"
                  >
                    打开草稿运行态
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="authStore.hasPermission(SCREEN_PERMS.UPDATE)"
                    command="edit"
                  >
                    编辑元信息
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="
                      authStore.hasPermission(SCREEN_PERMS.DESIGN) &&
                      asScreenRow(row).hasUnpublishedChanges &&
                      asScreenRow(row).publishedVersion > 0
                    "
                    command="discard"
                  >
                    放弃草稿修改
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="authStore.hasPermission(SCREEN_PERMS.LIST)"
                    command="export"
                  >
                    导出 JSON
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="authStore.hasPermission(SCREEN_PERMS.DELETE)"
                    command="delete"
                  >
                    删除大屏
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <ScreenFormDialog
      v-model="formDialogVisible"
      :mode="formMode"
      :screen-id="activeScreenId"
      @saved="handleMutated"
    />

    <ScreenImportDialog
      v-model="importDialogVisible"
      :screen-options="pagination.records.value"
      :can-create="canCreate"
      :can-design="canDesign"
      @imported="handleMutated"
    />

    <ScreenShareDrawer
      v-model="shareDrawerVisible"
      :screen="activeShareScreen"
      @changed="handleMutated"
    />
  </section>
</template>

<style scoped>
.ext-screen-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
