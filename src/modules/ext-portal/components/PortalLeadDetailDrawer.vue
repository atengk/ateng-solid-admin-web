<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElDivider,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTimeline,
  ElTimelineItem,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  followPortalLead,
  getPortalLeadDetail,
  type PortalLeadDetailVO,
  type PortalLeadStatus,
  type PortalRecipientOptionVO,
} from '../api/portal';
import {
  PORTAL_LEAD_STATUS_OPTIONS,
  resolveLeadActionMeta,
  resolveLeadStatusMeta,
  resolveLeadTypeMeta,
} from '../portalHelper';

/**
 * 门户商机留资线索详情与只追加跟进抽屉（640px）：
 * 按 ADR-0007 展示明文手机号与企业邮箱、来源与 UTM 溯源、只追加不可篡改跟进时间线，
 * 并支持在抽屉内指派本租户在职跟进人、推进状态与记录跟进备注。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalLeadDetailDrawer' });

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    leadId?: string;
    recipients?: PortalRecipientOptionVO[];
    canFollow?: boolean;
  }>(),
  {
    leadId: '',
    recipients: () => [],
    canFollow: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'updated'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const loading = ref<boolean>(false);
const submitting = ref<boolean>(false);
const submitError = ref<string>('');
const detail = ref<PortalLeadDetailVO | null>(null);

const followForm = reactive<{
  status: PortalLeadStatus;
  assigneeUserId: string;
  content: string;
}>({
  status: 'NEW',
  assigneeUserId: '',
  content: '',
});

async function loadDetail(): Promise<void> {
  if (!props.leadId) {
    detail.value = null;
    return;
  }
  loading.value = true;
  submitError.value = '';
  try {
    const data = await getPortalLeadDetail(props.leadId);
    detail.value = data;
    followForm.status = (data.status as PortalLeadStatus) || 'NEW';
    followForm.assigneeUserId = data.assigneeUserId ?? '';
    followForm.content = '';
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      submitError.value = resolveContextualErrorMessage(error, '加载线索详情失败');
    }
  } finally {
    loading.value = false;
  }
}

async function handleSubmitFollow(): Promise<void> {
  if (!detail.value || submitting.value) {
    return;
  }
  submitError.value = '';
  const statusChanged = followForm.status !== detail.value.status;
  const assigneeChanged = (followForm.assigneeUserId || null) !== (detail.value.assigneeUserId || null);
  const trimmedNote = followForm.content.trim();

  if (!statusChanged && !assigneeChanged && !trimmedNote) {
    submitError.value = '请变更状态、指派跟进人或填写跟进备注后再提交';
    return;
  }

  submitting.value = true;
  try {
    const updated = await followPortalLead(detail.value.id, {
      status: statusChanged ? followForm.status : null,
      assigneeUserId: assigneeChanged ? followForm.assigneeUserId || null : null,
      content: trimmedNote || null,
    });
    detail.value = updated;
    followForm.status = (updated.status as PortalLeadStatus) || 'NEW';
    followForm.assigneeUserId = updated.assigneeUserId ?? '';
    followForm.content = '';
    ElMessage.success('已记录线索跟进进展');
    emit('updated');
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '提交线索跟进失败');
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.leadId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer v-model="visible" title="留资线索详情与跟进" size="640px" :show-footer="false">
    <div v-loading="loading" data-testid="portal-lead-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="portal-lead-follow-error" />

      <template v-if="detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="联系人">{{ detail.contactName }}</el-descriptions-item>
          <el-descriptions-item label="企业名称">{{ detail.companyName || '-' }}</el-descriptions-item>
          <el-descriptions-item label="联系电话（明文）">
            <span data-testid="portal-lead-detail-phone" class="tabular-nums font-medium">
              {{ detail.phone || '-' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="企业邮箱（明文）">
            <span data-testid="portal-lead-detail-email" class="font-medium">
              {{ detail.email || '-' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="咨询类型">
            <el-tag :type="resolveLeadTypeMeta(detail.leadType).tagType" size="small">
              {{ resolveLeadTypeMeta(detail.leadType).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="跟进状态">
            <el-tag :type="resolveLeadStatusMeta(detail.status).tagType" size="small">
              {{ resolveLeadStatusMeta(detail.status).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="当前跟进人">
            {{ detail.assigneeName || '未分配' }}
          </el-descriptions-item>
          <el-descriptions-item label="提交时间">
            <span class="tabular-nums">{{ detail.createTime || '-' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="来源页面" :span="2">
            {{ detail.sourcePage || '-' }}
            <span v-if="detail.sourceLocale" class="ml-2 text-xs text-ink-muted">
              ({{ detail.sourceLocale }})
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="UTM 归因" :span="2">
            <span class="text-xs text-ink-muted">
              source: {{ detail.utmSource || '-' }} / medium: {{ detail.utmMedium || '-' }} / campaign:
              {{ detail.utmCampaign || '-' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="需求描述" :span="2">
            <div class="whitespace-pre-wrap text-sm text-ink">{{ detail.requirement || '-' }}</div>
          </el-descriptions-item>
        </el-descriptions>

        <template v-if="canFollow">
          <el-divider content-position="left">状态流转、指派与跟进记录</el-divider>
          <el-form label-position="top">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item label="跟进状态">
                <el-select
                  v-model="followForm.status"
                  data-testid="portal-lead-follow-status"
                  class="w-full"
                >
                  <el-option
                    v-for="item in PORTAL_LEAD_STATUS_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="指派在职跟进人">
                <el-select
                  v-model="followForm.assigneeUserId"
                  data-testid="portal-lead-follow-assignee"
                  clearable
                  filterable
                  placeholder="选择当前租户在职员工"
                  class="w-full"
                >
                  <el-option
                    v-for="user in recipients"
                    :key="user.userId"
                    :label="user.nickname ? `${user.nickname} (${user.username})` : user.username"
                    :value="user.userId"
                  />
                </el-select>
              </el-form-item>
            </div>

            <el-form-item label="跟进备注（提交后不可删改）">
              <el-input
                v-model="followForm.content"
                data-testid="portal-lead-follow-note"
                type="textarea"
                :rows="3"
                maxlength="1000"
                show-word-limit
                placeholder="记录客户沟通纪要、下一步推进计划..."
              />
            </el-form-item>

            <div class="flex justify-end">
              <el-button
                data-testid="portal-lead-follow-submit"
                native-type="button"
                type="primary"
                :loading="submitting"
                @click="handleSubmitFollow"
              >
                提交跟进记录
              </el-button>
            </div>
          </el-form>
        </template>

        <el-divider content-position="left">跟进时间线（只追加不可篡改）</el-divider>

        <el-timeline v-if="detail.logs.length > 0" data-testid="portal-lead-timeline">
          <el-timeline-item
            v-for="log in detail.logs"
            :key="log.id"
            :timestamp="log.createTime || ''"
            placement="top"
          >
            <div class="flex flex-col gap-1 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3">
              <div class="flex flex-wrap items-center gap-2">
                <el-tag :type="resolveLeadActionMeta(log.actionType).tagType" size="small">
                  {{ resolveLeadActionMeta(log.actionType).label }}
                </el-tag>
                <span class="text-xs font-medium text-ink">
                  {{ log.operatorName || '系统' }}
                </span>
                <span v-if="log.fromStatus || log.toStatus" class="text-xs text-ink-muted">
                  {{ log.fromStatus || '-' }} → {{ log.toStatus || '-' }}
                </span>
              </div>
              <p v-if="log.content" class="m-0 whitespace-pre-wrap text-sm text-ink">
                {{ log.content }}
              </p>
            </div>
          </el-timeline-item>
        </el-timeline>
        <el-empty v-else description="暂无跟进记录" :image-size="60" />
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
