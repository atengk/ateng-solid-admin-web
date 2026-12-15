<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { View } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDictSelect,
  AtengDictTag,
  AtengQueryForm,
  AtengTable,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { withDictPreload } from '@/utils/dict';
import AuditTraceCell from '@/views/system/log/components/AuditTraceCell.vue';
import {
  buildAuditTimeShortcuts,
  createTimeRangeBinding,
  DEFAULT_AUDIT_PICKER_TIME,
  extractRouteTraceId,
  resetAuditDateRange,
} from '@/views/system/log/logHelper';
import {
  getAuditDiffBizTypes,
  getAuditDiffPage,
  type AuditDiffBizTypeVO,
  type AuditDiffPageQuery,
  type AuditDiffSummaryVO,
} from '../api/auditDiff';
import {
  formatAuditDiffChangedCount,
  formatAuditDiffRunAsLabel,
} from '../auditDiffHelper';
import AuditDiffDetailDrawer from '../components/AuditDiffDetailDrawer.vue';

/**
 * 字段级数据变更审计严格只读视图（ext/audit-diff/index · 菜单 60000）：
 * 支持按业务类型、关键字、业务主键、操作类型、TraceId、操作人与时间区间检索，
 * 自动消费并响应 `?traceId=` 查询参数联动，点击详情开启 880px 结构化字段 Diff 对照抽屉。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtAuditDiff' });

const STORAGE_KEY = 'solid:table:ext-audit-diff';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'bizId', 'traceId'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const route = useRoute();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const pagination = usePagination<AuditDiffSummaryVO, AuditDiffPageQuery>(
  params => withDictPreload(['operateType'], () => getAuditDiffPage(params)),
  {
    manual: true,
    defaultSize: 10,
    defaultParams: {
      bizType: undefined,
      bizId: undefined,
      operateType: undefined,
      traceId: undefined,
      operatorUserName: undefined,
      keyword: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

watch(
  () => extractRouteTraceId(route.query.traceId),
  (nextTraceId, prevTraceId) => {
    if (prevTraceId !== undefined && nextTraceId === prevTraceId) {
      return;
    }
    pagination.query.traceId = nextTraceId;
    void pagination.search({ traceId: nextTraceId });
  },
  { immediate: true },
);

const timeRange = createTimeRangeBinding(pagination.query);
const timeShortcuts = buildAuditTimeShortcuts();

const bizTypeOptions = ref<AuditDiffBizTypeVO[]>([]);
const detailDrawerVisible = ref<boolean>(false);
const activeDiffId = ref<string | undefined>(undefined);

let bizTypeController: AbortController | null = null;

function asAuditDiffRow(row: unknown): AuditDiffSummaryVO {
  return row as AuditDiffSummaryVO;
}

function openDetailDrawer(row: AuditDiffSummaryVO): void {
  activeDiffId.value = row.id;
  detailDrawerVisible.value = true;
}

function handleQueryReset(): void {
  resetAuditDateRange(pagination.query);
}

async function loadBizTypes(): Promise<void> {
  bizTypeController?.abort();
  const controller = new AbortController();
  bizTypeController = controller;
  try {
    bizTypeOptions.value = await getAuditDiffBizTypes(controller.signal);
  } catch {
    bizTypeOptions.value = [];
  } finally {
    if (bizTypeController === controller) {
      bizTypeController = null;
    }
  }
}

onMounted(() => {
  void loadBizTypes();
});

onUnmounted(() => {
  bizTypeController?.abort();
  bizTypeController = null;
});
</script>

<template>
  <section data-testid="ext-audit-diff-page" :class="pageContainerClass">
    <AtengTable
      data-testid="audit-diff-table"
      :pagination="pagination"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无数据变更审计记录"
      search-empty-description="未检索到匹配的数据变更审计记录"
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
          <el-form-item label="业务类型" prop="bizType">
            <el-select
              v-model="pagination.query.bizType"
              data-testid="audit-diff-query-biz-type"
              clearable
              filterable
              placeholder="全部业务类型"
            >
              <el-option
                v-for="item in bizTypeOptions"
                :key="item.bizType"
                :label="item.bizName"
                :value="item.bizType"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键字" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              data-testid="audit-diff-query-keyword"
              clearable
              placeholder="对象名称或变更摘要"
            />
          </el-form-item>

          <el-form-item label="TraceId" prop="traceId">
            <el-input
              v-model="pagination.query.traceId"
              data-testid="audit-diff-query-trace"
              clearable
              class="font-mono-data"
              placeholder="精确匹配 TraceId"
            />
          </el-form-item>

          <el-form-item label="操作类型" prop="operateType">
            <AtengDictSelect
              v-model="pagination.query.operateType"
              data-testid="audit-diff-query-type"
              dict-code="operateType"
              value-type="number"
              placeholder="全部操作类型"
            />
          </el-form-item>

          <el-form-item label="业务主键" prop="bizId">
            <el-input
              v-model="pagination.query.bizId"
              data-testid="audit-diff-query-biz-id"
              clearable
              class="font-mono-data"
              placeholder="精确匹配业务主键"
            />
          </el-form-item>

          <el-form-item label="操作人员" prop="operatorUserName">
            <el-input
              v-model="pagination.query.operatorUserName"
              data-testid="audit-diff-query-operator"
              clearable
              placeholder="操作人账号或昵称"
            />
          </el-form-item>

          <el-form-item label="发生时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              data-testid="audit-diff-query-time"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="DEFAULT_AUDIT_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="审计ID" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asAuditDiffRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="bizId" label="业务主键" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">
            {{ asAuditDiffRow(row).bizId || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="traceId" label="TraceId" width="210">
        <template #default="{ row }">
          <AuditTraceCell
            :trace-id="asAuditDiffRow(row).traceId"
            :test-id="`audit-diff-table-copy-${asAuditDiffRow(row).id}`"
          />
        </template>
      </el-table-column>

      <el-table-column prop="bizName" label="业务类型" width="124" show-overflow-tooltip>
        <template #default="{ row }">
          <el-tag size="small" type="primary" effect="plain">
            {{ asAuditDiffRow(row).bizName || asAuditDiffRow(row).bizType }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="bizLabel" label="业务对象" min-width="156" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">
            {{ asAuditDiffRow(row).bizLabel || asAuditDiffRow(row).bizId || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="operateType" label="操作类型" width="90" align="center">
        <template #default="{ row }">
          <AtengDictTag dict-code="operateType" :value="asAuditDiffRow(row).operateType" />
        </template>
      </el-table-column>

      <el-table-column prop="changeSummary" label="变更摘要" min-width="240" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="inline-flex max-w-full items-center gap-1.5">
            <span class="min-w-0 truncate text-ink-regular">
              {{ asAuditDiffRow(row).changeSummary || '--' }}
            </span>
            <el-tag
              v-if="asAuditDiffRow(row).truncated"
              size="small"
              type="warning"
              effect="light"
              class="shrink-0"
            >
              已截断
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="changedCount" label="变更项数" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums font-mono-data text-ink-secondary">
            {{
              formatAuditDiffChangedCount(
                asAuditDiffRow(row).changedCount,
                asAuditDiffRow(row).totalChangedCount,
                asAuditDiffRow(row).truncated,
              )
            }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="operatorUserName"
        label="操作人员"
        min-width="136"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <div class="inline-flex max-w-full items-center gap-1.5">
            <span class="min-w-0 truncate">{{ asAuditDiffRow(row).operatorUserName || '--' }}</span>
            <el-tag
              v-if="asAuditDiffRow(row).runAs"
              size="small"
              type="warning"
              effect="light"
              class="shrink-0"
            >
              {{ formatAuditDiffRunAsLabel(asAuditDiffRow(row).originalUserId) }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="occurredAt" label="发生时间" width="165">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asAuditDiffRow(row).occurredAt || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="84" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            :data-testid="`audit-diff-detail-btn-${asAuditDiffRow(row).id}`"
            type="primary"
            link
            size="small"
            :icon="View"
            @click="openDetailDrawer(asAuditDiffRow(row))"
          >
            详情
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <AuditDiffDetailDrawer v-model="detailDrawerVisible" :diff-id="activeDiffId" />
  </section>
</template>

<style scoped></style>
