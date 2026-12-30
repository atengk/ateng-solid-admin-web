<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createDesktopRelease,
  getDesktopReleaseDetail,
  updateDesktopRelease,
  type DesktopArch,
  type DesktopChannel,
  type DesktopReleaseCreateRequest,
  type DesktopReleaseStatus,
  type DesktopReleaseUpdateRequest,
  type DesktopReleaseVO,
  type DesktopTarget,
} from '../api/desktop';
import {
  DESKTOP_ARCH_OPTIONS,
  DESKTOP_CHANNEL_OPTIONS,
  DESKTOP_RELEASE_STATUS_OPTIONS,
  DESKTOP_TARGET_OPTIONS,
  validateDesktopDownloadUrl,
  validateEd25519Signature,
  validateMinSupportedVersion,
  validateSemVer,
} from '../desktopHelper';

/**
 * 平台桌面端版本发布新增与编辑弹窗（680px）：
 * 维护通道、目标平台与架构组合、SemVer 2.0 版本号、可选最低兼容版本、HTTPS 安装包地址、
 * Tauri Ed25519 minisign Base64 签名文本与更新日志；前置校验版本语义、HTTPS 协议与 Base64 签名。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'DesktopReleaseFormDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标版本主键 ID。 */
  releaseId?: string;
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
const dialogTitle = computed<string>(() => (isEditMode.value ? '编辑桌面版本' : '新增桌面版本'));

const formRef = ref<FormInstance>();

interface DesktopReleaseFormState {
  channel: DesktopChannel;
  target: DesktopTarget;
  arch: DesktopArch;
  version: string;
  minSupportedVersion: string;
  downloadUrl: string;
  signature: string;
  releaseNotes: string;
  status: DesktopReleaseStatus;
  remark: string;
}

const form = reactive<DesktopReleaseFormState>({
  channel: 'stable',
  target: 'windows',
  arch: 'x86_64',
  version: '',
  minSupportedVersion: '',
  downloadUrl: '',
  signature: '',
  releaseNotes: '',
  status: 1,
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

function normalizeChannel(raw?: string | null): DesktopChannel {
  return raw?.trim().toLowerCase() === 'beta' ? 'beta' : 'stable';
}

function normalizeTarget(raw?: string | null): DesktopTarget {
  const key = raw?.trim().toLowerCase();
  if (key === 'darwin' || key === 'linux') {
    return key;
  }
  return 'windows';
}

function normalizeArch(raw?: string | null): DesktopArch {
  return raw?.trim().toLowerCase() === 'aarch64' ? 'aarch64' : 'x86_64';
}

function validateVersionRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateSemVer(value, '版本号', true);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

function validateMinSupportedRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateMinSupportedVersion(value, form.version);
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
  const errMsg = validateDesktopDownloadUrl(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

function validateSignatureRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateEd25519Signature(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

const formRules: FormRules<DesktopReleaseFormState> = {
  channel: [{ required: true, message: '请选择发布通道', trigger: 'change' }],
  target: [{ required: true, message: '请选择目标系统', trigger: 'change' }],
  arch: [{ required: true, message: '请选择目标架构', trigger: 'change' }],
  version: [
    { required: true, whitespace: true, message: '请输入 SemVer 版本号', trigger: 'blur' },
    { validator: validateVersionRule, trigger: 'blur' },
  ],
  minSupportedVersion: [{ validator: validateMinSupportedRule, trigger: 'blur' }],
  downloadUrl: [
    { required: true, whitespace: true, message: '请输入安装包 HTTPS 下载地址', trigger: 'blur' },
    { validator: validateDownloadUrlRule, trigger: 'blur' },
  ],
  signature: [
    { required: true, whitespace: true, message: '请输入 Ed25519 签名文本', trigger: 'blur' },
    { validator: validateSignatureRule, trigger: 'blur' },
  ],
  releaseNotes: [{ max: 8000, message: '更新说明长度不能超过 8000 个字符', trigger: 'blur' }],
  remark: [{ max: 255, message: '备注长度不能超过 255 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  resetDialogState();
  form.channel = 'stable';
  form.target = 'windows';
  form.arch = 'x86_64';
  form.version = '';
  form.minSupportedVersion = '';
  form.downloadUrl = '';
  form.signature = '';
  form.releaseNotes = '';
  form.status = 1;
  form.remark = '';
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: DesktopReleaseVO): void {
  form.channel = normalizeChannel(detail.channel);
  form.target = normalizeTarget(detail.target);
  form.arch = normalizeArch(detail.arch);
  form.version = detail.version ?? '';
  form.minSupportedVersion = detail.minSupportedVersion ?? '';
  form.downloadUrl = detail.downloadUrl ?? '';
  form.signature = detail.signature ?? '';
  form.releaseNotes = detail.releaseNotes ?? '';
  form.status = detail.status === 0 ? 0 : 1;
  form.remark = detail.remark ?? '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.releaseId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getDesktopReleaseDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载桌面版本详情失败，请关闭后重试',
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';

  const versionErr = validateSemVer(form.version, '版本号', true);
  if (versionErr) {
    submitError.value = versionErr;
    return false;
  }
  const minErr = validateMinSupportedVersion(form.minSupportedVersion, form.version);
  if (minErr) {
    submitError.value = minErr;
    return false;
  }
  const urlErr = validateDesktopDownloadUrl(form.downloadUrl);
  if (urlErr) {
    submitError.value = urlErr;
    return false;
  }
  const sigErr = validateEd25519Signature(form.signature);
  if (sigErr) {
    submitError.value = sigErr;
    return false;
  }

  const trimmedVersion = form.version.trim();
  const trimmedMinSupported = form.minSupportedVersion.trim();
  const trimmedUrl = form.downloadUrl.trim();
  const trimmedSignature = form.signature.trim();
  const trimmedNotes = form.releaseNotes.trim();
  const trimmedRemark = form.remark.trim();

  try {
    if (!isEditMode.value) {
      const payload: DesktopReleaseCreateRequest = {
        channel: form.channel,
        target: form.target,
        arch: form.arch,
        version: trimmedVersion,
        minSupportedVersion: trimmedMinSupported || null,
        downloadUrl: trimmedUrl,
        signature: trimmedSignature,
        releaseNotes: trimmedNotes || null,
        status: form.status,
        remark: trimmedRemark || null,
      };
      await createDesktopRelease(payload);
      ElMessage.success(
        form.status === 0
          ? `已新增并发布桌面版本 ${trimmedVersion}`
          : `已新增草稿桌面版本 ${trimmedVersion}`,
      );
      emit('saved');
      return true;
    }

    const targetId = props.releaseId?.trim();
    if (!targetId) {
      return false;
    }
    const payload: DesktopReleaseUpdateRequest = {
      channel: form.channel,
      target: form.target,
      arch: form.arch,
      version: trimmedVersion,
      minSupportedVersion: trimmedMinSupported || null,
      downloadUrl: trimmedUrl,
      signature: trimmedSignature,
      releaseNotes: trimmedNotes || null,
      status: form.status,
      remark: trimmedRemark || null,
    };
    await updateDesktopRelease(targetId, payload);
    ElMessage.success(`已保存桌面版本 ${trimmedVersion}`);
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存桌面版本失败，请检查输入' : '创建桌面版本失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.releaseId] as const,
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
    width="680px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="desktop-release-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="desktop-release-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="116px"
      >
        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="发布通道" prop="channel">
            <el-radio-group v-model="form.channel" data-testid="desktop-release-channel-group">
              <el-radio-button
                v-for="item in DESKTOP_CHANNEL_OPTIONS"
                :key="item.value"
                :value="item.value"
              >
                {{ item.value }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>

          <el-form-item label="发布状态" prop="status">
            <el-radio-group v-model="form.status" data-testid="desktop-release-status-group">
              <el-radio-button
                v-for="item in DESKTOP_RELEASE_STATUS_OPTIONS"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="目标平台" prop="target">
            <el-select
              v-model="form.target"
              data-testid="desktop-release-target-select"
              placeholder="请选择目标系统"
              class="w-full"
            >
              <el-option
                v-for="item in DESKTOP_TARGET_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="目标架构" prop="arch">
            <el-select
              v-model="form.arch"
              data-testid="desktop-release-arch-select"
              placeholder="请选择目标架构"
              class="w-full"
            >
              <el-option
                v-for="item in DESKTOP_ARCH_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="版本号" prop="version">
            <el-input
              v-model="form.version"
              data-testid="desktop-release-version-input"
              maxlength="32"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="例如：1.2.0 或 1.2.0-beta.1"
            />
          </el-form-item>

          <el-form-item label="最低兼容版本" prop="minSupportedVersion">
            <el-input
              v-model="form.minSupportedVersion"
              data-testid="desktop-release-min-version-input"
              maxlength="32"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="可选，低于此版本强制更新"
            />
          </el-form-item>
        </div>

        <el-form-item label="安装包地址" prop="downloadUrl">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.downloadUrl"
              data-testid="desktop-release-url-input"
              maxlength="1024"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="例如：https://releases.example.com/desktop/1.2.0/app-x64.msi.zip"
            />
            <span class="text-xs text-ink-muted">
              默认仅允许 https:// 协议外部制品地址（兼容企业内网 HTTPS 制品库）。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="Ed25519 签名" prop="signature">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.signature"
              data-testid="desktop-release-signature-input"
              type="textarea"
              :rows="4"
              maxlength="2048"
              show-word-limit
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="粘贴 Tauri 构建产物对应的 .sig 文件 Base64 签名原文"
            />
            <span class="text-xs text-ink-muted">
              用于 Tauri v2 Updater 校验安装包完整性，须为有效 Base64 编码文本。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="更新说明" prop="releaseNotes">
          <el-input
            v-model="form.releaseNotes"
            data-testid="desktop-release-notes-input"
            type="textarea"
            :rows="3"
            maxlength="8000"
            show-word-limit
            placeholder="可选，向桌面端用户展示的本次版本更新亮点与修复内容"
          />
        </el-form-item>

        <el-form-item label="内部备注" prop="remark">
          <el-input
            v-model="form.remark"
            data-testid="desktop-release-remark-input"
            type="textarea"
            :rows="2"
            maxlength="255"
            show-word-limit
            placeholder="可选，内部发版说明或灰度批次标记"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="desktop-release-submit-btn"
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
