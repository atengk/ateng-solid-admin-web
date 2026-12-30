<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElTag,
} from 'element-plus';
import { CopyDocument, Key, Link } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import { createAdminFileShare, type ExtFileVO, type FileShareVO } from '../api/file';
import {
  buildPublicFileShareUrl,
  copyPlainText,
  FILE_SHARE_DEFAULT_EXPIRE_DAYS,
  FILE_SHARE_EXPIRE_PRESET_DAYS,
  FILE_SHARE_MAX_DOWNLOADS_CAP,
  FILE_SHARE_MAX_EXPIRE_DAYS,
  formatFileSize,
  formatShareClipboardBundle,
  generateRandomExtractCode,
  resolveBizScopeMeta,
  resolveFileErrorMessage,
  validateShareExtractCode,
} from '../fileHelper';

/**
 * 创建受控文件外链分享弹窗：
 * 支持配置有效天数（1~30 天）、可选 4~8 位提取码及可选下载次数上限；
 * 创建成功后原位切换为分发结果态，支持一键复制公开分享链接、提取码或合并文案。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'ExtFileShareCreateDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标分享附件记录。 */
  file: ExtFileVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', share: FileShareVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const form = reactive<{
  expireDays: number;
  extractCode: string;
  maxDownloads: number | null;
}>({
  expireDays: FILE_SHARE_DEFAULT_EXPIRE_DAYS,
  extractCode: '',
  maxDownloads: null,
});

const errorMessage = ref<string>('');
const createdShare = ref<FileShareVO | null>(null);

const createdShareUrl = computed<string>(() =>
  createdShare.value ? buildPublicFileShareUrl(createdShare.value.shareCode) : '',
);

function resetState(): void {
  form.expireDays = FILE_SHARE_DEFAULT_EXPIRE_DAYS;
  form.extractCode = '';
  form.maxDownloads = null;
  errorMessage.value = '';
  createdShare.value = null;
}

function applyExpireDaysPreset(days: number): void {
  form.expireDays = days;
}

function handleGenerateExtractCode(): void {
  form.extractCode = generateRandomExtractCode(4);
  errorMessage.value = '';
}

async function handleCreateShare(): Promise<boolean> {
  errorMessage.value = '';
  if (!props.file?.id) {
    errorMessage.value = '未选择有效的目标文件';
    return false;
  }

  const days = Math.trunc(Number(form.expireDays));
  if (!Number.isFinite(days) || days < 1 || days > FILE_SHARE_MAX_EXPIRE_DAYS) {
    errorMessage.value = `有效天数须介于 1 ~ ${FILE_SHARE_MAX_EXPIRE_DAYS} 天之间`;
    return false;
  }

  const extractCodeError = validateShareExtractCode(form.extractCode);
  if (extractCodeError) {
    errorMessage.value = extractCodeError;
    return false;
  }

  let normalizedMaxDownloads: number | undefined;
  if (form.maxDownloads !== null && form.maxDownloads !== undefined) {
    const parsedMax = Math.trunc(Number(form.maxDownloads));
    if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > FILE_SHARE_MAX_DOWNLOADS_CAP) {
      errorMessage.value = `下载次数上限须介于 1 ~ ${FILE_SHARE_MAX_DOWNLOADS_CAP} 之间`;
      return false;
    }
    normalizedMaxDownloads = parsedMax;
  }

  try {
    const result = await createAdminFileShare({
      fileId: props.file.id,
      expireDays: days,
      extractCode: form.extractCode.trim() || undefined,
      maxDownloads: normalizedMaxDownloads,
    });
    createdShare.value = result;
    ElMessage.success('受控外链已生成');
    emit('created', result);
    // 返回 false 保留弹窗以便用户即时复制公开链接与一次性回显的提取码
    return false;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveFileErrorMessage(error, '创建文件外链分享失败，请稍后重试');
    }
    return false;
  }
}

async function handleCopyShareUrl(): Promise<void> {
  await copyPlainText(createdShareUrl.value, '已复制公开分享链接');
}

async function handleCopyExtractCode(): Promise<void> {
  if (!createdShare.value?.extractCode) {
    return;
  }
  await copyPlainText(createdShare.value.extractCode, '已复制提取码');
}

async function handleCopyAll(): Promise<void> {
  const bundle = formatShareClipboardBundle(createdShareUrl.value, createdShare.value?.extractCode);
  await copyPlainText(
    bundle,
    createdShare.value?.extractCode ? '已复制分享链接与提取码' : '已复制公开分享链接',
  );
}

watch(
  () => [props.modelValue, props.file?.id] as const,
  ([opened]) => {
    if (opened) {
      resetState();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    data-testid="ext-file-share-create-dialog"
    :title="createdShare ? '外链分享已生成' : '创建受控文件外链'"
    width="540px"
    :show-confirm="!createdShare"
    confirm-text="生成外链"
    :cancel-text="createdShare ? '完成' : '取消'"
    :before-confirm="handleCreateShare"
    @closed="resetState"
  >
    <div class="flex flex-col gap-3.5">
      <FormErrorBanner :message="errorMessage" test-id="ext-file-share-create-error" />

      <div
        v-if="file"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5"
      >
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="truncate text-sm font-medium text-ink">{{ file.originalName }}</span>
          <span class="tabular-nums text-xs text-ink-secondary">
            大小：{{ formatFileSize(file.fileSize) }}
          </span>
        </div>
        <el-tag
          size="small"
          :type="resolveBizScopeMeta(file.bizScope).tagType"
          effect="light"
          class="shrink-0"
        >
          {{ resolveBizScopeMeta(file.bizScope).label }}
        </el-tag>
      </div>

      <el-form v-if="!createdShare" label-position="top">
        <el-form-item label="有效期（天）" required>
          <div class="flex w-full flex-wrap items-center gap-2">
            <el-input-number
              v-model="form.expireDays"
              data-testid="ext-file-share-expire-days"
              :min="1"
              :max="FILE_SHARE_MAX_EXPIRE_DAYS"
              :precision="0"
              controls-position="right"
              class="w-[140px]"
            />
            <div class="flex flex-wrap items-center gap-1.5">
              <el-button
                v-for="days in FILE_SHARE_EXPIRE_PRESET_DAYS"
                :key="days"
                native-type="button"
                size="small"
                :type="form.expireDays === days ? 'primary' : 'default'"
                plain
                @click="applyExpireDaysPreset(days)"
              >
                {{ days }} 天
              </el-button>
            </div>
          </div>
          <p class="mt-1 text-xs text-ink-secondary">
            默认 {{ FILE_SHARE_DEFAULT_EXPIRE_DAYS }} 天，最长不超过
            {{ FILE_SHARE_MAX_EXPIRE_DAYS }} 天。
          </p>
        </el-form-item>

        <el-form-item label="提取码（可选）">
          <div class="flex w-full items-center gap-2">
            <el-input
              v-model="form.extractCode"
              data-testid="ext-file-share-extract-code-input"
              maxlength="8"
              clearable
              class="font-mono-data"
              placeholder="留空免提取码，或填写 4~8 位字母/数字"
            />
            <el-button
              data-testid="ext-file-share-gen-code-btn"
              native-type="button"
              :icon="Key"
              plain
              @click="handleGenerateExtractCode"
            >
              随机生成
            </el-button>
          </div>
        </el-form-item>

        <el-form-item label="下载次数上限（可选）">
          <el-input-number
            v-model="form.maxDownloads"
            data-testid="ext-file-share-max-downloads-input"
            :min="1"
            :max="FILE_SHARE_MAX_DOWNLOADS_CAP"
            :precision="0"
            :value-on-clear="null"
            controls-position="right"
            placeholder="留空表示不限次数"
            class="w-full"
          />
        </el-form-item>
      </el-form>

      <div
        v-else
        data-testid="ext-file-share-created-result"
        class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface p-3.5"
      >
        <el-alert
          type="success"
          :closable="false"
          show-icon
          title="外链已生效：请立即复制分享信息；关闭后全租户管理列表仅展示提取码保护状态，不再暴露明文。"
        />

        <div class="flex flex-col gap-1.5">
          <span class="text-xs font-medium text-ink-secondary">公开分享链接</span>
          <div class="flex items-center gap-2">
            <el-input
              :model-value="createdShareUrl"
              readonly
              class="font-mono-data"
              aria-label="公开分享链接"
            />
            <el-button
              data-testid="ext-file-share-copy-link-btn"
              native-type="button"
              :icon="Link"
              @click="handleCopyShareUrl"
            >
              复制链接
            </el-button>
          </div>
        </div>

        <div v-if="createdShare.extractCode" class="flex flex-col gap-1.5">
          <span class="text-xs font-medium text-ink-secondary">提取码（仅本次展示）</span>
          <div class="flex items-center gap-2">
            <el-input
              :model-value="createdShare.extractCode"
              data-testid="ext-file-share-created-code"
              readonly
              class="font-mono-data"
              aria-label="外链提取码"
            />
            <el-button
              data-testid="ext-file-share-copy-code-btn"
              native-type="button"
              :icon="CopyDocument"
              @click="handleCopyExtractCode"
            >
              复制提取码
            </el-button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-ink-secondary">
          <span class="tabular-nums">
            有效期至：{{ createdShare.expireTime || '永不过期' }} · 下载上限：{{
              createdShare.maxDownloads ?? '不限'
            }}
          </span>
          <el-button
            v-if="createdShare.extractCode"
            data-testid="ext-file-share-copy-all-btn"
            native-type="button"
            type="primary"
            size="small"
            :icon="CopyDocument"
            @click="handleCopyAll"
          >
            复制链接与提取码
          </el-button>
        </div>
      </div>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
