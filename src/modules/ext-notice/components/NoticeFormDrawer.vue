<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  ElTreeSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { withDictPreload } from '@/utils/dict';
import {
  createExtNotice,
  getExtNoticeDetail,
  getNoticeTargetDepts,
  getNoticeTargetRoles,
  getNoticeTargetUsers,
  updateExtNotice,
  type NoticeLevel,
  type NoticePublishAction,
  type NoticeSaveRequest,
  type NoticeTargetType,
  type NoticeType,
  type RecipientDeptOption,
  type RecipientRoleOption,
  type RecipientUserOption,
} from '../api/notice';
import { isFutureScheduleTime, validateNoticeBizUrl } from '../noticeHelper';

/**
 * 通知公告与站内信新增 / 编辑 / 复制新建表单抽屉（720px）：
 * - 对接受 `ext:notice:create | update` 保护的只读目标选择器 `/admin/ext/notice/targets/{depts,roles,users}`；
 * - 严格按纯文本存储正文（禁止富文本注入），并在前端对称校验站内跳转路由 `bizUrl` 与未来定时时间；
 * - 支持保存草稿（DRAFT）、立即发布（PUBLISH）与定时发布（SCHEDULE）。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticeFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create=新建，edit=编辑草稿/定时，copy=复制为新草稿）。 */
  mode: 'create' | 'edit' | 'copy';
  /** 编辑或复制模式下的源通知主键。 */
  noticeId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

const deptOptions = ref<RecipientDeptOption[]>([]);
const roleOptions = ref<RecipientRoleOption[]>([]);
const userOptions = ref<RecipientUserOption[]>([]);
const targetOptionsLoading = ref<boolean>(false);
const userSearchLoading = ref<boolean>(false);
const failReasonHint = ref<string>('');

const form = reactive<{
  id?: string;
  title: string;
  noticeType: NoticeType;
  level: NoticeLevel;
  targetType: NoticeTargetType;
  targetIds: string[];
  bizUrl: string;
  content: string;
  publishAction: NoticePublishAction;
  publishTime: string;
}>({
  id: undefined,
  title: '',
  noticeType: 'ANNOUNCEMENT',
  level: 'NORMAL',
  targetType: 'ALL',
  targetIds: [],
  bizUrl: '',
  content: '',
  publishAction: 'DRAFT',
  publishTime: '',
});

const drawerTitle = computed<string>(() => {
  if (props.mode === 'edit') {
    return '编辑通知';
  }
  if (props.mode === 'copy') {
    return '复制新建通知';
  }
  return '新增通知';
});

const confirmButtonText = computed<string>(() => {
  if (form.publishAction === 'PUBLISH') {
    return '立即发布';
  }
  if (form.publishAction === 'SCHEDULE') {
    return '提交定时';
  }
  return '保存草稿';
});

const formRules: FormRules = {
  title: [
    { required: true, whitespace: true, message: '请输入通知标题', trigger: 'blur' },
    { max: 200, message: '通知标题长度不能超过 200 个字符', trigger: 'blur' },
  ],
  noticeType: [{ required: true, message: '请选择通知体裁', trigger: 'change' }],
  level: [{ required: true, message: '请选择重要程度', trigger: 'change' }],
  targetType: [{ required: true, message: '请选择投递范围', trigger: 'change' }],
  targetIds: [
    {
      validator: (_rule, value: string[] | undefined, callback) => {
        if (form.targetType === 'ALL') {
          callback();
          return;
        }
        if (!Array.isArray(value) || value.length === 0) {
          callback(new Error('请至少选择一个投递目标'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  bizUrl: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        const result = validateNoticeBizUrl(value);
        if (!result.valid) {
          callback(new Error(result.message || '站内跳转路径格式不合法'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  content: [
    { required: true, whitespace: true, message: '请输入通知纯文本正文', trigger: 'blur' },
    { max: 20000, message: '通知正文长度不能超过 20000 个字符', trigger: 'blur' },
  ],
  publishTime: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (form.publishAction !== 'SCHEDULE') {
          callback();
          return;
        }
        if (!value || !value.trim()) {
          callback(new Error('请选择计划定时发布时间'));
          return;
        }
        if (!isFutureScheduleTime(value)) {
          callback(new Error('定时发布时间必须晚于当前时间'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
};

function resetFormState(): void {
  resetDialogState();
  form.id = undefined;
  form.title = '';
  form.noticeType = 'ANNOUNCEMENT';
  form.level = 'NORMAL';
  form.targetType = 'ALL';
  form.targetIds = [];
  form.bizUrl = '';
  form.content = '';
  form.publishAction = 'DRAFT';
  form.publishTime = '';
  failReasonHint.value = '';
  deptOptions.value = [];
  roleOptions.value = [];
  userOptions.value = [];
}

async function ensureTargetOptionsLoaded(targetType: NoticeTargetType): Promise<void> {
  if (targetType === 'ALL') {
    return;
  }
  targetOptionsLoading.value = true;
  try {
    if (targetType === 'DEPT' && deptOptions.value.length === 0) {
      deptOptions.value = await getNoticeTargetDepts();
    } else if (targetType === 'ROLE' && roleOptions.value.length === 0) {
      roleOptions.value = await getNoticeTargetRoles();
    } else if (targetType === 'USER' && userOptions.value.length === 0) {
      userOptions.value = await getNoticeTargetUsers({ limit: 50 });
    }
  } catch (error) {
    recordSubmitError(error, '加载投递目标选项失败，请重试');
  } finally {
    targetOptionsLoading.value = false;
  }
}

async function handleSearchUsers(keyword: string): Promise<void> {
  userSearchLoading.value = true;
  try {
    const matched = await getNoticeTargetUsers({
      keyword: keyword.trim() || undefined,
      limit: 50,
    });
    const selectedPreserved = userOptions.value.filter(
      option =>
        form.targetIds.includes(option.userId) &&
        !matched.some(item => item.userId === option.userId),
    );
    userOptions.value = [...selectedPreserved, ...matched];
  } catch (error) {
    recordSubmitError(error, '检索在职用户失败，请稍后重试');
  } finally {
    userSearchLoading.value = false;
  }
}

function handleTargetTypeChange(nextType: NoticeTargetType): void {
  form.targetIds = [];
  formRef.value?.clearValidate(['targetIds']);
  void ensureTargetOptionsLoaded(nextType);
}

function handlePublishActionChange(nextAction: NoticePublishAction): void {
  if (nextAction !== 'SCHEDULE') {
    form.publishTime = '';
  }
  formRef.value?.clearValidate(['publishTime']);
}

function seedCopiedOrEditUserLabels(targetIds: string[], targetNames: string[]): void {
  if (targetIds.length === 0) {
    return;
  }
  const existingSet = new Set(userOptions.value.map(item => item.userId));
  const fallbackUsers: RecipientUserOption[] = [];
  targetIds.forEach((userId, index) => {
    if (existingSet.has(userId)) {
      return;
    }
    fallbackUsers.push({
      userId,
      username: '',
      nickname: targetNames[index]?.trim() || userId,
    });
  });
  if (fallbackUsers.length > 0) {
    userOptions.value = [...fallbackUsers, ...userOptions.value];
  }
}

async function loadDrawerData(): Promise<void> {
  resetFormState();
  const shouldLoadDetail = (props.mode === 'edit' || props.mode === 'copy') && Boolean(props.noticeId);

  await runDetailLoad({
    loader: () =>
      withDictPreload(['noticeType', 'noticeLevel', 'noticeTargetType'], async () => {
        if (!shouldLoadDetail || !props.noticeId) {
          return null;
        }
        return getExtNoticeDetail(props.noticeId);
      }),
    onLoaded: detail => {
      if (!detail) {
        return;
      }
      form.id = props.mode === 'edit' ? detail.id : undefined;
      form.title = detail.title;
      form.noticeType = detail.noticeType;
      form.level = detail.level;
      form.targetType = detail.targetType;
      form.targetIds = [...detail.targetIds];
      form.bizUrl = detail.bizUrl ?? '';
      form.content = detail.content;
      if (props.mode === 'edit') {
        failReasonHint.value = detail.failReason?.trim() ?? '';
        form.publishAction = detail.status === 'SCHEDULED' ? 'SCHEDULE' : 'DRAFT';
        form.publishTime = detail.status === 'SCHEDULED' ? (detail.publishTime ?? '') : '';
      } else {
        form.publishAction = 'DRAFT';
        form.publishTime = '';
      }
      if (detail.targetType === 'USER') {
        seedCopiedOrEditUserLabels(detail.targetIds, detail.targetNames);
      }
    },
    errorFallback: '加载通知信息失败，请关闭重试',
  });

  if (!detailLoadFailed.value && form.targetType !== 'ALL') {
    await ensureTargetOptionsLoaded(form.targetType);
  }
  await nextTick();
  formRef.value?.clearValidate();
}

function buildUserOptionLabel(user: RecipientUserOption): string {
  const base = user.nickname?.trim() || user.username || user.userId;
  const accountPart = user.username && user.username !== base ? ` (${user.username})` : '';
  const deptPart = user.deptName ? ` - ${user.deptName}` : '';
  return `${base}${accountPart}${deptPart}`;
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (detailLoading.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const bizUrlCheck = validateNoticeBizUrl(form.bizUrl);
  if (!bizUrlCheck.valid) {
    submitError.value = bizUrlCheck.message || '站内跳转路径格式不合法';
    return false;
  }

  const payload: NoticeSaveRequest = {
    title: form.title.trim(),
    content: form.content.trim(),
    noticeType: form.noticeType,
    level: form.level,
    targetType: form.targetType,
    targetIds: form.targetType === 'ALL' ? [] : [...form.targetIds],
    bizUrl: bizUrlCheck.normalized,
    publishAction: form.publishAction,
    publishTime: form.publishAction === 'SCHEDULE' ? form.publishTime.trim() : null,
  };

  try {
    if (props.mode === 'edit' && form.id) {
      await updateExtNotice(form.id, payload);
      ElMessage.success(
        form.publishAction === 'PUBLISH'
          ? `已更新并发布通知【${payload.title}】`
          : form.publishAction === 'SCHEDULE'
            ? `已更新并提交定时发布【${payload.title}】`
            : `已保存通知草稿【${payload.title}】`,
      );
    } else {
      await createExtNotice(payload);
      ElMessage.success(
        form.publishAction === 'PUBLISH'
          ? `已发布通知【${payload.title}】`
          : form.publishAction === 'SCHEDULE'
            ? `已提交定时发布【${payload.title}】`
            : `已保存通知草稿【${payload.title}】`,
      );
    }
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(error, '保存通知失败，请核对后重试');
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.noticeId] as const,
  ([opened]) => {
    if (opened) {
      void loadDrawerData();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="720px"
    :confirm-text="confirmButtonText"
    :form-ref="formRef"
    :show-confirm="!detailLoadFailed && detailReady"
    :confirm-loading="detailLoading ? true : undefined"
    :before-confirm="handleBeforeConfirm"
    @closed="resetFormState"
  >
    <div class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="notice-form-error" />

      <el-alert
        v-if="failReasonHint"
        data-testid="notice-form-fail-reason"
        type="warning"
        show-icon
        :closable="false"
        :title="`定时发送退回提示：${failReasonHint}`"
      />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="8" animated />

      <el-form
        v-else
        ref="formRef"
        v-loading="detailLoading"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="96px"
      >
        <el-form-item label="通知标题" prop="title">
          <el-input
            v-model="form.title"
            data-testid="notice-form-title"
            maxlength="200"
            show-word-limit
            placeholder="请输入清晰明确的通知标题"
          />
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="通知体裁" prop="noticeType">
            <el-radio-group v-model="form.noticeType" data-testid="notice-form-type">
              <el-radio-button value="ANNOUNCEMENT">公告</el-radio-button>
              <el-radio-button value="MESSAGE">站内信</el-radio-button>
            </el-radio-group>
          </el-form-item>

          <el-form-item label="重要程度" prop="level">
            <el-radio-group v-model="form.level" data-testid="notice-form-level">
              <el-radio-button value="NORMAL">普通</el-radio-button>
              <el-radio-button value="IMPORTANT">重要</el-radio-button>
              <el-radio-button value="URGENT">紧急</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>

        <el-form-item label="投递范围" prop="targetType">
          <el-radio-group
            v-model="form.targetType"
            data-testid="notice-form-target-type"
            @change="value => handleTargetTypeChange(value as NoticeTargetType)"
          >
            <el-radio-button value="ALL">全员</el-radio-button>
            <el-radio-button value="DEPT">指定部门</el-radio-button>
            <el-radio-button value="ROLE">指定角色</el-radio-button>
            <el-radio-button value="USER">指定人员</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item
          v-if="form.targetType === 'DEPT'"
          label="目标部门"
          prop="targetIds"
        >
          <el-tree-select
            v-model="form.targetIds"
            data-testid="notice-form-target-depts"
            :data="deptOptions"
            :loading="targetOptionsLoading"
            :props="{ label: 'deptName', children: 'children' }"
            node-key="id"
            multiple
            check-strictly
            show-checkbox
            filterable
            collapse-tags
            collapse-tags-tooltip
            class="w-full"
            placeholder="请选择接收部门（默认包含子部门）"
          />
        </el-form-item>

        <el-form-item
          v-else-if="form.targetType === 'ROLE'"
          label="目标角色"
          prop="targetIds"
        >
          <el-select
            v-model="form.targetIds"
            data-testid="notice-form-target-roles"
            :loading="targetOptionsLoading"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            class="w-full"
            placeholder="请选择接收角色"
          >
            <el-option
              v-for="role in roleOptions"
              :key="role.id"
              :label="`${role.roleName} (${role.roleKey})`"
              :value="role.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item
          v-else-if="form.targetType === 'USER'"
          label="目标人员"
          prop="targetIds"
        >
          <el-select
            v-model="form.targetIds"
            data-testid="notice-form-target-users"
            :loading="targetOptionsLoading || userSearchLoading"
            multiple
            filterable
            remote
            reserve-keyword
            :remote-method="handleSearchUsers"
            collapse-tags
            collapse-tags-tooltip
            class="w-full"
            placeholder="输入账号或昵称搜索在职人员"
          >
            <el-option
              v-for="user in userOptions"
              :key="user.userId"
              :label="buildUserOptionLabel(user)"
              :value="user.userId"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="站内跳转" prop="bizUrl">
          <el-input
            v-model="form.bizUrl"
            data-testid="notice-form-biz-url"
            maxlength="255"
            clearable
            placeholder="可选，如 /system/user（仅允许单斜杠开头的站内相对路由）"
          />
        </el-form-item>

        <el-form-item label="通知正文" prop="content">
          <el-input
            v-model="form.content"
            data-testid="notice-form-content"
            type="textarea"
            :rows="7"
            maxlength="20000"
            show-word-limit
            placeholder="请输入纯文本通知正文内容（自动保留换行排版，不支持 HTML 标签）"
          />
        </el-form-item>

        <el-form-item label="提交方式" prop="publishAction">
          <el-radio-group
            v-model="form.publishAction"
            data-testid="notice-form-action"
            @change="value => handlePublishActionChange(value as NoticePublishAction)"
          >
            <el-radio-button value="DRAFT">保存草稿</el-radio-button>
            <el-radio-button value="PUBLISH">立即发布</el-radio-button>
            <el-radio-button value="SCHEDULE">定时发布</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item
          v-if="form.publishAction === 'SCHEDULE'"
          label="定时时间"
          prop="publishTime"
        >
          <el-date-picker
            v-model="form.publishTime"
            data-testid="notice-form-publish-time"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            placeholder="请选择晚于当前时间的发布时刻"
            class="w-full"
          />
        </el-form-item>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
