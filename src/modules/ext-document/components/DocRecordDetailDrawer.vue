<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElDescriptions, ElDescriptionsItem, ElMessage, ElSkeleton, ElTag } from 'element-plus';
import { Printer } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import { getDocRecordDetail, type DocRecordDetailVO } from '../api/document';
import {
  formatDocFileSize,
  resolveDocErrorMessage,
  resolveOperationTypeMeta,
  resolveRetentionLabel,
} from '../documentHelper';

/**
 * 文档归档台账只读详情抽屉：
 * 展示源与产物 SHA-256 指纹、剥离口令后的参数快照 JSON 与追踪号；
 * 点击打印凭证时按需动态导入轻量 @atengk/print-vue BrowserIframeDriver（零 ./pdf 与 ./lodop）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocRecordDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 台账主键。 */
  recordId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const loading = ref<boolean>(false);
const printing = ref<boolean>(false);
const errorMessage = ref<string>('');
const detail = ref<DocRecordDetailVO | null>(null);
const printAreaRef = ref<HTMLElement | null>(null);

const formattedSnapshot = computed<string>(() => {
  const raw = detail.value?.paramsSnapshotJson?.trim();
  if (!raw) {
    return '{}';
  }
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
});

async function loadDetail(): Promise<void> {
  if (!props.recordId) {
    detail.value = null;
    return;
  }
  loading.value = true;
  errorMessage.value = '';
  try {
    detail.value = await getDocRecordDetail(props.recordId);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '加载归档台账详情失败');
    }
  } finally {
    loading.value = false;
  }
}

async function handlePrintSummary(): Promise<void> {
  if (!printAreaRef.value || printing.value) {
    return;
  }
  printing.value = true;
  try {
    const { BrowserIframeDriver } = await import('@atengk/print-vue');
    const driver = new BrowserIframeDriver();
    await driver.print(printAreaRef.value, {
      taskName: `文档归档凭证-${detail.value?.recordNo ?? ''}`,
    });
  } catch (error) {
    ElMessage.error(resolveDocErrorMessage(error, '调用轻量浏览器打印失败'));
  } finally {
    printing.value = false;
  }
}

watch(
  () => [props.modelValue, props.recordId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    } else {
      detail.value = null;
      errorMessage.value = '';
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="文档处理与治理台账详情"
    size="600px"
    :show-confirm="false"
    cancel-text="关闭"
  >
    <el-skeleton v-if="loading" :rows="8" animated />
    <FormErrorBanner v-else-if="errorMessage" :message="errorMessage" />

    <div v-else-if="detail" class="flex flex-col gap-4">
      <div class="flex justify-end">
        <el-button
          native-type="button"
          size="small"
          plain
          :icon="Printer"
          :loading="printing"
          @click="handlePrintSummary"
        >
          打印归档凭证
        </el-button>
      </div>

      <div ref="printAreaRef" class="flex flex-col gap-4">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="记录编号" :span="2">
            <span class="font-mono-data">{{ detail.recordNo }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="操作类型">
            <el-tag size="small" :type="resolveOperationTypeMeta(detail.operationType).tagType">
              {{ resolveOperationTypeMeta(detail.operationType).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="执行状态">
            <el-tag size="small" :type="detail.status === 'SUCCESS' ? 'success' : 'danger'">
              {{ detail.status === 'SUCCESS' ? '成功' : '失败' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="操作账号">{{ detail.operatorUsername }}</el-descriptions-item>
          <el-descriptions-item label="处理耗时">
            <span class="tabular-nums">{{ detail.durationMs }} ms</span>
          </el-descriptions-item>
          <el-descriptions-item label="模板快照" :span="2">
            {{
              detail.templateName
                ? `${detail.templateName} (${detail.templateCode ?? ''}) v${detail.templateRevision ?? 1}`
                : '--'
            }}
          </el-descriptions-item>
          <el-descriptions-item label="源文件名" :span="2">
            {{ detail.sourceFilename || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="源 SHA-256" :span="2">
            <span class="font-mono-data break-all text-xs">{{ detail.sourceSha256 || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="产物文件名" :span="2">
            {{ detail.artifactFilename || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="产物大小 / 页数">
            {{ formatDocFileSize(detail.artifactFileSize) }} / {{ detail.pageCount }} 页
          </el-descriptions-item>
          <el-descriptions-item label="保留策略">
            {{ resolveRetentionLabel(detail.retentionPolicy) }}
          </el-descriptions-item>
          <el-descriptions-item label="产物状态">
            {{ detail.artifactCleaned ? '已过期清理' : '有效可访问' }}
          </el-descriptions-item>
          <el-descriptions-item label="过期时间">
            {{ detail.artifactExpireTime || '永久免疫清理' }}
          </el-descriptions-item>
          <el-descriptions-item label="打印次数">
            <span data-testid="doc-record-detail-print-count" class="tabular-nums">
              {{ detail.printCount ?? 0 }} 次
              <template v-if="detail.printPreset?.maxPrintCount">
                / 上限 {{ detail.printPreset.maxPrintCount }} 次
              </template>
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="末次打印时间">
            <span data-testid="doc-record-detail-last-printed-at" class="tabular-nums">
              {{
                detail.lastPrintedAt
                  ? detail.lastPrintedBy
                    ? `${detail.lastPrintedAt}（${detail.lastPrintedBy}）`
                    : detail.lastPrintedAt
                  : '--'
              }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="产物 SHA-256" :span="2">
            <span class="font-mono-data break-all text-xs">{{ detail.artifactSha256 || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="追踪号 (traceId)" :span="2">
            <span class="font-mono-data text-xs">{{ detail.traceId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.errorMessage" label="失败摘要" :span="2">
            <span class="text-danger">{{ detail.errorMessage }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div class="flex flex-col gap-1.5">
          <span class="text-xs font-semibold text-ink">脱敏参数快照（已剥离全部口令）</span>
          <pre
            class="font-mono-data m-0 max-h-[280px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs leading-relaxed text-ink"
          >{{ formattedSnapshot }}</pre>
        </div>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
