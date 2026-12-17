import { onBeforeUnmount, ref, watch } from 'vue';
import { isAbortError } from '@atengk/core';
import { useTenantStore } from '@/stores/tenant';
import { AI_KB_MAX_FILE_BYTES, resolveAiErrorMessage, validateAiKbUploadFile } from '../aiHelper';
import {
  commitAiKbDocUpload,
  initAiKbDocUpload,
  putAiKbPresignedChunk,
  uploadAiKbProxyPart,
  type AiKbDocVO,
  type AiKbUploadInitVO,
  type AiKbUploadMode,
} from '../api/ai';

/**
 * 知识库文档（<= 20MB，5 类白名单）三模自适应上传组合式状态。
 * 按 `init -> uploadParts -> commit` 一步完成暂存归档与异步摄取入队；
 * 工作租户切换或组件卸载时确定性中止在途请求。
 *
 * @author Ateng
 * @since 2026-12-17
 */
export function useAiKbUpload() {
  const tenantStore = useTenantStore();

  const uploading = ref<boolean>(false);
  const progress = ref<number>(0);
  const uploadMode = ref<AiKbUploadMode | undefined>(undefined);
  const errorMessage = ref<string>('');

  let activeController: AbortController | null = null;

  function reset(): void {
    activeController?.abort();
    activeController = null;
    uploading.value = false;
    progress.value = 0;
    uploadMode.value = undefined;
    errorMessage.value = '';
  }

  function cancel(): void {
    if (!activeController) {
      return;
    }
    activeController.abort();
    activeController = null;
    uploading.value = false;
    errorMessage.value = '已取消上传';
  }

  async function uploadParts(
    file: File,
    initResult: AiKbUploadInitVO,
    signal: AbortSignal,
  ): Promise<void> {
    const partSize = Math.max(1, Number(initResult.partSize) || file.size || 1);

    if (initResult.uploadMode === 'PRESIGNED_SINGLE') {
      const targetUrl = initResult.uploadUrl?.trim();
      if (!targetUrl) {
        throw new Error('初始化上传未返回有效预签名直传地址');
      }
      await putAiKbPresignedChunk(targetUrl, file, initResult.uploadHeaders, signal);
      progress.value = 90;
      return;
    }

    if (initResult.uploadMode === 'PRESIGNED_MULTIPART') {
      const parts = [...(initResult.partUrls ?? [])].sort((a, b) => a.partNumber - b.partNumber);
      if (parts.length === 0) {
        throw new Error('初始化分片直传未返回分片地址清单');
      }
      let completed = 0;
      for (const part of parts) {
        if (signal.aborted) {
          throw new DOMException('Upload aborted', 'AbortError');
        }
        const start = (part.partNumber - 1) * partSize;
        const end = Math.min(file.size, start + partSize);
        const chunk = file.slice(start, end);
        await putAiKbPresignedChunk(part.uploadUrl, chunk, undefined, signal);
        completed += 1;
        progress.value = Math.round((completed / parts.length) * 90);
      }
      return;
    }

    const totalParts = Math.max(1, Number(initResult.totalParts) || 1);
    let uploadedBytes = 0;
    for (let partNumber = 1; partNumber <= totalParts; partNumber += 1) {
      if (signal.aborted) {
        throw new DOMException('Upload aborted', 'AbortError');
      }
      const start = (partNumber - 1) * partSize;
      const end = Math.min(file.size, start + partSize);
      const chunk = file.slice(start, end);
      const partBase = uploadedBytes;
      await uploadAiKbProxyPart(initResult.uploadToken, partNumber, chunk, {
        signal,
        onUploadProgress: loaded => {
          const totalLoaded = Math.min(file.size, partBase + loaded);
          progress.value = Math.min(89, Math.round((totalLoaded / Math.max(1, file.size)) * 90));
        },
      });
      uploadedBytes += chunk.size;
      progress.value = Math.min(90, Math.round((uploadedBytes / Math.max(1, file.size)) * 90));
    }
  }

  /**
   * 执行文档校验、三模上传与异步摄取提交。
   *
   * @param kbId 目标知识库主键
   * @param file 本地待上传文档
   * @param maxBytes 允许最大字节数（默认 20MB）
   * @returns 成功返回文档记录视图，失败或取消返回 `null`
   */
  async function uploadDocument(
    kbId: string,
    file: File,
    maxBytes = AI_KB_MAX_FILE_BYTES,
  ): Promise<AiKbDocVO | null> {
    const validationMsg = validateAiKbUploadFile(file, maxBytes);
    if (validationMsg) {
      errorMessage.value = validationMsg;
      return null;
    }

    reset();
    const controller = new AbortController();
    activeController = controller;
    uploading.value = true;

    try {
      const initResult = await initAiKbDocUpload(
        kbId,
        {
          filename: file.name,
          fileSize: file.size,
        },
        controller.signal,
      );
      if (activeController !== controller || controller.signal.aborted) {
        return null;
      }
      uploadMode.value = initResult.uploadMode;
      await uploadParts(file, initResult, controller.signal);
      if (activeController !== controller || controller.signal.aborted) {
        return null;
      }
      const created = await commitAiKbDocUpload(
        kbId,
        {
          uploadToken: initResult.uploadToken,
          docName: file.name,
        },
        controller.signal,
      );
      progress.value = 100;
      return created;
    } catch (error) {
      if (activeController !== controller || controller.signal.aborted || isAbortError(error)) {
        return null;
      }
      errorMessage.value = resolveAiErrorMessage(error, '上传知识库文档失败，请检查文件后重试');
      return null;
    } finally {
      if (activeController === controller) {
        activeController = null;
        uploading.value = false;
      }
    }
  }

  watch(
    () => tenantStore.activeTenantId,
    (nextTenant, prevTenant) => {
      if (prevTenant !== undefined && nextTenant !== prevTenant) {
        reset();
      }
    },
  );

  onBeforeUnmount(() => {
    activeController?.abort();
    activeController = null;
  });

  return {
    uploading,
    progress,
    uploadMode,
    errorMessage,
    uploadDocument,
    cancel,
    reset,
  };
}
