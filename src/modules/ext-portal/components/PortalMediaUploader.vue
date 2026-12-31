<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElImage, ElMessage, ElUpload, type UploadRequestOptions } from 'element-plus';
import { Delete, Upload } from '@element-plus/icons-vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  uploadPortalMedia,
  type PortalMediaFolder,
  type PortalMediaUploadVO,
} from '../api/portal';
import { validatePortalImageFile } from '../portalHelper';

/**
 * 门户公开图片安全上传组件（直连 POST /admin/ext/portal/media/upload）：
 * 前端前置阻断裸 .svg 与超过 5MB 的文件，仅向父表单回传持久化 objectKey，预览地址单独绑定不入库。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalMediaUploader' });

const props = withDefaults(
  defineProps<{
    /** 持久化对象键（v-model）。 */
    modelValue: string;
    /** 实时预览地址（v-model:previewUrl，不持久化）。 */
    previewUrl?: string;
    /** 目标上传子目录。 */
    folder?: PortalMediaFolder;
    /** 是否禁用交互。 */
    disabled?: boolean;
    /** 紧凑模式（用于区块子项或 Favicon）。 */
    compact?: boolean;
    /** 上传按钮文案。 */
    buttonText?: string;
    /** 测试定位前缀。 */
    testId?: string;
    /** 图片无障碍替代文本。 */
    alt?: string;
  }>(),
  {
    previewUrl: '',
    folder: 'entry',
    disabled: false,
    compact: false,
    buttonText: '上传图片',
    testId: 'portal-media-uploader',
    alt: '门户图片预览',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'update:previewUrl', value: string): void;
  (e: 'uploaded', payload: PortalMediaUploadVO): void;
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
  const validationError = validatePortalImageFile(file);
  if (validationError) {
    ElMessage.warning(validationError);
    return;
  }

  uploading.value = true;
  try {
    const result = await uploadPortalMedia(file, props.folder);
    emit('update:modelValue', result.objectKey);
    emit('update:previewUrl', result.previewUrl);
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
        accept=".jpg,.jpeg,.png,.webp,.gif,.ico,image/jpeg,image/png,image/webp,image/gif,image/x-icon"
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
      支持 jpg/jpeg/png/webp/gif/ico，单张 ≤ 5MB，严禁上传 .svg。
    </span>
  </div>
</template>

<style scoped></style>
