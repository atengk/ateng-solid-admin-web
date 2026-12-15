<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ElButton,
  ElDivider,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
} from 'element-plus';
import { resolveContextualErrorMessage } from '@/utils/http';
import { startWorkflowInstance } from '../api/workflow';
import type { StarterSelectableNodeVO, WorkflowAvailableDefinitionVO } from '../api/types';
import { useWorkflowRecipients } from '../composables/useWorkflowRecipients';
import WorkflowRuntimeForm from '../form/WorkflowRuntimeForm.vue';

/**
 * 发起审批申请抽屉：按 START 节点字段权限渲染规范表单、候选池约束下自选审批人与手动抄送。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowStartDrawer' });

const props = defineProps<{
  modelValue: boolean;
  definition: WorkflowAvailableDefinitionVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'submitted'): void;
}>();

const { users, ensureLoaded, searchUsers, filterStarterCandidates } = useWorkflowRecipients();

const runtimeFormRef = ref<InstanceType<typeof WorkflowRuntimeForm> | null>(null);
const submitting = ref(false);
const title = ref('');
const comment = ref('');
const formData = ref<Record<string, unknown>>({});
const starterSelected = ref<Record<string, string[]>>({});
const ccUserIds = ref<string[]>([]);
const userSearching = ref(false);

watch(
  () => [props.modelValue, props.definition] as const,
  ([visible, def]) => {
    if (!visible || !def) {
      return;
    }
    title.value = `${def.name}`;
    comment.value = '';
    formData.value = {};
    ccUserIds.value = [];
    const selectedMap: Record<string, string[]> = {};
    for (const node of def.starterSelectableNodes ?? []) {
      selectedMap[node.nodeId] = [];
    }
    starterSelected.value = selectedMap;
    void ensureLoaded().catch(() => {
      // 选人预热失败不阻塞表单打开
    });
  },
  { immediate: true },
);

async function handleSearchUsers(keyword: string): Promise<void> {
  userSearching.value = true;
  try {
    await searchUsers(keyword);
  } catch {
    // 忽略瞬时搜索异常
  } finally {
    userSearching.value = false;
  }
}

function getSelectedList(nodeId: string): string[] {
  return starterSelected.value[nodeId] ?? [];
}

function setSingleSelected(nodeId: string, val: string | undefined): void {
  starterSelected.value = {
    ...starterSelected.value,
    [nodeId]: val ? [val] : [],
  };
}

function setMultiSelected(nodeId: string, vals: string[]): void {
  starterSelected.value = {
    ...starterSelected.value,
    [nodeId]: vals,
  };
}

function describeCandidateScope(node: StarterSelectableNodeVO): string {
  if (!node.candidateIds || node.candidateIds.length === 0) {
    return '不限候选池（全租户在职成员）';
  }
  const type = (node.candidateType ?? 'USER').toUpperCase();
  if (type === 'ROLE') {
    return '按角色候选池限定（提交时服务端强校验交集）';
  }
  if (type === 'DEPT') {
    return '按部门候选池限定';
  }
  return '按指定人员候选池限定';
}

async function handleSubmit(): Promise<void> {
  if (!props.definition || submitting.value) {
    return;
  }
  const check = (await runtimeFormRef.value?.validate()) ?? { valid: true, errors: {} };
  if (!check.valid) {
    ElMessage.warning('请完善表单必填项及格式校验后再发起申请');
    return;
  }

  for (const node of props.definition.starterSelectableNodes ?? []) {
    const picked = starterSelected.value[node.nodeId] ?? [];
    if (picked.length === 0) {
      ElMessage.warning(`请为节点「${node.nodeName}」选择审批人`);
      return;
    }
  }

  submitting.value = true;
  try {
    const payloadFormData = runtimeFormRef.value?.getFormData() ?? formData.value;
    await startWorkflowInstance({
      processKey: props.definition.processKey,
      versionNo: props.definition.versionNo,
      title: title.value.trim() || props.definition.name,
      formData: payloadFormData,
      starterSelectedAssignees: starterSelected.value,
      ccUserIds: ccUserIds.value,
      comment: comment.value.trim() || undefined,
    });
    ElMessage.success(`已发起申请「${title.value.trim() || props.definition.name}」`);
    emit('update:modelValue', false);
    emit('submitted');
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '发起审批申请失败，请检查表单与审批人设置'));
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="definition ? `发起申请 · ${definition.name}` : '发起申请'"
    size="680px"
    destroy-on-close
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <div v-if="definition" class="space-y-4">
      <div class="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
        <el-tag size="small" effect="plain">{{ definition.categoryLabel || definition.category }}</el-tag>
        <span class="font-mono">v{{ definition.versionNo }}</span>
        <span class="font-mono text-ink-muted">{{ definition.processKey }}</span>
      </div>

      <el-form label-position="top">
        <el-form-item label="申请标题" required>
          <el-input
            v-model="title"
            maxlength="200"
            show-word-limit
            placeholder="请输入清晰简洁的申请标题"
          />
        </el-form-item>
      </el-form>

      <el-divider content-position="left">申请表单</el-divider>

      <WorkflowRuntimeForm
        ref="runtimeFormRef"
        v-model:form-data="formData"
        :schema="definition.formSchema"
        :field-permissions="definition.startFieldPermissions"
      />

      <template v-if="definition.starterSelectableNodes?.length">
        <el-divider content-position="left">自选审批人</el-divider>
        <el-form label-position="top">
          <el-form-item
            v-for="node in definition.starterSelectableNodes"
            :key="node.nodeId"
            :label="node.nodeName"
            required
          >
            <div class="w-full space-y-1">
              <el-select
                v-if="node.multiple"
                :model-value="getSelectedList(node.nodeId)"
                multiple
                filterable
                clearable
                :placeholder="`选择「${node.nodeName}」审批人`"
                class="w-full"
                @update:model-value="val => setMultiSelected(node.nodeId, val)"
              >
                <el-option
                  v-for="u in filterStarterCandidates(node)"
                  :key="u.userId"
                  :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
                  :value="u.userId"
                />
              </el-select>
              <el-select
                v-else
                :model-value="getSelectedList(node.nodeId)[0]"
                filterable
                clearable
                :placeholder="`选择「${node.nodeName}」审批人`"
                class="w-full"
                @update:model-value="val => setSingleSelected(node.nodeId, val)"
              >
                <el-option
                  v-for="u in filterStarterCandidates(node)"
                  :key="u.userId"
                  :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
                  :value="u.userId"
                />
              </el-select>
              <div class="text-xs text-ink-muted">{{ describeCandidateScope(node) }}</div>
            </div>
          </el-form-item>
        </el-form>
      </template>

      <el-divider content-position="left">抄送与附言（可选）</el-divider>
      <el-form label-position="top">
        <el-form-item label="抄送人员">
          <el-select
            v-model="ccUserIds"
            multiple
            filterable
            clearable
            remote
            :loading="userSearching"
            :remote-method="handleSearchUsers"
            placeholder="搜索并选择需要抄送知会的同事"
            class="w-full"
          >
            <el-option
              v-for="u in users"
              :key="u.userId"
              :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
              :value="u.userId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="发起备注">
          <el-input
            v-model="comment"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="补充说明（可选）"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <el-button @click="emit('update:modelValue', false)">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          发起申请
        </el-button>
      </div>
    </template>
  </el-drawer>
</template>
