<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElSkeleton,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createOpenApp,
  getOpenAppDetail,
  updateOpenApp,
  type OpenAppCreateRequest,
  type OpenAppSecretCreatedVO,
  type OpenAppUpdateRequest,
  type OpenAppVO,
  type OpenPlatformScopeDefinition,
} from '../api/openPlatform';
import {
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  groupScopesByCategory,
} from '../openPlatformHelper';

/**
 * 开放应用新建与编辑抽屉（620px）：
 * 按服务端注册目录分组勾选授权 Scope，支持 IP/CIDR 白名单、单应用限流与授权有效期配置；
 * 编辑态顶部只读展示 AppKey 与脱敏密钥摘要，绝不出现密钥明文。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenAppFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标应用主键。 */
  appId?: string;
  /** 服务端注册的可用 Scope 目录。 */
  scopes: readonly OpenPlatformScopeDefinition[];
  /** Scope 目录加载状态。 */
  scopesLoading?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', secret: OpenAppSecretCreatedVO): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loadedDetail = ref<OpenAppVO | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface OpenAppFormState {
  appName: string;
  scopes: string[];
  ipWhitelist: string;
  rateLimitPerMinute: number | undefined;
  expireTime: string;
  remark: string;
}

const form = reactive<OpenAppFormState>({
  appName: '',
  scopes: [],
  ipWhitelist: '',
  rateLimitPerMinute: undefined,
  expireTime: '',
  remark: '',
});

const groupedScopes = computed(() => groupScopesByCategory(props.scopes));
const drawerTitle = computed<string>(() =>
  props.mode === 'create' ? '新建开放应用' : '编辑开放应用',
);

const formRules: FormRules<OpenAppFormState> = {
  appName: [
    { required: true, message: '请输入应用名称', trigger: 'blur' },
    { max: 120, message: '应用名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  scopes: [
    {
      type: 'array',
      required: true,
      min: 1,
      message: '请至少勾选一个开放平台 API Scope',
      trigger: 'change',
    },
  ],
  ipWhitelist: [
    { max: 2000, message: 'IP 白名单长度不能超过 2000 个字符', trigger: 'blur' },
  ],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  form.appName = '';
  form.scopes = [];
  form.ipWhitelist = '';
  form.rateLimitPerMinute = undefined;
  form.expireTime = '';
  form.remark = '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (props.mode === 'create') {
    if (props.scopes.length === 1 && props.scopes[0]) {
      form.scopes = [props.scopes[0].scope];
    }
    return;
  }
  const targetId = props.appId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getOpenAppDetail(targetId),
    onLoaded: detail => {
      loadedDetail.value = detail;
      form.appName = detail.appName ?? '';
      form.scopes = [...(detail.scopes ?? [])];
      form.ipWhitelist = detail.ipWhitelist ?? '';
      form.rateLimitPerMinute = detail.rateLimitPerMinute ?? undefined;
      form.expireTime = detail.expireTime ?? '';
      form.remark = detail.remark ?? '';
    },
    errorFallback: '加载开放应用详情失败，请关闭重试',
  });
}

function buildPayload(): OpenAppCreateRequest & OpenAppUpdateRequest {
  const trimmedWhitelist = form.ipWhitelist.trim();
  const trimmedExpireTime = form.expireTime.trim();
  const trimmedRemark = form.remark.trim();
  return {
    appName: form.appName.trim(),
    scopes: [...form.scopes],
    ipWhitelist: trimmedWhitelist || undefined,
    rateLimitPerMinute:
      typeof form.rateLimitPerMinute === 'number' && Number.isFinite(form.rateLimitPerMinute)
        ? Math.trunc(form.rateLimitPerMinute)
        : null,
    expireTime: trimmedExpireTime || null,
    remark: trimmedRemark || undefined,
  };
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const payload = buildPayload();
  try {
    if (props.mode === 'create') {
      const created = await createOpenApp(payload);
      emit('created', created);
      return true;
    }
    const targetId = props.appId?.trim();
    if (!targetId) {
      return false;
    }
    await updateOpenApp(targetId, payload);
    ElMessage.success('已更新开放应用配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      props.mode === 'create' ? '创建开放应用失败，请检查输入' : '保存开放应用失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.appId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="620px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="open-app-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="open-app-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

      <div v-else class="flex flex-col gap-3">
        <div
          v-if="mode === 'edit' && loadedDetail"
          data-testid="open-app-form-readonly-meta"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
        >
          <span class="inline-flex items-center gap-1.5">
            <span>AppKey：</span>
            <code class="font-mono-data text-ink">{{ loadedDetail.appKey }}</code>
          </span>
          <span class="inline-flex items-center gap-2">
            <span>脱敏密钥：</span>
            <code class="font-mono-data text-ink">{{ loadedDetail.secretMasked }}</code>
            <el-tag size="small" type="info" effect="plain">
              {{ loadedDetail.signAlgorithm }}
            </el-tag>
          </span>
        </div>

        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :validate-on-rule-change="false"
          label-width="116px"
        >
          <el-form-item label="应用名称" prop="appName">
            <el-input
              v-model="form.appName"
              data-testid="open-app-name-input"
              maxlength="120"
              clearable
              placeholder="例如：ERP 供应链同步对接"
            />
          </el-form-item>

          <el-form-item label="授权 Scope" prop="scopes">
            <div class="flex w-full flex-col gap-2">
              <el-skeleton v-if="scopesLoading" :rows="3" animated />
              <el-alert
                v-else-if="groupedScopes.length === 0"
                type="info"
                :closable="false"
                show-icon
                title="暂未加载到服务端注册的 Scope 目录，请刷新后重试"
              />
              <el-checkbox-group
                v-else
                v-model="form.scopes"
                data-testid="open-app-scopes-group"
                class="flex flex-col gap-2"
              >
                <div
                  v-for="group in groupedScopes"
                  :key="group.group"
                  class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-2.5"
                >
                  <div class="mb-1.5 text-xs font-medium text-ink-secondary">
                    {{ group.group }}
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <el-checkbox
                      v-for="item in group.items"
                      :key="item.scope"
                      :value="item.scope"
                      class="!mr-0 !h-auto items-start"
                    >
                      <div class="flex flex-col leading-snug">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="text-[13px] text-ink">{{ item.label }}</span>
                          <code
                            class="rounded bg-surface px-1.5 py-0.5 font-mono-data text-[11px] text-ink-secondary"
                          >
                            {{ item.scope }}
                          </code>
                        </div>
                        <span
                          v-if="item.description"
                          class="text-xs text-ink-secondary whitespace-normal"
                        >
                          {{ item.description }}
                        </span>
                      </div>
                    </el-checkbox>
                  </div>
                </div>
              </el-checkbox-group>
            </div>
          </el-form-item>

          <el-form-item label="IP 白名单" prop="ipWhitelist">
            <div class="flex w-full flex-col gap-1">
              <el-input
                v-model="form.ipWhitelist"
                data-testid="open-app-ip-whitelist-input"
                type="textarea"
                :rows="3"
                maxlength="2000"
                placeholder="可选，支持单个 IP 或 CIDR 网段（如 192.168.10.0/24），多个用逗号或换行分隔；留空不限制"
              />
            </div>
          </el-form-item>

          <el-form-item label="每分钟限流" prop="rateLimitPerMinute">
            <el-input-number
              v-model="form.rateLimitPerMinute"
              data-testid="open-app-rate-limit-input"
              :min="1"
              :max="1000000"
              :step="50"
              controls-position="right"
              class="w-full"
              :placeholder="`留空回落全局默认 ${DEFAULT_RATE_LIMIT_PER_MINUTE} 次/分钟`"
            />
          </el-form-item>

          <el-form-item label="授权有效期" prop="expireTime">
            <el-date-picker
              v-model="form.expireTime"
              data-testid="open-app-expire-time-picker"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              clearable
              class="w-full"
              placeholder="留空表示长期有效"
            />
          </el-form-item>

          <el-form-item label="备注说明" prop="remark">
            <el-input
              v-model="form.remark"
              data-testid="open-app-remark-input"
              type="textarea"
              :rows="2"
              maxlength="500"
              show-word-limit
              placeholder="可选，记录合作方联系人或系统用途"
            />
          </el-form-item>
        </el-form>
      </div>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="open-app-form-submit"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ mode === 'create' ? '创建并签发密钥' : '保存修改' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
