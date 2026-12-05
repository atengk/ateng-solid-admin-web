<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { publishExtNotice, type ExtNoticeVO } from '../api/notice';
import { isFutureScheduleTime } from '../noticeHelper';

/**
 * 草稿发布弹窗（480px）：支持立即发布或指定未来时刻定时发布。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticePublishDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 待发布的草稿通知。 */
  notice: ExtNoticeVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'published'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const submitError = ref<string>('');
const form = reactive<{
  mode: 'IMMEDIATE' | 'SCHEDULE';
  publishTime: string;
}>({
  mode: 'IMMEDIATE',
  publishTime: '',
});

const formRules: FormRules = {
  publishTime: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (form.mode !== 'SCHEDULE') {
          callback();
          return;
        }
        if (!value || !value.trim()) {
          callback(new Error('请选择计划定时发布时间'));
          return;
        }
        if (!isFutureScheduleTime(value)) {
          callback(new Error('定时发布时间必须晚于当前时间'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
};

function resetState(): void {
  submitError.value = '';
  form.mode = 'IMMEDIATE';
  form.publishTime = '';
  formRef.value?.clearValidate();
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!props.notice?.id) {
    return false;
  }
  submitError.value = '';
  try {
    await publishExtNotice(
      props.notice.id,
      form.mode === 'SCHEDULE' ? { publishTime: form.publishTime.trim() } : undefined,
    );
    ElMessage.success(
      form.mode === 'SCHEDULE'
        ? `已将【${props.notice.title}】提交定时发布`
        : `已立即发布通知【${props.notice.title}】`,
    );
    emit('published');
    return true;
  } catch (error) {
    const message = resolveContextualErrorMessage(error, '发布通知失败，请稍后重试');
    submitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
    }
    return false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetState();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="发布通知"
    width="480px"
    :confirm-text="form.mode === 'SCHEDULE' ? '确认定时发布' : '确认立即发布'"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetState"
  >
    <div class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="notice-publish-error" />

      <div
        v-if="notice"
        class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-[13px] text-ink"
      >
        目标通知：<span class="font-medium">{{ notice.title }}</span>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="88px"
      >
        <el-form-item label="发布方式">
          <el-radio-group
            v-model="form.mode"
            data-testid="notice-publish-mode"
            @change="() => formRef?.clearValidate(['publishTime'])"
          >
            <el-radio-button value="IMMEDIATE">立即发布</el-radio-button>
            <el-radio-button value="SCHEDULE">定时发布</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="form.mode === 'SCHEDULE'" label="发布时间" prop="publishTime">
          <el-date-picker
            v-model="form.publishTime"
            data-testid="notice-publish-time"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            placeholder="请选择晚于当前时间的时刻"
            class="w-full"
          />
        </el-form-item>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
