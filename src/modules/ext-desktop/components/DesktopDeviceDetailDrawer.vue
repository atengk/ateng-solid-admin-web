<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElMessage,
  ElSkeleton,
  ElTag,
} from 'element-plus';
import { Check, CopyDocument } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { getDesktopDeviceDetail, type DesktopDeviceVO } from '../api/desktop';
import {
  copyTextToClipboard,
  formatDeviceOsSummary,
  resolveDesktopChannelMeta,
  resolveDesktopOsMeta,
  resolveDesktopTrustStatusMeta,
} from '../desktopHelper';

/**
 * 桌面终端审计详情抽屉（680px）：
 * 完整呈现终端基础指纹、运行环境、心跳快照与全生命周期安全审计轨迹
 * （含吊销人/吊销时间/原因、擦除发起人/发起时间及客户端 wipedAt 回执时间）。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'DesktopDeviceDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标终端台账主键 ID。 */
  deviceId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const detail = ref<DesktopDeviceVO | null>(null);
const copiedState = ref<boolean>(false);
const copyAnnouncement = ref<string>('');
let copyResetTimer: ReturnType<typeof setTimeout> | undefined;

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

function clearCopyFeedback(): void {
  if (copyResetTimer !== undefined) {
    clearTimeout(copyResetTimer);
    copyResetTimer = undefined;
  }
  copiedState.value = false;
  copyAnnouncement.value = '';
}

async function loadDeviceDetail(): Promise<void> {
  const targetId = props.deviceId?.trim();
  if (!targetId) {
    detail.value = null;
    return;
  }
  await runDetailLoad({
    loader: () => getDesktopDeviceDetail(targetId),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载桌面终端审计详情失败，请关闭后重试',
  });
}

function handleClosed(): void {
  clearCopyFeedback();
  resetDialogState();
  detail.value = null;
}

async function handleCopyDeviceFingerprint(): Promise<void> {
  const fingerprint = detail.value?.deviceId?.trim();
  if (!fingerprint) {
    return;
  }
  const ok = await copyTextToClipboard(fingerprint);
  clearCopyFeedback();
  if (ok) {
    copiedState.value = true;
    copyAnnouncement.value = '已复制设备指纹';
    ElMessage.success('已复制设备指纹');
    copyResetTimer = setTimeout(() => {
      copiedState.value = false;
      copyAnnouncement.value = '';
      copyResetTimer = undefined;
    }, 2000);
  } else {
    copyAnnouncement.value = '复制设备指纹失败';
    ElMessage.warning('剪贴板不可用，请手动选择复制设备指纹');
  }
}

watch(
  () => [props.modelValue, props.deviceId] as const,
  ([opened]) => {
    if (opened) {
      void loadDeviceDetail();
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  clearCopyFeedback();
});
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="桌面终端审计详情"
    size="680px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="desktop-device-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="desktop-device-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <template v-else-if="detail">
        <!-- 顶部终端状态概要卡 -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-base font-semibold text-ink">
                {{ detail.deviceName || '未命名桌面终端' }}
              </span>
              <el-tag
                size="small"
                :type="resolveDesktopTrustStatusMeta(detail.trustStatus).tagType"
                :effect="resolveDesktopTrustStatusMeta(detail.trustStatus).effect"
              >
                {{ resolveDesktopTrustStatusMeta(detail.trustStatus).label }}
              </el-tag>
              <el-tag
                size="small"
                :type="resolveDesktopOsMeta(detail.osType).tagType"
                :effect="resolveDesktopOsMeta(detail.osType).effect"
              >
                {{ resolveDesktopOsMeta(detail.osType).label }}
              </el-tag>
            </div>
            <span class="text-xs text-ink-secondary">
              员工账号：<strong class="font-mono-data text-ink">{{ detail.username }}</strong>
              <span class="mx-2 text-ink-muted">|</span>
              客户端：<span class="font-mono-data text-ink">{{ detail.appVersion || '--' }}</span>
              （{{ resolveDesktopChannelMeta(detail.channel).label }}）
            </span>
          </div>
        </div>

        <!-- 基础标识与运行环境 -->
        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">终端标识与心跳快照</h3>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="终端记录 ID">
              <span class="font-mono-data text-xs text-ink-secondary">{{ detail.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="员工账号 / ID">
              <span class="font-mono-data text-xs text-ink">
                {{ detail.username }}（{{ detail.userId }}）
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="设备指纹 (deviceId)" :span="2">
              <div class="flex items-center gap-2">
                <span
                  data-testid="desktop-device-detail-fingerprint"
                  class="font-mono-data min-w-0 flex-1 break-all text-xs text-ink"
                >
                  {{ detail.deviceId }}
                </span>
                <el-button
                  data-testid="desktop-device-detail-copy-btn"
                  native-type="button"
                  type="primary"
                  link
                  size="small"
                  class="min-h-6 min-w-6 shrink-0"
                  :icon="copiedState ? Check : CopyDocument"
                  :aria-label="`复制设备指纹 ${detail.deviceId}`"
                  @click="handleCopyDeviceFingerprint"
                >
                  {{ copiedState ? '已复制' : '复制' }}
                </el-button>
                <span class="sr-only" role="status" aria-live="polite">{{ copyAnnouncement }}</span>
              </div>
            </el-descriptions-item>
            <el-descriptions-item label="操作系统与架构" :span="2">
              <span class="text-xs text-ink">
                {{ formatDeviceOsSummary(detail.osType, detail.osVersion, detail.arch) }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="客户端版本">
              <span class="font-mono-data text-xs text-ink">{{ detail.appVersion || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="订阅通道">
              <el-tag
                size="small"
                :type="resolveDesktopChannelMeta(detail.channel).tagType"
                :effect="resolveDesktopChannelMeta(detail.channel).effect"
              >
                {{ resolveDesktopChannelMeta(detail.channel).label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="最近心跳时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.lastHeartbeatTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="最近心跳 IP">
              <span class="font-mono-data tabular-nums text-xs text-ink-secondary">
                {{ detail.lastIp || '--' }}
              </span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <!-- 生命周期与安全审计轨迹 -->
        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">生命周期与安全审计轨迹</h3>
          <el-descriptions
            data-testid="desktop-device-audit-descriptions"
            :column="2"
            border
            size="small"
          >
            <el-descriptions-item label="首次登记时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.createTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="最近更新时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.updateTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="吊销操作人">
              <span class="font-mono-data text-xs text-ink">{{ detail.revokedBy || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="吊销时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.revokedTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="擦除发起人">
              <span class="font-mono-data text-xs text-ink">
                {{ detail.wipeRequestedBy || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="擦除发起时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.wipeRequestedTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="擦除完成回执 (wipedAt)" :span="2">
              <span
                data-testid="desktop-device-detail-wiped-at"
                class="tabular-nums text-xs font-medium text-ink"
              >
                {{ detail.wipedAt || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="吊销 / 擦除原因" :span="2">
              <span
                data-testid="desktop-device-detail-reason"
                class="whitespace-pre-wrap break-words text-xs text-ink-secondary"
              >
                {{ detail.revokeReason || '--' }}
              </span>
            </el-descriptions-item>
          </el-descriptions>
        </section>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
