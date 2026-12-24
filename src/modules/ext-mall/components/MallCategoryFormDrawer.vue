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
  ElSelect,
  ElSwitch,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createMallCategory,
  updateMallCategory,
  type MallCategorySaveRequest,
  type MallCategoryTreeVO,
} from '../api/mall';
import { MALL_ROOT_CATEGORY_ID } from '../mallHelper';
import MallImageUploader from './MallImageUploader.vue';

/**
 * 后台两级商品分类新增与编辑抽屉（560px）：
 * 强制最多两级——父分类仅允许选择顶级或一级分类；编辑已含子分类的一级分类时锁定父级不可降级。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallCategoryFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 当前编辑节点（编辑模式传入）。 */
  category?: MallCategoryTreeVO | null;
  /** 新增时预选父分类 ID（一级节点行内“新增子分类”传入）。 */
  initialParentId?: string;
  /** 当前完整两级分类树（用于构造合法一级父选项）。 */
  categoryTree: ReadonlyArray<MallCategoryTreeVO>;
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
const drawerTitle = computed<string>(() => {
  if (isEditMode.value) {
    return '编辑商品分类';
  }
  return props.initialParentId && props.initialParentId !== MALL_ROOT_CATEGORY_ID
    ? '新增二级子分类'
    : '新增商品分类';
});

const hasChildren = computed<boolean>(
  () => isEditMode.value && Boolean(props.category?.children && props.category.children.length > 0),
);

const rootCategoryOptions = computed<Array<{ id: string; label: string }>>(() =>
  props.categoryTree
    .filter(item => item.parentId === MALL_ROOT_CATEGORY_ID && item.id !== props.category?.id)
    .map(item => ({ id: item.id, label: item.categoryName })),
);

const formRef = ref<FormInstance>();
const submitError = ref<string>('');

interface CategoryFormState {
  parentId: string;
  categoryName: string;
  iconKey: string;
  previewUrl: string;
  sort: number;
  enabled: boolean;
}

const form = reactive<CategoryFormState>({
  parentId: MALL_ROOT_CATEGORY_ID,
  categoryName: '',
  iconKey: '',
  previewUrl: '',
  sort: 0,
  enabled: true,
});

const formRules: FormRules<CategoryFormState> = {
  categoryName: [
    { required: true, whitespace: true, message: '请输入分类名称', trigger: 'blur' },
    { max: 64, message: '分类名称长度不能超过 64 个字符', trigger: 'blur' },
  ],
};

function resetForm(): void {
  submitError.value = '';
  form.parentId = MALL_ROOT_CATEGORY_ID;
  form.categoryName = '';
  form.iconKey = '';
  form.previewUrl = '';
  form.sort = 0;
  form.enabled = true;
  formRef.value?.clearValidate();
}

function prepareForm(): void {
  resetForm();
  if (isEditMode.value && props.category) {
    form.parentId = props.category.parentId || MALL_ROOT_CATEGORY_ID;
    form.categoryName = props.category.categoryName ?? '';
    form.iconKey = props.category.iconKey ?? '';
    form.previewUrl = props.category.iconUrl ?? '';
    form.sort = props.category.sort ?? 0;
    form.enabled = props.category.status === 0;
    return;
  }
  form.parentId = props.initialParentId?.trim() || MALL_ROOT_CATEGORY_ID;
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const payload: MallCategorySaveRequest = {
    parentId: form.parentId || MALL_ROOT_CATEGORY_ID,
    categoryName: form.categoryName.trim(),
    iconUrl: form.iconKey.trim() || null,
    sort: form.sort,
    status: form.enabled ? 0 : 1,
  };
  try {
    if (isEditMode.value && props.category) {
      await updateMallCategory(props.category.id, payload);
      ElMessage.success('已保存商品分类');
    } else {
      await createMallCategory(payload);
      ElMessage.success('已新增商品分类');
    }
    emit('saved');
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(
      error,
      isEditMode.value ? '保存商品分类失败，请检查输入' : '新增商品分类失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.category?.id, props.initialParentId] as const,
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
    size="560px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="mall-category-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="mall-category-form-error" />

      <el-form ref="formRef" :model="form" :rules="formRules" label-width="100px">
        <el-form-item label="上级分类" prop="parentId">
          <div class="flex w-full flex-col gap-1">
            <el-select
              v-model="form.parentId"
              data-testid="mall-category-parent-select"
              :disabled="hasChildren"
              class="w-full"
            >
              <el-option :value="MALL_ROOT_CATEGORY_ID" label="顶级分类（一级）" />
              <el-option
                v-for="item in rootCategoryOptions"
                :key="item.id"
                :label="item.label"
                :value="item.id"
              />
            </el-select>
            <span class="text-xs text-ink-muted">
              {{
                hasChildren
                  ? '该一级分类下已存在子分类，不可降级为二级分类。'
                  : '商城分类最多支持两级，仅可挂载在一级分类下。'
              }}
            </span>
          </div>
        </el-form-item>

        <el-form-item label="分类名称" prop="categoryName">
          <el-input
            v-model="form.categoryName"
            data-testid="mall-category-name-input"
            maxlength="64"
            clearable
            placeholder="同级分类名称须保持唯一"
          />
        </el-form-item>

        <el-form-item label="分类图标" prop="iconKey">
          <MallImageUploader
            v-model="form.iconKey"
            v-model:preview-url="form.previewUrl"
            folder="category"
            compact
            test-id="mall-category-icon-uploader"
            alt="商品分类图标预览"
          />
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
        data-testid="mall-category-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        @click="confirm"
      >
        {{ isEditMode ? '保存分类' : '创建分类' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
