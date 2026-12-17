<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import { getUserOptions, type UserOptionVO } from '@/api/system/user';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_QUOTA_SCOPE_OPTIONS,
  formatQuotaInputValue,
  parseOptionalQuotaInput,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  getAiModelOptions,
  upsertAiQuotaPolicy,
  type AiModelOptionVO,
  type AiQuotaPolicyVO,
  type AiQuotaScopeType,
} from '../api/ai';

/**
 * 双层硬配额策略编辑抽屉（留空 = 不限，`0` = 显式禁止，正整数 = 硬上限）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiQuotaPolicyDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 编辑目标策略（为空表示新建/幂等覆写）。 */
  targetPolicy?: AiQuotaPolicyVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const submitting = ref<boolean>(false);
const submitError = ref<string>('');
const modelOptions = ref<AiModelOptionVO[]>([]);
const userOptions = ref<UserOptionVO[]>([]);

const form = reactive<{
  scopeType: AiQuotaScopeType;
  targetUserId: string;
  modelId: string;
  dailyRequestLimit: string;
  dailyTokenLimit: string;
  monthlyRequestLimit: string;
  monthlyTokenLimit: string;
  userDefaultDailyRequestLimit: string;
  userDefaultDailyTokenLimit: string;
  userDefaultMonthlyRequestLimit: string;
  userDefaultMonthlyTokenLimit: string;
  enabled: boolean;
  remark: string;
}>({
  scopeType: 'TENANT_DEFAULT',
  targetUserId: '0',
  modelId: '0',
  dailyRequestLimit: '',
  dailyTokenLimit: '',
  monthlyRequestLimit: '',
  monthlyTokenLimit: '',
  userDefaultDailyRequestLimit: '',
  userDefaultDailyTokenLimit: '',
  userDefaultMonthlyRequestLimit: '',
  userDefaultMonthlyTokenLimit: '',
  enabled: true,
  remark: '',
});

async function loadOptions(): Promise<void> {
  const [modelsRes, usersRes] = await Promise.allSettled([
    getAiModelOptions(),
    getUserOptions(),
  ]);
  modelOptions.value = modelsRes.status === 'fulfilled' ? modelsRes.value : [];
  userOptions.value = usersRes.status === 'fulfilled' ? usersRes.value : [];
}

function initForm(): void {
  submitError.value = '';
  const p = props.targetPolicy;
  if (p) {
    form.scopeType = p.scopeType;
    form.targetUserId = p.targetUserId || '0';
    form.modelId = p.modelId || '0';
    form.dailyRequestLimit = formatQuotaInputValue(p.dailyRequestLimit);
    form.dailyTokenLimit = formatQuotaInputValue(p.dailyTokenLimit);
    form.monthlyRequestLimit = formatQuotaInputValue(p.monthlyRequestLimit);
    form.monthlyTokenLimit = formatQuotaInputValue(p.monthlyTokenLimit);
    form.userDefaultDailyRequestLimit = formatQuotaInputValue(p.userDefaultDailyRequestLimit);
    form.userDefaultDailyTokenLimit = formatQuotaInputValue(p.userDefaultDailyTokenLimit);
    form.userDefaultMonthlyRequestLimit = formatQuotaInputValue(p.userDefaultMonthlyRequestLimit);
    form.userDefaultMonthlyTokenLimit = formatQuotaInputValue(p.userDefaultMonthlyTokenLimit);
    form.enabled = p.status === 0;
    form.remark = p.remark ?? '';
    return;
  }
  form.scopeType = 'TENANT_DEFAULT';
  form.targetUserId = '0';
  form.modelId = '0';
  form.dailyRequestLimit = '';
  form.dailyTokenLimit = '';
  form.monthlyRequestLimit = '';
  form.monthlyTokenLimit = '';
  form.userDefaultDailyRequestLimit = '';
  form.userDefaultDailyTokenLimit = '';
  form.userDefaultMonthlyRequestLimit = '';
  form.userDefaultMonthlyTokenLimit = '';
  form.enabled = true;
  form.remark = '';
}

function parseFieldOrThrow(raw: string, label: string): number | null {
  const parsed = parseOptionalQuotaInput(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`${label}必须留空（不限）、填 0（禁止）或输入非负整数`);
  }
  return parsed;
}

async function handleSubmit(): Promise<void> {
  if (form.scopeType === 'USER_OVERRIDE' && (!form.targetUserId || form.targetUserId === '0')) {
    submitError.value = '用户覆写策略必须选择目标用户';
    return;
  }
  submitting.value = true;
  submitError.value = '';
  try {
    await upsertAiQuotaPolicy({
      scopeType: form.scopeType,
      targetUserId: form.scopeType === 'USER_OVERRIDE' ? form.targetUserId : '0',
      modelId: form.modelId || '0',
      dailyRequestLimit: parseFieldOrThrow(form.dailyRequestLimit, '每日请求上限'),
      dailyTokenLimit: parseFieldOrThrow(form.dailyTokenLimit, '每日 Token 上限'),
      monthlyRequestLimit: parseFieldOrThrow(form.monthlyRequestLimit, '每月请求上限'),
      monthlyTokenLimit: parseFieldOrThrow(form.monthlyTokenLimit, '每月 Token 上限'),
      ...(form.scopeType === 'TENANT_DEFAULT'
        ? {
            userDefaultDailyRequestLimit: parseFieldOrThrow(
              form.userDefaultDailyRequestLimit,
              '默认单用户日请求上限',
            ),
            userDefaultDailyTokenLimit: parseFieldOrThrow(
              form.userDefaultDailyTokenLimit,
              '默认单用户日 Token 上限',
            ),
            userDefaultMonthlyRequestLimit: parseFieldOrThrow(
              form.userDefaultMonthlyRequestLimit,
              '默认单用户月请求上限',
            ),
            userDefaultMonthlyTokenLimit: parseFieldOrThrow(
              form.userDefaultMonthlyTokenLimit,
              '默认单用户月 Token 上限',
            ),
          }
        : {}),
      status: form.enabled ? 0 : 1,
      remark: form.remark.trim() || undefined,
    });
    ElMessage.success('已保存配额策略');
    visible.value = false;
    emit('saved');
  } catch (error) {
    const msg = resolveAiErrorMessage(error, '保存配额策略失败');
    submitError.value = msg;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(msg);
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      initForm();
      void loadOptions();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="targetPolicy ? '编辑配额策略' : '新建 / 覆写配额策略'"
    size="580px"
    :confirm-loading="submitting"
    @confirm="handleSubmit"
  >
    <div data-testid="ai-quota-drawer" class="flex flex-col gap-3">
      <el-alert
        type="info"
        show-icon
        :closable="false"
        title="规则语义：留空表示不限制，填入 0 表示显式禁止调用，正整数表示硬上限；删除用户覆写即刻恢复租户默认基线。"
      />
      <FormErrorBanner :message="submitError" />
      <el-form :model="form" label-width="148px">
        <el-form-item label="策略作用域">
          <el-select v-model="form.scopeType" class="w-full" :disabled="Boolean(targetPolicy)">
            <el-option
              v-for="opt in AI_QUOTA_SCOPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.scopeType === 'USER_OVERRIDE'" label="目标用户">
          <el-select
            v-model="form.targetUserId"
            filterable
            class="w-full"
            placeholder="选择需覆写配额的用户"
            :disabled="Boolean(targetPolicy)"
          >
            <el-option
              v-for="u in userOptions"
              :key="u.userId"
              :label="`${u.nickname || u.username} (${u.username})`"
              :value="u.userId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="适用模型">
          <el-select v-model="form.modelId" class="w-full" :disabled="Boolean(targetPolicy)">
            <el-option label="全局汇总（全部模型）" value="0" />
            <el-option
              v-for="m in modelOptions"
              :key="m.id"
              :label="`${m.modelName} (${m.modelType})`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="每日请求上限">
          <el-input v-model="form.dailyRequestLimit" placeholder="留空不限 / 0 禁止 / 正整数" />
        </el-form-item>
        <el-form-item label="每日 Token 上限">
          <el-input v-model="form.dailyTokenLimit" placeholder="留空不限 / 0 禁止 / 正整数" />
        </el-form-item>
        <el-form-item label="每月请求上限">
          <el-input v-model="form.monthlyRequestLimit" placeholder="留空不限 / 0 禁止 / 正整数" />
        </el-form-item>
        <el-form-item label="每月 Token 上限">
          <el-input v-model="form.monthlyTokenLimit" placeholder="留空不限 / 0 禁止 / 正整数" />
        </el-form-item>
        <template v-if="form.scopeType === 'TENANT_DEFAULT'">
          <el-form-item label="单人日请求默认上限">
            <el-input
              v-model="form.userDefaultDailyRequestLimit"
              placeholder="留空不限 / 0 禁止 / 正整数"
            />
          </el-form-item>
          <el-form-item label="单人日 Token 默认上限">
            <el-input
              v-model="form.userDefaultDailyTokenLimit"
              placeholder="留空不限 / 0 禁止 / 正整数"
            />
          </el-form-item>
          <el-form-item label="单人月请求默认上限">
            <el-input
              v-model="form.userDefaultMonthlyRequestLimit"
              placeholder="留空不限 / 0 禁止 / 正整数"
            />
          </el-form-item>
          <el-form-item label="单人月 Token 默认上限">
            <el-input
              v-model="form.userDefaultMonthlyTokenLimit"
              placeholder="留空不限 / 0 禁止 / 正整数"
            />
          </el-form-item>
        </template>
        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item label="策略备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
      </el-form>
      <div class="flex justify-end">
        <el-button @click="visible = false">取消</el-button>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
