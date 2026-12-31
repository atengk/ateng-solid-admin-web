<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElInput, ElMessage, ElRadioButton, ElRadioGroup } from 'element-plus';
import { AtengEditor, type UploadHandler } from '@atengk/editor-vue';
import '@atengk/editor-vue/style.css';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { uploadPortalMedia, type PortalMediaFolder } from '../api/portal';
import { validatePortalImageFile } from '../portalHelper';

/**
 * 门户纯 Markdown 统一编辑器组件（集成官方已锁版 @atengk/editor-vue）：
 * 锁定纯 Markdown 双向绑定，支持可视化排版与 Markdown 源码双视图即时切换，
 * 并内建粘贴/拖拽图片直传 POST /admin/ext/portal/media/upload（前置拦截 .svg 与超 5MB 文件）。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalMarkdownEditor' });

const props = withDefaults(
  defineProps<{
    /** 纯 Markdown 正文文本（v-model）。 */
    modelValue: string;
    /** 图片上传子目录白名单（entry / doc）。 */
    folder?: PortalMediaFolder;
    /** 占位提示文案。 */
    placeholder?: string;
    /** 是否禁用编辑。 */
    disabled?: boolean;
    /** 最小编辑区高度。 */
    minHeight?: number;
    /** 测试定位前缀。 */
    testId?: string;
  }>(),
  {
    folder: 'entry',
    placeholder: '请输入纯 Markdown 正文，支持表格、代码块与图片粘贴拖拽上传...',
    disabled: false,
    minHeight: 340,
    testId: 'portal-markdown-editor',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const editorMode = ref<'visual' | 'source'>('visual');

const markdownModel = computed<string>({
  get: () => props.modelValue ?? '',
  set: value => {
    emit('update:modelValue', value ?? '');
  },
});

/**
 * TipTap 编辑器图片粘贴/拖拽/工具栏上传处理钩子（前置阻断 .svg 与 >5MB，再直连门户媒体接口）。
 */
const handleEditorImageUpload: UploadHandler = async (file: File) => {
  const validationError = validatePortalImageFile(file);
  if (validationError) {
    ElMessage.warning(validationError);
    throw new Error(validationError);
  }
  try {
    const uploaded = await uploadPortalMedia(file, props.folder);
    return {
      url: uploaded.previewUrl,
      alt: file.name,
    };
  } catch (error) {
    const msg = resolveContextualErrorMessage(error, '正文图片上传失败，请稍后重试');
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(msg);
    }
    throw new Error(msg);
  }
};

function handleUploadError(error: Error): void {
  if (error?.message) {
    // 校验拦截与业务提示已在 uploadHandler 内展示，此处避免重复刷屏
    return;
  }
  ElMessage.error('正文图片上传失败');
}

defineExpose({
  editorMode,
  handleEditorImageUpload,
});
</script>

<template>
  <div
    :data-testid="testId"
    class="portal-md-editor flex w-full flex-col overflow-hidden rounded-[var(--solid-radius-md)] border border-border bg-surface"
  >
    <div
      class="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-subtle px-3 py-2"
    >
      <span class="text-xs text-ink-muted">
        纯 Markdown 存储 · 支持标题、表格、代码块及图片粘贴直传（单张 ≤ 5MB，禁传 .svg）
      </span>
      <el-radio-group v-model="editorMode" size="small" aria-label="编辑器视图模式">
        <el-radio-button value="visual">可视化排版</el-radio-button>
        <el-radio-button value="source">Markdown 源码</el-radio-button>
      </el-radio-group>
    </div>

    <div v-if="editorMode === 'visual'" class="w-full">
      <AtengEditor
        v-model:markdown="markdownModel"
        output-format="markdown"
        mode="default"
        :placeholder="placeholder"
        :disabled="disabled"
        :editable="!disabled"
        :min-height="minHeight"
        :show-toolbar="true"
        :show-table-menu="true"
        :show-link-menu="true"
        :show-image-menu="true"
        :show-bubble-menu="true"
        :show-slash-command="false"
        :show-status-bar="true"
        :callout="false"
        :toggle="false"
        :upload-handler="handleEditorImageUpload"
        @upload-error="handleUploadError"
      />
    </div>

    <div v-else class="p-3">
      <el-input
        v-model="markdownModel"
        :data-testid="`${testId}-source`"
        type="textarea"
        :disabled="disabled"
        :placeholder="placeholder"
        :rows="14"
        class="font-mono"
      />
    </div>
  </div>
</template>

<style scoped>
.portal-md-editor :deep(.ProseMirror) {
  min-height: 280px;
}
</style>
