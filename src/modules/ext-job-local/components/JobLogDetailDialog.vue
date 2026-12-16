<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElMessage,
  ElSkeleton,
  ElTag,
} from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { getJobLogDetail, type JobLogDetailVO } from '../api/jobLocal';
import {
  formatDurationMs,
  resolveJobLogStatusMeta,
  resolveTriggerTypeLabel,
} from '../jobLocalHelper';

/**
 * 定时任务执行日志详情二级弹窗（760px）：
 * 按需加载 errorStack 与 logs 实时执行日志行，严格使用纯文本展示并支持一键复制。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'JobLogDetailDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标执行日志主键。 */
  logId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const detail = ref<JobLogDetailVO | null>(null);
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

const statusMeta = computed(() => resolveJobLogStatusMeta(detail.value?.status));

const hasCopyableOutput = computed<boolean>(() => {
  if (!detail.value) {
    return false;
  }
  return Boolean(detail.value.logs.length > 0 || detail.value.errorStack?.trim());
});

function buildCopyableText(record: JobLogDetailVO): string {
  const sections: string[] = [
    `[任务] ${record.jobName}  [终态] ${record.status}  [TraceId] ${record.traceId}  [节点] ${record.nodeId || '--'}  [执行租户] ${record.executionTenantId || '--'}`,
  ];
  if (record.logs.length > 0) {
    sections.push(`--- 执行日志 ---\n${record.logs.join('\n')}`);
  }
  if (record.errorStack?.trim()) {
    sections.push(`--- 异常堆栈 ---\n${record.errorStack}`);
  }
  return sections.join('\n\n');
}

async function handleCopyLogsAndStack(): Promise<void> {
  if (!detail.value) {
    return;
  }
  const text = buildCopyableText(detail.value);
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success('已复制执行日志与异常堆栈');
  } catch {
    ElMessage.warning('当前浏览器环境不支持一键复制，请手动选择复制');
  }
}

async function loadLogDetail(): Promise<void> {
  detail.value = null;
  resetDialogState();
  if (!props.logId) {
    return;
  }
  await runDetailLoad({
    loader: () => getJobLogDetail(props.logId as string),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载执行日志详情失败，请稍后重试',
  });
}

function handleClosed(): void {
  detail.value = null;
  resetDialogState();
}

watch(
  () => [props.modelValue, props.logId] as const,
  ([opened]) => {
    if (opened) {
      void loadLogDetail();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="任务执行日志详情"
    width="760px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="handleClosed"
  >
    <div data-testid="job-local-log-detail-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="job-local-log-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

      <template v-else-if="detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="任务名称">
            <span class="font-medium text-ink">{{ detail.jobName }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="执行终态">
            <el-tag size="small" :type="statusMeta.tagType" :effect="statusMeta.effect">
              {{ statusMeta.label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="触发来源">
            {{ resolveTriggerTypeLabel(detail.triggerType) }}
          </el-descriptions-item>
          <el-descriptions-item label="链路 TraceId">
            <span class="font-mono text-xs text-ink-secondary">{{ detail.traceId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="执行节点">
            <span class="font-mono text-xs text-ink-secondary">{{ detail.nodeId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="执行租户">
            <span class="font-mono text-xs text-ink-secondary">
              {{ detail.executionTenantId || '--' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="触发时刻">
            <span class="tabular-nums">{{ detail.fireTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="完成时刻 / 耗时">
            <span class="tabular-nums">
              {{ detail.finishTime || '--' }} ({{ formatDurationMs(detail.durationMs) }})
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="重试次数">
            <span class="tabular-nums">{{ detail.retryCount }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="入库时间">
            <span class="tabular-nums">{{ detail.createTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item :span="2" label="结果摘要">
            {{ detail.resultMsg || '--' }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.errorMessage" :span="2" label="异常摘要">
            <span class="text-[var(--solid-danger)]">{{ detail.errorMessage }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div class="flex items-center justify-between pt-1">
          <span class="text-xs font-medium text-ink-secondary">
            逐行执行日志与异常堆栈（纯文本等宽视图）
          </span>
          <el-button
            data-testid="job-local-log-detail-copy-btn"
            size="small"
            plain
            :icon="CopyDocument"
            :disabled="!hasCopyableOutput"
            @click="handleCopyLogsAndStack"
          >
            复制完整日志
          </el-button>
        </div>

        <div class="flex flex-col gap-2">
          <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
            <div class="mb-1.5 text-xs font-medium text-ink-secondary">实时执行日志</div>
            <pre
              v-if="detail.logs.length > 0"
              data-testid="job-local-log-detail-logs"
              class="max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-ink"
            >{{ detail.logs.join('\n') }}</pre>
            <span v-else class="text-xs text-ink-secondary">本次执行未产生上下文日志</span>
          </div>

          <div
            v-if="detail.errorStack"
            class="rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] p-3"
          >
            <div class="mb-1.5 text-xs font-medium text-[var(--solid-danger)]">异常堆栈</div>
            <pre
              data-testid="job-local-log-detail-stack"
              class="max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-ink"
            >{{ detail.errorStack }}</pre>
          </div>
        </div>
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
