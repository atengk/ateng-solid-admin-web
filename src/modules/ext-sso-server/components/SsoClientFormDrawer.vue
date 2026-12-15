<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElCheckbox,
  ElCheckboxGroup,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElRadioButton,
  ElRadioGroup,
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
  createSsoClient,
  getSsoClientDetail,
  updateSsoClient,
  type SsoClientCreateRequest,
  type SsoClientSecretOnceVO,
  type SsoClientType,
  type SsoClientUpdateRequest,
  type SsoClientVO,
} from '../api/sso-server';
import {
  CLIENT_ID_PATTERN,
  MAX_ACCESS_TTL_SECONDS,
  MAX_REFRESH_TTL_SECONDS,
  MAX_SSO_SCOPE_ITEMS,
  MAX_SSO_SCOPE_LENGTH,
  MIN_ACCESS_TTL_SECONDS,
  MIN_REFRESH_TTL_SECONDS,
  SSO_AUTH_METHOD_OPTIONS,
  SSO_CLIENT_TYPE_OPTIONS,
  SSO_GRANT_TYPE_OPTIONS,
  STANDARD_OIDC_SCOPES,
  formatMultiLineEntries,
  mergeClientAllowedScopes,
  parseMultiLineEntries,
  resolveClientTypeMeta,
  validateExactUriList,
  validateLogoUrl,
  validateOriginList,
} from '../ssoServerHelper';

/**
 * OIDC 客户端新增与编辑抽屉（640px）：
 * 严格执行 `CONFIDENTIAL` / `PUBLIC` 约束联动（公开端强锁 `authMethods=["none"]`、`requirePkce=true`、
 * 禁用 `client_credentials`），平台默认租户视角独占渲染 `allowCrossTenant` 开关。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoClientFormDrawer' });

const STANDARD_SCOPE_SET = new Set<string>(STANDARD_OIDC_SCOPES.map(item => item.scope));

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 表单操作模式（create=新建，edit=编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的客户端主键。 */
  clientRecordId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', payload: SsoClientSecretOnceVO): void;
  (e: 'saved', client: SsoClientVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const tenantStore = useTenantStore();
const formRef = ref<FormInstance>();
const loadedDetail = ref<SsoClientVO | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface SsoClientFormState {
  clientId: string;
  clientName: string;
  clientType: SsoClientType;
  tokenEndpointAuthMethods: string[];
  authorizedGrantTypes: string[];
  redirectUrisText: string;
  postLogoutRedirectUrisText: string;
  allowedOriginsText: string;
  standardScopes: string[];
  extraScopesText: string;
  requirePkce: boolean;
  autoApprove: boolean;
  allowCrossTenant: boolean;
  accessTokenTtlSeconds: number | undefined;
  idTokenTtlSeconds: number | undefined;
  refreshTokenTtlSeconds: number | undefined;
  logoUrl: string;
  description: string;
}

const form = reactive<SsoClientFormState>({
  clientId: '',
  clientName: '',
  clientType: 'CONFIDENTIAL',
  tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
  authorizedGrantTypes: ['authorization_code', 'refresh_token'],
  redirectUrisText: '',
  postLogoutRedirectUrisText: '',
  allowedOriginsText: '',
  standardScopes: ['openid', 'profile'],
  extraScopesText: '',
  requirePkce: true,
  autoApprove: false,
  allowCrossTenant: false,
  accessTokenTtlSeconds: undefined,
  idTokenTtlSeconds: undefined,
  refreshTokenTtlSeconds: undefined,
  logoUrl: '',
  description: '',
});

const drawerTitle = computed<string>(() =>
  props.mode === 'create' ? '新建 OIDC 客户端' : '编辑 OIDC 客户端',
);

const isPublicClient = computed<boolean>(() => form.clientType === 'PUBLIC');
const canConfigureCrossTenant = computed<boolean>(
  () => tenantStore.activeTenantId === '0' && !tenantStore.isObservingTenant,
);

function applyClientTypeConstraints(type: SsoClientType): void {
  if (type === 'PUBLIC') {
    form.tokenEndpointAuthMethods = ['none'];
    form.requirePkce = true;
    form.authorizedGrantTypes = form.authorizedGrantTypes.filter(
      item => item !== 'client_credentials',
    );
    if (form.authorizedGrantTypes.length === 0) {
      form.authorizedGrantTypes = ['authorization_code'];
    }
    return;
  }

  const confidentialMethods = form.tokenEndpointAuthMethods.filter(
    item => item === 'client_secret_basic' || item === 'client_secret_post',
  );
  form.tokenEndpointAuthMethods =
    confidentialMethods.length > 0
      ? confidentialMethods
      : ['client_secret_basic', 'client_secret_post'];
}

watch(
  () => form.clientType,
  nextType => {
    applyClientTypeConstraints(nextType);
  },
);

const formRules: FormRules<SsoClientFormState> = {
  clientId: [
    {
      validator: (_rule, value: string, callback) => {
        if (props.mode === 'edit') {
          callback();
          return;
        }
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback();
          return;
        }
        if (!CLIENT_ID_PATTERN.test(trimmed)) {
          callback(new Error('须以字母或数字开头，3~64 位，仅含字母/数字/./_/-'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  clientName: [
    { required: true, message: '请输入客户端应用名称', trigger: 'blur' },
    { max: 120, message: '客户端名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  authorizedGrantTypes: [
    {
      type: 'array',
      required: true,
      min: 1,
      message: '请至少选择一种授权模式',
      trigger: 'change',
    },
  ],
  tokenEndpointAuthMethods: [
    {
      validator: (_rule, value: string[], callback) => {
        if (form.clientType === 'PUBLIC') {
          callback();
          return;
        }
        if (!Array.isArray(value) || value.length === 0) {
          callback(new Error('机密客户端至少须保留一种令牌认证方式'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  redirectUrisText: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        const list = parseMultiLineEntries(value ?? '');
        const err = validateExactUriList(list, { required: true, label: '回调地址 (Redirect URI)' });
        if (err) {
          callback(new Error(err));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  postLogoutRedirectUrisText: [
    {
      validator: (_rule, value: string, callback) => {
        const list = parseMultiLineEntries(value ?? '');
        const err = validateExactUriList(list, {
          required: false,
          label: '登出回调地址 (Post-Logout Redirect URI)',
        });
        if (err) {
          callback(new Error(err));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  allowedOriginsText: [
    {
      validator: (_rule, value: string, callback) => {
        const list = parseMultiLineEntries(value ?? '');
        const err = validateOriginList(list);
        if (err) {
          callback(new Error(err));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  standardScopes: [
    {
      validator: (_rule, _value, callback) => {
        const merged = mergeClientAllowedScopes(form.standardScopes, form.extraScopesText);
        if (merged.length === 0) {
          callback(new Error('请至少配置一个允许请求的 Scope'));
          return;
        }
        if (merged.length > MAX_SSO_SCOPE_ITEMS) {
          callback(new Error(`Scope 数量不能超过 ${MAX_SSO_SCOPE_ITEMS} 个`));
          return;
        }
        const invalid = merged.find(item => item.length > MAX_SSO_SCOPE_LENGTH);
        if (invalid) {
          callback(new Error(`单个 Scope 长度不能超过 ${MAX_SSO_SCOPE_LENGTH} 字符`));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  logoUrl: [
    {
      validator: (_rule, value: string, callback) => {
        const err = validateLogoUrl(value);
        if (err) {
          callback(new Error(err));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  description: [{ max: 512, message: '应用简介长度不能超过 512 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  form.clientId = '';
  form.clientName = '';
  form.clientType = 'CONFIDENTIAL';
  form.tokenEndpointAuthMethods = ['client_secret_basic', 'client_secret_post'];
  form.authorizedGrantTypes = ['authorization_code', 'refresh_token'];
  form.redirectUrisText = '';
  form.postLogoutRedirectUrisText = '';
  form.allowedOriginsText = '';
  form.standardScopes = ['openid', 'profile'];
  form.extraScopesText = '';
  form.requirePkce = true;
  form.autoApprove = false;
  form.allowCrossTenant = false;
  form.accessTokenTtlSeconds = undefined;
  form.idTokenTtlSeconds = undefined;
  form.refreshTokenTtlSeconds = undefined;
  form.logoUrl = '';
  form.description = '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (props.mode === 'create') {
    return;
  }
  const targetId = props.clientRecordId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getSsoClientDetail(targetId),
    onLoaded: detail => {
      loadedDetail.value = detail;
      form.clientId = detail.clientId;
      form.clientName = detail.clientName;
      form.clientType = detail.clientType;
      form.tokenEndpointAuthMethods = [...detail.tokenEndpointAuthMethods];
      form.authorizedGrantTypes = [...detail.authorizedGrantTypes];
      form.redirectUrisText = formatMultiLineEntries(detail.redirectUris);
      form.postLogoutRedirectUrisText = formatMultiLineEntries(detail.postLogoutRedirectUris);
      form.allowedOriginsText = formatMultiLineEntries(detail.allowedOrigins);
      const standard: string[] = [];
      const extra: string[] = [];
      for (const scope of detail.allowedScopes) {
        if (STANDARD_SCOPE_SET.has(scope)) {
          standard.push(scope);
        } else {
          extra.push(scope);
        }
      }
      form.standardScopes = standard;
      form.extraScopesText = extra.join(', ');
      form.requirePkce = detail.clientType === 'PUBLIC' ? true : Boolean(detail.requirePkce);
      form.autoApprove = Boolean(detail.autoApprove);
      form.allowCrossTenant = canConfigureCrossTenant.value ? Boolean(detail.allowCrossTenant) : false;
      form.accessTokenTtlSeconds = detail.accessTokenTtlSeconds ?? undefined;
      form.idTokenTtlSeconds = detail.idTokenTtlSeconds ?? undefined;
      form.refreshTokenTtlSeconds = detail.refreshTokenTtlSeconds ?? undefined;
      form.logoUrl = detail.logoUrl ?? '';
      form.description = detail.description ?? '';
      applyClientTypeConstraints(detail.clientType);
    },
    errorFallback: '加载客户端详情失败，请关闭重试',
  });
}

function buildCreatePayload(): SsoClientCreateRequest {
  const effectiveType = form.clientType;
  const authMethods =
    effectiveType === 'PUBLIC' ? ['none'] : [...form.tokenEndpointAuthMethods];
  const grantTypes =
    effectiveType === 'PUBLIC'
      ? form.authorizedGrantTypes.filter(item => item !== 'client_credentials')
      : [...form.authorizedGrantTypes];
  return {
    clientId: form.clientId.trim() || undefined,
    clientName: form.clientName.trim(),
    clientType: effectiveType,
    tokenEndpointAuthMethods: authMethods,
    authorizedGrantTypes: grantTypes,
    redirectUris: parseMultiLineEntries(form.redirectUrisText),
    postLogoutRedirectUris: parseMultiLineEntries(form.postLogoutRedirectUrisText),
    allowedOrigins: parseMultiLineEntries(form.allowedOriginsText),
    allowedScopes: mergeClientAllowedScopes(form.standardScopes, form.extraScopesText),
    requirePkce: effectiveType === 'PUBLIC' ? true : form.requirePkce,
    autoApprove: form.autoApprove,
    allowCrossTenant: canConfigureCrossTenant.value ? form.allowCrossTenant : false,
    accessTokenTtlSeconds: form.accessTokenTtlSeconds ?? null,
    idTokenTtlSeconds: form.idTokenTtlSeconds ?? null,
    refreshTokenTtlSeconds: form.refreshTokenTtlSeconds ?? null,
    logoUrl: form.logoUrl.trim() || undefined,
    description: form.description.trim() || undefined,
  };
}

function buildUpdatePayload(): SsoClientUpdateRequest {
  const base = buildCreatePayload();
  return {
    clientName: base.clientName,
    tokenEndpointAuthMethods: base.tokenEndpointAuthMethods,
    authorizedGrantTypes: base.authorizedGrantTypes,
    redirectUris: base.redirectUris,
    postLogoutRedirectUris: base.postLogoutRedirectUris,
    allowedOrigins: base.allowedOrigins,
    allowedScopes: base.allowedScopes,
    requirePkce: base.requirePkce,
    autoApprove: base.autoApprove,
    allowCrossTenant: base.allowCrossTenant,
    accessTokenTtlSeconds: base.accessTokenTtlSeconds,
    idTokenTtlSeconds: base.idTokenTtlSeconds,
    refreshTokenTtlSeconds: base.refreshTokenTtlSeconds,
    logoUrl: base.logoUrl,
    description: base.description,
    version: loadedDetail.value?.version,
  };
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      const created = await createSsoClient(buildCreatePayload());
      emit('created', created);
      return true;
    }
    const targetId = props.clientRecordId?.trim();
    if (!targetId) {
      return false;
    }
    const updated = await updateSsoClient(targetId, buildUpdatePayload());
    ElMessage.success('已更新客户端应用配置');
    emit('saved', updated);
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      props.mode === 'create' ? '创建客户端失败，请检查输入' : '保存客户端配置失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.clientRecordId] as const,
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
    size="640px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="sso-client-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="sso-client-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

      <div v-else class="flex flex-col gap-3">
        <!-- 编辑态不可变标识与脱敏密钥摘要 -->
        <div
          v-if="mode === 'edit' && loadedDetail"
          data-testid="sso-client-form-readonly-meta"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
        >
          <span class="inline-flex items-center gap-1.5">
            <span>Client ID：</span>
            <code class="font-mono-data text-ink">{{ loadedDetail.clientId }}</code>
          </span>
          <span class="inline-flex items-center gap-2">
            <el-tag
              size="small"
              :type="resolveClientTypeMeta(loadedDetail.clientType).tagType"
              :effect="resolveClientTypeMeta(loadedDetail.clientType).effect"
            >
              {{ resolveClientTypeMeta(loadedDetail.clientType).label }}
            </el-tag>
            <code v-if="loadedDetail.secretMask" class="font-mono-data text-ink">
              {{ loadedDetail.secretMask }}
            </code>
            <span v-else class="text-ink-muted">公开客户端无密钥</span>
          </span>
        </div>

        <el-form ref="formRef" :model="form" :rules="formRules" label-position="top">
          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="应用名称" prop="clientName">
              <el-input
                v-model="form.clientName"
                data-testid="sso-client-form-name"
                maxlength="120"
                placeholder="例如：企业研发协作门户"
              />
            </el-form-item>

            <el-form-item v-if="mode === 'create'" label="自定义 Client ID（可选）" prop="clientId">
              <el-input
                v-model="form.clientId"
                data-testid="sso-client-form-client-id"
                maxlength="64"
                class="font-mono-data"
                placeholder="留空自动生成 ssocli_ 前缀标识"
              />
            </el-form-item>
          </div>

          <el-form-item v-if="mode === 'create'" label="客户端类型" prop="clientType">
            <el-radio-group
              v-model="form.clientType"
              data-testid="sso-client-form-type"
            >
              <el-radio-button
                v-for="item in SSO_CLIENT_TYPE_OPTIONS"
                :key="item.value"
                :value="item.value"
                :data-testid="`sso-client-form-type-${item.value}`"
              >
                {{ item.label }}
              </el-radio-button>
            </el-radio-group>
          </el-form-item>

          <el-form-item label="令牌端点认证方式" prop="tokenEndpointAuthMethods">
            <div v-if="isPublicClient" data-testid="sso-client-form-auth-locked" class="text-xs text-ink-secondary">
              <el-tag size="small" type="info" effect="plain" class="font-mono-data">none</el-tag>
              <span class="ml-2">公开客户端强锁无密钥认证（none），仅凭 PKCE 校验身份</span>
            </div>
            <el-checkbox-group
              v-else
              v-model="form.tokenEndpointAuthMethods"
              data-testid="sso-client-form-auth-methods"
            >
              <el-checkbox
                v-for="item in SSO_AUTH_METHOD_OPTIONS"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-checkbox>
            </el-checkbox-group>
          </el-form-item>

          <el-form-item label="授权模式 (Grant Types)" prop="authorizedGrantTypes">
            <el-checkbox-group
              v-model="form.authorizedGrantTypes"
              data-testid="sso-client-form-grant-types"
            >
              <el-checkbox
                v-for="item in SSO_GRANT_TYPE_OPTIONS"
                :key="item.value"
                :value="item.value"
                :disabled="isPublicClient && item.value === 'client_credentials'"
                :data-testid="`sso-client-form-grant-${item.value}`"
              >
                {{ item.label }}
              </el-checkbox>
            </el-checkbox-group>
          </el-form-item>

          <el-form-item label="回调地址 Redirect URIs（每行一条精确地址）" prop="redirectUrisText">
            <el-input
              v-model="form.redirectUrisText"
              data-testid="sso-client-form-redirect-uris"
              type="textarea"
              :rows="3"
              class="font-mono-data"
              placeholder="https://app.example.com/oidc/callback"
            />
          </el-form-item>

          <el-form-item
            label="登出回调地址 Post-Logout Redirect URIs（可选，每行一条）"
            prop="postLogoutRedirectUrisText"
          >
            <el-input
              v-model="form.postLogoutRedirectUrisText"
              data-testid="sso-client-form-logout-uris"
              type="textarea"
              :rows="2"
              class="font-mono-data"
              placeholder="https://app.example.com/logout-callback"
            />
          </el-form-item>

          <el-form-item
            label="允许跨域来源 CORS Origins（可选，仅精确 Origin 不含路径，每行一条）"
            prop="allowedOriginsText"
          >
            <el-input
              v-model="form.allowedOriginsText"
              data-testid="sso-client-form-origins"
              type="textarea"
              :rows="2"
              class="font-mono-data"
              placeholder="https://app.example.com"
            />
          </el-form-item>

          <el-form-item label="允许请求的 Scope" prop="standardScopes">
            <div class="flex w-full flex-col gap-2">
              <el-checkbox-group
                v-model="form.standardScopes"
                data-testid="sso-client-form-scopes"
              >
                <el-checkbox
                  v-for="item in STANDARD_OIDC_SCOPES"
                  :key="item.scope"
                  :value="item.scope"
                >
                  {{ item.scope }}
                </el-checkbox>
              </el-checkbox-group>
              <el-input
                v-model="form.extraScopesText"
                data-testid="sso-client-form-extra-scopes"
                class="font-mono-data"
                placeholder="可选额外自定义 Scope，多个用逗号或空格分隔"
              />
            </div>
          </el-form-item>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-3">
            <el-form-item label="强制 PKCE (S256)">
              <el-switch
                v-model="form.requirePkce"
                data-testid="sso-client-form-pkce"
                :disabled="isPublicClient"
                inline-prompt
                active-text="强制"
                inactive-text="可选"
              />
            </el-form-item>

            <el-form-item label="跳过同意确认">
              <el-switch
                v-model="form.autoApprove"
                data-testid="sso-client-form-auto-approve"
                inline-prompt
                active-text="自动"
                inactive-text="确认"
              />
            </el-form-item>

            <el-form-item v-if="canConfigureCrossTenant" label="允许跨租户登录">
              <el-switch
                v-model="form.allowCrossTenant"
                data-testid="sso-client-form-cross-tenant"
                inline-prompt
                active-text="允许"
                inactive-text="隔离"
              />
            </el-form-item>
          </div>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-3">
            <el-form-item label="Access Token TTL (秒)">
              <el-input-number
                v-model="form.accessTokenTtlSeconds"
                :min="MIN_ACCESS_TTL_SECONDS"
                :max="MAX_ACCESS_TTL_SECONDS"
                :step="60"
                controls-position="right"
                placeholder="默认 3600"
                class="!w-full"
              />
            </el-form-item>

            <el-form-item label="ID Token TTL (秒)">
              <el-input-number
                v-model="form.idTokenTtlSeconds"
                :min="MIN_ACCESS_TTL_SECONDS"
                :max="MAX_ACCESS_TTL_SECONDS"
                :step="60"
                controls-position="right"
                placeholder="默认 3600"
                class="!w-full"
              />
            </el-form-item>

            <el-form-item label="Refresh Token TTL (秒)">
              <el-input-number
                v-model="form.refreshTokenTtlSeconds"
                :min="MIN_REFRESH_TTL_SECONDS"
                :max="MAX_REFRESH_TTL_SECONDS"
                :step="300"
                controls-position="right"
                placeholder="默认 604800"
                class="!w-full"
              />
            </el-form-item>
          </div>

          <el-form-item label="应用图标 URL（可选）" prop="logoUrl">
            <el-input
              v-model="form.logoUrl"
              data-testid="sso-client-form-logo"
              maxlength="512"
              placeholder="https://app.example.com/logo.png 或 /logo.png"
            />
          </el-form-item>

          <el-form-item label="应用简介（可选）" prop="description">
            <el-input
              v-model="form.description"
              data-testid="sso-client-form-description"
              type="textarea"
              :rows="2"
              maxlength="512"
              show-word-limit
              placeholder="展示在授权确认页中的应用说明文案"
            />
          </el-form-item>
        </el-form>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
