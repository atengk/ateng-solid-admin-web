<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElRadio, ElRadioGroup } from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import type { GracePeriodHours } from '../api/openPlatform';
import { GRACE_PERIOD_OPTIONS } from '../openPlatformHelper';

/**
 * 双密钥平滑轮换宽限档位选择弹窗（500px）：
 * 支持在 0 / 1 / 6 / 24 / 72 小时之间选择旧主密钥下沉为副密钥的平滑过渡期。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'SecretRotateDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标类型名称（开放应用 / Webhook 订阅）。 */
  targetLabel: string;
  /** 目标业务名称。 */
  targetName: string;
  /** 外部提交加载状态。 */
  loading?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'confirm', gracePeriodHours: GracePeriodHours): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const gracePeriodHours = ref<GracePeriodHours>(24);

function resetSelection(): void {
  gracePeriodHours.value = 24;
}

function handleConfirm(): void {
  emit('confirm', gracePeriodHours.value);
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetSelection();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="`轮换${targetLabel}密钥`"
    width="500px"
    :show-fullscreen="false"
    @closed="resetSelection"
  >
    <div data-testid="open-secret-rotate-dialog" class="flex flex-col gap-3">
      <div
        class="flex items-center justify-between rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-[13px]"
      >
        <span class="text-ink-secondary">目标{{ targetLabel }}</span>
        <strong class="font-medium text-ink">{{ targetName }}</strong>
      </div>

      <p class="m-0 text-xs leading-relaxed text-ink-secondary">
        轮换后将立即签发全新主签名密钥并广播集群缓存失效。若保留宽限期，旧主密钥将自动下沉为副密钥，在宽限截止前仍可用于验签/双签过渡。
      </p>

      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-ink">旧密钥平滑过渡宽限期</span>
        <el-radio-group
          v-model="gracePeriodHours"
          data-testid="open-secret-rotate-grace-group"
          class="flex flex-col items-start gap-2"
        >
          <el-radio
            v-for="item in GRACE_PERIOD_OPTIONS"
            :key="item.value"
            :value="item.value"
            :data-testid="`open-secret-rotate-grace-${item.value}`"
          >
            <span>{{ item.label }}</span>
          </el-radio>
        </el-radio-group>
      </div>

      <el-alert
        v-if="gracePeriodHours === 0"
        type="error"
        :closable="false"
        show-icon
        title="选择 0 小时将立即清空旧密钥，合作方未同步更新配置前的所有请求/验签会立即失败。"
      />
    </div>

    <template #footer="{ cancel }">
      <el-button :disabled="loading" @click="cancel">取消</el-button>
      <el-button
        data-testid="open-secret-rotate-confirm-btn"
        type="primary"
        :loading="loading"
        @click="handleConfirm"
      >
        确认轮换并生成新密钥
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
