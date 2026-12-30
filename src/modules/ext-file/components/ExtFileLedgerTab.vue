<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { Delete, Upload } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDictSelect,
  AtengDictTag,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { withDictPreload } from '@/utils/dict';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteExtFiles,
  getExtFileAccessUrl,
  getExtFilePage,
  type ExtFileQuery,
  type ExtFileVO,
} from '../api/file';
import {
  buildFileTimeShortcuts,
  copyFileAccessUrlText,
  createFileTimeRangeBinding,
  FILE_BIZ_SCOPE_OPTIONS,
  FILE_PERMS,
  FILE_QUERY_PICKER_TIME,
  formatFileSize,
  isFilePreviewSupported,
  MAX_BATCH_DELETE_COUNT,
  resetFileDateRange,
  resolveBizScopeMeta,
  triggerBrowserFileOpen,
} from '../fileHelper';
import ExtFileDetailDrawer from './ExtFileDetailDrawer.vue';
import ExtFilePreviewDialog from './ExtFilePreviewDialog.vue';
import ExtFileShareCreateDialog from './ExtFileShareCreateDialog.vue';
import ExtFileUploadDialog from './ExtFileUploadDialog.vue';

/**
 * 文件台账页签（Tab 1）：
 * 承载多条件检索（含文件来源 bizScope 筛选）、1440px 列宽预算、三态上传弹窗、
 * 只读档案详情、原生安全预览、公开/预签名链接复制、受控外链创建与 50 条上限批量删除。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'ExtFileLedgerTab' });

defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'share-created'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-file';
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;
const DEFAULT_HIDDEN_COLUMNS = [
  'fileExt',
  'storageType',
  'contentType',
  'bizType',
  'bizId',
  'objectKey',
  'etag',
  'remark',
] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<ExtFileVO>>();

const canDownload = computed<boolean>(() => authStore.hasPermission(FILE_PERMS.DOWNLOAD));
const canManageShare = computed<boolean>(() => authStore.hasPermission(FILE_PERMS.SHARE_MANAGE));
const hasRowActions = computed<boolean>(() =>
  authStore.hasPermission([
    FILE_PERMS.LIST,
    FILE_PERMS.DOWNLOAD,
    FILE_PERMS.SHARE_MANAGE,
    FILE_PERMS.DELETE,
  ]),
);

const pagination = usePagination<ExtFileVO, ExtFileQuery>(
  params => withDictPreload(['fileAccessLevel', 'fileCategory'], () => getExtFilePage(params)),
  {
    defaultSize: 10,
    defaultParams: {
      originalName: undefined,
      accessLevel: undefined,
      fileCategory: undefined,
      bizScope: undefined,
      uploadUserName: undefined,
      bizType: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createFileTimeRangeBinding(pagination.query);
const timeShortcuts = buildFileTimeShortcuts();
const selectedRows = ref<ExtFileVO[]>([]);

const uploadDialogVisible = ref<boolean>(false);
const detailDrawerVisible = ref<boolean>(false);
const activeFileId = ref<string | undefined>(undefined);
const previewDialogVisible = ref<boolean>(false);
const previewTarget = ref<ExtFileVO | null>(null);
const shareDialogVisible = ref<boolean>(false);
const shareTarget = ref<ExtFileVO | null>(null);

function asFileRow(row: unknown): ExtFileVO {
  return row as ExtFileVO;
}

function clearTableSelection(): void {
  selectedRows.value = [];
  tableRef.value?.clearSelection?.();
}

function handleQueryReset(): void {
  resetFileDateRange(pagination.query);
}

function openUploadDialog(): void {
  uploadDialogVisible.value = true;
}

function openDetailDrawer(row: ExtFileVO): void {
  activeFileId.value = row.id;
  detailDrawerVisible.value = true;
}

function openPreviewDialog(row: ExtFileVO): void {
  if (!canDownload.value || !isFilePreviewSupported(row)) {
    return;
  }
  previewTarget.value = row;
  previewDialogVisible.value = true;
}

function openShareCreateDialog(row: ExtFileVO): void {
  if (!canManageShare.value) {
    return;
  }
  shareTarget.value = row;
  shareDialogVisible.value = true;
}

async function handleCopyUrl(row: ExtFileVO): Promise<void> {
  if (!canDownload.value) {
    return;
  }
  try {
    const access = await getExtFileAccessUrl(row.id, 'inline');
    await copyFileAccessUrlText(access);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发访问链接失败，请稍后重试'));
    }
  }
}

async function handleDownloadFile(row: ExtFileVO): Promise<void> {
  if (!canDownload.value) {
    return;
  }
  try {
    const access = await getExtFileAccessUrl(row.id, 'attachment');
    triggerBrowserFileOpen(access.url, row.originalName, false);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发下载链接失败，请稍后重试'));
    }
  }
}

function confirmAndDelete(
  targetIds: string | string[],
  confirmMessage: string,
  successMessage: string,
): void {
  void runConfirmedAction({
    message: confirmMessage,
    title: '删除确认',
    confirmButtonText: '确认删除',
    successMessage,
    errorFallback: '删除文件失败，请稍后重试',
    execute: () => deleteExtFiles(targetIds),
    onSuccess: async () => {
      clearTableSelection();
      await pagination.refresh();
    },
  });
}

function handleDeleteSingle(row: ExtFileVO): void {
  confirmAndDelete(
    row.id,
    `确认删除文件【${row.originalName}】吗？删除后底层对象也将一并清理且不可恢复。`,
    `已删除文件【${row.originalName}】`,
  );
}

function handleBatchDelete(): void {
  if (selectedRows.value.length === 0) {
    return;
  }
  if (selectedRows.value.length > MAX_BATCH_DELETE_COUNT) {
    ElMessage.warning(
      `单次批量删除最多支持 ${MAX_BATCH_DELETE_COUNT} 个文件，当前已勾选 ${selectedRows.value.length} 个，请缩减后再试`,
    );
    return;
  }
  const ids = selectedRows.value.map(item => item.id);
  confirmAndDelete(
    ids,
    `确认批量删除已选中的 ${ids.length} 个文件吗？删除后不可恢复。`,
    `已删除选中的 ${ids.length} 个文件`,
  );
}

function handleFileUploaded(): void {
  void pagination.refresh();
}

function handleShareCreated(): void {
  emit('share-created');
}

async function refresh(): Promise<void> {
  await pagination.refresh();
}

defineExpose({ selectedRows, handleBatchDelete, refresh });
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      v-model:selected-rows="selectedRows"
      :pagination="pagination"
      data-testid="ext-file-ledger-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无附件记录"
      search-empty-description="未检索到匹配的文件"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item label="文件名称" prop="originalName">
            <el-input
              v-model="pagination.query.originalName"
              data-testid="ext-file-query-name"
              clearable
              placeholder="请输入文件名称"
            />
          </el-form-item>
          <el-form-item label="文件来源" prop="bizScope">
            <el-select
              v-model="pagination.query.bizScope"
              data-testid="ext-file-query-biz-scope"
              clearable
              placeholder="全部来源"
            >
              <el-option
                v-for="item in FILE_BIZ_SCOPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="访问级别" prop="accessLevel">
            <AtengDictSelect
              v-model="pagination.query.accessLevel"
              data-testid="ext-file-query-access-level"
              dict-code="fileAccessLevel"
              value-type="string"
              placeholder="全部级别"
            />
          </el-form-item>
          <el-form-item label="文件分类" prop="fileCategory">
            <AtengDictSelect
              v-model="pagination.query.fileCategory"
              data-testid="ext-file-query-category"
              dict-code="fileCategory"
              value-type="string"
              placeholder="全部分类"
            />
          </el-form-item>
          <el-form-item label="上传人" prop="uploadUserName">
            <el-input
              v-model="pagination.query.uploadUserName"
              data-testid="ext-file-query-uploader"
              clearable
              placeholder="请输入上传人账号"
            />
          </el-form-item>
          <el-form-item label="业务类型" prop="bizType">
            <el-input
              v-model="pagination.query.bizType"
              data-testid="ext-file-query-biz-type"
              clearable
              placeholder="请输入业务类型"
            />
          </el-form-item>
          <el-form-item label="上传时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              data-testid="ext-file-query-time"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="FILE_QUERY_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="FILE_PERMS.UPLOAD"
          data-testid="ext-file-upload-btn"
          native-type="button"
          type="primary"
          :icon="Upload"
          @click="openUploadDialog"
        >
          上传文件
        </el-button>
        <el-button
          v-permission="FILE_PERMS.DELETE"
          data-testid="ext-file-batch-delete-btn"
          native-type="button"
          type="danger"
          plain
          :disabled="selectedRows.length === 0"
          :icon="Delete"
          @click="handleBatchDelete"
        >
          批量删除{{ selectedRows.length > 0 ? ` (${selectedRows.length})` : '' }}
        </el-button>
      </template>

      <el-table-column type="selection" width="48" align="center" />

      <el-table-column prop="originalName" label="文件名称" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asFileRow(row).originalName }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="bizScope"
        label="来源"
        width="92"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveBizScopeMeta(asFileRow(row).bizScope).tagType"
            effect="light"
          >
            {{ resolveBizScopeMeta(asFileRow(row).bizScope).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="fileCategory" label="分类" width="84" align="center">
        <template #default="{ row }">
          <AtengDictTag dict-code="fileCategory" :value="asFileRow(row).fileCategory" />
        </template>
      </el-table-column>

      <el-table-column prop="accessLevel" label="访问级别" width="88" align="center">
        <template #default="{ row }">
          <AtengDictTag dict-code="fileAccessLevel" :value="asFileRow(row).accessLevel" />
        </template>
      </el-table-column>

      <el-table-column prop="fileExt" label="格式" width="72" align="center">
        <template #default="{ row }">
          <span class="font-mono-data uppercase text-ink-secondary">
            {{ asFileRow(row).fileExt || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="fileSize" label="大小" width="92" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatFileSize(asFileRow(row).fileSize) }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="storageType" label="存储驱动" width="88" align="center">
        <template #default="{ row }">
          <span class="font-mono-data">{{ asFileRow(row).storageType || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="contentType" label="MIME 类型" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">
            {{ asFileRow(row).contentType || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="bizType" label="业务类型" min-width="96" show-overflow-tooltip>
        <template #default="{ row }">
          <span>{{ asFileRow(row).bizType?.trim() || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="bizId" label="业务主键" min-width="120" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data">{{ asFileRow(row).bizId?.trim() || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="objectKey" label="对象键" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">
            {{ asFileRow(row).objectKey || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="etag" label="ETag" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asFileRow(row).etag || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="uploadUserName" label="上传人" min-width="92" show-overflow-tooltip>
        <template #default="{ row }">
          <span>{{ asFileRow(row).uploadUserName || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-ink-secondary">{{ asFileRow(row).remark?.trim() || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="上传时间" width="160">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asFileRow(row).createTime || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="304" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-file-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              v-permission="FILE_PERMS.LIST"
              :data-testid="`ext-file-detail-btn-${asFileRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asFileRow(row))"
            >
              详情
            </el-button>

            <span v-permission="FILE_PERMS.DOWNLOAD" class="inline-flex">
              <el-tooltip
                v-if="!isFilePreviewSupported(asFileRow(row))"
                content="该文件类型暂不支持在线原生预览"
                placement="top"
              >
                <span>
                  <el-button
                    :data-testid="`ext-file-preview-btn-${asFileRow(row).id}`"
                    native-type="button"
                    type="primary"
                    link
                    size="small"
                    disabled
                  >
                    预览
                  </el-button>
                </span>
              </el-tooltip>

              <el-button
                v-else
                :data-testid="`ext-file-preview-btn-${asFileRow(row).id}`"
                native-type="button"
                type="primary"
                link
                size="small"
                @click="openPreviewDialog(asFileRow(row))"
              >
                预览
              </el-button>
            </span>

            <el-button
              v-permission="FILE_PERMS.DOWNLOAD"
              :data-testid="`ext-file-copy-btn-${asFileRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="handleCopyUrl(asFileRow(row))"
            >
              复制链接
            </el-button>

            <el-button
              v-permission="FILE_PERMS.DOWNLOAD"
              :data-testid="`ext-file-download-btn-${asFileRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="handleDownloadFile(asFileRow(row))"
            >
              下载
            </el-button>

            <el-button
              v-permission="FILE_PERMS.SHARE_MANAGE"
              :data-testid="`ext-file-share-btn-${asFileRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openShareCreateDialog(asFileRow(row))"
            >
              分享外链
            </el-button>

            <el-button
              v-permission="FILE_PERMS.DELETE"
              :data-testid="`ext-file-delete-btn-${asFileRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDeleteSingle(asFileRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <ExtFileUploadDialog v-model="uploadDialogVisible" @uploaded="handleFileUploaded" />

    <ExtFileDetailDrawer
      v-model="detailDrawerVisible"
      :file-id="activeFileId"
      :can-download="canDownload"
      @preview="openPreviewDialog"
    />

    <ExtFilePreviewDialog v-model="previewDialogVisible" :file="previewTarget" />

    <ExtFileShareCreateDialog
      v-model="shareDialogVisible"
      :file="shareTarget"
      @created="handleShareCreated"
    />
  </div>
</template>

<style scoped>
.ext-file-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
