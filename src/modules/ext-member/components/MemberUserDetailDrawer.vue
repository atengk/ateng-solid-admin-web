<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAvatar,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useAuthStore } from '@/stores/auth';
import {
  getMemberUserDetail,
  updateMemberUser,
  type MemberAdminDetailVO,
  type MemberIdentityVO,
} from '../api/member';
import {
  MEMBER_PERMS,
  copyTextToClipboard,
  resolveClientChannelMeta,
  resolveGenderLabel,
  resolveMemberAvatarFallback,
  resolveRegisterChannelMeta,
} from '../memberHelper';

/**
 * 后台 C 端会员详情与客服资料编辑抽屉（720px）：
 * 遵循 ADR-0007 展示明文手机号供客服核验，并附带只读渠道身份绑定子表；
 * 仅开放昵称与客服备注编辑，禁止修改手机号与会员编号。
 *
 * @author Ateng
 * @since 2026-12-24
 */
defineOptions({ name: 'MemberUserDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标会员主键 ID。 */
  memberId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'updated'): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const canUpdateMember = computed<boolean>(() => authStore.hasPermission(MEMBER_PERMS.USER_UPDATE));

const formRef = ref<FormInstance>();
const detail = ref<MemberAdminDetailVO | null>(null);
const saving = ref<boolean>(false);

const form = reactive({
  nickname: '',
  remark: '',
});

const formRules: FormRules<typeof form> = {
  nickname: [
    { required: true, whitespace: true, message: '请输入会员昵称', trigger: 'blur' },
    { max: 64, message: '会员昵称长度不能超过 64 个字符', trigger: 'blur' },
  ],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
};

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

function asIdentityRow(row: unknown): MemberIdentityVO {
  return row as MemberIdentityVO;
}

function syncFormFromDetail(data: MemberAdminDetailVO): void {
  detail.value = data;
  form.nickname = data.nickname ?? '';
  form.remark = data.remark ?? '';
  formRef.value?.clearValidate();
}

async function loadMemberDetail(): Promise<void> {
  const targetId = props.memberId?.trim();
  if (!targetId) {
    detail.value = null;
    return;
  }
  await runDetailLoad({
    loader: () => getMemberUserDetail(targetId),
    onLoaded: syncFormFromDetail,
    errorFallback: '加载会员详情失败，请关闭后重试',
  });
}

function handleClosed(): void {
  resetDialogState();
  detail.value = null;
  saving.value = false;
  form.nickname = '';
  form.remark = '';
  formRef.value?.clearValidate();
}

async function handleCopyPhone(): Promise<void> {
  const phone = detail.value?.phone?.trim();
  if (!phone) {
    return;
  }
  const ok = await copyTextToClipboard(phone);
  if (ok) {
    ElMessage.success('已复制会员手机号');
  } else {
    ElMessage.warning('剪贴板不可用，请手动选择复制手机号');
  }
}

async function handleSaveProfile(): Promise<void> {
  if (!detail.value || !canUpdateMember.value || saving.value) {
    return;
  }
  if (formRef.value) {
    try {
      await formRef.value.validate();
    } catch {
      return;
    }
  }
  const trimmedNickname = form.nickname.trim();
  if (!trimmedNickname) {
    return;
  }
  saving.value = true;
  submitError.value = '';
  try {
    const updated = await updateMemberUser(detail.value.id, {
      nickname: trimmedNickname,
      remark: form.remark.trim() || null,
    });
    syncFormFromDetail(updated);
    ElMessage.success('已保存会员资料');
    emit('updated');
  } catch (error) {
    recordSubmitError(error, '保存会员资料失败，请检查输入后重试');
  } finally {
    saving.value = false;
  }
}

watch(
  () => [props.modelValue, props.memberId] as const,
  ([opened]) => {
    if (opened) {
      void loadMemberDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="会员详情"
    size="720px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="member-user-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="member-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <template v-else-if="detail">
        <!-- 顶部概要卡 -->
        <div
          class="flex flex-wrap items-center gap-4 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <el-avatar :size="48" :src="detail.avatarUrl || undefined">
            {{ resolveMemberAvatarFallback(detail.nickname) }}
          </el-avatar>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-base font-semibold text-ink">{{ detail.nickname }}</span>
              <el-tag
                size="small"
                :type="detail.status === 0 ? 'success' : 'danger'"
                effect="light"
              >
                {{ detail.status === 0 ? '正常' : '停用' }}
              </el-tag>
              <el-tag
                size="small"
                :type="resolveRegisterChannelMeta(detail.registerChannel).tagType"
                :effect="resolveRegisterChannelMeta(detail.registerChannel).effect"
              >
                {{ resolveRegisterChannelMeta(detail.registerChannel).label }}
              </el-tag>
            </div>
            <span class="font-mono-data text-xs text-ink-secondary">
              会员编号：{{ detail.memberNo }}
            </span>
          </div>
        </div>

        <!-- 基础档案信息（ADR-0007 详情明文手机号） -->
        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">基础档案</h3>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="会员 ID">
              <span class="font-mono-data text-xs text-ink-secondary">{{ detail.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="会员编号">
              <span class="font-mono-data text-xs text-ink">{{ detail.memberNo }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="明文手机号（客服核验）">
              <div class="flex items-center gap-2">
                <span data-testid="member-detail-phone" class="font-mono-data text-xs text-ink">
                  {{ detail.phone || '未绑定' }}
                </span>
                <el-button
                  v-if="detail.phone"
                  native-type="button"
                  type="primary"
                  link
                  size="small"
                  :icon="CopyDocument"
                  aria-label="复制会员手机号"
                  @click="handleCopyPhone"
                >
                  复制
                </el-button>
              </div>
            </el-descriptions-item>
            <el-descriptions-item label="性别">
              <span class="text-xs text-ink">{{ resolveGenderLabel(detail.gender) }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="注册渠道">
              <span class="text-xs text-ink">
                {{ resolveRegisterChannelMeta(detail.registerChannel).label }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="注册时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.createTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="最近登录时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.lastLoginTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="最近登录 IP">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{ detail.lastLoginIp || '--' }}
              </span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <!-- 昵称与客服备注编辑区 -->
        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">昵称与客服备注</h3>
          <el-form
            v-if="canUpdateMember"
            ref="formRef"
            :model="form"
            :rules="formRules"
            label-width="96px"
            class="rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
            @submit.prevent="handleSaveProfile"
          >
            <el-form-item label="会员昵称" prop="nickname">
              <el-input
                v-model="form.nickname"
                data-testid="member-detail-nickname-input"
                maxlength="64"
                clearable
                placeholder="请输入会员显示昵称"
              />
            </el-form-item>
            <el-form-item label="客服备注" prop="remark">
              <el-input
                v-model="form.remark"
                data-testid="member-detail-remark-input"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="仅后台客服可见的内部跟进说明"
              />
            </el-form-item>
            <div class="flex justify-end">
              <el-button
                data-testid="member-detail-save-btn"
                native-type="button"
                type="primary"
                :loading="saving"
                @click="handleSaveProfile"
              >
                保存会员资料
              </el-button>
            </div>
          </el-form>
          <div
            v-else
            class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs text-ink-secondary"
          >
            {{ detail.remark || '暂无客服备注' }}
          </div>
        </section>

        <!-- 只读渠道身份绑定子表 -->
        <section class="flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <h3 class="m-0 text-sm font-semibold text-ink">已绑定渠道身份</h3>
            <span class="tabular-nums text-xs text-ink-muted">
              共 {{ detail.identities.length }} 条
            </span>
          </div>
          <el-table
            :data="detail.identities"
            data-testid="member-identities-table"
            border
            size="small"
            empty-text="暂未绑定外部渠道身份"
          >
            <el-table-column prop="channelType" label="渠道类型" width="112" align="center">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="resolveClientChannelMeta(asIdentityRow(row).channelType).tagType"
                  :effect="resolveClientChannelMeta(asIdentityRow(row).channelType).effect"
                >
                  {{ resolveClientChannelMeta(asIdentityRow(row).channelType).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="appId" label="AppID" min-width="136" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="font-mono-data text-xs text-ink">{{ asIdentityRow(row).appId }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="openId" label="OpenID" min-width="148" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="font-mono-data text-xs text-ink-secondary">
                  {{ asIdentityRow(row).openId }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="unionId" label="UnionID" min-width="120" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="font-mono-data text-xs text-ink-secondary">
                  {{ asIdentityRow(row).unionId || '--' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="boundTime" label="绑定时间" width="144">
              <template #default="{ row }">
                <span class="tabular-nums text-xs text-ink-secondary">
                  {{ asIdentityRow(row).boundTime || '--' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="lastLoginTime" label="最近登录" width="144">
              <template #default="{ row }">
                <span class="tabular-nums text-xs text-ink-secondary">
                  {{ asIdentityRow(row).lastLoginTime || '--' }}
                </span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
