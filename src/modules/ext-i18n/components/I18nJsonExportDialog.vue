<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { ElForm, ElFormItem, ElMessage, ElOption, ElRadio, ElRadioGroup, ElSelect } from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import { exportI18nJson, type I18nLanguageVO } from '../api/i18n';
import {
  I18N_CATEGORY_OPTIONS,
  resolveUnhandledI18nErrorMessage,
  type I18nExportScope,
  type I18nJsonExportFormat,
  type I18nMessageCategory,
} from '../i18nHelper';

/**
 * JSON 语言包导出配置弹窗（480px）：支持平铺/嵌套展开格式与生效全集/仅租户覆写范围导出。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nJsonExportDialog' });

const props = defineProps<{
  /** 弹窗显示状态（v-model）。 */
  modelValue: boolean;
  /** 可选语种清单。 */
  languages: I18nLanguageVO[];
  /** 默认目标语种。 */
  defaultLocaleCode?: string;
  /** 是否处于非平台租户作用域（影响仅导出覆写项提示）。 */
  isTenantScope?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const exporting = ref<boolean>(false);

const form = reactive({
  localeCode: '',
  category: '' as I18nMessageCategory | '',
  format: 'NESTED' as I18nJsonExportFormat,
  scope: 'EFFECTIVE' as I18nExportScope,
});

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      form.localeCode =
        props.defaultLocaleCode ||
        props.languages.find(item => item.status === 0)?.localeCode ||
        'zh-CN';
      form.category = '';
      form.format = 'NESTED';
      form.scope = 'EFFECTIVE';
    }
  },
);

async function handleExport(): Promise<void> {
  if (exporting.value || !form.localeCode) {
    return;
  }
  exporting.value = true;
  try {
    await exportI18nJson({
      localeCode: form.localeCode,
      category: form.category || undefined,
      format: form.format,
      scope: form.scope,
    });
    ElMessage.success(`已导出 ${form.localeCode} JSON 语言包`);
    visible.value = false;
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '导出 JSON 语言包失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="导出 JSON 语言包"
    width="480px"
    confirm-text="立即导出"
    :confirm-loading="exporting"
    @confirm="handleExport"
  >
    <el-form :model="form" label-position="top">
      <el-form-item label="导出语种">
        <el-select v-model="form.localeCode" class="!w-full">
          <el-option
            v-for="lang in languages"
            :key="lang.localeCode"
            :label="`${lang.displayName} (${lang.localeCode})`"
            :value="lang.localeCode"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="筛选分类（可选）">
        <el-select v-model="form.category" clearable placeholder="全部分类" class="!w-full">
          <el-option
            v-for="cat in I18N_CATEGORY_OPTIONS"
            :key="cat.value"
            :label="cat.label"
            :value="cat.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="输出结构格式">
        <el-radio-group v-model="form.format">
          <el-radio value="NESTED">嵌套对象 (NESTED)</el-radio>
          <el-radio value="FLAT">扁平键值 (FLAT)</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item label="导出数据范围">
        <el-radio-group v-model="form.scope">
          <el-radio value="EFFECTIVE">当前生效合并包</el-radio>
          <el-radio value="OVERRIDE_ONLY">
            {{ isTenantScope ? '仅导出本租户覆写与专属词条' : '仅导出当前作用域词条' }}
          </el-radio>
        </el-radio-group>
      </el-form-item>
    </el-form>
  </AtengDialog>
</template>

<style scoped></style>
