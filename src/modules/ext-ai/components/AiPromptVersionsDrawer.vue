<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElMessage, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import { AI_PERMS, resolveAiErrorMessage, resolvePromptLabelMeta } from '../aiHelper';
import {
  cloneAiPrompt,
  deleteAiPrompt,
  getAiPromptVersions,
  promoteAiPrompt,
  type AiPromptPageItemVO,
  type AiPromptVersionVO,
} from '../api/ai';

/**
 * 提示词历史版本抽屉：
 * 展示同编码全部递增版本，支持一键发版切流/回滚为 `PROD`、`CANARY`、克隆平台模板、编辑草稿及物理删除草稿。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiPromptVersionsDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 目标聚合提示词行。 */
  prompt: AiPromptPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
  (e: 'edit-version', version: AiPromptVersionVO): void;
}>();

const authStore = useAuthStore();
const canManage = computed<boolean>(() => authStore.hasPermission(AI_PERMS.PROMPT_MANAGE));

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const loading = ref<boolean>(false);
const versions = ref<AiPromptVersionVO[]>([]);

async function loadVersions(): Promise<void> {
  if (!props.prompt) {
    versions.value = [];
    return;
  }
  loading.value = true;
  try {
    versions.value = await getAiPromptVersions(
      props.prompt.promptCode,
      props.prompt.platformShared,
    );
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载提示词历史版本失败'));
    }
  } finally {
    loading.value = false;
  }
}

async function handlePromote(ver: AiPromptVersionVO, targetLabel: 'PROD' | 'CANARY'): Promise<void> {
  try {
    await promoteAiPrompt(ver.id, { targetLabel });
    ElMessage.success(`已将 v${ver.versionNo} 切换为 ${targetLabel}`);
    await loadVersions();
    emit('changed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '切流提示词版本失败'));
    }
  }
}

async function handleClone(ver: AiPromptVersionVO): Promise<void> {
  try {
    await cloneAiPrompt(ver.id);
    ElMessage.success('已克隆至本租户');
    emit('changed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '克隆平台提示词失败'));
    }
  }
}

function asVersionRow(row: unknown): AiPromptVersionVO {
  return row as AiPromptVersionVO;
}

async function handleDelete(ver: AiPromptVersionVO): Promise<void> {
  await runConfirmedAction({
    title: '删除提示词版本',
    message: `确认删除「${ver.promptCode}」v${ver.versionNo} 吗？`,
    confirmButtonText: '确认删除',
    successMessage: '已删除提示词版本',
    errorFallback: '删除提示词版本失败',
    execute: () => deleteAiPrompt(ver.id),
    onSuccess: async () => {
      await loadVersions();
      emit('changed');
    },
  });
}

watch(
  () => [props.modelValue, props.prompt?.promptCode] as const,
  ([opened]) => {
    if (opened && props.prompt) {
      void loadVersions();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="prompt ? `历史版本 — ${prompt.promptName} (${prompt.promptCode})` : '历史版本'"
    size="820px"
    :show-footer="false"
  >
    <div data-testid="ai-prompt-versions-drawer" class="flex flex-col gap-3">
      <el-table v-loading="loading" :data="versions" border size="small">
        <el-table-column label="版本" width="76" align="center">
          <template #default="{ row }">
            <span class="tabular-nums font-medium">v{{ row.versionNo }}</span>
          </template>
        </el-table-column>
        <el-table-column label="阶段" width="128" align="center" :show-overflow-tooltip="false">
          <template #default="{ row }">
            <el-tag size="small" :type="resolvePromptLabelMeta(row.label).tagType">
              {{ resolvePromptLabelMeta(row.label).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="content" label="模板正文" min-width="260" show-overflow-tooltip />
        <el-table-column prop="updateTime" label="更新时间" width="156" />
        <el-table-column label="操作" width="240" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canManage && asVersionRow(row).canManage"
              link
              type="primary"
              size="small"
              @click="emit('edit-version', asVersionRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManage && asVersionRow(row).canManage && asVersionRow(row).label !== 'PROD'"
              :data-testid="`ai-prompt-promote-btn-${asVersionRow(row).id}`"
              link
              type="success"
              size="small"
              @click="handlePromote(asVersionRow(row), 'PROD')"
            >
              设为生产
            </el-button>
            <el-button
              v-if="canManage && asVersionRow(row).shared"
              :data-testid="`ai-prompt-clone-btn-${asVersionRow(row).id}`"
              link
              type="warning"
              size="small"
              @click="handleClone(asVersionRow(row))"
            >
              克隆
            </el-button>
            <el-button
              v-if="canManage && asVersionRow(row).canManage"
              link
              type="danger"
              size="small"
              @click="handleDelete(asVersionRow(row))"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
