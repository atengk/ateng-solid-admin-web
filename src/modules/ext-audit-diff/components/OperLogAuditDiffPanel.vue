<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElButton, ElIcon, ElSkeleton, ElTag } from 'element-plus';
import { ArrowDown, ArrowRight, Warning } from '@element-plus/icons-vue';
import { AtengFieldDiffTable } from '@atengk/element-plus';
import { isAbortError } from '@atengk/core';
import type { SolidSlotContext } from '@/extensions/types';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  getAuditDiffByTrace,
  type AuditDiffDetailVO,
  type AuditDiffTraceListVO,
} from '../api/auditDiff';
import {
  AUDIT_DIFF_PERMS,
  formatAuditDiffChangedCount,
  mapAuditDiffItemsToFieldDiff,
} from '../auditDiffHelper';

/**
 * 第 6 核心壳位 `'oper-log-detail'` 扩展面板：
 * 仅在扩展启用、持权且 `traceId` 非空时静默按需拉取关联字段变更明细；
 * 默认首条展开、其余折叠，表格采用紧凑 inline 视图，超限时提供跳转 `/ext/audit-diff?traceId=...` 入口。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'OperLogAuditDiffPanel' });

const MAX_TRACE_PREVIEW_LIMIT = 20;

const props = defineProps<{
  /** 核心壳位注入的只读能力上下文（单独单元测试挂载时允许省略）。 */
  context?: SolidSlotContext;
  /** 当前操作日志的链路追踪标识。 */
  traceId?: string | null;
  /** 当前操作日志主键 ID。 */
  operLogId?: string;
  /** 操作模块名称。 */
  module?: string | null;
}>();

const router = useRouter();

const loading = ref<boolean>(false);
const loadError = ref<string>('');
const traceData = ref<AuditDiffTraceListVO | null>(null);
const expandedIds = ref<string[]>([]);

let activeController: AbortController | null = null;
let requestSeq = 0;

const isDualGateAllowed = computed<boolean>(
  () =>
    !props.context ||
    (props.context.hasExtension('audit-diff') &&
      props.context.hasPermission(AUDIT_DIFF_PERMS.LIST)),
);

const normalizedTraceId = computed<string>(() => props.traceId?.trim() ?? '');

const records = computed<AuditDiffDetailVO[]>(() => traceData.value?.records ?? []);

const hasMoreRecords = computed<boolean>(() => {
  const data = traceData.value;
  if (!data) {
    return false;
  }
  return Boolean(data.truncated || data.totalCount > data.records.length);
});

function abortPendingRequest(): void {
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
}

function resetState(): void {
  traceData.value = null;
  expandedIds.value = [];
  loadError.value = '';
  loading.value = false;
}

function isRecordExpanded(recordId: string): boolean {
  return expandedIds.value.includes(recordId);
}

function toggleRecord(recordId: string): void {
  if (isRecordExpanded(recordId)) {
    expandedIds.value = expandedIds.value.filter(id => id !== recordId);
  } else {
    expandedIds.value = [...expandedIds.value, recordId];
  }
}

async function fetchTraceDiffs(): Promise<void> {
  abortPendingRequest();
  const currentSeq = ++requestSeq;
  const traceId = normalizedTraceId.value;

  if (!isDualGateAllowed.value || !traceId) {
    resetState();
    return;
  }

  const controller = new AbortController();
  activeController = controller;
  loading.value = true;
  loadError.value = '';

  try {
    const result = await getAuditDiffByTrace(traceId, MAX_TRACE_PREVIEW_LIMIT, controller.signal);
    if (currentSeq !== requestSeq) {
      return;
    }
    traceData.value = result;
    const firstId = result.records[0]?.id;
    expandedIds.value = firstId ? [firstId] : [];
  } catch (error) {
    if (isAbortError(error) || currentSeq !== requestSeq) {
      return;
    }
    traceData.value = null;
    expandedIds.value = [];
    loadError.value = resolveContextualErrorMessage(error, '加载数据变更明细失败，请稍后重试');
  } finally {
    if (currentSeq === requestSeq) {
      activeController = null;
      loading.value = false;
    }
  }
}

async function navigateToAuditDiff(): Promise<void> {
  const traceId = normalizedTraceId.value;
  if (!traceId) {
    return;
  }
  await router.push({
    path: '/ext/audit-diff',
    query: { traceId },
  });
}

watch(
  [normalizedTraceId, isDualGateAllowed],
  () => {
    void fetchTraceDiffs();
  },
  { immediate: true },
);

onUnmounted(() => {
  requestSeq += 1;
  abortPendingRequest();
});
</script>

<template>
  <section
    v-if="isDualGateAllowed"
    data-testid="audit-diff-oper-log-panel"
    aria-label="数据变更明细"
    class="flex flex-col gap-2.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="text-xs font-medium text-ink">数据变更明细</span>
        <span
          v-if="!loading && records.length > 0"
          class="tabular-nums text-xs text-ink-secondary"
        >
          共 {{ traceData?.totalCount ?? records.length }} 条记录
        </span>
      </div>
      <el-button
        v-if="hasMoreRecords"
        data-testid="audit-diff-oper-log-more-link"
        type="primary"
        link
        size="small"
        @click="navigateToAuditDiff"
      >
        前往数据变更审计查看全部（共 {{ traceData?.totalCount ?? records.length }} 条）
      </el-button>
    </div>

    <el-skeleton v-if="loading" :rows="3" animated />

    <div
      v-else-if="loadError"
      role="alert"
      class="flex items-center justify-between gap-2 rounded bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
    >
      <span class="inline-flex items-center gap-1.5">
        <el-icon :size="14"><Warning /></el-icon>
        <span>{{ loadError }}</span>
      </span>
      <el-button type="primary" link size="small" @click="fetchTraceDiffs">重试</el-button>
    </div>

    <div
      v-else-if="records.length === 0"
      data-testid="audit-diff-oper-log-empty"
      class="rounded bg-surface px-3 py-2 text-xs text-ink-muted"
    >
      本次操作未产生受审计字段变更
    </div>

    <div v-else class="flex flex-col gap-2">
      <div
        v-for="(record, index) in records"
        :key="record.id"
        :data-testid="`audit-diff-oper-log-item-${index}`"
        class="overflow-hidden rounded-[var(--solid-radius-sm)] border border-border bg-surface"
      >
        <button
          type="button"
          :aria-expanded="isRecordExpanded(record.id)"
          class="flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          @click="toggleRecord(record.id)"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <el-icon :size="13" class="shrink-0 text-ink-secondary">
              <ArrowDown v-if="isRecordExpanded(record.id)" />
              <ArrowRight v-else />
            </el-icon>
            <el-tag size="small" type="primary" effect="plain" class="shrink-0">
              {{ record.bizName || record.bizType }}
            </el-tag>
            <span class="shrink-0 font-medium text-xs text-ink">
              {{ record.bizLabel || record.bizId || '--' }}
            </span>
            <span class="min-w-0 truncate text-xs text-ink-secondary">
              {{ record.changeSummary || '--' }}
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <el-tag v-if="record.truncated" size="small" type="warning" effect="light">
              已截断
            </el-tag>
            <span class="tabular-nums text-xs text-ink-muted">
              {{
                formatAuditDiffChangedCount(
                  record.changedCount,
                  record.totalChangedCount,
                  record.truncated,
                )
              }}
              项变更
            </span>
          </div>
        </button>

        <div v-if="isRecordExpanded(record.id)" class="border-t border-border p-2.5">
          <AtengFieldDiffTable
            data-testid="field-diff-table"
            :items="mapAuditDiffItemsToFieldDiff(record.items)"
            layout="inline"
            :show-layout-toggle="true"
            :only-changed="true"
            expand-mode="dialog"
            size="small"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped></style>
