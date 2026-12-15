<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElRadio, ElRadioGroup } from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import type { SsoSecretGraceHours } from '../api/sso-server';
import { SSO_GRACE_HOURS_OPTIONS } from '../ssoServerHelper';

/**
 * 机密客户端双密钥宽限轮换弹窗（500px）：
 * 支持在 0 / 1 / 6 / 24 / 72 小时之间选择旧密钥下沉为副密钥的过渡宽限期。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoSecretRotateDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标客户端展示名称。 */
  clientName: string;
  /** 目标客户端 business clientId。 */
  clientId: string;
  /** 提交加载状态。 */
  loading?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'confirm', graceHours: SsoSecretGraceHours): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const graceHours = ref<SsoSecretGraceHours>(24);

function resetSelection(): void {
  graceHours.value = 24;
}

function handleConfirm(): void {
  emit('confirm', graceHours.value);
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
    title="轮换客户端密钥"
    width="500px"
    :show-fullscreen="false"
    @closed="resetSelection"
  >
    <div data-testid="sso-secret-rotate-dialog" class="flex flex-col gap-3">
      <div
        class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-[13px]"
      >
        <span class="text-ink-secondary">目标客户端</span>
        <span class="flex items-center gap-2 font-medium text-ink">
          <span>{{ clientName }}</span>
          <code class="font-mono-data text-xs text-ink-secondary">{{ clientId }}</code>
        </span>
      </div>

      <p class="m-0 text-xs leading-relaxed text-ink-secondary">
        轮换后将立即签发全新主密钥并同步驱逐授权服务缓存。选择宽限小时数后，旧主密钥将在截止前作为副密钥继续有效。
      </p>

      <div class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-ink">旧密钥平滑过渡宽限期</span>
        <el-radio-group
          v-model="graceHours"
          data-testid="sso-secret-rotate-grace-group"
          class="flex flex-col items-start gap-2"
        >
          <el-radio
            v-for="item in SSO_GRACE_HOURS_OPTIONS"
            :key="item.value"
            :value="item.value"
            :data-testid="`sso-secret-rotate-grace-${item.value}`"
          >
            {{ item.label }}
          </el-radio>
        </el-radio-group>
      </div>

      <el-alert
        v-if="graceHours === 0"
        type="error"
        :closable="false"
        show-icon
        title="选择 0 小时将立即吊销旧密钥，未及时替换配置的客户端令牌换取请求将立即失败。"
      />
    </div>

    <template #footer="{ cancel }">
      <el-button :disabled="loading" @click="cancel">取消</el-button>
      <el-button
        data-testid="sso-secret-rotate-confirm-btn"
        type="primary"
        :loading="loading"
        @click="handleConfirm"
      >
        确认轮换密钥
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
