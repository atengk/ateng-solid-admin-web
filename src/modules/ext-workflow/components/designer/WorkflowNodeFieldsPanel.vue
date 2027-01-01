<script setup lang="ts">
import { computed } from 'vue';
import type { FlowElementData } from '@atengk/flow-vue';
import {
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTreeSelect,
} from 'element-plus';
import type {
  AndSignConfig,
  AssigneeConfig,
  AssigneeType,
  BackendFieldPermission,
  EmptyAssigneePolicy,
  ParallelGatewayRole,
  ReturnScope,
  SignType,
  WorkflowServiceHandlerVO,
} from '../../api/types';
import { useWorkflowRecipients } from '../../composables/useWorkflowRecipients';
import type { FormFieldPathEntry } from '../../workflowHelper';
import WorkflowFieldPermissionMatrix from './WorkflowFieldPermissionMatrix.vue';

/**
 * 流程设计器节点业务扩展属性面板（挂载至 AtengFlowDesigner #node-fields 插槽）：
 * 覆盖 START 发起范围、USER_TASK 7 类选人/会签/空策略/动作策略、SERVICE_TASK 白名单处理器、
 * CC_TASK 抄送配置、PARALLEL_GATEWAY 分叉汇聚角色、END 终态以及字段权限矩阵。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowNodeFieldsPanel' });

const props = defineProps<{
  element: FlowElementData;
  disabled?: boolean;
  updateProperty: (key: string, value: unknown) => void;
  formFields: readonly FormFieldPathEntry[];
  serviceHandlers: readonly WorkflowServiceHandlerVO[];
  nodePermissions: Record<string, BackendFieldPermission>;
}>();

const emit = defineEmits<{
  (e: 'update:nodePermissions', nodeId: string, value: Record<string, BackendFieldPermission>): void;
}>();

const { departments, roles, users } = useWorkflowRecipients();

const nodeType = computed(() => props.element.type);
const propsBag = computed(() => props.element.properties ?? {});

const assigneeConfig = computed<AssigneeConfig>(() => {
  const raw = propsBag.value.assigneeConfig as AssigneeConfig | undefined;
  return raw && typeof raw === 'object' ? raw : { type: 'DEPT_LEADER', params: { skipSelf: true, skipEmptyUpward: true } };
});

const andSignConfig = computed<AndSignConfig>(() => {
  const raw = propsBag.value.andSignConfig as AndSignConfig | undefined;
  return raw && typeof raw === 'object'
    ? raw
    : { thresholdType: 'ALL', rejectPolicy: 'IMPOSSIBLE_TO_PASS' };
});

const assigneeParams = computed<Record<string, unknown>>(() =>
  assigneeConfig.value.params && typeof assigneeConfig.value.params === 'object'
    ? assigneeConfig.value.params
    : {},
);

const assigneeOptions: Array<{ label: string; value: AssigneeType }> = [
  { label: '指定人员', value: 'USERS' },
  { label: '指定角色', value: 'ROLES' },
  { label: '部门负责人', value: 'DEPT_LEADER' },
  { label: '连续汇报线', value: 'REPORT_LINE' },
  { label: '表单字段人员', value: 'FORM_FIELD' },
  { label: '发起人本人', value: 'STARTER' },
  { label: '发起人自选', value: 'STARTER_SELECT' },
];

function patchAssignee(patch: Partial<AssigneeConfig>): void {
  props.updateProperty('assigneeConfig', {
    ...assigneeConfig.value,
    ...patch,
  });
}

function patchAssigneeParam(key: string, value: unknown): void {
  patchAssignee({
    params: {
      ...assigneeParams.value,
      [key]: value,
    },
  });
}

function patchAndSign(patch: Partial<AndSignConfig>): void {
  props.updateProperty('andSignConfig', {
    ...andSignConfig.value,
    ...patch,
  });
}

const starterScopeType = computed<string>(() =>
  String(propsBag.value.starterScopeType ?? 'ALL'),
);
const starterScopeIds = computed<string[]>(() =>
  Array.isArray(propsBag.value.starterScopeIds)
    ? propsBag.value.starterScopeIds.map(String)
    : [],
);

const candidateType = computed<string>(() =>
  String(assigneeParams.value.candidateType ?? 'USER'),
);

const isStartNode = computed(() => nodeType.value === 'flow:start' || nodeType.value === 'start');
const isEndNode = computed(() => nodeType.value === 'flow:end' || nodeType.value === 'end');
const isUserTask = computed(
  () => nodeType.value === 'flow:user-task' || nodeType.value === 'user-task',
);
const isServiceTask = computed(
  () => nodeType.value === 'flow:service-task' || nodeType.value === 'service-task',
);
const isCcTask = computed(() => nodeType.value === 'flow:cc-task' || nodeType.value === 'cc-task');
const isParallelGw = computed(
  () => nodeType.value === 'flow:parallel-gateway' || nodeType.value === 'parallel-gateway',
);

const signType = computed<SignType>(() => (propsBag.value.signType as SignType) ?? 'SINGLE');
const emptyPolicy = computed<EmptyAssigneePolicy>(
  () => (propsBag.value.emptyAssigneePolicy as EmptyAssigneePolicy) ?? 'FAIL_FAST',
);
const returnScope = computed<ReturnScope>(() => (propsBag.value.returnScope as ReturnScope) ?? 'ANY_PASSED');
</script>

<template>
  <el-form label-position="top" size="small" class="space-y-3 border-t border-border-subtle pt-3">
    <!-- START 发起范围与字段权限 -->
    <template v-if="isStartNode">
      <el-form-item label="允许发起范围">
        <el-select
          :model-value="starterScopeType"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => { updateProperty('starterScopeType', val); if (val === 'ALL') updateProperty('starterScopeIds', []); }"
        >
          <el-option label="全租户在职成员" value="ALL" />
          <el-option label="指定部门" value="DEPT" />
          <el-option label="指定角色" value="ROLE" />
        </el-select>
      </el-form-item>

      <el-form-item v-if="starterScopeType === 'DEPT'" label="限定部门">
        <el-tree-select
          :model-value="starterScopeIds"
          :data="departments"
          node-key="id"
          :props="{ label: 'deptName', children: 'children' }"
          multiple
          check-strictly
          :render-after-expand="false"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => updateProperty('starterScopeIds', val)"
        />
      </el-form-item>

      <el-form-item v-if="starterScopeType === 'ROLE'" label="限定角色">
        <el-select
          :model-value="starterScopeIds"
          multiple
          filterable
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => updateProperty('starterScopeIds', val)"
        >
          <el-option
            v-for="r in roles"
            :key="r.id"
            :label="r.roleName"
            :value="r.id"
          />
        </el-select>
      </el-form-item>

      <WorkflowFieldPermissionMatrix
        :fields="formFields"
        :model-value="nodePermissions"
        :disabled="disabled"
        @update:model-value="val => emit('update:nodePermissions', element.id, val)"
      />
    </template>

    <!-- USER_TASK / CC_TASK 选人与策略 -->
    <template v-else-if="isUserTask || isCcTask">
      <el-form-item :label="isCcTask ? '抄送接收策略' : '审批人解析策略'">
        <el-select
          :model-value="assigneeConfig.type"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => patchAssignee({ type: val, values: [] })"
        >
          <el-option
            v-for="opt in assigneeOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item v-if="assigneeConfig.type === 'USERS'" label="指定人员">
        <el-select
          :model-value="assigneeConfig.values ?? []"
          multiple
          filterable
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => patchAssignee({ values: val })"
        >
          <el-option
            v-for="u in users"
            :key="u.userId"
            :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
            :value="u.userId"
          />
        </el-select>
      </el-form-item>

      <el-form-item v-if="assigneeConfig.type === 'ROLES'" label="指定角色">
        <el-select
          :model-value="assigneeConfig.values ?? []"
          multiple
          filterable
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => patchAssignee({ values: val })"
        >
          <el-option v-for="r in roles" :key="r.id" :label="r.roleName" :value="r.id" />
        </el-select>
      </el-form-item>

      <template v-if="assigneeConfig.type === 'DEPT_LEADER'">
        <el-form-item label="指定部门（留空取发起人所属部门）">
          <el-tree-select
            :model-value="(assigneeConfig.values ?? [])[0]"
            :data="departments"
            node-key="id"
            :props="{ label: 'deptName', children: 'children' }"
            check-strictly
            clearable
            :render-after-expand="false"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssignee({ values: val ? [val] : [] })"
          />
        </el-form-item>
        <div class="flex items-center justify-between gap-2 text-xs">
          <span>本人为负责人时自动上溯</span>
          <el-switch
            :model-value="assigneeParams.skipSelf !== false"
            :disabled="disabled"
            @update:model-value="val => patchAssigneeParam('skipSelf', val)"
          />
        </div>
        <div class="flex items-center justify-between gap-2 text-xs">
          <span>空缺/停用负责人自动递补上级</span>
          <el-switch
            :model-value="assigneeParams.skipEmptyUpward !== false"
            :disabled="disabled"
            @update:model-value="val => patchAssigneeParam('skipEmptyUpward', val)"
          />
        </div>
      </template>

      <template v-if="assigneeConfig.type === 'REPORT_LINE'">
        <el-form-item label="汇报线层级（1~5）">
          <el-input-number
            :model-value="Number(assigneeConfig.level ?? 1)"
            :min="1"
            :max="10"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssignee({ level: Number(val ?? 1) })"
          />
        </el-form-item>
        <el-form-item label="解析模式">
          <el-select
            :model-value="String(assigneeParams.mode ?? 'NTH')"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssigneeParam('mode', val)"
          >
            <el-option label="仅取第 N 级主管（NTH）" value="NTH" />
            <el-option label="连续汇报链（CHAIN）" value="CHAIN" />
          </el-select>
        </el-form-item>
      </template>

      <el-form-item v-if="assigneeConfig.type === 'FORM_FIELD'" label="关联人员表单字段">
        <el-select
          :model-value="assigneeConfig.formField"
          clearable
          filterable
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => patchAssignee({ formField: val })"
        >
          <el-option
            v-for="f in formFields"
            :key="f.path"
            :label="`${f.label} (${f.path})`"
            :value="f.path"
          />
        </el-select>
      </el-form-item>

      <template v-if="assigneeConfig.type === 'STARTER_SELECT'">
        <el-form-item label="候选池类型">
          <el-select
            :model-value="candidateType"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => { patchAssigneeParam('candidateType', val); patchAssignee({ values: [] }); }"
          >
            <el-option label="指定人员池（USER）" value="USER" />
            <el-option label="指定角色池（ROLE）" value="ROLE" />
            <el-option label="指定部门池（DEPT）" value="DEPT" />
          </el-select>
        </el-form-item>
        <el-form-item label="限定候选范围（留空不限）">
          <el-select
            v-if="candidateType === 'USER'"
            :model-value="assigneeConfig.values ?? []"
            multiple
            filterable
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssignee({ values: val })"
          >
            <el-option
              v-for="u in users"
              :key="u.userId"
              :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
              :value="u.userId"
            />
          </el-select>
          <el-select
            v-else-if="candidateType === 'ROLE'"
            :model-value="assigneeConfig.values ?? []"
            multiple
            filterable
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssignee({ values: val })"
          >
            <el-option v-for="r in roles" :key="r.id" :label="r.roleName" :value="r.id" />
          </el-select>
          <el-tree-select
            v-else
            :model-value="assigneeConfig.values ?? []"
            :data="departments"
            node-key="id"
            :props="{ label: 'deptName', children: 'children' }"
            multiple
            check-strictly
            :render-after-expand="false"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => patchAssignee({ values: val })"
          />
        </el-form-item>
      </template>

      <template v-if="isUserTask">
        <el-form-item label="审批方式 / 会签模式">
          <el-select
            :model-value="signType"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => updateProperty('signType', val)"
          >
            <el-option label="单人审批（SINGLE）" value="SINGLE" />
            <el-option label="或签（任一同意即过）" value="OR_SIGN" />
            <el-option label="会签（按阈值通过）" value="AND_SIGN" />
          </el-select>
        </el-form-item>

        <template v-if="signType === 'AND_SIGN'">
          <el-form-item label="会签通过阈值">
            <el-select
              :model-value="andSignConfig.thresholdType ?? 'ALL'"
              :disabled="disabled"
              class="w-full"
              @update:model-value="val => patchAndSign({ thresholdType: val })"
            >
              <el-option label="全部同意（ALL）" value="ALL" />
              <el-option label="百分比阈值（PERCENT）" value="PERCENT" />
              <el-option label="固定人数（COUNT）" value="COUNT" />
            </el-select>
          </el-form-item>
          <el-form-item
            v-if="andSignConfig.thresholdType && andSignConfig.thresholdType !== 'ALL'"
            :label="andSignConfig.thresholdType === 'PERCENT' ? '通过百分比（1~100）' : '通过人数'"
          >
            <el-input-number
              :model-value="Number(andSignConfig.thresholdValue ?? 1)"
              :min="1"
              :max="andSignConfig.thresholdType === 'PERCENT' ? 100 : 1000"
              :disabled="disabled"
              class="w-full"
              @update:model-value="val => patchAndSign({ thresholdValue: Number(val ?? 1) })"
            />
          </el-form-item>
          <el-form-item label="驳回短路策略">
            <el-select
              :model-value="andSignConfig.rejectPolicy ?? 'IMPOSSIBLE_TO_PASS'"
              :disabled="disabled"
              class="w-full"
              @update:model-value="val => patchAndSign({ rejectPolicy: val })"
            >
              <el-option label="无法达成阈值即刻驳回" value="IMPOSSIBLE_TO_PASS" />
              <el-option label="一票否决立即驳回" value="ONE_REJECT" />
              <el-option label="等待全部人表决" value="WAIT_ALL" />
            </el-select>
          </el-form-item>
        </template>

        <el-form-item label="空审批人兜底策略">
          <el-select
            :model-value="emptyPolicy"
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => updateProperty('emptyAssigneePolicy', val)"
          >
            <el-option label="立即报错回滚（FAIL_FAST）" value="FAIL_FAST" />
            <el-option label="交由兜底审批人" value="FALLBACK_ASSIGNEE" />
            <el-option label="自动通过" value="AUTO_PASS" />
            <el-option label="自动驳回" value="AUTO_REJECT" />
          </el-select>
        </el-form-item>

        <el-form-item v-if="emptyPolicy === 'FALLBACK_ASSIGNEE'" label="兜底审批人">
          <el-select
            :model-value="(propsBag.fallbackAssigneeIds as string[]) ?? []"
            multiple
            filterable
            :disabled="disabled"
            class="w-full"
            @update:model-value="val => updateProperty('fallbackAssigneeIds', val)"
          >
            <el-option
              v-for="u in users"
              :key="u.userId"
              :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
              :value="u.userId"
            />
          </el-select>
        </el-form-item>

        <div class="space-y-1.5 border-t border-border-subtle pt-2 text-xs">
          <div class="font-semibold text-ink-primary">节点动作策略</div>
          <div class="flex items-center justify-between">
            <span>允许驳回终止</span>
            <el-switch
              :model-value="propsBag.allowReject !== false"
              :disabled="disabled"
              @update:model-value="val => updateProperty('allowReject', val)"
            />
          </div>
          <div class="flex items-center justify-between">
            <span>允许退回</span>
            <el-switch
              :model-value="propsBag.allowReturn !== false"
              :disabled="disabled"
              @update:model-value="val => updateProperty('allowReturn', val)"
            />
          </div>
          <el-form-item v-if="propsBag.allowReturn !== false" label="可退回范围" class="mb-1">
            <el-select
              :model-value="returnScope"
              :disabled="disabled"
              class="w-full"
              @update:model-value="val => updateProperty('returnScope', val)"
            >
              <el-option label="任意已过节点（ANY_PASSED）" value="ANY_PASSED" />
              <el-option label="仅上一审批节点（PREVIOUS）" value="PREVIOUS" />
              <el-option label="仅退回发起节点（START）" value="START" />
            </el-select>
          </el-form-item>
          <div class="flex items-center justify-between">
            <span>允许转办</span>
            <el-switch
              :model-value="propsBag.allowTransfer !== false"
              :disabled="disabled"
              @update:model-value="val => updateProperty('allowTransfer', val)"
            />
          </div>
          <div class="flex items-center justify-between">
            <span>允许人工抄送</span>
            <el-switch
              :model-value="propsBag.allowCc !== false"
              :disabled="disabled"
              @update:model-value="val => updateProperty('allowCc', val)"
            />
          </div>
        </div>

        <WorkflowFieldPermissionMatrix
          :fields="formFields"
          :model-value="nodePermissions"
          :disabled="disabled"
          @update:model-value="val => emit('update:nodePermissions', element.id, val)"
        />
      </template>
    </template>

    <!-- SERVICE_TASK 白名单处理器 -->
    <template v-else-if="isServiceTask">
      <el-form-item label="服务端白名单处理器（handlerKey）">
        <el-select
          :model-value="String(propsBag.handlerKey ?? '')"
          filterable
          clearable
          :disabled="disabled"
          placeholder="请选择已注册处理器"
          class="w-full"
          @update:model-value="val => updateProperty('handlerKey', val)"
        >
          <el-option
            v-for="handler in serviceHandlers"
            :key="handler.handlerKey"
            :label="`${handler.displayName} (${handler.handlerKey})`"
            :value="handler.handlerKey"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="金额字段键（内置风控处理器可选）">
        <el-input
          :model-value="String(propsBag.amountField ?? '')"
          placeholder="默认 amount"
          :disabled="disabled"
          @update:model-value="val => updateProperty('amountField', val)"
        />
      </el-form-item>
      <el-form-item label="高风险阈值">
        <el-input-number
          :model-value="propsBag.threshold !== undefined ? Number(propsBag.threshold) : 5000"
          :min="0"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => updateProperty('threshold', val)"
        />
      </el-form-item>
    </template>

    <!-- PARALLEL_GATEWAY -->
    <template v-else-if="isParallelGw">
      <el-form-item label="并行网关角色">
        <el-select
          :model-value="(propsBag.gatewayRole as ParallelGatewayRole) ?? 'FORK'"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => updateProperty('gatewayRole', val)"
        >
          <el-option label="分叉网关（FORK）" value="FORK" />
          <el-option label="汇聚网关（JOIN）" value="JOIN" />
        </el-select>
      </el-form-item>
    </template>

    <!-- END -->
    <template v-else-if="isEndNode">
      <el-form-item label="结束终态">
        <el-select
          :model-value="String(propsBag.endStatus ?? 'APPROVED')"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => updateProperty('endStatus', val)"
        >
          <el-option label="审批通过（APPROVED）" value="APPROVED" />
          <el-option label="审批驳回（REJECTED）" value="REJECTED" />
        </el-select>
      </el-form-item>
    </template>
  </el-form>
</template>
