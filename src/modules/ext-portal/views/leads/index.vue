<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Delete, Download, View } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type QueryFormResponsiveCols,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deletePortalLeads,
  exportPortalLeadsExcel,
  getPortalLeadPage,
  listPortalRecipients,
  type PortalLeadPageItemVO,
  type PortalLeadPageQuery,
  type PortalRecipientOptionVO,
} from '../../api/portal';
import PortalLeadDetailDrawer from '../../components/PortalLeadDetailDrawer.vue';
import {
  PORTAL_LEAD_STATUS_OPTIONS,
  PORTAL_LEAD_TYPE_OPTIONS,
  PORTAL_PERMS,
  resolveLeadStatusMeta,
  resolveLeadTypeMeta,
} from '../../portalHelper';

/**
 * 门户商机留资线索治理页（ext/portal/leads/index · 菜单 70600）：
 * 支持状态/类型/跟进人/公司姓名关键词/完整手机号与邮箱精确检索/提交时间段筛选，
 * 默认脱敏展示联系字段，支持 Fesod 脱敏 Excel 流式导出、明文详情抽屉与只追加跟进时间线。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalLeads' });

const STORAGE_KEY = 'ext:table:ext-portal-leads';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'sourcePage', 'lastFollowTime'] as const;
const QUERY_COLS: QueryFormResponsiveCols = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 };

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.LEAD_LIST),
);
const canViewDetail = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.LEAD_DETAIL));
const canFollow = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.LEAD_FOLLOW));
const canDelete = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.LEAD_DELETE));
const canExport = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.LEAD_EXPORT));

const tableRef = ref<AtengTableInstance<PortalLeadPageItemVO>>();
const selectedIds = ref<string[]>([]);
const recipients = ref<PortalRecipientOptionVO[]>([]);
const exporting = ref<boolean>(false);

const createTimeRange = ref<[string, string] | null>(null);
const detailDrawerVisible = ref<boolean>(false);
const activeLeadId = ref<string>('');

interface LeadQueryModel extends PortalLeadPageQuery {
  phone?: string;
  email?: string;
}

function buildEffectiveQuery(raw: LeadQueryModel): PortalLeadPageQuery {
  return {
    ...raw,
    keyword: raw.keyword?.trim() || undefined,
    phone: raw.phone?.trim() || undefined,
    email: raw.email?.trim() || undefined,
    createTimeStart: createTimeRange.value?.[0] || undefined,
    createTimeEnd: createTimeRange.value?.[1] || undefined,
  };
}

const pagination = usePagination<PortalLeadPageItemVO, LeadQueryModel>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<PortalLeadPageItemVO>([], 0));
    }
    return getPortalLeadPage(buildEffectiveQuery(rawParams));
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      status: undefined,
      leadType: undefined,
      assigneeUserId: undefined,
      keyword: undefined,
      phone: undefined,
      email: undefined,
    },
  },
);

function asLeadRow(row: unknown): PortalLeadPageItemVO {
  return row as PortalLeadPageItemVO;
}

async function loadRecipients(): Promise<void> {
  if (!extensionReady.value) return;
  try {
    recipients.value = await listPortalRecipients(undefined, 100);
  } catch {
    recipients.value = [];
  }
}

function handleQueryReset(): void {
  createTimeRange.value = null;
}

function handleSelectionChange(rows: PortalLeadPageItemVO[]): void {
  selectedIds.value = rows.map(r => r.id);
}

function openDetail(row: PortalLeadPageItemVO): void {
  activeLeadId.value = row.id;
  detailDrawerVisible.value = true;
}

async function handleExportExcel(): Promise<void> {
  if (!canExport.value || exporting.value) return;
  exporting.value = true;
  try {
    await exportPortalLeadsExcel(buildEffectiveQuery(pagination.query));
    ElMessage.success('已开始下载脱敏留资 Excel 文件');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '导出留资 Excel 失败'));
    }
  } finally {
    exporting.value = false;
  }
}

async function handleDeleteIds(ids: string[], label: string): Promise<void> {
  if (!canDelete.value || ids.length === 0) return;
  try {
    await ElMessageBox.confirm(`确认删除${label}吗？`, '删除留资线索确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deletePortalLeads(ids);
    selectedIds.value = [];
    ElMessage.success('已删除所选留资线索');
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除留资线索失败'));
    }
  }
}

onMounted(() => {
  void loadRecipients();
});

let activatedOnce = false;
onActivated(() => {
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void pagination.refresh();
  }
});
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-portal-leads-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="portal-leads-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无官网商机留资线索"
      @selection-change="handleSelectionChange"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS"
          :default-collapsed="true"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item label="跟进状态">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in PORTAL_LEAD_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="咨询类型">
            <el-select v-model="pagination.query.leadType" clearable placeholder="全部类型">
              <el-option
                v-for="item in PORTAL_LEAD_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="跟进人">
            <el-select
              v-model="pagination.query.assigneeUserId"
              clearable
              filterable
              placeholder="全部跟进人"
            >
              <el-option
                v-for="user in recipients"
                :key="user.userId"
                :label="user.nickname ? `${user.nickname} (${user.username})` : user.username"
                :value="user.userId"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="公司/联系人">
            <el-input v-model="pagination.query.keyword" clearable placeholder="模糊检索姓名或企业" />
          </el-form-item>

          <el-form-item label="完整手机号">
            <el-input
              v-model="pagination.query.phone"
              data-testid="portal-leads-phone-input"
              clearable
              placeholder="输入完整手机号精确匹配"
            />
          </el-form-item>

          <el-form-item label="完整企业邮箱">
            <el-input
              v-model="pagination.query.email"
              data-testid="portal-leads-email-input"
              clearable
              placeholder="输入完整邮箱精确匹配"
            />
          </el-form-item>

          <el-form-item label="提交时间段">
            <el-date-picker
              v-model="createTimeRange"
              type="datetimerange"
              value-format="YYYY-MM-DD HH:mm:ss"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              class="!w-full"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canExport"
          data-testid="portal-leads-export-btn"
          native-type="button"
          type="primary"
          plain
          :icon="Download"
          :loading="exporting"
          @click="handleExportExcel"
        >
          导出脱敏 Excel
        </el-button>
        <el-button
          v-if="canDelete"
          native-type="button"
          type="danger"
          plain
          :icon="Delete"
          :disabled="selectedIds.length === 0"
          @click="handleDeleteIds(selectedIds, `选中的 ${selectedIds.length} 条线索`)"
        >
          批量删除
        </el-button>
      </template>

      <el-table-column type="selection" width="48" />
      <el-table-column prop="id" label="线索 ID" width="180" />
      <el-table-column prop="contactName" label="联系人" width="84" show-overflow-tooltip />
      <el-table-column prop="companyName" label="企业名称" min-width="124" show-overflow-tooltip>
        <template #default="{ row }">{{ asLeadRow(row).companyName || '-' }}</template>
      </el-table-column>
      <el-table-column prop="leadType" label="类型" width="96" align="center">
        <template #default="{ row }">
          <el-tag :type="resolveLeadTypeMeta(asLeadRow(row).leadType).tagType" size="small">
            {{ resolveLeadTypeMeta(asLeadRow(row).leadType).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="phone" label="手机（脱敏）" width="118">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asLeadRow(row).phone || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="email" label="邮箱（脱敏）" min-width="136" show-overflow-tooltip>
        <template #default="{ row }">{{ asLeadRow(row).email || '-' }}</template>
      </el-table-column>
      <el-table-column prop="status" label="状态" width="84" align="center">
        <template #default="{ row }">
          <el-tag :type="resolveLeadStatusMeta(asLeadRow(row).status).tagType" size="small">
            {{ resolveLeadStatusMeta(asLeadRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="assigneeName" label="跟进人" width="76" show-overflow-tooltip>
        <template #default="{ row }">{{ asLeadRow(row).assigneeName || '未分配' }}</template>
      </el-table-column>
      <el-table-column prop="sourcePage" label="来源页" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">{{ asLeadRow(row).sourcePage || '-' }}</template>
      </el-table-column>
      <el-table-column prop="lastFollowTime" label="最近跟进" width="168">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asLeadRow(row).lastFollowTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="createTime" label="提交时间" width="172">
        <template #default="{ row }">
          <span class="whitespace-nowrap tabular-nums">{{ asLeadRow(row).createTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="128" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            v-if="canViewDetail"
            :data-testid="`portal-lead-detail-${asLeadRow(row).id}`"
            native-type="button"
            type="primary"
            link
            size="small"
            :icon="View"
            @click="openDetail(asLeadRow(row))"
          >
            详情/跟进
          </el-button>
          <el-button
            v-if="canDelete"
            native-type="button"
            type="danger"
            link
            size="small"
            :icon="Delete"
            @click="handleDeleteIds([asLeadRow(row).id], `线索【${asLeadRow(row).contactName}】`)"
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <PortalLeadDetailDrawer
      v-model="detailDrawerVisible"
      :lead-id="activeLeadId"
      :recipients="recipients"
      :can-follow="canFollow"
      @updated="pagination.refresh"
    />
  </section>
</template>

<style scoped></style>
