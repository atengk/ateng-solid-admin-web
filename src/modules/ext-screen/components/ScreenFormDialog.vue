<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { createScreen, getScreenDetail, updateScreen } from '../api/screenAdmin';
import type { ScreenDetailVO, ScreenThemeCode } from '../api/types';
import { SCREEN_THEME_OPTIONS } from '../screenHelper';

/**
 * 新建与编辑实时大屏元信息弹窗（560px）：
 * 新建态支持勾选一键套用 1920x1080 开箱示例模板；编辑态携带乐观锁版本号更新基础信息与画布尺寸。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenFormDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下目标大屏主键。 */
  screenId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', detail: ScreenDetailVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loadedVersion = ref<number | undefined>(undefined);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface ScreenFormState {
  screenName: string;
  screenCode: string;
  description: string;
  canvasWidth: number;
  canvasHeight: number;
  themeCode: ScreenThemeCode;
  applyDefaultTemplate: boolean;
}

const form = reactive<ScreenFormState>({
  screenName: '',
  screenCode: '',
  description: '',
  canvasWidth: 1920,
  canvasHeight: 1080,
  themeCode: 'ateng-screen-dark',
  applyDefaultTemplate: true,
});

const formRules: FormRules<ScreenFormState> = {
  screenName: [
    { required: true, message: '请输入大屏名称', trigger: 'blur' },
    { max: 120, message: '大屏名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  screenCode: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (props.mode === 'edit') {
          callback();
          return;
        }
        const trimmed = value?.trim() ?? '';
        if (!trimmed) {
          callback(new Error('请输入大屏编码'));
          return;
        }
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(trimmed)) {
          callback(new Error('编码仅支持字母数字开头，可含下划线与连字符（2~64 位）'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  description: [{ max: 500, message: '说明长度不能超过 500 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  resetDialogState();
  loadedVersion.value = undefined;
  form.screenName = '';
  form.screenCode = '';
  form.description = '';
  form.canvasWidth = 1920;
  form.canvasHeight = 1080;
  form.themeCode = 'ateng-screen-dark';
  form.applyDefaultTemplate = true;
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (props.mode === 'create') {
    return;
  }
  const targetId = props.screenId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getScreenDetail(targetId),
    onLoaded: detail => {
      loadedVersion.value = detail.version;
      form.screenName = detail.screenName ?? '';
      form.screenCode = detail.screenCode ?? '';
      form.description = detail.description ?? '';
      form.canvasWidth = detail.canvasWidth || 1920;
      form.canvasHeight = detail.canvasHeight || 1080;
      form.themeCode = detail.themeCode || 'ateng-screen-dark';
    },
    errorFallback: '加载大屏详情失败，请关闭重试',
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      const created = await createScreen({
        screenName: form.screenName.trim(),
        screenCode: form.screenCode.trim(),
        description: form.description.trim() || undefined,
        canvasWidth: form.canvasWidth,
        canvasHeight: form.canvasHeight,
        themeCode: form.themeCode,
        applyDefaultTemplate: form.applyDefaultTemplate,
      });
      ElMessage.success(`已创建实时大屏【${created.screenName}】`);
      emit('saved', created);
      return true;
    }
    const targetId = props.screenId?.trim();
    if (!targetId) {
      return false;
    }
    const updated = await updateScreen(targetId, {
      screenName: form.screenName.trim(),
      description: form.description.trim() || undefined,
      canvasWidth: form.canvasWidth,
      canvasHeight: form.canvasHeight,
      themeCode: form.themeCode,
      version: loadedVersion.value,
    });
    ElMessage.success(`已更新大屏【${updated.screenName}】元信息`);
    emit('saved', updated);
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      props.mode === 'create' ? '创建大屏失败，请检查输入' : '保存大屏元信息失败，请重试',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.screenId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="mode === 'create' ? '新建实时大屏' : '编辑大屏元信息'"
    width="560px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="screen-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="screen-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="5" animated />

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="104px"
      >
        <el-form-item label="大屏名称" prop="screenName">
          <el-input
            v-model="form.screenName"
            data-testid="screen-form-name-input"
            maxlength="120"
            clearable
            placeholder="例如：生产运维实时监测驾驶舱"
          />
        </el-form-item>

        <el-form-item label="大屏编码" prop="screenCode">
          <el-input
            v-model="form.screenCode"
            data-testid="screen-form-code-input"
            maxlength="64"
            :disabled="mode === 'edit'"
            clearable
            class="font-mono-data"
            placeholder="租户内唯一编码，如 ops_cockpit_01"
          />
        </el-form-item>

        <el-form-item label="画布主题" prop="themeCode">
          <el-select v-model="form.themeCode" class="w-full">
            <el-option
              v-for="item in SCREEN_THEME_OPTIONS"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>

        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="基准宽度" prop="canvasWidth">
            <el-input-number
              v-model="form.canvasWidth"
              :min="640"
              :max="7680"
              :step="80"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>

          <el-form-item label="基准高度" prop="canvasHeight">
            <el-input-number
              v-model="form.canvasHeight"
              :min="480"
              :max="4320"
              :step="60"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>
        </div>

        <el-form-item label="业务说明" prop="description">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="可选，描述该大屏服务的业务域或展示场景"
          />
        </el-form-item>

        <el-form-item v-if="mode === 'create'" label="开箱模板">
          <el-checkbox
            v-model="form.applyDefaultTemplate"
            data-testid="screen-form-apply-template"
          >
            套用 1920×1080 六类指标卡片示例模板（创建即运行）
          </el-checkbox>
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="screen-form-submit"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ mode === 'create' ? '确认新建' : '保存修改' }}
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
