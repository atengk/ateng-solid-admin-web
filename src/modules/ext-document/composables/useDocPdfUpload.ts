import { onBeforeUnmount, ref, watch } from 'vue';
import { isAbortError } from '@atengk/core';
import { useTenantStore } from '@/stores/tenant';
import {
  initDocGovernUpload,
  putDocPresignedChunk,
  uploadDocGovernProxyPart,
  type DocGovernUploadInitVO,
  type DocGovernUploadMode,
} from '../api/document';
import {
  DEFAULT_DOC_CAPABILITIES,
  resolveDocErrorMessage,
  validatePdfUploadFile,
} from '../documentHelper';

/**
 * 待治理大 PDF（<= 20MB）三模自适应上传组合式状态（PRESIGNED_SINGLE / PRESIGNED_MULTIPART / SERVER_PROXY）：
 * 无冗余 upload-confirm 调用，分片上传完即产出 uploadToken 供页图收敛与治理提交一步消费；
 * 工作租户切换或组件卸载时确定性中止在途请求。
 *
 * @author Ateng
 * @since 2026-12-17
 */
export function useDocPdfUpload() {
  const tenantStore = useTenantStore();

  const uploading = ref<boolean>(false);
  const progress = ref<number>(0);
  const uploadMode = ref<DocGovernUploadMode | undefined>(undefined);
  const uploadToken = ref<string>('');
  const uploadedFileName = ref<string>('');
  const uploadedFileSize = ref<number>(0);
  const errorMessage = ref<string>('');

  let activeController: AbortController | null = null;

  function reset(): void {
    activeController?.abort();
    activeController = null;
    uploading.value = false;
    progress.value = 0;
    uploadMode.value = undefined;
    uploadToken.value = '';
    uploadedFileName.value = '';
    uploadedFileSize.value = 0;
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
    initResult: DocGovernUploadInitVO,
    signal: AbortSignal,
  ): Promise<void> {
    const partSize = Math.max(1, Number(initResult.partSize) || file.size || 1);

    if (initResult.uploadMode === 'PRESIGNED_SINGLE') {
      const targetUrl = initResult.uploadUrl?.trim();
      if (!targetUrl) {
        throw new Error('初始化上传未返回有效预签名直传地址');
      }
      await putDocPresignedChunk(targetUrl, file, initResult.uploadHeaders, signal);
      progress.value = 100;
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
        await putDocPresignedChunk(part.uploadUrl, chunk, undefined, signal);
        completed += 1;
        progress.value = Math.round((completed / parts.length) * 100);
      }
      return;
    }

    // SERVER_PROXY：原始二进制分片代理通道（单片 <= 4MB）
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
      await uploadDocGovernProxyPart(initResult.uploadToken, partNumber, chunk, {
        signal,
        onUploadProgress: loaded => {
          const totalLoaded = Math.min(file.size, partBase + loaded);
          progress.value = Math.min(99, Math.round((totalLoaded / Math.max(1, file.size)) * 100));
        },
      });
      uploadedBytes += chunk.size;
      progress.value = Math.min(100, Math.round((uploadedBytes / Math.max(1, file.size)) * 100));
    }
  }

  /**
   * 校验并执行大 PDF 三模自适应上传。
   *
   * @param file     用户选择的本地 PDF 文件
   * @param maxBytes 服务端允许的最大字节数（默认 20MB）
   * @returns 成功返回 uploadToken，失败返回空字符串
   */
  async function uploadFile(
    file: File,
    maxBytes = DEFAULT_DOC_CAPABILITIES.maxPdfInputBytes,
  ): Promise<string> {
    const validationMsg = validatePdfUploadFile(file, maxBytes);
    if (validationMsg) {
      errorMessage.value = validationMsg;
      return '';
    }

    reset();
    const controller = new AbortController();
    activeController = controller;
    uploading.value = true;
    uploadedFileName.value = file.name;
    uploadedFileSize.value = file.size;

    try {
      const initResult = await initDocGovernUpload(
        {
          filename: file.name,
          fileSize: file.size,
          contentType: file.type || 'application/pdf',
        },
        controller.signal,
      );
      if (activeController !== controller || controller.signal.aborted) {
        return '';
      }
      uploadMode.value = initResult.uploadMode;
      await uploadParts(file, initResult, controller.signal);
      if (activeController !== controller || controller.signal.aborted) {
        return '';
      }
      uploadToken.value = initResult.uploadToken;
      progress.value = 100;
      return initResult.uploadToken;
    } catch (error) {
      if (activeController !== controller || controller.signal.aborted || isAbortError(error)) {
        return '';
      }
      errorMessage.value = resolveDocErrorMessage(error, '上传待治理 PDF 失败，请检查文件后重试');
      uploadToken.value = '';
      return '';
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
    uploadToken,
    uploadedFileName,
    uploadedFileSize,
    errorMessage,
    uploadFile,
    cancel,
    reset,
  };
}
