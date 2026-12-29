<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
  ElSkeleton,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createMemberAppVersion,
  getMemberAppVersionDetail,
  updateMemberAppVersion,
  type MemberAppPlatform,
  type MemberAppVersionCreateRequest,
  type MemberAppVersionStatus,
  type MemberAppVersionUpdateRequest,
  type MemberAppVersionVO,
} from '../api/member';
import {
  MEMBER_APP_PLATFORM_OPTIONS,
  MEMBER_APP_VERSION_STATUS_OPTIONS,
  validateAppDownloadUrl,
  validateAppVersionCodes,
} from '../memberHelper';

/**
 * 原生 App 三态版本发布新增与编辑弹窗（640px）：
 * 维护 ANDROID / IOS 平台版本号、递增构建号、最低兼容构建号与商店白名单下载链接；
 * 前置校验 minSupportedCode <= versionCode 与 https:// / itms-apps:// / market:// 白名单协议。
 *
 * @author Ateng
 * @since 2026-12-28
 */
defineOptions({ name: 'MemberAppVersionFormDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标版本主键 ID。 */
  versionId?: string;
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
const dialogTitle = computed<string>(() => (isEditMode.value ? '编辑应用版本' : '新增应用版本'));

const formRef = ref<FormInstance>();

interface AppVersionFormState {
  platform: MemberAppPlatform;
  versionName: string;
  versionCode: number | undefined;
  minSupportedCode: number | undefined;
  downloadUrl: string;
  status: MemberAppVersionStatus;
  updateLog: string;
  remark: string;
}

const form = reactive<AppVersionFormState>({
  platform: 'ANDROID',
  versionName: '',
  versionCode: 1,
  minSupportedCode: 1,
  downloadUrl: '',
  status: 1,
  updateLog: '',
  remark: '',
});

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

function validateVersionCodeRule(
  _rule: unknown,
  _value: unknown,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateAppVersionCodes(form.versionCode, form.minSupportedCode);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

function validateDownloadUrlRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateAppDownloadUrl(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

const formRules: FormRules<AppVersionFormState> = {
  platform: [{ required: true, message: '请选择运行平台', trigger: 'change' }],
  versionName: [
    { required: true, whitespace: true, message: '请输入展示版本号', trigger: 'blur' },
    { max: 32, message: '展示版本号长度不能超过 32 个字符', trigger: 'blur' },
  ],
  versionCode: [
    { required: true, type: 'number', message: '请输入正整数构建号', trigger: 'change' },
    { validator: validateVersionCodeRule, trigger: 'change' },
  ],
  minSupportedCode: [
    { required: true, type: 'number', message: '请输入正整数最低支持构建号', trigger: 'change' },
    { validator: validateVersionCodeRule, trigger: 'change' },
  ],
  downloadUrl: [
    { required: true, whitespace: true, message: '请输入下载链接或应用商店地址', trigger: 'blur' },
    { validator: validateDownloadUrlRule, trigger: 'blur' },
  ],
  updateLog: [{ max: 1000, message: '更新日志长度不能超过 1000 个字符', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  resetDialogState();
  form.platform = 'ANDROID';
  form.versionName = '';
  form.versionCode = 1;
  form.minSupportedCode = 1;
  form.downloadUrl = '';
  form.status = 1;
  form.updateLog = '';
  form.remark = '';
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: MemberAppVersionVO): void {
  form.platform = detail.platform === 'IOS' ? 'IOS' : 'ANDROID';
  form.versionName = detail.versionName ?? '';
  form.versionCode = detail.versionCode > 0 ? detail.versionCode : 1;
  form.minSupportedCode = detail.minSupportedCode > 0 ? detail.minSupportedCode : 1;
  form.downloadUrl = detail.downloadUrl ?? '';
  form.status = detail.status === 0 ? 0 : 1;
  form.updateLog = detail.updateLog ?? '';
  form.remark = detail.remark ?? '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.versionId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getMemberAppVersionDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载应用版本详情失败，请关闭后重试',
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';

  const codesError = validateAppVersionCodes(form.versionCode, form.minSupportedCode);
  if (codesError) {
    submitError.value = codesError;
    return false;
  }
  const urlError = validateAppDownloadUrl(form.downloadUrl);
  if (urlError) {
    submitError.value = urlError;
    return false;
  }

  const versionCode = form.versionCode as number;
  const minSupportedCode = form.minSupportedCode as number;
  const trimmedVersionName = form.versionName.trim();
  const trimmedDownloadUrl = form.downloadUrl.trim();
  const trimmedUpdateLog = form.updateLog.trim();
  const trimmedRemark = form.remark.trim();

  try {
    if (!isEditMode.value) {
      const payload: MemberAppVersionCreateRequest = {
        platform: form.platform,
        versionName: trimmedVersionName,
        versionCode,
        minSupportedCode,
        downloadUrl: trimmedDownloadUrl,
        status: form.status,
        updateLog: trimmedUpdateLog || null,
        remark: trimmedRemark || null,
      };
      await createMemberAppVersion(payload);
      ElMessage.success(
        form.status === 0
          ? `已新增并发布版本 ${trimmedVersionName}`
          : `已新增草稿版本 ${trimmedVersionName}`,
      );
      emit('saved');
      return true;
    }

    const targetId = props.versionId?.trim();
    if (!targetId) {
      return false;
    }
    const payload: MemberAppVersionUpdateRequest = {
      platform: form.platform,
      versionName: trimmedVersionName,
      versionCode,
      minSupportedCode,
      downloadUrl: trimmedDownloadUrl,
      status: form.status,
      updateLog: trimmedUpdateLog || null,
      remark: trimmedRemark || null,
    };
    await updateMemberAppVersion(targetId, payload);
    ElMessage.success(`已保存版本 ${trimmedVersionName}`);
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存应用版本失败，请检查输入' : '创建应用版本失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.versionId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="640px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="member-version-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="member-version-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="7" animated />

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="132px"
      >
        <el-form-item label="运行平台" prop="platform">
          <el-radio-group v-model="form.platform" data-testid="member-version-platform-group">
            <el-radio-button
              v-for="item in MEMBER_APP_PLATFORM_OPTIONS"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="展示版本号" prop="versionName">
          <el-input
            v-model="form.versionName"
            data-testid="member-version-name-input"
            maxlength="32"
            clearable
            class="font-mono-data"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            placeholder="例如：1.2.0"
          />
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="版本构建号" prop="versionCode">
            <el-input-number
              v-model="form.versionCode"
              data-testid="member-version-code-input"
              :min="1"
              :max="999999999"
              :step="1"
              :precision="0"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>

          <el-form-item label="最低支持构建号" prop="minSupportedCode">
            <el-input-number
              v-model="form.minSupportedCode"
              data-testid="member-version-min-code-input"
              :min="1"
              :max="999999999"
              :step="1"
              :precision="0"
              controls-position="right"
              class="w-full"
            />
          </el-form-item>
        </div>

        <el-form-item label="下载/商店链接" prop="downloadUrl">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.downloadUrl"
              data-testid="member-version-url-input"
              maxlength="512"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="例如：https://apps.example.com/release 或 itms-apps://apps.apple.com/app/id..."
            />
            <span class="text-xs text-ink-muted">
              仅允许 https://、itms-apps:// 或 market:// 白名单协议地址。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="发布状态" prop="status">
          <el-radio-group v-model="form.status" data-testid="member-version-status-group">
            <el-radio-button
              v-for="item in MEMBER_APP_VERSION_STATUS_OPTIONS"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="更新日志" prop="updateLog">
          <el-input
            v-model="form.updateLog"
            data-testid="member-version-log-input"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            placeholder="可选，面向用户展示的版本更新亮点说明"
          />
        </el-form-item>

        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="form.remark"
            data-testid="member-version-remark-input"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="可选，内部发布记录或灰度范围说明"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="member-version-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存版本' : '创建版本' }}
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
