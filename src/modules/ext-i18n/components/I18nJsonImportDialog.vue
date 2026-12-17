<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElTable,
  ElTableColumn,
  type UploadRequestOptions,
} from 'element-plus';
import { AtengDialog, AtengUpload } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import {
  importI18nJsonFile,
  importI18nJsonPayload,
  type I18nImportErrorVO,
  type I18nImportResultVO,
  type I18nLanguageVO,
} from '../api/i18n';
import {
  I18N_CATEGORY_OPTIONS,
  I18N_CONFLICT_STRATEGY_OPTIONS,
  MAX_JSON_IMPORT_BYTES,
  resolveUnhandledI18nErrorMessage,
  type I18nImportConflictStrategy,
  type I18nMessageCategory,
} from '../i18nHelper';

/**
 * JSON 语言包原子校验导入弹窗（620px）：
 * 支持 `.json` 文件上传（<= 2MB）与 JSON 文本直接粘贴两种提交方式；
 * 服务端整批原子校验，若任一条失败则零入库并展示键路径级明细表。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nJsonImportDialog' });

const props = defineProps<{
  /** 弹窗显示状态（v-model）。 */
  modelValue: boolean;
  /** 可选语种清单。 */
  languages: I18nLanguageVO[];
  /** 默认选中目标语种。 */
  defaultLocaleCode?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'imported', info: { localeCode: string; category: I18nMessageCategory }): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const inputMode = ref<'file' | 'text'>('file');
const importing = ref<boolean>(false);
const importError = ref<string>('');
const validationErrors = ref<I18nImportErrorVO[]>([]);

const form = reactive({
  localeCode: '',
  category: 'UI' as I18nMessageCategory,
  conflictStrategy: 'OVERWRITE' as I18nImportConflictStrategy,
  rawJson: '',
});

function resetState(): void {
  importError.value = '';
  validationErrors.value = [];
  importing.value = false;
  inputMode.value = 'file';
  form.localeCode =
    props.defaultLocaleCode ||
    props.languages.find(item => item.status === 0)?.localeCode ||
    'zh-CN';
  form.category = 'UI';
  form.conflictStrategy = 'OVERWRITE';
  form.rawJson = '';
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetState();
    }
  },
);

function handleImportResult(result: I18nImportResultVO): void {
  if (result.failCount > 0 || result.errors.length > 0) {
    validationErrors.value = result.errors;
    importError.value = `整批校验未通过（共 ${result.totalCount} 条，失败 ${result.failCount} 条），本次导入已原子回滚零入库`;
    return;
  }
  ElMessage.success(
    `JSON 导入成功：新增 ${result.createdCount} 条，更新 ${result.updatedCount} 条，跳过 ${result.skippedCount} 条`,
  );
  visible.value = false;
  emit('imported', { localeCode: form.localeCode, category: form.category });
}

async function handleFileUpload(options: UploadRequestOptions): Promise<unknown> {
  if (importing.value) {
    return;
  }
  importing.value = true;
  importError.value = '';
  validationErrors.value = [];
  try {
    const result = await importI18nJsonFile(options.file, {
      localeCode: form.localeCode,
      category: form.category,
      conflictStrategy: form.conflictStrategy,
    });
    handleImportResult(result);
    return result;
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, 'JSON 语言包导入失败，请核对文件格式与体积上限');
    if (msg) {
      importError.value = msg;
    }
    return undefined;
  } finally {
    importing.value = false;
  }
}

async function handleTextConfirm(): Promise<void> {
  if (inputMode.value !== 'text') {
    visible.value = false;
    return;
  }
  if (importing.value) {
    return;
  }
  const trimmed = form.rawJson.trim();
  if (!trimmed) {
    importError.value = '请输入 JSON 文本内容后再提交导入';
    return;
  }
  importing.value = true;
  importError.value = '';
  validationErrors.value = [];
  try {
    const result = await importI18nJsonPayload({
      localeCode: form.localeCode,
      category: form.category,
      conflictStrategy: form.conflictStrategy,
      rawJson: trimmed,
    });
    handleImportResult(result);
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, 'JSON 文本导入失败，请核对语法与键值规范');
    if (msg) {
      importError.value = msg;
    }
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="导入 JSON 语言包"
    width="620px"
    :show-confirm="inputMode === 'text'"
    confirm-text="执行导入"
    :confirm-loading="importing"
    cancel-text="关闭"
    @confirm="handleTextConfirm"
    @closed="resetState"
  >
    <div class="flex flex-col gap-3">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="支持嵌套或平铺 JSON；单次限制 ≤ 2MB / ≤ 10 层深度 / ≤ 5,000 条，仅接受非空白文本值且全批原子校验。"
      />

      <el-form :model="form" label-position="top">
        <div class="grid grid-cols-3 gap-3">
          <el-form-item label="目标语种">
            <el-select v-model="form.localeCode" class="!w-full">
              <el-option
                v-for="lang in languages"
                :key="lang.localeCode"
                :label="`${lang.displayName} (${lang.localeCode})`"
                :value="lang.localeCode"
                :disabled="lang.status !== 0"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="目标分类">
            <el-select v-model="form.category" class="!w-full">
              <el-option
                v-for="cat in I18N_CATEGORY_OPTIONS"
                :key="cat.value"
                :label="cat.label"
                :value="cat.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="冲突策略">
            <el-select v-model="form.conflictStrategy" class="!w-full">
              <el-option
                v-for="item in I18N_CONFLICT_STRATEGY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </div>

        <el-form-item label="导入方式">
          <el-radio-group v-model="inputMode">
            <el-radio value="file">上传 .json 文件</el-radio>
            <el-radio value="text">粘贴 JSON 文本</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>

      <FormErrorBanner :message="importError" test-id="i18n-json-import-error" />

      <AtengUpload
        v-if="inputMode === 'file'"
        data-testid="i18n-json-upload"
        :chunk="false"
        drag
        accept=".json"
        :max-size="MAX_JSON_IMPORT_BYTES"
        :show-file-list="false"
        :disabled="importing"
        :http-request="handleFileUpload"
        @type-reject="importError = '仅支持上传 .json 格式语言包文件'"
        @size-exceed="importError = 'JSON 导入文件大小不能超过 2MB'"
      >
        <div class="py-5 text-center text-xs text-ink-regular">
          <div class="text-sm font-medium text-ink">
            {{ importing ? '正在校验并原子导入 JSON 语言包...' : '将 .json 文件拖到此处，或点击选择文件' }}
          </div>
          <div class="mt-1 text-ink-muted">支持平铺或嵌套对象，文件大小不超过 2MB</div>
        </div>
      </AtengUpload>

      <el-input
        v-else
        v-model="form.rawJson"
        data-testid="i18n-json-raw-input"
        type="textarea"
        :rows="8"
        class="font-mono-data"
        placeholder='例如：{ "ui": { "login": { "submit": "Sign In" } } }'
      />

      <el-table
        v-if="validationErrors.length > 0"
        data-testid="i18n-json-errors-table"
        :data="validationErrors"
        size="small"
        max-height="220"
        border
      >
        <el-table-column prop="keyPath" label="键路径" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono-data text-xs">{{ row.keyPath || '--' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="errorMessage" label="校验失败原因" min-width="240" />
      </el-table>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
