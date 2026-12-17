<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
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
  deleteDocSeals,
  fetchDocSealImageBlob,
  getDocSealPage,
  updateDocSealStatus,
  type DocCapabilitiesVO,
  type DocSealPageItemVO,
  type DocSealPageQuery,
  type DocumentSealScope,
} from '../api/document';
import {
  DEFAULT_VISUAL_SEAL_DISCLAIMER,
  DOC_PERMS,
  ENABLED_STATUS_OPTIONS,
  formatDocFileSize,
  resolveDocErrorMessage,
  resolveSealScopeLabel,
} from '../documentHelper';
import DocSealFormDrawer from './DocSealFormDrawer.vue';

/**
 * 视觉印章库页签（Tab 2）：
 * 常驻非法定 CA 数字签名合规提示横幅；按租户公章与个人签名章双域隔离展示，
 * 通过同源鉴权流拉取缩略图并严格在切页/刷新/卸载时释放 ObjectURL。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocSealTab' });

const props = defineProps<{
  /** 文档中心能力快照。 */
  capabilities: DocCapabilitiesVO;
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-doc-seals';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'fileSize', 'remark', 'updateTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<DocSealPageItemVO>>();
const scopeFilter = ref<'ALL' | DocumentSealScope>('ALL');
const statusUpdatingId = ref<string>('');
const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeSeal = ref<DocSealPageItemVO | null>(null);

const sealThumbUrls = ref<Record<string, string>>({});
let thumbFetchController: AbortController | null = null;

const canAddSeal = computed<boolean>(
  () =>
    authStore.hasPermission(DOC_PERMS.SEAL_MANAGE) ||
    authStore.hasPermission(DOC_PERMS.SEAL_PERSONAL),
);
const disclaimerText = computed<string>(
  () => props.capabilities.visualSealDisclaimer || DEFAULT_VISUAL_SEAL_DISCLAIMER,
);

const pagination = usePagination<DocSealPageItemVO, DocSealPageQuery>(
  params => getDocSealPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      sealCode: undefined,
      sealName: undefined,
      sealScope: undefined,
      status: undefined,
    },
  },
);

function asSealRow(row: unknown): DocSealPageItemVO {
  return row as DocSealPageItemVO;
}

function revokeAllThumbUrls(): void {
  thumbFetchController?.abort();
  thumbFetchController = null;
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const objectUrl of Object.values(sealThumbUrls.value)) {
      URL.revokeObjectURL(objectUrl);
    }
  }
  sealThumbUrls.value = {};
}

async function loadThumbnailsForRows(rows: DocSealPageItemVO[]): Promise<void> {
  revokeAllThumbUrls();
  if (
    rows.length === 0 ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const controller = new AbortController();
  thumbFetchController = controller;
  const nextMap: Record<string, string> = {};

  await Promise.allSettled(
    rows.map(async item => {
      try {
        const blob = await fetchDocSealImageBlob(item.id, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        nextMap[item.id] = URL.createObjectURL(blob);
      } catch {
        // 单张缩略图拉取失败不阻断表格展示
      }
    }),
  );

  if (thumbFetchController === controller && !controller.signal.aborted) {
    sealThumbUrls.value = nextMap;
  } else if (typeof URL.revokeObjectURL === 'function') {
    for (const objectUrl of Object.values(nextMap)) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function extractSealRows(
  rows: readonly DocSealPageItemVO[] | { records?: readonly DocSealPageItemVO[] } | null | undefined,
): DocSealPageItemVO[] {
  if (!rows) {
    return [];
  }
  if (Array.isArray(rows)) {
    return [...rows];
  }
  return 'records' in rows && Array.isArray(rows.records) ? [...rows.records] : [];
}

watch(
  () => pagination.data.value,
  rows => {
    void loadThumbnailsForRows(extractSealRows(rows));
  },
  { immediate: true },
);

watch(scopeFilter, nextScope => {
  pagination.query.sealScope = nextScope === 'ALL' ? undefined : nextScope;
  void pagination.search();
});

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeSeal.value = null;
  drawerVisible.value = true;
}

function openEditDrawer(row: DocSealPageItemVO): void {
  drawerMode.value = 'edit';
  activeSeal.value = row;
  drawerVisible.value = true;
}

async function handleToggleStatus(row: DocSealPageItemVO, nextEnabled: boolean): Promise<void> {
  if (!row.canManage || statusUpdatingId.value === row.id) {
    return;
  }
  const prev = row.enabled;
  if (prev === nextEnabled) {
    return;
  }
  row.enabled = nextEnabled;
  statusUpdatingId.value = row.id;
  try {
    await updateDocSealStatus(row.id, nextEnabled);
    ElMessage.success(
      nextEnabled ? `已启用印章【${row.sealName}】` : `已停用印章【${row.sealName}】`,
    );
    await pagination.refresh();
  } catch (error) {
    row.enabled = prev;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveDocErrorMessage(error, '切换印章状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteSeal(row: DocSealPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除视觉印章确认',
    message: `确认删除视觉印章【${row.sealName}】（${row.sealCode}）吗？删除后将同时清理底层图片对象，历史已盖章产物不受影响。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除视觉印章【${row.sealName}】`,
    errorFallback: '删除视觉印章失败，请稍后重试',
    execute: () => deleteDocSeals(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

onBeforeUnmount(() => {
  revokeAllThumbUrls();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3">
    <el-alert
      data-testid="doc-seal-disclaimer"
      role="alert"
      type="warning"
      :closable="false"
      show-icon
      :title="disclaimerText"
    />

    <div class="flex flex-wrap items-center justify-between gap-2">
      <el-radio-group v-model="scopeFilter" data-testid="doc-seal-scope-tabs" size="small">
        <el-radio-button value="ALL">全部可见</el-radio-button>
        <el-radio-button value="TENANT_PUBLIC">租户企业公章</el-radio-button>
        <el-radio-button value="PERSONAL">我的个人签名章</el-radio-button>
      </el-radio-group>
      <span class="text-xs text-ink-secondary">
        个人签名章严格仅本人上传、预览与使用，管理员亦无权查看他人个人印章。
      </span>
    </div>

    <div class="flex min-h-0 flex-1 flex-col">
      <AtengTable
        ref="tableRef"
        :pagination="pagination"
        data-testid="doc-seal-table"
        row-key="id"
        :storage-key="STORAGE_KEY"
        :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
        :show-batch-bar="false"
        :auto-height="tableAutoHeight"
        :auto-height-mode="tableAutoHeightMode"
        empty-description="暂无视觉印章素材"
        search-empty-description="未检索到匹配的视觉印章"
      >
        <template #query>
          <AtengQueryForm
            :model="pagination.query"
            :cols="QUERY_FORM_COLS"
            :default-collapsed="true"
            :collapsed-rows="1"
            :loading-delay="QUERY_FORM_LOADING_DELAY"
          >
            <el-form-item label="印章编码" prop="sealCode">
              <el-input
                v-model="pagination.query.sealCode"
                clearable
                class="font-mono-data"
                placeholder="请输入编码关键字"
              />
            </el-form-item>

            <el-form-item label="印章名称" prop="sealName">
              <el-input
                v-model="pagination.query.sealName"
                clearable
                placeholder="请输入名称关键字"
              />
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
            v-if="canAddSeal"
            data-testid="doc-seal-add-btn"
            native-type="button"
            type="primary"
            :icon="Plus"
            @click="openCreateDrawer"
          >
            上传视觉印章
          </el-button>
        </template>

        <el-table-column prop="id" label="印章 ID" width="176" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono-data text-ink-secondary">{{ asSealRow(row).id }}</span>
          </template>
        </el-table-column>

        <el-table-column label="预览" width="82" align="center" :show-overflow-tooltip="false">
          <template #default="{ row }">
            <div
              class="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-0.5"
            >
              <img
                v-if="sealThumbUrls[asSealRow(row).id]"
                :data-testid="`doc-seal-preview-img-${asSealRow(row).id}`"
                :src="sealThumbUrls[asSealRow(row).id]"
                :alt="asSealRow(row).sealName"
                class="h-full w-full object-contain"
              />
              <span
                v-else
                :data-testid="`doc-seal-preview-img-${asSealRow(row).id}`"
                class="text-[10px] text-ink-muted"
              >
                印章
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column prop="sealName" label="印章名称" min-width="156" show-overflow-tooltip />

        <el-table-column prop="sealCode" label="印章编码" min-width="128" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono-data text-xs text-ink-regular">
              {{ asSealRow(row).sealCode }}
            </span>
          </template>
        </el-table-column>

        <el-table-column
          prop="sealScope"
          label="作用域"
          width="96"
          align="center"
          :show-overflow-tooltip="false"
        >
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="asSealRow(row).sealScope === 'PERSONAL' ? 'success' : 'primary'"
              effect="light"
            >
              {{ resolveSealScopeLabel(asSealRow(row).sealScope) }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="默认磅值尺寸" width="124" align="center">
          <template #default="{ row }">
            <span class="font-mono-data text-xs text-ink-secondary">
              {{ asSealRow(row).defaultWidthPt }} × {{ asSealRow(row).defaultHeightPt }} pt
            </span>
          </template>
        </el-table-column>

        <el-table-column prop="fileSize" label="文件大小" width="96" align="right">
          <template #default="{ row }">
            <span class="tabular-nums text-xs text-ink-secondary">
              {{ formatDocFileSize(asSealRow(row).fileSize) }}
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
              :model-value="asSealRow(row).enabled"
              :aria-label="`切换印章 ${asSealRow(row).sealName} 状态`"
              :loading="statusUpdatingId === asSealRow(row).id"
              :disabled="!asSealRow(row).canManage || statusUpdatingId === asSealRow(row).id"
              inline-prompt
              active-text="启用"
              inactive-text="停用"
              @change="val => handleToggleStatus(asSealRow(row), Boolean(val))"
            />
          </template>
        </el-table-column>

        <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

        <el-table-column prop="updateTime" label="更新时间" width="152">
          <template #default="{ row }">
            <span class="tabular-nums text-xs text-ink-secondary">
              {{ asSealRow(row).updateTime || '--' }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="124" fixed="right" align="center">
          <template #default="{ row }">
            <div
              class="ext-doc-seal-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <el-button
                v-if="asSealRow(row).canManage"
                native-type="button"
                type="primary"
                link
                size="small"
                @click="openEditDrawer(asSealRow(row))"
              >
                编辑
              </el-button>
              <el-button
                v-if="asSealRow(row).canManage"
                native-type="button"
                type="danger"
                link
                size="small"
                @click="handleDeleteSeal(asSealRow(row))"
              >
                删除
              </el-button>
              <span v-if="!asSealRow(row).canManage" class="text-xs text-ink-muted">只读</span>
            </div>
          </template>
        </el-table-column>
      </AtengTable>
    </div>

    <DocSealFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :seal-item="activeSeal"
      :capabilities="capabilities"
      @saved="pagination.refresh"
    />
  </div>
</template>

<style scoped>
.ext-doc-seal-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
