<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  decryptDocPdf,
  type DocOperationResultVO,
  type DocumentRetentionPolicy,
} from '../api/document';
import { DOC_PERMS, RETENTION_POLICY_OPTIONS, resolveDocErrorMessage } from '../documentHelper';

/**
 * 独立高危 PDF 去密导出弹窗（独立受 ext:document:govern:decrypt 门控）：
 * 必须输入正确源口令并勾选高危风险二次确认后方可执行，强制落操作审计与归档台账。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocGovernDecryptDialog' });

const props = defineProps<{
  /** 弹窗显隐状态。 */
  modelValue: boolean;
  /** 上传会话令牌（与 sourceRecordId 二选一）。 */
  uploadToken?: string;
  /** 既有 PDF 归档记录 ID（与 uploadToken 二选一）。 */
  sourceRecordId?: string;
  /** 源文档展示名称。 */
  sourceLabel?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'decrypted', result: DocOperationResultVO): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const canUsePermanent = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.RECORD_PERMANENT),
);

const submitting = ref<boolean>(false);
const errorMessage = ref<string>('');
const form = reactive<{
  sourcePassword: string;
  retentionPolicy: DocumentRetentionPolicy;
  bizNo: string;
  acknowledged: boolean;
}>({
  sourcePassword: '',
  retentionPolicy: 'STANDARD',
  bizNo: '',
  acknowledged: false,
});

function resetForm(): void {
  errorMessage.value = '';
  form.sourcePassword = '';
  form.retentionPolicy = 'STANDARD';
  form.bizNo = '';
  form.acknowledged = false;
}

async function handleSubmit(): Promise<void> {
  if (submitting.value) {
    return;
  }
  errorMessage.value = '';
  if (!props.uploadToken && !props.sourceRecordId) {
    errorMessage.value = '请先在工作台上传待去密 PDF 或选择已有 PDF 记录';
    return;
  }
  if (!form.sourcePassword.trim()) {
    errorMessage.value = '请输入待解开的源 PDF 文档口令';
    return;
  }
  if (!form.acknowledged) {
    errorMessage.value = '请先勾选确认知晓高危去密操作将被全量审计';
    return;
  }

  submitting.value = true;
  try {
    const result = await decryptDocPdf({
      uploadToken: props.uploadToken || undefined,
      sourceRecordId: !props.uploadToken ? props.sourceRecordId || undefined : undefined,
      sourcePassword: form.sourcePassword.trim(),
      retentionPolicy: form.retentionPolicy,
      bizNo: form.bizNo.trim() || undefined,
    });
    ElMessage.success(`PDF 去密导出完成，审计记录号：${result.recordNo}`);
    emit('decrypted', result);
    visible.value = false;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, 'PDF 去密失败，请核对源口令');
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetForm();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="高危操作：PDF 去密导出"
    width="500px"
    :show-confirm="false"
    :show-cancel="false"
    @closed="resetForm"
  >
    <div data-testid="doc-govern-decrypt-dialog" class="flex flex-col gap-3">
      <el-alert
        role="alert"
        type="error"
        :closable="false"
        show-icon
        title="去密操作将永久移除文档打开与打印/复制权限口令，输出明文 PDF，并强制写入操作审计与不可篡改台账。"
      />

      <FormErrorBanner :message="errorMessage" />

      <el-form label-position="top">
        <el-form-item label="目标源文档">
          <el-input :model-value="sourceLabel || '未选择文档'" disabled />
        </el-form-item>

        <el-form-item label="源 PDF 口令" required>
          <el-input
            v-model="form.sourcePassword"
            type="password"
            show-password
            autocomplete="current-password"
            placeholder="请输入待解开的文档口令（不会落入审计明文）"
          />
        </el-form-item>

        <el-form-item label="输出保留策略">
          <el-select v-model="form.retentionPolicy" class="w-full">
            <el-option
              v-for="item in RETENTION_POLICY_OPTIONS"
              :key="item.value"
              :label="item.label"
              :value="item.value"
              :disabled="item.value === 'PERMANENT' && !canUsePermanent"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="关联业务单据号（可选）">
          <el-input v-model="form.bizNo" maxlength="64" placeholder="如审计工单编号" />
        </el-form-item>

        <el-checkbox v-model="form.acknowledged">
          我已知晓本次去密会生成无口令明文 PDF，并接受全量审计追溯
        </el-checkbox>
      </el-form>

      <div class="flex justify-end gap-2 pt-2">
        <el-button native-type="button" @click="visible = false">取消</el-button>
        <el-button
          native-type="button"
          type="danger"
          :loading="submitting"
          :disabled="!form.acknowledged"
          @click="handleSubmit"
        >
          确认执行去密
        </el-button>
      </div>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
