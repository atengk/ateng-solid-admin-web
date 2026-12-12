<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElTable,
  ElTableColumn,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createScreenShare,
  deleteScreenShare,
  getScreenShares,
  revokeScreenShare,
} from '../api/screenAdmin';
import type { ScreenPageItemVO, ScreenShareVO } from '../api/types';
import ScreenShareOnceDialog, { type OneTimeShareUrlPayload } from './ScreenShareOnceDialog.vue';

/**
 * 大屏免登录受控投屏分享管理抽屉（740px）：
 * 展示脱敏分享台账与实时在线投屏连接数，支持创建（一次性明文链接弹窗）、撤销瞬断与删除。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenShareDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标大屏摘要信息。 */
  screen: ScreenPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const shares = ref<ScreenShareVO[]>([]);
const loading = ref<boolean>(false);
const creating = ref<boolean>(false);
const formError = ref<string>('');
const formRef = ref<FormInstance>();

const onceDialogVisible = ref<boolean>(false);
const onceSharePayload = ref<OneTimeShareUrlPayload | null>(null);

const form = reactive<{
  shareName: string;
  passcode: string;
  expireTime: string;
}>({
  shareName: '',
  passcode: '',
  expireTime: '',
});

const formRules: FormRules = {
  shareName: [
    { required: true, message: '请输入分享名称', trigger: 'blur' },
    { max: 120, message: '分享名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  passcode: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        const trimmed = value?.trim() ?? '';
        if (trimmed && (trimmed.length < 4 || trimmed.length > 32)) {
          callback(new Error('口令留空表示免口令；填写时须为 4 ~ 32 位'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
};

const isPublishedScreen = computed(() => props.screen?.status === 'PUBLISHED');

function asShareRow(row: unknown): ScreenShareVO {
  return row as ScreenShareVO;
}

function resolveShareStatusMeta(share: ScreenShareVO): {
  label: string;
  type: 'success' | 'danger' | 'info';
} {
  if (share.revoked) {
    return { label: '已撤销', type: 'danger' };
  }
  if (share.expireTime) {
    const normalized = share.expireTime.includes('T')
      ? share.expireTime
      : share.expireTime.replace(' ', 'T');
    const expireMs = Date.parse(normalized);
    if (Number.isFinite(expireMs) && expireMs <= Date.now()) {
      return { label: '已过期', type: 'info' };
    }
  }
  return { label: '生效中', type: 'success' };
}

async function loadShares(): Promise<void> {
  const screenId = props.screen?.id;
  if (!screenId) {
    shares.value = [];
    return;
  }
  loading.value = true;
  try {
    shares.value = await getScreenShares(screenId);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '加载投屏分享记录失败'));
  } finally {
    loading.value = false;
  }
}

function resetForm(): void {
  formError.value = '';
  form.shareName = '';
  form.passcode = '';
  form.expireTime = '';
  formRef.value?.clearValidate();
}

async function handleCreateShare(): Promise<void> {
  const screenId = props.screen?.id;
  if (!screenId || creating.value) {
    return;
  }
  formError.value = '';
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  creating.value = true;
  try {
    const created = await createScreenShare(screenId, {
      shareName: form.shareName.trim(),
      passcode: form.passcode.trim() || undefined,
      expireTime: form.expireTime.trim() || null,
    });
    onceSharePayload.value = {
      shareName: created.shareName,
      shareToken: created.shareToken,
      sharePath: created.sharePath,
      passcodeRequired: created.passcodeRequired,
      expireTime: created.expireTime,
    };
    onceDialogVisible.value = true;
    resetForm();
    await loadShares();
    emit('changed');
  } catch (error) {
    formError.value = resolveContextualErrorMessage(error, '创建投屏分享失败，请检查输入');
  } finally {
    creating.value = false;
  }
}

function handleOnceCleared(): void {
  onceSharePayload.value = null;
}

async function handleRevokeShare(row: ScreenShareVO): Promise<void> {
  await runConfirmedAction({
    title: '撤销投屏分享确认',
    message: `确认撤销投屏分享【${row.shareName}】吗？正在观看该链接的投屏端将在毫秒内强制断线且不可恢复。`,
    confirmButtonText: '确认撤销',
    successMessage: `已撤销分享【${row.shareName}】`,
    errorFallback: '撤销分享失败，请重试',
    execute: () => revokeScreenShare(row.id),
    onSuccess: async () => {
      await loadShares();
      emit('changed');
    },
  });
}

async function handleDeleteShare(row: ScreenShareVO): Promise<void> {
  await runConfirmedAction({
    title: '删除投屏分享确认',
    message: `确认删除投屏分享【${row.shareName}】吗？关联的在线投屏连接将立即断开。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除分享【${row.shareName}】`,
    errorFallback: '删除分享失败，请重试',
    execute: () => deleteScreenShare(row.id),
    onSuccess: async () => {
      await loadShares();
      emit('changed');
    },
  });
}

watch(
  () => [props.modelValue, props.screen?.id] as const,
  ([opened]) => {
    if (opened) {
      resetForm();
      void loadShares();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="screen ? `投屏分享治理 · ${screen.screenName}` : '投屏分享治理'"
    size="760px"
    :show-footer="false"
    @closed="resetForm"
  >
    <div data-testid="screen-share-drawer" class="flex flex-col gap-4">
      <el-alert
        v-if="screen && !isPublishedScreen"
        type="warning"
        :closable="false"
        show-icon
        title="当前大屏尚未处于已发布状态，仅已发布的大屏允许新建免登录投屏分享。"
      />

      <div class="rounded-[var(--solid-radius-lg)] border border-border bg-surface-subtle p-3.5">
        <div class="mb-2.5 flex items-center justify-between">
          <span class="text-sm font-medium text-ink">新建受控投屏分享</span>
          <el-button :icon="Refresh" link size="small" @click="loadShares">刷新列表</el-button>
        </div>

        <FormErrorBanner :message="formError" class="mb-3" test-id="screen-share-form-error" />

        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :validate-on-rule-change="false"
          label-width="84px"
        >
          <div class="grid grid-cols-1 gap-x-3 md:grid-cols-2">
            <el-form-item label="分享名称" prop="shareName">
              <el-input
                v-model="form.shareName"
                data-testid="screen-share-name-input"
                maxlength="120"
                clearable
                placeholder="例如：一楼展厅电视墙"
              />
            </el-form-item>

            <el-form-item label="查看口令" prop="passcode">
              <el-input
                v-model="form.passcode"
                data-testid="screen-share-passcode-input-create"
                maxlength="32"
                clearable
                show-password
                placeholder="留空免口令，填写需 4 ~ 32 位"
              />
            </el-form-item>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <el-form-item label="过期时间" class="!mb-0 flex-1">
              <el-date-picker
                v-model="form.expireTime"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                format="YYYY-MM-DD HH:mm:ss"
                clearable
                class="w-full"
                placeholder="留空表示长期有效"
              />
            </el-form-item>

            <el-button
              data-testid="screen-share-create-btn"
              type="primary"
              :icon="Plus"
              :loading="creating"
              :disabled="!isPublishedScreen"
              @click="handleCreateShare"
            >
              生成投屏链接
            </el-button>
          </div>
        </el-form>
      </div>

      <el-table
        v-loading="loading"
        :data="shares"
        border
        row-key="id"
        empty-text="暂无投屏分享记录"
      >
        <el-table-column prop="shareName" label="分享名称" min-width="130" show-overflow-tooltip />
        <el-table-column prop="tokenPrefix" label="令牌前缀" width="128">
          <template #default="{ row }">
            <code class="font-mono-data text-xs text-ink-secondary">
              {{ asShareRow(row).tokenPrefix }}
            </code>
          </template>
        </el-table-column>
        <el-table-column prop="passcodeRequired" label="口令" width="76" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="asShareRow(row).passcodeRequired ? 'warning' : 'info'"
              effect="light"
            >
              {{ asShareRow(row).passcodeRequired ? '有口令' : '免口令' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="onlineCount" label="在线" width="68" align="center">
          <template #default="{ row }">
            <span class="tabular-nums font-medium text-ink">{{ asShareRow(row).onlineCount }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="84" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="resolveShareStatusMeta(asShareRow(row)).type"
              effect="light"
            >
              {{ resolveShareStatusMeta(asShareRow(row)).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="expireTime" label="过期时间" width="152">
          <template #default="{ row }">
            <span class="tabular-nums text-xs text-ink-secondary">
              {{ asShareRow(row).expireTime || '永久有效' }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="112" fixed="right" align="center">
          <template #default="{ row }">
            <div class="inline-flex items-center gap-2">
              <el-button
                v-if="!asShareRow(row).revoked"
                :data-testid="`screen-share-revoke-btn-${asShareRow(row).id}`"
                type="warning"
                link
                size="small"
                @click="handleRevokeShare(asShareRow(row))"
              >
                撤销
              </el-button>
              <el-button
                :data-testid="`screen-share-delete-btn-${asShareRow(row).id}`"
                type="danger"
                link
                size="small"
                @click="handleDeleteShare(asShareRow(row))"
              >
                删除
              </el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <ScreenShareOnceDialog
      v-model="onceDialogVisible"
      :payload="onceSharePayload"
      @cleared="handleOnceCleared"
    />
  </AtengDrawer>
</template>

<style scoped></style>
