<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Download } from '@element-plus/icons-vue';
import { saveBlobAsFile } from '@atengk/core';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  generateMemberClientQrCode,
  type MemberClientVO,
  type MemberQrCodeEnvVersion,
} from '../api/member';
import {
  MEMBER_QR_ENV_VERSION_OPTIONS,
  buildQrCodeFilename,
  validateQrCodeScene,
} from '../memberHelper';

/**
 * 实时微信小程序码生成、预览与本地下载弹窗：
 * 使用 responseType: 'blob' 并经 checkBlobForJsonError 双态异常嗅探，
 * 在弹窗关闭与组件卸载时确定性回收 ObjectURL 临时句柄。
 *
 * @author Ateng
 * @since 2026-12-24
 */
defineOptions({ name: 'MemberClientQrCodeDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标终端应用配置。 */
  client: MemberClientVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const dialogTitle = computed<string>(() =>
  props.client ? `生成小程序码 · ${props.client.clientName}` : '生成小程序码',
);

const formRef = ref<FormInstance>();
const generating = ref<boolean>(false);
const errorMessage = ref<string>('');
const qrBlob = ref<Blob | null>(null);
const previewObjectUrl = ref<string>('');

const form = reactive<{
  scene: string;
  page: string;
  envVersion: MemberQrCodeEnvVersion;
  width: number;
}>({
  scene: '',
  page: '',
  envVersion: 'release',
  width: 430,
});

function validateScene(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateQrCodeScene(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

const formRules: FormRules<typeof form> = {
  scene: [{ required: true, validator: validateScene, trigger: 'blur' }],
  page: [{ max: 128, message: '页面路径长度不能超过 128 个字符', trigger: 'blur' }],
};

function revokePreviewUrl(): void {
  if (
    previewObjectUrl.value &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(previewObjectUrl.value);
  }
  previewObjectUrl.value = '';
  qrBlob.value = null;
}

function resetState(): void {
  revokePreviewUrl();
  errorMessage.value = '';
  generating.value = false;
  form.scene = '';
  form.page = '';
  form.envVersion = 'release';
  form.width = 430;
  formRef.value?.clearValidate();
}

async function handleGenerate(): Promise<void> {
  if (!props.client || generating.value) {
    return;
  }
  if (formRef.value) {
    try {
      await formRef.value.validate();
    } catch {
      return;
    }
  }
  const sceneError = validateQrCodeScene(form.scene);
  if (sceneError) {
    errorMessage.value = sceneError;
    return;
  }

  generating.value = true;
  errorMessage.value = '';
  revokePreviewUrl();

  try {
    const blob = await generateMemberClientQrCode(props.client.id, {
      scene: form.scene.trim(),
      page: form.page.trim() || undefined,
      envVersion: form.envVersion,
      width: form.width,
    });
    qrBlob.value = blob;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      previewObjectUrl.value = URL.createObjectURL(blob);
    }
    ElMessage.success('小程序码已生成');
  } catch (error) {
    const msg = resolveContextualErrorMessage(error, '生成小程序码失败，请核对参数与微信配置');
    errorMessage.value = msg;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(msg);
    }
  } finally {
    generating.value = false;
  }
}

function handleDownload(): void {
  if (!qrBlob.value || !props.client) {
    return;
  }
  const filename = buildQrCodeFilename(props.client.appId, form.scene);
  const ok = saveBlobAsFile(qrBlob.value, filename);
  if (ok) {
    ElMessage.success(`已触发下载：${filename}`);
  } else {
    ElMessage.warning('当前环境不支持自动下载文件');
  }
}

watch(
  () => [props.modelValue, props.client?.id] as const,
  ([opened]) => {
    if (opened) {
      resetState();
    }
  },
);

onUnmounted(() => {
  revokePreviewUrl();
});
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="540px"
    :show-footer="false"
    @closed="resetState"
  >
    <div data-testid="member-client-qrcode-dialog" class="flex flex-col gap-3">
      <div
        v-if="client"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
      >
        <span class="font-medium text-ink">{{ client.clientName }}</span>
        <code class="font-mono-data">{{ client.appId }}</code>
      </div>

      <FormErrorBanner :message="errorMessage" test-id="member-qrcode-error" />

      <el-form ref="formRef" :model="form" :rules="formRules" label-width="104px" @submit.prevent="handleGenerate">
        <el-form-item label="scene 参数" prop="scene">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.scene"
              data-testid="member-qrcode-scene-input"
              maxlength="32"
              show-word-limit
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="例如：t=1001&s=home"
            />
            <span class="text-xs text-ink-muted">必填，最大 32 个字符；结果实时生成不落库。</span>
          </div>
        </el-form-item>

        <el-form-item label="目标页面路径" prop="page">
          <el-input
            v-model="form.page"
            data-testid="member-qrcode-page-input"
            maxlength="128"
            clearable
            class="font-mono-data"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="选填，如 pages/home/index（勿带前导斜杠）"
          />
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="小程序版本" prop="envVersion">
            <el-select
              v-model="form.envVersion"
              data-testid="member-qrcode-env-select"
              class="w-full"
            >
              <el-option
                v-for="item in MEMBER_QR_ENV_VERSION_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="图片宽度(px)" prop="width">
            <el-input-number
              v-model="form.width"
              :min="280"
              :max="1280"
              :step="10"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>
        </div>

        <div class="flex items-center justify-end gap-2">
          <el-button native-type="button" @click="visible = false">关闭</el-button>
          <el-button
            data-testid="member-qrcode-generate-btn"
            native-type="button"
            type="primary"
            :loading="generating"
            @click="handleGenerate"
          >
            生成小程序码
          </el-button>
        </div>
      </el-form>

      <div
        v-if="previewObjectUrl"
        data-testid="member-qrcode-preview-panel"
        class="flex flex-col items-center gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
      >
        <img
          :src="previewObjectUrl"
          data-testid="member-qrcode-preview-img"
          alt="实时生成的微信小程序码预览"
          class="h-52 w-52 rounded-[var(--solid-radius-sm)] border border-border bg-surface object-contain"
        />
        <el-button
          data-testid="member-qrcode-download-btn"
          native-type="button"
          type="success"
          plain
          :icon="Download"
          @click="handleDownload"
        >
          下载 PNG 小程序码
        </el-button>
      </div>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
