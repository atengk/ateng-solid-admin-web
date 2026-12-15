<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElButton, ElSkeleton, ElTag } from 'element-plus';
import { CopyDocument, Link } from '@element-plus/icons-vue';
import {
  AtengDescriptions,
  AtengDrawer,
  AtengFieldDiffTable,
  type DescriptionsItemConfig,
  type FieldDiffItem,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useAuthStore } from '@/stores/auth';
import { withDictPreload } from '@/utils/dict';
import { copyAuditText } from '@/views/system/log/logHelper';
import { getAuditDiffDetail, type AuditDiffDetailVO } from '../api/auditDiff';
import {
  AUDIT_DIFF_PERMS,
  formatAuditDiffChangedCount,
  formatAuditDiffOperatorLabel,
  formatAuditDiffRunAsLabel,
  mapAuditDiffItemsToFieldDiff,
} from '../auditDiffHelper';

/**
 * 数据变更审计完整只读详情抽屉（880px）：
 * 展示业务对象快照、代理前操作人身份、`TraceId` 双向溯源操作日志入口，
 * 并通过 `[U34]` `<AtengFieldDiffTable>` 以默认分列对照与弹窗全文模式渲染字段差异。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'AuditDiffDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标审计记录主键 ID（64 位雪花 ID 字符串）。 */
  diffId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const router = useRouter();
const authStore = useAuthStore();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const { detailLoadFailed, detailReady, submitError, resetDialogState, runDetailLoad } =
  useDetailDialogState();

const detail = ref<AuditDiffDetailVO | null>(null);

const hasLoadedDetail = computed<boolean>(() => Boolean(detail.value?.id));

const diffItems = computed<FieldDiffItem[]>(() =>
  mapAuditDiffItemsToFieldDiff(detail.value?.items),
);

const canJumpOperLog = computed<boolean>(() => {
  const cleanTrace = detail.value?.traceId?.trim();
  return Boolean(cleanTrace && authStore.hasPermission(AUDIT_DIFF_PERMS.OPER_LOG_LIST));
});

const detailItems: DescriptionsItemConfig<AuditDiffDetailVO>[] = [
  { prop: 'bizName', label: '业务类型' },
  { prop: 'bizId', label: '业务主键', className: 'font-mono-data', emptyText: '--' },
  { prop: 'bizLabel', label: '业务对象', emptyText: '--' },
  { prop: 'operateType', label: '操作类型', dictCode: 'operateType' },
  { prop: 'operatorUserName', label: '操作人员' },
  { prop: 'occurredAt', label: '发生时间', className: 'tabular-nums', emptyText: '--' },
  { prop: 'changeSummary', label: '变更摘要', span: 2, emptyText: '--' },
  { prop: 'traceId', label: 'TraceId', span: 2 },
];

function clearDetailState(): void {
  detail.value = null;
  resetDialogState();
}

async function loadDetail(): Promise<void> {
  detail.value = null;
  resetDialogState();
  const targetId = props.diffId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => withDictPreload(['operateType'], () => getAuditDiffDetail(targetId)),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载数据变更审计详情失败，请关闭重试',
  });
}

async function handleJumpOperLog(): Promise<void> {
  const cleanTrace = detail.value?.traceId?.trim();
  if (!cleanTrace || !canJumpOperLog.value) {
    return;
  }
  visible.value = false;
  await router.push({
    path: '/system/oper-log',
    query: { traceId: cleanTrace },
  });
}

watch(
  () => [props.modelValue, props.diffId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="数据变更审计详情"
    size="880px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="clearDetailState"
  >
    <div data-testid="audit-diff-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="audit-diff-detail-error" />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="8" animated />

      <template v-else-if="detailReady && hasLoadedDetail && detail">
        <AtengDescriptions
          :data="detail"
          :items="detailItems"
          :column="2"
          border
          empty-text="--"
        >
          <template #bizName="{ data }">
            <div class="flex flex-wrap items-center gap-1.5">
              <el-tag size="small" type="primary" effect="plain">
                {{ data.bizName || data.bizType }}
              </el-tag>
              <span class="font-mono-data text-xs text-ink-muted">{{ data.bizType }}</span>
            </div>
          </template>

          <template #operatorUserName="{ data }">
            <div class="flex flex-wrap items-center gap-1.5">
              <span>
                {{ formatAuditDiffOperatorLabel(data.operatorUserName, data.operatorUserId) }}
              </span>
              <el-tag v-if="data.runAs" size="small" type="warning" effect="light">
                {{ formatAuditDiffRunAsLabel(data.originalUserId) }}
              </el-tag>
            </div>
          </template>

          <template #traceId>
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono-data break-all text-ink">{{ detail.traceId || '--' }}</span>
              <el-button
                v-if="detail.traceId?.trim()"
                data-testid="audit-diff-copy-trace"
                type="primary"
                link
                size="small"
                :icon="CopyDocument"
                @click="copyAuditText(detail.traceId, 'TraceId')"
              >
                复制
              </el-button>
              <el-button
                v-if="canJumpOperLog"
                data-testid="audit-diff-jump-oper-log"
                type="primary"
                link
                size="small"
                :icon="Link"
                @click="handleJumpOperLog"
              >
                查看关联操作日志
              </el-button>
            </div>
          </template>
        </AtengDescriptions>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-medium text-ink">字段级变更对比明细</span>
            <div class="flex items-center gap-2">
              <el-tag v-if="detail.truncated" size="small" type="warning" effect="light">
                服务端已按上限截断
              </el-tag>
              <span class="tabular-nums text-xs text-ink-secondary">
                {{
                  formatAuditDiffChangedCount(
                    detail.changedCount,
                    detail.totalChangedCount,
                    detail.truncated,
                  )
                }}
                项变更
              </span>
            </div>
          </div>

          <AtengFieldDiffTable
            data-testid="field-diff-table"
            :items="diffItems"
            layout="split"
            :show-layout-toggle="true"
            expand-mode="dialog"
          />
        </div>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
