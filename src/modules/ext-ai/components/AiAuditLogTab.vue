<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElInput,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import {
  AtengDrawer,
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import {
  AI_AUDIT_SOURCE_OPTIONS,
  AI_AUDIT_STATUS_META,
  formatEstimatedCost,
  formatTokenCount,
  resolveAuditSourceLabel,
} from '../aiHelper';
import {
  getAiAuditLogPage,
  getAiAuditSummary,
  type AiAuditLogPageQuery,
  type AiAuditLogVO,
  type AiAuditSummaryVO,
} from '../api/ai';

/**
 * 永久脱敏只读 AI 调用审计页签（Tab B）：
 * 顶部汇总调用次数、总 Token 与估算费用，下方展示不可篡改脱敏摘要与追踪流水（无编辑或删除操作）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiAuditLogTab' });

const props = defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-ai-audit-logs';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'traceId', 'errorMessage'] as const;
const QUERY_COLS = { xs: 1, sm: 2, md: 4, lg: 4, xl: 4 } as const;

const summary = ref<AiAuditSummaryVO | null>(null);
const detailVisible = ref<boolean>(false);
const activeLog = ref<AiAuditLogVO | null>(null);

const pagination = usePagination<AiAuditLogVO, AiAuditLogPageQuery>(
  params => getAiAuditLogPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      username: undefined,
      invokeSource: undefined,
      status: undefined,
    },
  },
);

function asRow(row: unknown): AiAuditLogVO {
  return row as AiAuditLogVO;
}

async function loadSummary(): Promise<void> {
  try {
    summary.value = await getAiAuditSummary({
      invokeSource: pagination.query.invokeSource,
    });
  } catch {
    summary.value = null;
  }
}

function handleSearch(): void {
  void pagination.search();
  void loadSummary();
}

function handleReset(): void {
  void pagination.reset();
  void loadSummary();
}

function openDetail(row: AiAuditLogVO): void {
  activeLog.value = row;
  detailVisible.value = true;
}

onMounted(() => {
  void loadSummary();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3">
    <div
      data-testid="ai-audit-summary-cards"
      class="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3"
    >
      <div class="rounded-[var(--solid-radius-md)] border border-border bg-canvas/60 px-4 py-3">
        <div class="text-xs text-ink-secondary">累计调用次数</div>
        <div class="mt-1 text-xl font-semibold text-ink tabular-nums">
          {{ formatTokenCount(summary?.totalRequests ?? 0) }}
        </div>
        <div class="mt-1 text-xs text-ink-muted tabular-nums">
          成功 {{ summary?.successRequests ?? 0 }} · 中止 {{ summary?.cancelledRequests ?? 0 }} ·
          异常 {{ summary?.errorRequests ?? 0 }}
        </div>
      </div>
      <div class="rounded-[var(--solid-radius-md)] border border-border bg-canvas/60 px-4 py-3">
        <div class="text-xs text-ink-secondary">累计 Token 消耗</div>
        <div class="mt-1 text-xl font-semibold text-ink tabular-nums">
          {{ formatTokenCount(summary?.totalTokens ?? 0) }}
        </div>
        <div class="mt-1 text-xs text-ink-muted tabular-nums">
          输入 {{ formatTokenCount(summary?.totalPromptTokens ?? 0) }} · 输出
          {{ formatTokenCount(summary?.totalCompletionTokens ?? 0) }}
        </div>
      </div>
      <div class="rounded-[var(--solid-radius-md)] border border-border bg-canvas/60 px-4 py-3">
        <div class="text-xs text-ink-secondary">参考估算总费用</div>
        <div class="mt-1 text-xl font-semibold text-brand tabular-nums">
          {{ formatEstimatedCost(summary?.totalEstimatedCost ?? 0) }}
        </div>
        <div class="mt-1 text-xs text-ink-muted">基于各模型百万 Token 单价测算</div>
      </div>
    </div>

    <div class="min-h-0 flex-1">
      <AtengTable
        data-testid="ai-audit-table"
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
            @search="handleSearch"
            @reset="handleReset"
          >
            <el-input v-model="pagination.query.username" placeholder="操作用户名" clearable />
            <el-select v-model="pagination.query.invokeSource" placeholder="调用来源" clearable>
              <el-option
                v-for="opt in AI_AUDIT_SOURCE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
            <el-select v-model="pagination.query.status" placeholder="执行状态" clearable>
              <el-option label="成功" value="SUCCESS" />
              <el-option label="已中止" value="CANCELLED" />
              <el-option label="连接断开" value="CLIENT_ABORTED" />
              <el-option label="异常" value="ERROR" />
            </el-select>
          </AtengQueryForm>
        </template>

        <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
        <el-table-column prop="createTime" label="调用时间" width="164" />
        <el-table-column prop="username" label="用户" min-width="116" show-overflow-tooltip />
        <el-table-column label="来源" min-width="132" show-overflow-tooltip>
          <template #default="{ row }">
            {{ resolveAuditSourceLabel(asRow(row).invokeSource) }}
          </template>
        </el-table-column>
        <el-table-column prop="modelCode" label="模型编码" min-width="148" show-overflow-tooltip />
        <el-table-column prop="promptSummary" label="脱敏提问摘要" min-width="212" show-overflow-tooltip />
        <el-table-column label="Tokens" width="90" align="right">
          <template #default="{ row }">
            <span class="tabular-nums">{{ formatTokenCount(asRow(row).totalTokens) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="费用" width="98" align="right">
          <template #default="{ row }">
            <span class="tabular-nums">{{ formatEstimatedCost(asRow(row).estimatedCost) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100" align="center" :show-overflow-tooltip="false">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="AI_AUDIT_STATUS_META[asRow(row).status]?.tagType ?? 'info'"
            >
              {{ AI_AUDIT_STATUS_META[asRow(row).status]?.label ?? asRow(row).status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="traceId" label="TraceId" min-width="180" show-overflow-tooltip />
        <el-table-column prop="errorMessage" label="错误信息" min-width="180" show-overflow-tooltip />
        <el-table-column label="详情" width="84" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openDetail(asRow(row))">
              查看
            </el-button>
          </template>
        </el-table-column>
      </AtengTable>
    </div>

    <AtengDrawer v-model="detailVisible" title="审计流水详情（永久只读脱敏）" size="540px" :show-footer="false">
      <el-descriptions v-if="activeLog" :column="1" border size="small">
        <el-descriptions-item label="追踪 ID">
          <span class="font-mono text-xs tabular-nums">{{ activeLog.traceId || '-' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="调用来源">
          {{ resolveAuditSourceLabel(activeLog.invokeSource) }}
        </el-descriptions-item>
        <el-descriptions-item label="首字耗时 / 总耗时">
          <span class="tabular-nums">
            {{ activeLog.firstTokenMs ?? '-' }} ms / {{ activeLog.durationMs }} ms
          </span>
        </el-descriptions-item>
        <el-descriptions-item label="提问脱敏摘要">
          {{ activeLog.promptSummary || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="回复脱敏摘要">
          {{ activeLog.responseSummary || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="错误说明">
          {{ activeLog.errorMessage || '-' }}
        </el-descriptions-item>
      </el-descriptions>
    </AtengDrawer>
  </div>
</template>

<style scoped></style>
