<script setup lang="ts">
import { ref, watch } from 'vue';
import { ElButton, ElFormItem, ElInput, ElOption, ElSelect, ElTableColumn, ElTag } from 'element-plus';
import { AtengQueryForm, AtengTable } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useTenantStore } from '@/stores/tenant';
import { getManageInstancePage } from '../../api/workflow';
import type { WorkflowInstancePageQuery, WorkflowInstanceVO } from '../../api/types';
import WorkflowInstanceDrawer from '../../components/WorkflowInstanceDrawer.vue';
import { resetWorkflowRecipientsCache } from '../../composables/useWorkflowRecipients';
import { resolveInstanceStatusMeta } from '../../workflowHelper';

/**
 * 全租户审批实例监控台（菜单 59400）：
 * 支持跨用户排查、查看全量表单、高亮失联待办并执行强制改派与强制终止。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtWorkflowInstance' });

const tenantStore = useTenantStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const pagination = usePagination<WorkflowInstanceVO, WorkflowInstancePageQuery>(
  params => getManageInstancePage(params),
  {
    defaultSize: 10,
    defaultParams: {
      processKey: undefined,
      titleKeyword: undefined,
      status: undefined,
    },
  },
);

const drawerVisible = ref(false);
const selectedInstanceId = ref<string | null>(null);

function asInstanceRow(row: unknown): WorkflowInstanceVO {
  return row as WorkflowInstanceVO;
}

function openMonitorDrawer(row: WorkflowInstanceVO): void {
  selectedInstanceId.value = row.id;
  drawerVisible.value = true;
}

watch(
  () => tenantStore.activeTenantId,
  () => {
    resetWorkflowRecipientsCache();
    drawerVisible.value = false;
    void pagination.refresh();
  },
);
</script>

<template>
  <div :class="pageContainerClass">
    <AtengTable
      :pagination="pagination"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      storage-key="ext:table:ext-workflow-instance"
      row-key="id"
      border
      class="min-h-0 flex-1"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :default-collapsed="false"
          :show-collapse="false"
          :cols="QUERY_COLS_THREE_ITEMS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="标题">
            <el-input v-model="pagination.query.titleKeyword" clearable placeholder="申请标题关键字" />
          </el-form-item>
          <el-form-item label="流程编码">
            <el-input v-model="pagination.query.processKey" clearable placeholder="如 expense_claim" />
          </el-form-item>
          <el-form-item label="实例状态">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option label="审批中" value="RUNNING" />
              <el-option label="已退回" value="RETURNED" />
              <el-option label="已通过" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
              <el-option label="已撤回" value="WITHDRAWN" />
              <el-option label="已终止" value="TERMINATED" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="title" label="申请标题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="processKey" label="流程编码" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono text-xs">{{ asInstanceRow(row).processKey }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="versionNo" label="版本" width="68" align="center">
        <template #default="{ row }">
          <span class="font-mono text-xs tabular-nums">v{{ asInstanceRow(row).versionNo }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="starterName" label="发起人" width="124" show-overflow-tooltip />
      <el-table-column prop="status" label="状态" width="124" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag :type="resolveInstanceStatusMeta(asInstanceRow(row).status).tagType" size="small">
            {{
              asInstanceRow(row).statusLabel ||
              resolveInstanceStatusMeta(asInstanceRow(row).status).label
            }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="startTime" label="发起时间" width="164">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asInstanceRow(row).startTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="endTime" label="结束时间" width="164">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asInstanceRow(row).endTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            type="primary"
            link
            size="small"
            @click="openMonitorDrawer(asInstanceRow(row))"
          >
            监控干预
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <WorkflowInstanceDrawer
      v-model="drawerVisible"
      mode="monitor"
      :instance-id="selectedInstanceId"
      @changed="() => pagination.refresh()"
    />
  </div>
</template>
