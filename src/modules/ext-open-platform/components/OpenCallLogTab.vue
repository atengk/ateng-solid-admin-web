<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { CopyDocument, View } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDrawer,
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import {
  DEFAULT_RANGE_PICKER_TIME,
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  resetQueryDateRange,
} from '@/utils/dateRange';
import {
  getOpenCallLogDetail,
  getOpenCallLogPage,
  type OpenAppVO,
  type OpenCallLogPageQuery,
  type OpenCallLogVO,
} from '../api/openPlatform';
import {
  HTTP_METHOD_OPTIONS,
  copyPlainText,
  formatDurationMs,
  resolveBizCodeTagType,
  resolveHttpStatusTagType,
} from '../openPlatformHelper';

/**
 * 入站开放 API 调用审计日志只读页签（Tab 3）：
 * 仅展示调用元数据与耗时/错误摘要，严禁展示请求正文明文或 HMAC 签名串。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenCallLogTab' });

const props = defineProps<{
  /** 开放应用筛选项列表。 */
  appOptions: readonly OpenAppVO[];
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-open-platform-call-logs';
const DEFAULT_HIDDEN_COLUMNS = ['id'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const pagination = usePagination<OpenCallLogVO, OpenCallLogPageQuery>(
  params => getOpenCallLogPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      appId: undefined,
      appKey: undefined,
      httpMethod: undefined,
      httpStatus: undefined,
      bizCode: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createDateTimeRangeBinding(pagination.query);
const timeShortcuts = buildDateTimeShortcuts();

const httpStatusInput = computed<string>({
  get: () => (pagination.query.httpStatus != null ? String(pagination.query.httpStatus) : ''),
  set: raw => {
    const trimmed = raw.trim();
    if (!trimmed) {
      pagination.query.httpStatus = undefined;
      return;
    }
    const parsed = Number(trimmed);
    pagination.query.httpStatus = Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  },
});

const bizCodeInput = computed<string>({
  get: () => (pagination.query.bizCode != null ? String(pagination.query.bizCode) : ''),
  set: raw => {
    const trimmed = raw.trim();
    if (!trimmed) {
      pagination.query.bizCode = undefined;
      return;
    }
    const parsed = Number(trimmed);
    pagination.query.bizCode = Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  },
});

const detailDrawerVisible = ref<boolean>(false);
const detail = ref<OpenCallLogVO | null>(null);
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

function asCallLogRow(row: unknown): OpenCallLogVO {
  return row as OpenCallLogVO;
}

function handleQueryReset(): void {
  resetQueryDateRange(pagination.query);
}

async function openDetailDrawer(row: OpenCallLogVO): Promise<void> {
  detail.value = null;
  resetDialogState();
  detailDrawerVisible.value = true;
  await runDetailLoad({
    loader: () => getOpenCallLogDetail(row.id),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载开放 API 调用日志详情失败，请稍后重试',
  });
}

function handleDetailClosed(): void {
  detail.value = null;
  resetDialogState();
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      :pagination="pagination"
      data-testid="open-call-log-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无开放 API 调用日志记录"
      search-empty-description="未检索到匹配的开放 API 调用日志"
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
          <el-form-item label="AppKey" prop="appKey">
            <el-input
              v-model="pagination.query.appKey"
              data-testid="open-call-log-query-key"
              clearable
              class="font-mono-data"
              placeholder="请输入 AppKey 关键字"
            />
          </el-form-item>

          <el-form-item label="HTTP 方法" prop="httpMethod">
            <el-select
              v-model="pagination.query.httpMethod"
              data-testid="open-call-log-query-method"
              clearable
              placeholder="全部方法"
            >
              <el-option v-for="method in HTTP_METHOD_OPTIONS" :key="method" :label="method" :value="method" />
            </el-select>
          </el-form-item>

          <el-form-item label="HTTP 状态码" prop="httpStatus">
            <el-input
              v-model="httpStatusInput"
              data-testid="open-call-log-query-http-status"
              clearable
              placeholder="例如 200 / 401"
            />
          </el-form-item>

          <el-form-item label="业务结果码" prop="bizCode">
            <el-input
              v-model="bizCodeInput"
              data-testid="open-call-log-query-biz-code"
              clearable
              placeholder="例如 200 / 116009"
            />
          </el-form-item>

          <el-form-item label="所属应用" prop="appId">
            <el-select
              v-model="pagination.query.appId"
              data-testid="open-call-log-query-app"
              clearable
              filterable
              placeholder="全部开放应用"
            >
              <el-option
                v-for="app in props.appOptions"
                :key="app.id"
                :label="app.appName"
                :value="app.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="调用时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              data-testid="open-call-log-query-time"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="DEFAULT_RANGE_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="日志 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asCallLogRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="调用时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asCallLogRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="appKey" label="AppKey" width="216" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asCallLogRow(row).appKey }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="requestPath"
        label="请求方法与路径"
        min-width="184"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <el-tag size="small" type="info" effect="plain" class="font-mono-data shrink-0">
              {{ asCallLogRow(row).httpMethod }}
            </el-tag>
            <span class="truncate font-mono-data text-xs text-ink">
              {{ asCallLogRow(row).requestPath }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="clientIp" label="客户端 IP" width="116" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asCallLogRow(row).clientIp || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="httpStatus" label="HTTP" width="78" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveHttpStatusTagType(asCallLogRow(row).httpStatus)"
            effect="light"
            class="tabular-nums"
          >
            {{ asCallLogRow(row).httpStatus }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="bizCode" label="业务码" width="88" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveBizCodeTagType(asCallLogRow(row).bizCode)"
            effect="plain"
            class="tabular-nums"
          >
            {{ asCallLogRow(row).bizCode }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="durationMs" label="耗时" width="80" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ formatDurationMs(asCallLogRow(row).durationMs) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="traceId" label="TraceId" min-width="154" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div v-if="asCallLogRow(row).traceId" class="flex items-center gap-1">
            <span class="truncate font-mono-data text-xs text-ink-secondary">
              {{ asCallLogRow(row).traceId }}
            </span>
            <el-button
              type="primary"
              link
              size="small"
              aria-label="复制 TraceId"
              :icon="CopyDocument"
              @click="copyPlainText(asCallLogRow(row).traceId || '', '已复制 TraceId')"
            />
          </div>
          <span v-else class="text-xs text-ink-secondary">--</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="80" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            :data-testid="`open-call-log-detail-btn-${asCallLogRow(row).id}`"
            type="primary"
            link
            size="small"
            :icon="View"
            @click="openDetailDrawer(asCallLogRow(row))"
          >
            详情
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <AtengDrawer
      v-model="detailDrawerVisible"
      title="入站 API 调用审计详情"
      size="620px"
      :show-confirm="false"
      cancel-text="关闭"
      @closed="handleDetailClosed"
    >
      <div data-testid="open-call-log-detail-drawer" class="flex flex-col gap-3">
        <FormErrorBanner :message="submitError" test-id="open-call-log-detail-error" />

        <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

        <el-descriptions v-else-if="detail" :column="2" border size="small">
          <el-descriptions-item label="日志 ID">
            <span class="font-mono-data text-xs">{{ detail.id }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="应用 ID">
            <span class="font-mono-data text-xs">{{ detail.appId }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="AppKey">
            <span class="font-mono-data text-xs text-ink">{{ detail.appKey }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="客户端 IP">
            <span class="font-mono-data text-xs">{{ detail.clientIp || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item :span="2" label="请求方法与路径">
            <span class="font-mono-data text-xs text-ink">
              {{ detail.httpMethod }} {{ detail.requestPath }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="HTTP 状态码">
            <el-tag
              size="small"
              :type="resolveHttpStatusTagType(detail.httpStatus)"
              effect="light"
              class="tabular-nums"
            >
              {{ detail.httpStatus }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="业务结果码">
            <el-tag
              size="small"
              :type="resolveBizCodeTagType(detail.bizCode)"
              effect="plain"
              class="tabular-nums"
            >
              {{ detail.bizCode }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="服务端耗时">
            <span class="tabular-nums">{{ formatDurationMs(detail.durationMs) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="调用时间">
            <span class="tabular-nums">{{ detail.createTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item :span="2" label="TraceId">
            <span class="font-mono-data text-xs text-ink-secondary">{{ detail.traceId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item :span="2" label="失败原因摘要">
            <span :class="detail.errorMsg ? 'text-[var(--solid-danger)]' : 'text-ink-secondary'">
              {{ detail.errorMsg || '无异常' }}
            </span>
          </el-descriptions-item>
        </el-descriptions>
      </div>
    </AtengDrawer>
  </div>
</template>

<style scoped></style>
