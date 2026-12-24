<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  shipMallOrder,
  updateMallOrderLogistics,
  type MallOrderAdminDetailVO,
  type MallOrderAdminPageItemVO,
} from '../api/mall';
import { MALL_SHIP_COMPANY_OPTIONS } from '../mallHelper';

/**
 * 后台订单发货与已发货态修正物流弹窗（520px）：
 * ship 模式调用 POST /ship；logistics 模式允许在确认收货前修正物流公司与运单号并留痕审计。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallOrderShipDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（ship 首次发货 / logistics 修正物流）。 */
  mode: 'ship' | 'logistics';
  /** 目标订单行摘要。 */
  order: MallOrderAdminPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'submitted', detail: MallOrderAdminDetailVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isLogisticsMode = computed<boolean>(() => props.mode === 'logistics');
const dialogTitle = computed<string>(() => {
  const base = isLogisticsMode.value ? '修正订单物流' : '订单发货';
  return props.order ? `${base} · ${props.order.orderNo}` : base;
});

const formRef = ref<FormInstance>();
const submitting = ref<boolean>(false);
const submitError = ref<string>('');

const form = reactive({
  shipCompany: '',
  shipNo: '',
});

const formRules: FormRules<typeof form> = {
  shipCompany: [
    { required: true, whitespace: true, message: '请选择或输入物流公司名称', trigger: 'change' },
    { max: 64, message: '物流公司长度不能超过 64 个字符', trigger: 'blur' },
  ],
  shipNo: [
    { required: true, whitespace: true, message: '请输入物流运单号', trigger: 'blur' },
    { max: 64, message: '物流运单号长度不能超过 64 个字符', trigger: 'blur' },
  ],
};

function resetForm(): void {
  submitError.value = '';
  submitting.value = false;
  form.shipCompany = '';
  form.shipNo = '';
  formRef.value?.clearValidate();
}

function prepareForm(): void {
  resetForm();
  if (isLogisticsMode.value && props.order) {
    form.shipCompany = props.order.shipCompany ?? '';
    form.shipNo = props.order.shipNo ?? '';
  }
}

async function handleSubmit(): Promise<void> {
  if (!props.order || submitting.value) {
    return;
  }
  if (formRef.value) {
    try {
      await formRef.value.validate();
    } catch {
      return;
    }
  }
  submitting.value = true;
  submitError.value = '';
  const payload = {
    shipCompany: form.shipCompany.trim(),
    shipNo: form.shipNo.trim(),
  };
  try {
    const detail = isLogisticsMode.value
      ? await updateMallOrderLogistics(props.order.id, payload)
      : await shipMallOrder(props.order.id, payload);
    ElMessage.success(isLogisticsMode.value ? '已更新订单物流信息' : '订单已发货');
    emit('submitted', detail);
    visible.value = false;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(
      error,
      isLogisticsMode.value ? '修正物流信息失败，请核对订单状态' : '订单发货失败，请核对订单状态',
    );
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.order?.id] as const,
  ([opened]) => {
    if (opened) {
      prepareForm();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="520px"
    :show-footer="false"
    @closed="resetForm"
  >
    <div data-testid="mall-order-ship-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="mall-order-ship-error" />

      <div
        v-if="order"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
      >
        <span>收货人：{{ order.receiverName }}</span>
        <span class="font-mono-data">{{ order.orderNo }}</span>
      </div>

      <el-form ref="formRef" :model="form" :rules="formRules" label-width="100px">
        <el-form-item label="物流公司" prop="shipCompany">
          <el-select
            v-model="form.shipCompany"
            data-testid="mall-order-ship-company-input"
            filterable
            allow-create
            default-first-option
            clearable
            placeholder="选择常用快递或直接输入公司名"
            class="w-full"
          >
            <el-option
              v-for="company in MALL_SHIP_COMPANY_OPTIONS"
              :key="company"
              :label="company"
              :value="company"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="物流运单号" prop="shipNo">
          <el-input
            v-model="form.shipNo"
            data-testid="mall-order-ship-no-input"
            maxlength="64"
            clearable
            class="font-mono-data"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="请输入完整物流运单号"
          />
        </el-form-item>

        <div class="flex justify-end gap-2">
          <el-button native-type="button" @click="visible = false">取消</el-button>
          <el-button
            data-testid="mall-order-ship-submit-btn"
            native-type="button"
            type="primary"
            :loading="submitting"
            @click="handleSubmit"
          >
            {{ isLogisticsMode ? '保存修正物流' : '确认发货' }}
          </el-button>
        </div>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
