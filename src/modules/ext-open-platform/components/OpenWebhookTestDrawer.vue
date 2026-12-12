<script setup lang="ts">
import { computed } from 'vue';
import {
  ElAlert,
  ElDescriptions,
  ElDescriptionsItem,
  ElSkeleton,
  ElTag,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import type { OpenWebhookTestResultVO } from '../api/openPlatform';
import {
  formatDurationMs,
  resolveDeliveryStatusMeta,
  resolveHttpStatusTagType,
} from '../openPlatformHelper';

/**
 * 出站 Webhook 测试推送即时诊断回执抽屉（580px）：
 * 展示测试投递结果、DNS Pinning 命中 IP、响应状态码与截断响应体片段（纯文本渲染防 XSS）。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenWebhookTestDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标订阅名称。 */
  webhookName?: string;
  /** 测试请求是否正在执行。 */
  loading: boolean;
  /** 后端返回的即时诊断结果。 */
  result: OpenWebhookTestResultVO | null;
  /** 请求异常时的错误提示。 */
  errorMessage?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const deliveryStatusMeta = computed(() =>
  resolveDeliveryStatusMeta(props.result?.deliveryStatus),
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="webhookName ? `测试推送回执 - ${webhookName}` : '测试推送回执'"
    size="580px"
    :show-confirm="false"
    cancel-text="关闭"
  >
    <div data-testid="open-webhook-test-drawer" class="flex flex-col gap-3">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="测试推送发送事件 open.ping.test（is_test = 1），不计入连续失败次数、不触发熔断且不进入退避重试队列。"
      />

      <FormErrorBanner :message="errorMessage" test-id="open-webhook-test-error" />

      <el-skeleton v-if="loading" :rows="6" animated />

      <div v-else-if="result" class="flex flex-col gap-3">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="投递判定">
            <el-tag
              data-testid="open-webhook-test-result-tag"
              size="small"
              :type="result.success ? 'success' : 'danger'"
              effect="dark"
            >
              {{ result.success ? '送达成功' : '投递失败' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="台账状态">
            <el-tag
              size="small"
              :type="deliveryStatusMeta.tagType"
              :effect="deliveryStatusMeta.effect"
            >
              {{ deliveryStatusMeta.label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="EventId">
            <span class="font-mono-data text-xs text-ink">{{ result.eventId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="台账 ID">
            <span class="font-mono-data text-xs text-ink-secondary">{{ result.logId || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="HTTP 状态">
            <el-tag
              v-if="result.httpStatus"
              size="small"
              :type="resolveHttpStatusTagType(result.httpStatus)"
              effect="plain"
              class="tabular-nums"
            >
              {{ result.httpStatus }}
            </el-tag>
            <span v-else class="text-xs text-ink-secondary">--</span>
          </el-descriptions-item>
          <el-descriptions-item label="投递耗时">
            <span class="tabular-nums">{{ formatDurationMs(result.durationMs) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="DNS 命中 IP">
            <span class="font-mono-data text-xs text-ink">{{ result.resolvedIp || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="失败分类">
            <span class="font-mono-data text-xs text-ink-secondary">
              {{ result.failureCategory || '--' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item :span="2" label="发生时间">
            <span class="tabular-nums">{{ result.occurredTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="result.errorMessage" :span="2" label="诊断摘要">
            <span class="text-[var(--solid-danger)]">{{ result.errorMessage }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
          <div class="mb-1.5 text-xs font-medium text-ink-secondary">远端响应体片段（不超过 4KB）</div>
          <pre
            v-if="result.responseSnippet"
            data-testid="open-webhook-test-response-snippet"
            class="m-0 max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono-data text-xs leading-relaxed text-ink"
          >{{ result.responseSnippet }}</pre>
          <span v-else class="text-xs text-ink-secondary">无响应体文本</span>
        </div>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
