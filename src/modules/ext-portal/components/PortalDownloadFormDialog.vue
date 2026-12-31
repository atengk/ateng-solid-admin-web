<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  type FormInstance,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalDownload,
  getPortalDownloadDetail,
  updatePortalDownload,
  type PortalCategoryVO,
  type PortalDownloadSaveRequest,
  type PortalDownloadUploadVO,
} from '../api/portal';
import { flattenCategoryTree } from '../portalHelper';
import PortalDownloadUploader from './PortalDownloadUploader.vue';
import PortalMediaUploader from './PortalMediaUploader.vue';

/**
 * 门户公开资料新增/编辑弹窗（680px）：
 * 集成封面图上传与 50MB application/octet-stream 原始流直传，维护多语种标题与版本信息。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalDownloadFormDialog' });

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    mode: 'create' | 'edit';
    downloadId?: string;
    categories?: PortalCategoryVO[];
    locales?: string[];
    defaultLocale?: string;
  }>(),
  {
    downloadId: '',
    categories: () => [],
    locales: () => ['zh-CN', 'en-US'],
    defaultLocale: 'zh-CN',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const effectiveLocales = computed<string[]>(() =>
  props.locales.length > 0 ? props.locales : ['zh-CN', 'en-US'],
);
const categoryOptions = computed(() => flattenCategoryTree(props.categories, props.defaultLocale));

const formRef = ref<FormInstance>();
const loadingDetail = ref<boolean>(false);
const submitError = ref<string>('');

const form = reactive<{
  categoryId: string;
  titleI18n: Record<string, string>;
  summaryI18n: Record<string, string>;
  coverKey: string;
  coverUrl: string;
  fileKey: string;
  fileName: string;
  fileExt: string;
  fileSize: number;
  versionLabel: string;
  enabled: boolean;
  sort: number;
}>({
  categoryId: '',
  titleI18n: {},
  summaryI18n: {},
  coverKey: '',
  coverUrl: '',
  fileKey: '',
  fileName: '',
  fileExt: '',
  fileSize: 0,
  versionLabel: '',
  enabled: true,
  sort: 0,
});

function resetForm(): void {
  submitError.value = '';
  form.categoryId = '';
  form.titleI18n = Object.fromEntries(effectiveLocales.value.map(c => [c, '']));
  form.summaryI18n = Object.fromEntries(effectiveLocales.value.map(c => [c, '']));
  form.coverKey = '';
  form.coverUrl = '';
  form.fileKey = '';
  form.fileName = '';
  form.fileExt = '';
  form.fileSize = 0;
  form.versionLabel = '';
  form.enabled = true;
  form.sort = 0;
  formRef.value?.clearValidate();
}

async function hydrateDetail(): Promise<void> {
  resetForm();
  if (!isEditMode.value || !props.downloadId) {
    return;
  }
  loadingDetail.value = true;
  try {
    const detail = await getPortalDownloadDetail(props.downloadId);
    form.categoryId = detail.categoryId ?? '';
    form.coverKey = detail.coverKey ?? '';
    form.coverUrl = detail.coverUrl ?? '';
    form.fileKey = detail.fileKey;
    form.fileName = detail.fileName;
    form.fileExt = detail.fileExt;
    form.fileSize = detail.fileSize;
    form.versionLabel = detail.versionLabel ?? '';
    form.enabled = detail.status === 1;
    form.sort = detail.sort;
    for (const locale of effectiveLocales.value) {
      form.titleI18n[locale] = detail.titleI18n[locale] ?? '';
      form.summaryI18n[locale] = detail.summaryI18n[locale] ?? '';
    }
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '加载公开资料详情失败');
  } finally {
    loadingDetail.value = false;
  }
}

function handleFileUploaded(payload: PortalDownloadUploadVO): void {
  form.fileKey = payload.objectKey;
  form.fileName = payload.fileName;
  form.fileExt = payload.fileExt;
  form.fileSize = payload.fileSize;
  const defaultTitle = (form.titleI18n[props.defaultLocale] ?? '').trim();
  if (!defaultTitle) {
    form.titleI18n[props.defaultLocale] = payload.fileName.replace(/\.[^.]+$/, '');
  }
}

function handleFileClear(): void {
  form.fileKey = '';
  form.fileName = '';
  form.fileExt = '';
  form.fileSize = 0;
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const defaultTitle = (form.titleI18n[props.defaultLocale] ?? '').trim();
  if (!defaultTitle) {
    submitError.value = `请填写默认语种（${props.defaultLocale}）的资料标题`;
    return false;
  }
  if (!form.fileKey.trim()) {
    submitError.value = '请先通过原始流上传一份公开资料文件';
    return false;
  }

  const titleI18n: Record<string, string> = {};
  const summaryI18n: Record<string, string> = {};
  for (const locale of effectiveLocales.value) {
    const t = (form.titleI18n[locale] ?? '').trim();
    const s = (form.summaryI18n[locale] ?? '').trim();
    if (t) titleI18n[locale] = t;
    if (s) summaryI18n[locale] = s;
  }

  const payload: PortalDownloadSaveRequest = {
    categoryId: form.categoryId || null,
    titleI18n,
    summaryI18n,
    coverKey: form.coverKey.trim() || null,
    fileKey: form.fileKey.trim(),
    fileName: form.fileName.trim(),
    fileExt: form.fileExt.trim().toLowerCase(),
    fileSize: form.fileSize,
    versionLabel: form.versionLabel.trim() || null,
    status: form.enabled ? 1 : 0,
    sort: form.sort,
  };

  try {
    if (isEditMode.value && props.downloadId) {
      await updatePortalDownload(props.downloadId, payload);
      ElMessage.success('公开资料已更新');
    } else {
      await createPortalDownload(payload);
      ElMessage.success('公开资料已新增');
    }
    emit('saved');
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '保存公开资料失败');
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.downloadId] as const,
  ([opened]) => {
    if (opened) {
      void hydrateDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="isEditMode ? '编辑公开资料' : '新增公开资料'"
    width="680px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div v-loading="loadingDetail" data-testid="portal-download-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="portal-download-form-error" />

      <el-form ref="formRef" :model="form" label-position="top">
        <el-form-item label="资料文件（50MB 原始流直传） *">
          <PortalDownloadUploader
            v-model="form.fileKey"
            :file-name="form.fileName"
            :file-ext="form.fileExt"
            :file-size="form.fileSize"
            @uploaded="handleFileUploaded"
            @clear="handleFileClear"
          />
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
          <el-form-item label="资料分类">
            <el-select v-model="form.categoryId" clearable placeholder="可选分类" class="w-full">
              <el-option
                v-for="opt in categoryOptions"
                :key="opt.id"
                :label="opt.label"
                :value="opt.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="版本标签">
            <el-input v-model="form.versionLabel" maxlength="32" placeholder="如 v2.4 / 2026Q4" />
          </el-form-item>

          <el-form-item label="排序权重">
            <el-input-number v-model="form.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item
            v-for="locale in effectiveLocales"
            :key="`title-${locale}`"
            :label="`资料标题 (${locale})${locale === defaultLocale ? ' *' : ''}`"
          >
            <el-input
              v-model="form.titleI18n[locale]"
              :data-testid="`portal-download-title-${locale}`"
              maxlength="160"
              placeholder="请输入资料展示标题"
            />
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item
            v-for="locale in effectiveLocales"
            :key="`summary-${locale}`"
            :label="`资料简介 (${locale})`"
          >
            <el-input
              v-model="form.summaryI18n[locale]"
              type="textarea"
              :rows="2"
              maxlength="400"
              placeholder="可选资料说明"
            />
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="资料封面图（可选）">
            <PortalMediaUploader
              v-model="form.coverKey"
              v-model:preview-url="form.coverUrl"
              folder="download"
              compact
              alt="资料封面"
              test-id="portal-download-cover-uploader"
            />
          </el-form-item>

          <el-form-item label="公开状态">
            <el-switch v-model="form.enabled" active-text="已上线" inactive-text="已下线" />
          </el-form-item>
        </div>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
