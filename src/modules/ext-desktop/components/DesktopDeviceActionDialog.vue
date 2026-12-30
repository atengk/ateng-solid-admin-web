<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  revokeDesktopDevice,
  wipeDesktopDevice,
  type DesktopDeviceVO,
} from '../api/desktop';
import { formatDeviceOsSummary, validateDeviceActionReason } from '../desktopHelper';

/**
 * 桌面终端「仅吊销」与「远程安全擦除」二次确认与原因填写弹窗（540px）：
 * 清晰展示目标终端摘要、操作后果与可选审计原因（<= 255 字符），
 * 其中远程擦除使用高危警告样式并明确提示下达 129010 指令清空 Keychain 与离线加密库。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'DesktopDeviceActionDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作类型（revoke 仅吊销 / wipe 高危远程擦除）。 */
  mode: 'revoke' | 'wipe';
  /** 目标终端台账行数据。 */
  device: DesktopDeviceVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'completed'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isWipeMode = computed<boolean>(() => props.mode === 'wipe');
const dialogTitle = computed<string>(() =>
  isWipeMode.value ? '发起终端远程安全擦除（高危）' : '吊销桌面终端信任',
);
const confirmButtonLabel = computed<string>(() =>
  isWipeMode.value ? '确认发起远程擦除' : '确认吊销信任',
);

const formRef = ref<FormInstance>();
const submitError = ref<string>('');

const form = reactive({
  reason: '',
});

function validateReasonRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateDeviceActionReason(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

const formRules: FormRules<typeof form> = {
  reason: [{ validator: validateReasonRule, trigger: 'blur' }],
};

function resetState(): void {
  form.reason = '';
  submitError.value = '';
  formRef.value?.clearValidate();
}

async function handleBeforeConfirm(): Promise<boolean> {
  const target = props.device;
  if (!target?.id) {
    return false;
  }
  submitError.value = '';
  const reasonErr = validateDeviceActionReason(form.reason);
  if (reasonErr) {
    submitError.value = reasonErr;
    return false;
  }

  const trimmedReason = form.reason.trim();
  const payload = trimmedReason ? { reason: trimmedReason } : {};
  try {
    if (isWipeMode.value) {
      await wipeDesktopDevice(target.id, payload);
      ElMessage.success(`已向终端【${target.deviceName || target.deviceId}】下达远程安全擦除指令`);
    } else {
      await revokeDesktopDevice(target.id, payload);
      ElMessage.success(`已吊销终端【${target.deviceName || target.deviceId}】信任并强退会话`);
    }
    emit('completed');
    return true;
  } catch (error) {
    const message = resolveContextualErrorMessage(
      error,
      isWipeMode.value ? '发起远程安全擦除失败，请稍后重试' : '吊销桌面终端失败，请稍后重试',
    );
    submitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
    }
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.device?.id] as const,
  ([opened]) => {
    if (opened) {
      resetState();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="540px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetState"
  >
    <div data-testid="desktop-device-action-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="desktop-device-action-error" />

      <el-alert
        v-if="isWipeMode"
        data-testid="desktop-device-wipe-alert"
        type="error"
        :closable="false"
        show-icon
        title="高危操作：终端将进入待远程擦除（WIPE_PENDING）状态"
        description="提交后将立即强退该终端全部登录会话，并在客户端下次联网核验时下达 129010 擦除指令，永久清空其本地 Keychain 凭据与离线加密工作空间。严禁对当前正在操作的本机设备发起自擦。"
      />
      <el-alert
        v-else
        data-testid="desktop-device-revoke-alert"
        type="warning"
        :closable="false"
        show-icon
        title="吊销终端信任并立即强退会话"
        description="仅阻断该终端继续接入并强制下线，保留其本地离线数据；如需重新启用，后续可执行「恢复信任」并强制轮换防伪密钥。"
      />

      <div
        v-if="device"
        class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-medium text-ink">
            {{ device.deviceName || '未命名桌面终端' }}
          </span>
          <span class="text-ink-secondary">
            {{ formatDeviceOsSummary(device.osType, device.osVersion, device.arch) }}
          </span>
        </div>
        <div class="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-secondary">
          <span>
            员工账号：<strong class="font-mono-data text-ink">{{ device.username }}</strong>
          </span>
          <span class="font-mono-data break-all">设备指纹：{{ device.deviceId }}</span>
        </div>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="88px"
        :validate-on-rule-change="false"
      >
        <el-form-item :label="isWipeMode ? '擦除原因' : '吊销原因'" prop="reason">
          <el-input
            v-model="form.reason"
            data-testid="desktop-device-action-reason-input"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            :placeholder="
              isWipeMode
                ? '可选，记录安全审计原因（如：员工遗失笔记本电脑、离职交接清库）'
                : '可选，记录吊销原因（如：临时冻结异常接入终端）'
            "
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="desktop-device-action-confirm-btn"
        native-type="button"
        :type="isWipeMode ? 'danger' : 'warning'"
        :loading="loading"
        @click="confirm"
      >
        {{ confirmButtonLabel }}
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
