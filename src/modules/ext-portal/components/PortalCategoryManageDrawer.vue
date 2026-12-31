<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Delete, Edit, Plus } from '@element-plus/icons-vue';
import { AtengDialog, AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalCategory,
  deletePortalCategory,
  listPortalCategories,
  updatePortalCategory,
  type PortalCategorySaveRequest,
  type PortalCategoryType,
  type PortalCategoryVO,
} from '../api/portal';
import {
  CATEGORY_IN_USE_DELETE_TIP,
  isCategoryInUseError,
  resolveLocalizedText,
} from '../portalHelper';

/**
 * 门户内容/资料分类管理抽屉（640px）：
 * 支持按目标内容域管理多语分类增删改，并在命中 131008 在用保护时给出明确引导。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalCategoryManageDrawer' });

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    entryType: PortalCategoryType;
    locales?: string[];
    defaultLocale?: string;
    canManage?: boolean;
  }>(),
  {
    locales: () => ['zh-CN', 'en-US'],
    defaultLocale: 'zh-CN',
    canManage: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const effectiveLocales = computed<string[]>(() =>
  props.locales.length > 0 ? props.locales : ['zh-CN', 'en-US'],
);

const loading = ref<boolean>(false);
const categories = ref<PortalCategoryVO[]>([]);

const editDialogVisible = ref<boolean>(false);
const editingId = ref<string>('');
const formRef = ref<FormInstance>();
const formError = ref<string>('');

const form = reactive<{
  code: string;
  nameI18n: Record<string, string>;
  descI18n: Record<string, string>;
  sort: number;
  enabled: boolean;
}>({
  code: '',
  nameI18n: {},
  descI18n: {},
  sort: 0,
  enabled: true,
});

const rules: FormRules = {
  code: [
    { required: true, message: '请输入分类编码', trigger: 'blur' },
    {
      pattern: /^[a-z0-9][a-z0-9_-]{1,63}$/,
      message: '编码仅支持小写字母、数字、下划线或连字符（2~64 位）',
      trigger: 'blur',
    },
  ],
};

async function loadCategories(): Promise<void> {
  loading.value = true;
  try {
    categories.value = await listPortalCategories(props.entryType, false);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载分类列表失败'));
    }
  } finally {
    loading.value = false;
  }
}

function resetEditForm(): void {
  editingId.value = '';
  formError.value = '';
  form.code = '';
  form.sort = 0;
  form.enabled = true;
  form.nameI18n = Object.fromEntries(effectiveLocales.value.map(code => [code, '']));
  form.descI18n = Object.fromEntries(effectiveLocales.value.map(code => [code, '']));
  formRef.value?.clearValidate();
}

function openCreate(): void {
  resetEditForm();
  editDialogVisible.value = true;
}

function openEdit(row: PortalCategoryVO): void {
  resetEditForm();
  editingId.value = row.id;
  form.code = row.code;
  form.sort = row.sort;
  form.enabled = row.status === 1;
  for (const locale of effectiveLocales.value) {
    form.nameI18n[locale] = row.nameI18n[locale] ?? '';
    form.descI18n[locale] = row.descI18n[locale] ?? '';
  }
  editDialogVisible.value = true;
}

async function handleSaveCategory(): Promise<boolean> {
  formError.value = '';
  const defaultName = (form.nameI18n[props.defaultLocale] ?? '').trim();
  if (!defaultName) {
    formError.value = `请填写默认语种（${props.defaultLocale}）的分类名称`;
    return false;
  }

  const nameI18n: Record<string, string> = {};
  const descI18n: Record<string, string> = {};
  for (const locale of effectiveLocales.value) {
    const n = (form.nameI18n[locale] ?? '').trim();
    const d = (form.descI18n[locale] ?? '').trim();
    if (n) nameI18n[locale] = n;
    if (d) descI18n[locale] = d;
  }

  const payload: PortalCategorySaveRequest = {
    entryType: props.entryType,
    parentId: '0',
    code: form.code.trim(),
    nameI18n,
    descI18n,
    sort: form.sort,
    status: form.enabled ? 1 : 0,
  };

  try {
    if (editingId.value) {
      await updatePortalCategory(editingId.value, payload);
      ElMessage.success('分类已更新');
    } else {
      await createPortalCategory(payload);
      ElMessage.success('分类已新增');
    }
    await loadCategories();
    emit('changed');
    return true;
  } catch (error) {
    formError.value = resolveContextualErrorMessage(error, '保存分类失败，请检查输入');
    return false;
  }
}

async function handleDelete(row: PortalCategoryVO): Promise<void> {
  const title = resolveLocalizedText(row.nameI18n, props.defaultLocale, row.code);
  try {
    await ElMessageBox.confirm(`确认删除分类【${title}】吗？`, '删除分类确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }

  try {
    await deletePortalCategory(row.id);
    ElMessage.success(`已删除分类【${title}】`);
    await loadCategories();
    emit('changed');
  } catch (error) {
    if (isCategoryInUseError(error)) {
      await ElMessageBox.alert(CATEGORY_IN_USE_DELETE_TIP, '分类正在使用中', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除分类失败'));
    }
  }
}

watch(
  () => [props.modelValue, props.entryType] as const,
  ([opened]) => {
    if (opened) {
      void loadCategories();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="`分类管理（${entryType}）`"
    size="640px"
    :show-footer="false"
  >
    <div data-testid="portal-category-manage-drawer" class="flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <span class="text-xs text-ink-muted">维护当前业务域的多语种分类与排序。</span>
        <el-button
          v-if="canManage"
          data-testid="portal-category-create-btn"
          native-type="button"
          type="primary"
          size="small"
          :icon="Plus"
          @click="openCreate"
        >
          新增分类
        </el-button>
      </div>

      <el-table v-loading="loading" :data="categories" row-key="id" border size="small">
        <el-table-column prop="code" label="分类编码" min-width="120" />
        <el-table-column label="默认名称" min-width="140">
          <template #default="{ row }">
            {{ resolveLocalizedText((row as PortalCategoryVO).nameI18n, defaultLocale, (row as PortalCategoryVO).code) }}
          </template>
        </el-table-column>
        <el-table-column prop="sort" label="排序" width="76" align="center" />
        <el-table-column label="状态" width="84" align="center">
          <template #default="{ row }">
            <el-tag :type="(row as PortalCategoryVO).status === 1 ? 'success' : 'info'" size="small">
              {{ (row as PortalCategoryVO).status === 1 ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="canManage" label="操作" width="120" align="center">
          <template #default="{ row }">
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="Edit"
              @click="openEdit(row as PortalCategoryVO)"
            >
              编辑
            </el-button>
            <el-button
              native-type="button"
              type="danger"
              link
              size="small"
              :icon="Delete"
              @click="handleDelete(row as PortalCategoryVO)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <AtengDialog
      v-model="editDialogVisible"
      :title="editingId ? '编辑分类' : '新增分类'"
      width="520px"
      :form-ref="formRef"
      :before-confirm="handleSaveCategory"
      @closed="resetEditForm"
    >
      <FormErrorBanner :message="formError" test-id="portal-category-form-error" />
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="分类编码" prop="code">
            <el-input v-model="form.code" maxlength="64" placeholder="如 cloud-native" />
          </el-form-item>
          <el-form-item label="排序权重">
            <el-input-number v-model="form.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
        </div>

        <el-form-item
          v-for="locale in effectiveLocales"
          :key="locale"
          :label="`分类名称 (${locale})${locale === defaultLocale ? ' *' : ''}`"
        >
          <el-input v-model="form.nameI18n[locale]" maxlength="100" placeholder="请输入分类名称" />
        </el-form-item>

        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
    </AtengDialog>
  </AtengDrawer>
</template>

<style scoped></style>
