<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import {
  createMallBanner,
  getMallCategoryTree,
  getMallProductPage,
  updateMallBanner,
  type MallBannerLinkType,
  type MallBannerSaveRequest,
  type MallBannerVO,
} from '../api/mall';
import {
  MALL_BANNER_LINK_TYPE_OPTIONS,
  flattenCategoryOptions,
  type MallFlatCategoryOption,
} from '../mallHelper';
import MallImageUploader from './MallImageUploader.vue';
import { resolveContextualErrorMessage } from '@/utils/http';

/**
 * 后台首页轮播新增与编辑抽屉（600px）：
 * 仅允许上传 banner 目录图片，并强制通过白名单站内目标选择器绑定商品或分类（严禁自由外链输入）。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallBannerFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标轮播快照。 */
  banner?: MallBannerVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const drawerTitle = computed<string>(() => (isEditMode.value ? '编辑首页轮播' : '新增首页轮播'));

const formRef = ref<FormInstance>();
const submitError = ref<string>('');
const productLoading = ref<boolean>(false);
const categoryLoading = ref<boolean>(false);
const productOptions = ref<Array<{ id: string; label: string }>>([]);
const categoryOptions = ref<MallFlatCategoryOption[]>([]);

interface BannerFormState {
  title: string;
  imageKey: string;
  previewUrl: string;
  linkType: MallBannerLinkType;
  linkTarget: string;
  sort: number;
  enabled: boolean;
}

const form = reactive<BannerFormState>({
  title: '',
  imageKey: '',
  previewUrl: '',
  linkType: 'NONE',
  linkTarget: '',
  sort: 0,
  enabled: true,
});

function validateLinkTarget(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  if (form.linkType !== 'NONE' && !value?.trim()) {
    callback(
      new Error(form.linkType === 'PRODUCT' ? '请选择站内跳转商品' : '请选择站内跳转分类'),
    );
    return;
  }
  callback();
}

const formRules = computed<FormRules<BannerFormState>>(() => ({
  title: [
    { required: true, whitespace: true, message: '请输入轮播标题', trigger: 'blur' },
    { max: 120, message: '轮播标题长度不能超过 120 个字符', trigger: 'blur' },
  ],
  imageKey: [{ required: true, message: '请上传首页轮播图片', trigger: 'change' }],
  linkType: [{ required: true, message: '请选择跳转类型', trigger: 'change' }],
  linkTarget: [{ validator: validateLinkTarget, trigger: 'change' }],
}));

function resetForm(): void {
  submitError.value = '';
  form.title = '';
  form.imageKey = '';
  form.previewUrl = '';
  form.linkType = 'NONE';
  form.linkTarget = '';
  form.sort = 0;
  form.enabled = true;
  formRef.value?.clearValidate();
}

function applyBanner(banner: MallBannerVO): void {
  form.title = banner.title ?? '';
  form.imageKey = banner.imageKey ?? '';
  form.previewUrl = banner.imageUrl ?? '';
  const rawType = banner.linkType?.trim().toUpperCase();
  form.linkType =
    rawType === 'PRODUCT' || rawType === 'CATEGORY' ? rawType : 'NONE';
  form.linkTarget = form.linkType === 'NONE' ? '' : (banner.linkTarget ?? '');
  form.sort = banner.sort ?? 0;
  form.enabled = banner.status === 0;
  formRef.value?.clearValidate();
}

async function loadCategoryTargets(): Promise<void> {
  if (categoryLoading.value) {
    return;
  }
  categoryLoading.value = true;
  try {
    const tree = await getMallCategoryTree();
    categoryOptions.value = flattenCategoryOptions(tree);
  } catch {
    categoryOptions.value = [];
  } finally {
    categoryLoading.value = false;
  }
}

async function searchProductTargets(keyword = ''): Promise<void> {
  productLoading.value = true;
  try {
    const page = await getMallProductPage({
      keyword: keyword.trim() || undefined,
      current: 1,
      size: 50,
    });
    productOptions.value = page.records.map(item => ({
      id: item.id,
      label: item.spuCode ? `${item.spuName} (${item.spuCode})` : item.spuName,
    }));
  } catch {
    productOptions.value = [];
  } finally {
    productLoading.value = false;
  }
}

function handleLinkTypeChange(nextType: string | number | boolean | undefined): void {
  form.linkTarget = '';
  formRef.value?.clearValidate('linkTarget');
  if (nextType === 'PRODUCT' && productOptions.value.length === 0) {
    void searchProductTargets('');
  } else if (nextType === 'CATEGORY' && categoryOptions.value.length === 0) {
    void loadCategoryTargets();
  }
}

function prepareForm(): void {
  resetForm();
  if (isEditMode.value && props.banner) {
    applyBanner(props.banner);
    if (form.linkType === 'PRODUCT') {
      void searchProductTargets('');
    } else if (form.linkType === 'CATEGORY') {
      void loadCategoryTargets();
    }
  }
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const payload: MallBannerSaveRequest = {
    title: form.title.trim(),
    imageUrl: form.imageKey.trim(),
    linkType: form.linkType,
    linkTarget: form.linkType === 'NONE' ? null : form.linkTarget.trim(),
    sort: form.sort,
    status: form.enabled ? 0 : 1,
  };
  try {
    if (isEditMode.value && props.banner) {
      await updateMallBanner(props.banner.id, payload);
      ElMessage.success('已保存首页轮播配置');
    } else {
      await createMallBanner(payload);
      ElMessage.success('已新增首页轮播配置');
    }
    emit('saved');
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(
      error,
      isEditMode.value ? '保存轮播配置失败，请检查输入' : '新增轮播配置失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.banner?.id] as const,
  ([opened]) => {
    if (opened) {
      prepareForm();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="600px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="mall-banner-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="mall-banner-form-error" />

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="104px"
      >
        <el-form-item label="轮播标题" prop="title">
          <el-input
            v-model="form.title"
            data-testid="mall-banner-title-input"
            maxlength="120"
            clearable
            placeholder="例如：春季精品茶器上新"
          />
        </el-form-item>

        <el-form-item label="轮播图片" prop="imageKey">
          <MallImageUploader
            v-model="form.imageKey"
            v-model:preview-url="form.previewUrl"
            folder="banner"
            test-id="mall-banner-image-uploader"
            alt="首页轮播图预览"
          />
        </el-form-item>

        <el-form-item label="站内跳转" prop="linkType">
          <div class="flex w-full flex-col gap-1">
            <el-radio-group
              v-model="form.linkType"
              data-testid="mall-banner-link-type-group"
              @change="handleLinkTypeChange"
            >
              <el-radio
                v-for="item in MALL_BANNER_LINK_TYPE_OPTIONS"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-radio>
            </el-radio-group>
            <span class="text-xs text-ink-muted">
              仅支持站内白名单跳转（商品详情或商品分类），不支持填写外部链接。
            </span>
          </div>
        </el-form-item>

        <el-form-item
          v-if="form.linkType === 'PRODUCT'"
          label="目标商品"
          prop="linkTarget"
        >
          <el-select
            v-model="form.linkTarget"
            data-testid="mall-banner-product-select"
            filterable
            remote
            clearable
            :remote-method="searchProductTargets"
            :loading="productLoading"
            placeholder="输入商品名称或编码搜索选择"
            class="w-full"
          >
            <el-option
              v-for="opt in productOptions"
              :key="opt.id"
              :label="opt.label"
              :value="opt.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item
          v-else-if="form.linkType === 'CATEGORY'"
          label="目标分类"
          prop="linkTarget"
        >
          <el-select
            v-model="form.linkTarget"
            data-testid="mall-banner-category-select"
            filterable
            clearable
            :loading="categoryLoading"
            placeholder="选择要跳转的商品分类"
            class="w-full"
          >
            <el-option
              v-for="opt in categoryOptions"
              :key="opt.id"
              :label="opt.label"
              :value="opt.id"
            />
          </el-select>
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="排序号" prop="sort">
            <el-input-number
              v-model="form.sort"
              :min="0"
              :max="9999"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>

          <el-form-item label="启用状态" prop="enabled">
            <el-switch
              v-model="form.enabled"
              inline-prompt
              active-text="启用"
              inactive-text="停用"
            />
          </el-form-item>
        </div>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="mall-banner-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        @click="confirm"
      >
        {{ isEditMode ? '保存轮播' : '创建轮播' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
