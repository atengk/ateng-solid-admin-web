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
  ElSkeleton,
  ElSwitch,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useTenantStore } from '@/stores/tenant';
import {
  createMemberClient,
  getMemberClientDetail,
  updateMemberClient,
  type MemberClientChannelType,
  type MemberClientCreateRequest,
  type MemberClientUpdateRequest,
  type MemberClientVO,
} from '../api/member';
import {
  MEMBER_CLIENT_CHANNEL_OPTIONS,
  isPlatformTenantWorkspace,
  validateOptionalPublicConfigJson,
} from '../memberHelper';

/**
 * 终端应用新增与编辑只写掩码抽屉（600px）：
 * 编辑态锁定 channelType 与 appId 只读；appSecret 仅在新增必填，
 * 编辑态展示不可逆 secretMasked 掩码且留空提交不覆盖原密文；
 * platformShared 开关仅在当前工作租户为平台租户 "0" 时渲染。
 *
 * @author Ateng
 * @since 2026-12-24
 */
defineOptions({ name: 'MemberClientFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标应用主键 ID。 */
  clientId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const tenantStore = useTenantStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const drawerTitle = computed<string>(() => (isEditMode.value ? '编辑终端应用配置' : '新增终端应用'));
const canSetPlatformShared = computed<boolean>(() =>
  isPlatformTenantWorkspace(tenantStore.activeTenantId),
);

const formRef = ref<FormInstance>();
const loadedDetail = ref<MemberClientVO | null>(null);

interface ClientFormState {
  channelType: MemberClientChannelType;
  clientName: string;
  appId: string;
  appSecret: string;
  publicConfigJson: string;
  platformShared: boolean;
  isDefault: boolean;
  enabled: boolean;
  remark: string;
}

const form = reactive<ClientFormState>({
  channelType: 'WECHAT_MP',
  clientName: '',
  appId: '',
  appSecret: '',
  publicConfigJson: '',
  platformShared: false,
  isDefault: false,
  enabled: true,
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

function validatePublicConfig(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  const errMsg = validateOptionalPublicConfigJson(value);
  if (errMsg) {
    callback(new Error(errMsg));
    return;
  }
  callback();
}

const formRules = computed<FormRules<ClientFormState>>(() => ({
  channelType: [{ required: true, message: '请选择终端渠道类型', trigger: 'change' }],
  clientName: [
    { required: true, whitespace: true, message: '请输入应用显示名称', trigger: 'blur' },
    { max: 120, message: '应用名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  appId: isEditMode.value
    ? []
    : [
        { required: true, whitespace: true, message: '请输入外部应用 AppID', trigger: 'blur' },
        { max: 64, message: 'AppID 长度不能超过 64 个字符', trigger: 'blur' },
      ],
  appSecret: isEditMode.value
    ? [{ max: 256, message: 'AppSecret 长度不能超过 256 个字符', trigger: 'blur' }]
    : [
        { required: true, whitespace: true, message: '新增终端应用必须填写 AppSecret', trigger: 'blur' },
        { max: 256, message: 'AppSecret 长度不能超过 256 个字符', trigger: 'blur' },
      ],
  publicConfigJson: [{ validator: validatePublicConfig, trigger: 'blur' }],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
}));

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  form.channelType = 'WECHAT_MP';
  form.clientName = '';
  form.appId = '';
  form.appSecret = '';
  form.publicConfigJson = '';
  form.platformShared = false;
  form.isDefault = false;
  form.enabled = true;
  form.remark = '';
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: MemberClientVO): void {
  loadedDetail.value = detail;
  form.channelType = (detail.channelType as MemberClientChannelType) || 'WECHAT_MP';
  form.clientName = detail.clientName ?? '';
  form.appId = detail.appId ?? '';
  // 编辑态密钥严格置空，绝不明文回显
  form.appSecret = '';
  form.publicConfigJson = detail.publicConfigJson ?? '';
  form.platformShared = detail.platformShared === 1;
  form.isDefault = detail.isDefault === 1;
  form.enabled = detail.status === 0;
  form.remark = detail.remark ?? '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.clientId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getMemberClientDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载终端应用详情失败，请关闭后重试',
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const trimmedPublicConfig = form.publicConfigJson.trim();
  const trimmedSecret = form.appSecret.trim();
  const trimmedRemark = form.remark.trim();

  try {
    if (!isEditMode.value) {
      const payload: MemberClientCreateRequest = {
        channelType: form.channelType,
        clientName: form.clientName.trim(),
        appId: form.appId.trim(),
        appSecret: trimmedSecret,
        publicConfigJson: trimmedPublicConfig || undefined,
        platformShared: canSetPlatformShared.value ? (form.platformShared ? 1 : 0) : 0,
        isDefault: form.isDefault ? 1 : 0,
        status: form.enabled ? 0 : 1,
        remark: trimmedRemark || null,
      };
      await createMemberClient(payload);
      ElMessage.success('已创建终端应用');
      emit('saved');
      return true;
    }

    const targetId = props.clientId?.trim();
    if (!targetId) {
      return false;
    }
    // 编辑态不传 channelType / appId，密钥留空时省略 appSecret 保留服务端原密文
    const payload: MemberClientUpdateRequest = {
      clientName: form.clientName.trim(),
      publicConfigJson: trimmedPublicConfig || undefined,
      isDefault: form.isDefault ? 1 : 0,
      remark: trimmedRemark || null,
    };
    if (trimmedSecret) {
      payload.appSecret = trimmedSecret;
    }
    if (canSetPlatformShared.value) {
      payload.platformShared = form.platformShared ? 1 : 0;
    }
    await updateMemberClient(targetId, payload);
    ElMessage.success('已保存终端应用配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      isEditMode.value ? '保存终端应用配置失败，请检查输入' : '创建终端应用失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.clientId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="600px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="member-client-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="member-client-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="7" animated />

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="116px"
      >
        <el-form-item label="渠道类型" prop="channelType">
          <div class="flex w-full flex-col gap-1">
            <el-select
              v-model="form.channelType"
              data-testid="member-client-channel-select"
              :disabled="isEditMode"
              class="w-full"
            >
              <el-option
                v-for="item in MEMBER_CLIENT_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
            <span v-if="isEditMode" class="text-xs text-ink-muted">
              渠道类型创建后已锁定，不支持修改。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="应用名称" prop="clientName">
          <el-input
            v-model="form.clientName"
            data-testid="member-client-name-input"
            maxlength="120"
            clearable
            placeholder="例如：门店官方商城小程序"
          />
        </el-form-item>

        <el-form-item label="应用 AppID" prop="appId">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.appId"
              data-testid="member-client-appid-input"
              :disabled="isEditMode"
              maxlength="64"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="例如：wx1234567890abcdef"
            />
            <span v-if="isEditMode" class="text-xs text-ink-muted">
              AppID 创建后已锁定，全局唯一且不支持修改。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="AppSecret" prop="appSecret">
          <div class="flex w-full flex-col gap-1.5">
            <div
              v-if="isEditMode"
              class="flex flex-wrap items-center gap-2 text-xs text-ink-secondary"
            >
              <el-tag
                data-testid="member-client-secret-masked"
                size="small"
                type="success"
                effect="plain"
              >
                当前掩码：{{ loadedDetail?.secretMasked || '已配置' }}
              </el-tag>
              <span class="text-ink-muted">留空提交代表保留原密文不覆盖；如需轮换请输入新密钥</span>
            </div>
            <el-input
              v-model="form.appSecret"
              data-testid="member-client-secret-input"
              type="password"
              show-password
              maxlength="256"
              autocomplete="new-password"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              :placeholder="
                isEditMode
                  ? '留空保留原密文不覆盖，输入新密钥将立即轮换'
                  : '请输入微信开发者后台 AppSecret（严格加密存储）'
              "
            />
          </div>
        </el-form-item>

        <el-form-item label="公开配置 JSON" prop="publicConfigJson">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.publicConfigJson"
              type="textarea"
              :rows="3"
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="可选，非敏感扩展参数 JSON 对象（如 {}）"
            />
            <span class="text-xs text-ink-muted">仅存放非敏感公开参数，严禁写入密钥或令牌。</span>
          </div>
        </el-form-item>

        <el-form-item
          v-if="canSetPlatformShared"
          data-testid="member-client-platform-shared-item"
          label="平台聚合共享"
          prop="platformShared"
        >
          <div class="flex flex-col gap-1">
            <el-switch
              v-model="form.platformShared"
              data-testid="member-client-platform-shared-switch"
              inline-prompt
              active-text="共享"
              inactive-text="独立"
            />
            <span class="text-xs text-ink-muted">
              仅平台默认租户（0）可见；开启后允许商家租户共用此聚合小程序入口换码。
            </span>
          </div>
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="渠道默认应用" prop="isDefault">
            <el-switch
              v-model="form.isDefault"
              inline-prompt
              active-text="默认"
              inactive-text="常规"
            />
          </el-form-item>

          <el-form-item v-if="!isEditMode" label="初始状态" prop="enabled">
            <el-switch
              v-model="form.enabled"
              inline-prompt
              active-text="启用"
              inactive-text="停用"
            />
          </el-form-item>
        </div>

        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="可选应用用途或上线说明"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="member-client-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存配置' : '创建应用' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
