<script setup lang="ts">
import { computed } from 'vue';
import { ElAlert, ElButton, ElDescriptions, ElDescriptionsItem, ElMessage } from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import type { PortalPreviewTokenVO } from '../api/portal';
import { buildPreviewDisplayText, copyTextToClipboard } from '../portalHelper';

/**
 * 门户 10 分钟只读草稿预览令牌（ptk_）展示与一键复制弹窗。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalPreviewResultDialog' });

const props = defineProps<{
  visible: boolean;
  preview: PortalPreviewTokenVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const dialogVisible = computed<boolean>({
  get: () => props.visible,
  set: value => emit('update:visible', value),
});

const previewPathText = computed<string>(() =>
  props.preview ? buildPreviewDisplayText(props.preview) : '',
);

async function handleCopy(value: string, label: string): Promise<void> {
  const ok = await copyTextToClipboard(value);
  if (ok) {
    ElMessage.success(`已复制${label}`);
  } else {
    ElMessage.info(`请手动复制${label}`);
  }
}
</script>

<template>
  <AtengDialog
    v-model="dialogVisible"
    title="草稿预览令牌已生成"
    width="560px"
    :show-footer="false"
    data-testid="portal-preview-result-dialog"
  >
    <div v-if="preview" class="flex flex-col gap-4">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="令牌有效期 10 分钟且有效期内可重复刷新；预览请求强制 private, no-store，不暴露后台会话凭据。"
      />

      <el-descriptions :column="1" border size="small">
        <el-descriptions-item label="预览目标">
          {{ preview.targetType === 'HOME' ? '首页整页草稿' : `单条内容草稿（ID: ${preview.targetId || '-'}）` }}
        </el-descriptions-item>
        <el-descriptions-item label="有效期至">
          <span class="tabular-nums">{{ preview.expireAt || '10 分钟后失效' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="预览令牌">
          <div class="flex items-center justify-between gap-2">
            <code class="break-all text-xs text-ink">{{ preview.previewToken }}</code>
            <el-button
              data-testid="portal-copy-preview-token"
              native-type="button"
              size="small"
              link
              type="primary"
              :icon="CopyDocument"
              @click="handleCopy(preview.previewToken, '预览令牌')"
            >
              复制令牌
            </el-button>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="建议预览路径">
          <div class="flex items-center justify-between gap-2">
            <code class="break-all text-xs text-brand">{{ previewPathText }}</code>
            <el-button
              data-testid="portal-copy-preview-path"
              native-type="button"
              size="small"
              link
              type="primary"
              :icon="CopyDocument"
              @click="handleCopy(previewPathText, '预览路径')"
            >
              复制路径
            </el-button>
          </div>
        </el-descriptions-item>
      </el-descriptions>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
