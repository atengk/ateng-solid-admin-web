<script setup lang="ts">
import { ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
} from '@/composables/useListTableLayout';
import {
  getAdminFileSharePage,
  revokeAdminFileShare,
  type FileSharePageQuery,
  type FileShareVO,
} from '../api/file';
import {
  buildPublicFileShareUrl,
  copyPlainText,
  FILE_SHARE_STATUS_OPTIONS,
  resolveBizScopeMeta,
  resolveShareDisplayStatus,
} from '../fileHelper';

/**
 * 全租户受控外链分享治理页签（Tab 2，受 ext:file:share:manage 门控）：
 * 支持按文件名、状态与短码检索；仅展示提取码保护状态（零明文泄露）、已下载/上限次数与有效期，
 * 并提供一键复制公开分享链接与二次确认一键撤销能力。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'ExtFileShareTab' });

defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-file-share';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'bizScope', 'creatorUserName', 'revokedTime'] as const;

const tableRef = ref<AtengTableInstance<FileShareVO>>();

const pagination = usePagination<FileShareVO, FileSharePageQuery>(getAdminFileSharePage, {
  defaultSize: 10,
  defaultParams: {
    originalName: undefined,
    status: undefined,
    shareCode: undefined,
  },
});

function asShareRow(row: unknown): FileShareVO {
  return row as FileShareVO;
}

async function handleCopyShareUrl(row: FileShareVO): Promise<void> {
  const url = buildPublicFileShareUrl(row.shareCode);
  await copyPlainText(url, '已复制公开分享链接');
}

function handleRevokeShare(row: FileShareVO): void {
  if (row.status === 'REVOKED') {
    return;
  }
  const targetName = row.originalName?.trim() || row.shareCode;
  void runConfirmedAction({
    title: '撤销外链分享确认',
    message: `确认立即撤销文件【${targetName}】的公开分享外链（短码：${row.shareCode}）吗？撤销后接收方将无法再提取下载。`,
    confirmButtonText: '确认撤销',
    successMessage: `已撤销外链（${row.shareCode}）`,
    errorFallback: '撤销外链分享失败，请稍后重试',
    execute: () => revokeAdminFileShare(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function refresh(): Promise<void> {
  await pagination.refresh();
}

defineExpose({ refresh });
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="ext-file-share-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="当前工作租户暂无外链分享记录"
      search-empty-description="未检索到匹配的外链分享"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="文件名称" prop="originalName">
            <el-input
              v-model="pagination.query.originalName"
              data-testid="ext-file-share-query-name"
              clearable
              placeholder="请输入关联文件名称"
            />
          </el-form-item>
          <el-form-item label="外链状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="ext-file-share-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in FILE_SHARE_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="分享短码" prop="shareCode">
            <el-input
              v-model="pagination.query.shareCode"
              data-testid="ext-file-share-query-code"
              clearable
              class="font-mono-data"
              placeholder="请输入 12 位分享短码"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="外链 ID" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asShareRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="originalName" label="关联文件" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span
              class="truncate font-medium"
              :class="asShareRow(row).fileDeleted ? 'text-ink-secondary' : 'text-ink'"
            >
              {{ asShareRow(row).originalName || '源文件已删除' }}
            </span>
            <el-tag
              v-if="asShareRow(row).fileDeleted"
              size="small"
              type="danger"
              effect="plain"
              class="shrink-0"
            >
              已删
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="shareCode" label="分享短码" width="140">
        <template #default="{ row }">
          <span class="font-mono-data text-ink">{{ asShareRow(row).shareCode }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="bizScope"
        label="来源"
        width="96"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveBizScopeMeta(asShareRow(row).bizScope).tagType"
            effect="light"
          >
            {{ resolveBizScopeMeta(asShareRow(row).bizScope).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="hasExtractCode"
        label="提取码保护"
        width="104"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asShareRow(row).hasExtractCode ? 'warning' : 'info'"
            effect="light"
          >
            {{ asShareRow(row).hasExtractCode ? '需提取码' : '免提取码' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="downloadCount" label="已下载 / 上限" width="104" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-regular">
            {{ asShareRow(row).downloadCount }} /
            {{ asShareRow(row).maxDownloads ?? '不限' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="expireTime" label="过期时间" width="158">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asShareRow(row).expireTime || '永不过期' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="96"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveShareDisplayStatus(asShareRow(row)).tagType"
            effect="plain"
          >
            {{ resolveShareDisplayStatus(asShareRow(row)).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="creatorUserName" label="创建人" width="104" show-overflow-tooltip>
        <template #default="{ row }">
          <span>{{ asShareRow(row).creatorUserName || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="revokedTime" label="撤销时间" width="158">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asShareRow(row).revokedTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="158">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asShareRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="164" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-file-share-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              :data-testid="`ext-file-share-copy-btn-${asShareRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="handleCopyShareUrl(asShareRow(row))"
            >
              复制链接
            </el-button>
            <el-button
              :data-testid="`ext-file-share-revoke-btn-${asShareRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              :disabled="asShareRow(row).status === 'REVOKED'"
              @click="handleRevokeShare(asShareRow(row))"
            >
              撤销
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>
  </div>
</template>

<style scoped>
.ext-file-share-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
