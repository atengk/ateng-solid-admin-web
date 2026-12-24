<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElImage,
  ElMessage,
  ElUpload,
  type UploadRequestOptions,
} from 'element-plus';
import { Delete, Upload } from '@element-plus/icons-vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  uploadMallMedia,
  type MallMediaFolder,
  type MallMediaUploadVO,
} from '../api/mall';
import { validateMallImageFile } from '../mallHelper';

/**
 * 商城公开运营素材上传组件（独立走 /admin/ext/mall/media/upload，零依赖 ext-file）：
 * 仅回传并双向绑定持久化 objectKey（modelValue），预览渲染走服务端返回的 url；
 * 严格校验扩展名白名单与 5MB 上限，严禁原生 XHR action。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallImageUploader' });

const props = withDefaults(
  defineProps<{
    /** 持久化对象键或合法 HTTPS 外链（v-model）。 */
    modelValue: string;
    /** 当前可预览地址（v-model:previewUrl，不入库）。 */
    previewUrl?: string;
    /** 上传目标目录白名单。 */
    folder: MallMediaFolder;
    /** 是否禁用交互。 */
    disabled?: boolean;
    /** 紧凑模式（适合 SKU 行内与图标上传）。 */
    compact?: boolean;
    /** 按钮自定义文案。 */
    buttonText?: string;
    /** 测试定位前缀。 */
    testId?: string;
    /** 图片无障碍替代文本。 */
    alt?: string;
  }>(),
  {
    previewUrl: '',
    disabled: false,
    compact: false,
    buttonText: '上传图片',
    testId: 'mall-image-uploader',
    alt: '商城运营图片预览',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'update:previewUrl', value: string): void;
  (e: 'uploaded', payload: MallMediaUploadVO): void;
}>();

const uploading = ref<boolean>(false);

const displayUrl = computed<string>(() => {
  if (props.previewUrl?.trim()) {
    return props.previewUrl.trim();
  }
  const key = props.modelValue?.trim() ?? '';
  return /^https?:\/\//i.test(key) ? key : '';
});

const hasValue = computed<boolean>(() => Boolean(props.modelValue?.trim()));

async function handleCustomUpload(options: UploadRequestOptions): Promise<void> {
  const file = options.file;
  const validationError = validateMallImageFile(file);
  if (validationError) {
    ElMessage.warning(validationError);
    return;
  }
  uploading.value = true;
  try {
    const result = await uploadMallMedia(file, props.folder);
    emit('update:modelValue', result.objectKey);
    emit('update:previewUrl', result.url);
    emit('uploaded', result);
    ElMessage.success('图片上传成功');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '图片上传失败，请稍后重试'));
    }
  } finally {
    uploading.value = false;
  }
}

function handleClear(): void {
  emit('update:modelValue', '');
  emit('update:previewUrl', '');
}
</script>

<template>
  <div :data-testid="testId" class="flex flex-wrap items-center gap-3">
    <div
      v-if="hasValue"
      class="relative flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle"
      :class="compact ? 'h-12 w-12' : 'h-20 w-20'"
    >
      <el-image
        v-if="displayUrl"
        :src="displayUrl"
        :preview-src-list="[displayUrl]"
        preview-teleported
        fit="cover"
        :alt="alt"
        class="h-full w-full"
      />
      <span v-else class="px-1 text-center text-[11px] text-ink-muted">已上传</span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <el-upload
        :show-file-list="false"
        :disabled="disabled || uploading"
        :http-request="handleCustomUpload"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
      >
        <el-button
          :data-testid="`${testId}-trigger`"
          native-type="button"
          :size="compact ? 'small' : 'default'"
          :icon="Upload"
          :loading="uploading"
          :disabled="disabled || uploading"
        >
          {{ hasValue ? '替换' : buttonText }}
        </el-button>
      </el-upload>

      <el-button
        v-if="hasValue && !disabled"
        :data-testid="`${testId}-clear`"
        native-type="button"
        type="danger"
        link
        size="small"
        :icon="Delete"
        :aria-label="`移除${alt}`"
        @click="handleClear"
      >
        移除
      </el-button>
    </div>

    <span v-if="!compact" class="text-xs text-ink-muted">
      支持 jpg/jpeg/png/webp，单张不超过 5MB。
    </span>
  </div>
</template>

<style scoped></style>
