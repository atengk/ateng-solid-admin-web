<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElAvatar,
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { createPageResult } from '@atengk/core';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getMemberUserPage,
  kickoutMemberUser,
  updateMemberUserStatus,
  type MemberAdminPageItemVO,
  type MemberStatusValue,
  type MemberUserPageQuery,
} from '../../api/member';
import MemberUserDetailDrawer from '../../components/MemberUserDetailDrawer.vue';
import {
  EXACT_PHONE_HINT,
  EXACT_PHONE_PLACEHOLDER,
  MEMBER_DISABLE_CONFIRM_TIP,
  MEMBER_PERMS,
  MEMBER_REGISTER_CHANNEL_OPTIONS,
  MEMBER_STATUS_OPTIONS,
  formatMemberPhoneDisplay,
  resolveGenderLabel,
  resolveMemberAvatarFallback,
  resolveRegisterChannelMeta,
} from '../../memberHelper';

/**
 * 后台 C 端会员管理页（ext/member/users/index · 菜单 66100）：
 * 仅支持查询、查看明文详情与身份绑定、编辑昵称备注、启停及强退离线；
 * 不提供手工新建或删除会员入口，手机号仅支持完整 11 位精确检索并出参脱敏。
 *
 * @author Ateng
 * @since 2026-12-24
 */
defineOptions({ name: 'ExtMemberUsers' });

interface MemberUserTableQuery extends Omit<MemberUserPageQuery, 'createTimeStart' | 'createTimeEnd'> {
  createTimeRange?: [string, string];
}

const STORAGE_KEY = 'ext:table:ext-member-users';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'createTime', 'remark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('member') && authStore.hasPermission(MEMBER_PERMS.USER_LIST),
);
const canQueryDetail = computed<boolean>(() => authStore.hasPermission(MEMBER_PERMS.USER_QUERY));
const canUpdateMember = computed<boolean>(() => authStore.hasPermission(MEMBER_PERMS.USER_UPDATE));
const canKickoutMember = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.USER_KICKOUT),
);
const hasAnyRowAction = computed<boolean>(() => canQueryDetail.value || canKickoutMember.value);

const tableRef = ref<AtengTableInstance<MemberAdminPageItemVO>>();
const statusUpdatingId = ref<string>('');
const detailDrawerVisible = ref<boolean>(false);
const activeMemberId = ref<string | undefined>(undefined);

const pagination = usePagination<MemberAdminPageItemVO, MemberUserTableQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MemberAdminPageItemVO>([], 0));
    }
    const { createTimeRange, phone, memberNo, nickname, ...rest } = rawParams;
    const query: MemberUserPageQuery = {
      ...rest,
      memberNo: memberNo?.trim() || undefined,
      phone: phone?.trim() || undefined,
      nickname: nickname?.trim() || undefined,
      createTimeStart: createTimeRange?.[0] || undefined,
      createTimeEnd: createTimeRange?.[1] || undefined,
    };
    return getMemberUserPage(query);
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      memberNo: undefined,
      phone: undefined,
      nickname: undefined,
      registerChannel: undefined,
      status: undefined,
      createTimeRange: undefined,
    },
  },
);

let hasActivatedOnce = false;
onActivated(() => {
  if (!hasActivatedOnce) {
    hasActivatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void pagination.refresh();
  }
});

function asMemberRow(row: unknown): MemberAdminPageItemVO {
  return row as MemberAdminPageItemVO;
}

function openDetailDrawer(row: MemberAdminPageItemVO): void {
  activeMemberId.value = row.id;
  detailDrawerVisible.value = true;
}

async function handleToggleStatus(row: MemberAdminPageItemVO, nextEnabled: boolean): Promise<void> {
  if (!canUpdateMember.value || statusUpdatingId.value === row.id) {
    return;
  }
  const nextStatus: MemberStatusValue = nextEnabled ? 0 : 1;
  if (row.status === nextStatus) {
    return;
  }

  if (nextStatus === 1) {
    try {
      await ElMessageBox.confirm(
        `确认停用会员【${row.nickname}】（${row.memberNo}）吗？${MEMBER_DISABLE_CONFIRM_TIP}。`,
        '停用会员确认',
        {
          type: 'warning',
          confirmButtonText: '确认停用',
          cancelButtonText: '取消',
        },
      );
    } catch {
      return;
    }
  }

  statusUpdatingId.value = row.id;
  try {
    await updateMemberUserStatus(row.id, nextStatus);
    row.status = nextStatus;
    ElMessage.success(
      nextStatus === 0
        ? `已恢复启用会员【${row.nickname}】`
        : `已停用会员【${row.nickname}】，已踢除全部端在线会话`,
    );
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换会员状态失败，请稍后重试'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleKickout(row: MemberAdminPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '强退会员离线确认',
    message: `确认强退会员【${row.nickname}】（${row.memberNo}）在全部 C 端设备上的在线会话吗？`,
    confirmButtonText: '确认强退离线',
    successMessage: `已强退会员【${row.nickname}】全部端在线会话`,
    errorFallback: '强退会员离线失败，请稍后重试',
    execute: () => kickoutMemberUser(row.id),
  });
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-member-users-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="member-users-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无 C 端会员记录"
      search-empty-description="未检索到匹配的会员记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="会员编号" prop="memberNo">
            <el-input
              v-model="pagination.query.memberNo"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="精确输入会员编号"
            />
          </el-form-item>

          <el-form-item label="精确手机号" prop="phone">
            <el-input
              v-model="pagination.query.phone"
              data-testid="member-users-query-phone"
              clearable
              maxlength="11"
              inputmode="numeric"
              class="font-mono-data"
              :placeholder="EXACT_PHONE_PLACEHOLDER"
            />
          </el-form-item>

          <el-form-item label="会员昵称" prop="nickname">
            <el-input
              v-model="pagination.query.nickname"
              clearable
              placeholder="模糊检索会员昵称"
            />
          </el-form-item>

          <el-form-item label="注册渠道" prop="registerChannel">
            <el-select
              v-model="pagination.query.registerChannel"
              clearable
              placeholder="全部渠道"
            >
              <el-option
                v-for="item in MEMBER_REGISTER_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MEMBER_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="注册时间" prop="createTimeRange">
            <el-date-picker
              v-model="pagination.query.createTimeRange"
              type="datetimerange"
              value-format="YYYY-MM-DD HH:mm:ss"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              class="w-full"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <p data-testid="member-users-phone-hint" class="m-0 text-xs text-ink-secondary">
          {{ EXACT_PHONE_HINT }}；会员档案仅由 C 端认证产生，不支持手工新增或删除。
        </p>
      </template>

      <el-table-column prop="id" label="会员 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asMemberRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="nickname" label="会员" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-2">
            <el-avatar
              :size="28"
              :src="asMemberRow(row).avatarUrl || undefined"
              class="shrink-0"
            >
              {{ resolveMemberAvatarFallback(asMemberRow(row).nickname) }}
            </el-avatar>
            <span class="truncate font-medium text-ink">{{ asMemberRow(row).nickname }}</span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="memberNo" label="会员编号" width="170" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asMemberRow(row).memberNo }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="phone" label="手机号" width="130">
        <template #default="{ row }">
          <span
            class="font-mono-data text-xs"
            :class="asMemberRow(row).phone ? 'text-ink' : 'text-ink-muted'"
          >
            {{ formatMemberPhoneDisplay(asMemberRow(row).phone) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="gender" label="性别" width="72" align="center">
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveGenderLabel(asMemberRow(row).gender) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="registerChannel"
        label="注册渠道"
        width="108"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveRegisterChannelMeta(asMemberRow(row).registerChannel).tagType"
            :effect="resolveRegisterChannelMeta(asMemberRow(row).registerChannel).effect"
          >
            {{ resolveRegisterChannelMeta(asMemberRow(row).registerChannel).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="88"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-switch
            :model-value="asMemberRow(row).status === 0"
            :data-testid="`member-user-status-switch-${asMemberRow(row).id}`"
            :aria-label="`切换会员 ${asMemberRow(row).nickname} 状态（${asMemberRow(row).status === 0 ? '正常' : '停用'}）`"
            :loading="statusUpdatingId === asMemberRow(row).id"
            :disabled="!canUpdateMember || statusUpdatingId === asMemberRow(row).id"
            inline-prompt
            active-text="正常"
            inactive-text="停用"
            @change="val => handleToggleStatus(asMemberRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="lastLoginTime" label="最近登录" width="172">
        <template #default="{ row }">
          <div class="flex flex-col leading-tight">
            <span class="tabular-nums text-xs text-ink-secondary">
              {{ asMemberRow(row).lastLoginTime || '--' }}
            </span>
            <span v-if="asMemberRow(row).lastLoginIp" class="font-mono-data text-[11px] text-ink-muted">
              {{ asMemberRow(row).lastLoginIp }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="注册时间" width="160">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asMemberRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="客服备注" min-width="150" show-overflow-tooltip />

      <el-table-column
        v-if="hasAnyRowAction"
        label="操作"
        width="140"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-member-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canQueryDetail"
              :data-testid="`member-user-detail-btn-${asMemberRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asMemberRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canKickoutMember"
              :data-testid="`member-user-kickout-btn-${asMemberRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="handleKickout(asMemberRow(row))"
            >
              强退离线
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MemberUserDetailDrawer
      v-model="detailDrawerVisible"
      :member-id="activeMemberId"
      @updated="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-member-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
