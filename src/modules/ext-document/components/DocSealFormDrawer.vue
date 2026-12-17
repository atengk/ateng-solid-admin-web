<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  createDocSeal,
  updateDocSeal,
  type DocCapabilitiesVO,
  type DocSealPageItemVO,
  type DocumentSealScope,
} from '../api/document';
import {
  DEFAULT_VISUAL_SEAL_DISCLAIMER,
  DOC_PERMS,
  formatDocFileSize,
  resolveDocErrorMessage,
  validateSealUploadFile,
} from '../documentHelper';

/**
 * 视觉印章新增上传（PNG/WEBP <= 2MB）与编辑默认磅值尺寸抽屉。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'DocSealFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的印章条目。 */
  sealItem: DocSealPageItemVO | null;
  /** 文档中心能力快照。 */
  capabilities: DocCapabilitiesVO;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const canManagePublic = computed<boolean>(() => authStore.hasPermission(DOC_PERMS.SEAL_MANAGE));
const canManagePersonal = computed<boolean>(() =>
  authStore.hasPermission(DOC_PERMS.SEAL_PERSONAL),
);

const submitting = ref<boolean>(false);
const errorMessage = ref<string>('');
const fileInputRef = ref<HTMLInputElement | null>(null);
const selectedFile = ref<File | null>(null);
const previewObjectUrl = ref<string>('');

const form = reactive<{
  sealCode: string;
  sealName: string;
  sealScope: DocumentSealScope;
  defaultWidthPt: number;
  defaultHeightPt: number;
  remark: string;
}>({
  sealCode: '',
  sealName: '',
  sealScope: 'TENANT_PUBLIC',
  defaultWidthPt: 119,
  defaultHeightPt: 119,
  remark: '',
});

function revokePreview(): void {
  if (
    previewObjectUrl.value &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(previewObjectUrl.value);
  }
  previewObjectUrl.value = '';
}

function resetForm(): void {
  revokePreview();
  errorMessage.value = '';
  selectedFile.value = null;
  if (props.mode === 'edit' && props.sealItem) {
    form.sealCode = props.sealItem.sealCode;
    form.sealName = props.sealItem.sealName;
    form.sealScope = props.sealItem.sealScope;
    form.defaultWidthPt = Number(props.sealItem.defaultWidthPt) || 119;
    form.defaultHeightPt = Number(props.sealItem.defaultHeightPt) || 119;
    form.remark = props.sealItem.remark ?? '';
  } else {
    form.sealCode = '';
    form.sealName = '';
    form.sealScope = canManagePublic.value ? 'TENANT_PUBLIC' : 'PERSONAL';
    form.defaultWidthPt = 119;
    form.defaultHeightPt = 119;
    form.remark = '';
  }
}

function triggerFilePick(): void {
  fileInputRef.value?.click();
}

function handleFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  const msg = validateSealUploadFile(file, props.capabilities.maxSealBytes);
  if (msg) {
    errorMessage.value = msg;
    return;
  }
  errorMessage.value = '';
  revokePreview();
  selectedFile.value = file;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    previewObjectUrl.value = URL.createObjectURL(file);
  }
}

async function handleSubmit(): Promise<void> {
  errorMessage.value = '';
  if (!form.sealName.trim()) {
    errorMessage.value = '请填写视觉印章名称';
    return;
  }
  submitting.value = true;
  try {
    if (props.mode === 'create') {
      if (!form.sealCode.trim()) {
        errorMessage.value = '请填写印章唯一编码';
        return;
      }
      if (!selectedFile.value) {
        errorMessage.value = '请先选择 PNG 或 WEBP 透明通道印章图片';
        return;
      }
      const fd = new FormData();
      fd.append('file', selectedFile.value);
      fd.append('sealCode', form.sealCode.trim());
      fd.append('sealName', form.sealName.trim());
      fd.append('sealScope', form.sealScope);
      fd.append('defaultWidthPt', String(form.defaultWidthPt));
      fd.append('defaultHeightPt', String(form.defaultHeightPt));
      if (form.remark.trim()) {
        fd.append('remark', form.remark.trim());
      }
      await createDocSeal(fd);
      ElMessage.success(`已上传视觉印章【${form.sealName.trim()}】`);
    } else if (props.sealItem) {
      await updateDocSeal(props.sealItem.id, {
        sealName: form.sealName.trim(),
        defaultWidthPt: form.defaultWidthPt,
        defaultHeightPt: form.defaultHeightPt,
        remark: form.remark.trim() || null,
        version: props.sealItem.version,
      });
      ElMessage.success(`已更新视觉印章【${form.sealName.trim()}】`);
    }
    emit('saved');
    visible.value = false;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveDocErrorMessage(error, '保存视觉印章失败，请核对格式与权限');
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.sealItem?.id] as const,
  ([opened]) => {
    if (opened) {
      resetForm();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  revokePreview();
});
</script>

<template>
  <AtengDrawer
    v-model="visible"
    data-testid="doc-seal-drawer"
    :title="mode === 'create' ? '上传视觉印章' : '编辑视觉印章'"
    size="520px"
    :confirm-loading="submitting"
    :confirm-text="mode === 'create' ? '上传并入库' : '保存修改'"
    cancel-text="取消"
    @confirm="handleSubmit"
    @closed="resetForm"
  >
    <div class="flex flex-col gap-4">
      <FormErrorBanner :message="errorMessage" />

      <el-alert
        type="warning"
        :closable="false"
        show-icon
        :title="capabilities.visualSealDisclaimer || DEFAULT_VISUAL_SEAL_DISCLAIMER"
      />

      <el-form label-position="top">
        <el-form-item label="印章作用域" required>
          <el-radio-group v-model="form.sealScope" :disabled="mode === 'edit'">
            <el-radio-button value="TENANT_PUBLIC" :disabled="!canManagePublic">
              租户企业公章
            </el-radio-button>
            <el-radio-button value="PERSONAL" :disabled="!canManagePersonal">
              我的个人签名章
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="印章编码" required>
          <el-input
            v-model="form.sealCode"
            :disabled="mode === 'edit'"
            maxlength="64"
            class="font-mono-data"
            placeholder="如 official_seal_main（创建后不可变）"
          />
        </el-form-item>

        <el-form-item label="印章名称" required>
          <el-input v-model="form.sealName" maxlength="120" placeholder="请输入清晰名称" />
        </el-form-item>

        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="PDF 默认宽度 (pt)">
            <el-input-number
              v-model="form.defaultWidthPt"
              :min="10"
              :max="800"
              :step="1"
              class="w-full"
            />
          </el-form-item>
          <el-form-item label="PDF 默认高度 (pt)">
            <el-input-number
              v-model="form.defaultHeightPt"
              :min="10"
              :max="800"
              :step="1"
              class="w-full"
            />
          </el-form-item>
        </div>

        <el-form-item v-if="mode === 'create'" label="印章图片（PNG / WEBP <= 2MB）" required>
          <input
            ref="fileInputRef"
            type="file"
            accept=".png,.webp,image/png,image/webp"
            class="sr-only"
            aria-label="选择视觉印章 PNG 或 WEBP 图片"
            @change="handleFileChange"
          />
          <button
            type="button"
            class="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle px-4 py-5 text-center transition-colors hover:border-primary"
            @click="triggerFilePick"
          >
            <img
              v-if="previewObjectUrl"
              :src="previewObjectUrl"
              alt="待上传视觉印章预览"
              class="h-20 w-20 object-contain"
            />
            <UploadFilled v-else class="h-7 w-7 text-primary" aria-hidden="true" />
            <span class="text-sm font-medium text-ink">
              {{ selectedFile ? selectedFile.name : '点击选择 PNG / WEBP 透明通道印章' }}
            </span>
            <span class="text-xs text-ink-secondary">
              {{
                selectedFile
                  ? `大小：${formatDocFileSize(selectedFile.size)}（点击可重选）`
                  : `上限 ${formatDocFileSize(capabilities.maxSealBytes)}，严禁上传 SVG`
              }}
            </span>
          </button>
        </el-form-item>

        <el-form-item label="备注">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="可选备注说明"
          />
        </el-form-item>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
