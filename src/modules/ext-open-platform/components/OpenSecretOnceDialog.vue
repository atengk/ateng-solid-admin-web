<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import { ElAlert, ElButton } from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import { copyPlainText } from '../openPlatformHelper';

/**
 * 一次性明文密钥安全回显弹窗：
 * 仅在创建或轮换应用/Webhook 密钥后展示一次明文，禁止点击遮罩或按 Esc 误关，
 * 用户确认保存、弹窗关闭或组件卸载时立即触发 cleared 事件清空父级内存明文。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenSecretOnceDialog' });

export interface OneTimeSecretPayload {
  /** 凭据归属实体类型。 */
  kind: 'app' | 'webhook';
  /** 触发动作类型。 */
  action: 'create' | 'rotate';
  /** 应用名称或订阅名称。 */
  targetName: string;
  /** 应用公钥标识（仅应用凭据携带）。 */
  appKey?: string;
  /** 本次生成的一次性明文主密钥（sk_ / whsec_）。 */
  secret: string;
  /** 下沉副密钥宽限过期时间（轮换且宽限小时 > 0 时存在）。 */
  secondarySecretExpireTime?: string | null;
}

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 一次性密钥明文载荷（关闭或确认后父级应立即置空）。 */
  payload: OneTimeSecretPayload | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'cleared'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const dialogTitle = computed<string>(() => {
  if (!props.payload) {
    return '一次性密钥凭据';
  }
  const kindLabel = props.payload.kind === 'app' ? '开放应用' : 'Webhook 订阅';
  const actionLabel = props.payload.action === 'create' ? '创建成功' : '密钥已轮换';
  return `${kindLabel}${actionLabel}`;
});

const secretLabel = computed<string>(() =>
  props.payload?.kind === 'app' ? 'AppSecret 主签名密钥' : 'WebhookSecret 主签名密钥',
);

function clearSecretFromMemory(): void {
  if (props.payload !== null) {
    emit('cleared');
  }
}

async function handleCopyAppKey(): Promise<void> {
  if (!props.payload?.appKey) {
    return;
  }
  await copyPlainText(props.payload.appKey, '已复制 AppKey');
}

async function handleCopySecret(): Promise<void> {
  if (!props.payload?.secret) {
    return;
  }
  await copyPlainText(props.payload.secret, '已复制一次性密钥明文');
}

function handleConfirmAndClear(): void {
  clearSecretFromMemory();
  emit('update:modelValue', false);
}

function handleClosed(): void {
  clearSecretFromMemory();
}

watch(
  () => props.modelValue,
  opened => {
    if (!opened) {
      clearSecretFromMemory();
    }
  },
);

onBeforeUnmount(() => {
  clearSecretFromMemory();
});
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="540px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-fullscreen="false"
    :show-cancel="false"
    :destroy-on-close="true"
    @closed="handleClosed"
  >
    <div v-if="payload" data-testid="open-secret-once-dialog" class="flex flex-col gap-3">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="该密钥明文仅此一次展示，关闭后服务端与当前页面将永久销毁且无法再次查看；如遗失请重新执行密钥轮换。"
      />

      <div
        class="flex flex-col gap-2.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3.5 text-[13px]"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">目标名称</span>
          <span class="font-medium text-ink">{{ payload.targetName }}</span>
        </div>

        <div
          v-if="payload.kind === 'app' && payload.appKey"
          class="flex items-center justify-between gap-2"
        >
          <span class="text-ink-secondary">AppKey 公钥标识</span>
          <div class="flex items-center gap-1.5">
            <code class="font-mono-data text-ink">{{ payload.appKey }}</code>
            <el-button
              type="primary"
              link
              size="small"
              aria-label="复制 AppKey"
              :icon="CopyDocument"
              @click="handleCopyAppKey"
            />
          </div>
        </div>

        <div class="flex flex-col gap-1.5 pt-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-ink-secondary">{{ secretLabel }}</span>
            <el-button
              data-testid="open-secret-once-copy-btn"
              type="primary"
              plain
              size="small"
              :icon="CopyDocument"
              @click="handleCopySecret"
            >
              复制密钥
            </el-button>
          </div>
          <code
            data-testid="open-secret-once-plaintext"
            class="block rounded-[var(--solid-radius-sm)] border border-border bg-surface px-3 py-2 font-mono-data text-xs leading-relaxed break-all select-all text-ink"
          >{{ payload.secret }}</code>
        </div>
      </div>

      <p
        v-if="payload.secondarySecretExpireTime"
        class="m-0 rounded-[var(--solid-radius-sm)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] px-3 py-2 text-xs text-ink-regular"
      >
        原主密钥已下沉为宽限副密钥，宽限截止时间：
        <strong class="font-mono-data text-ink">{{ payload.secondarySecretExpireTime }}</strong>
        ，宽限期内新旧密钥均可校验通过。
      </p>
    </div>

    <template #footer>
      <el-button
        data-testid="open-secret-once-confirm-btn"
        type="primary"
        @click="handleConfirmAndClear"
      >
        我已妥善保存
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
