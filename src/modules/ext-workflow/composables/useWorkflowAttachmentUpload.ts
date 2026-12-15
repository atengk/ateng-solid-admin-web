import { isAbortError } from '@atengk/core';
import type { FormUploadFileItem } from '@atengk/form-designer-vue/renderer';
import {
  completeAttachmentUpload,
  getAttachmentDownloadUrl,
  initAttachmentUpload,
  putAttachmentPresignedObject,
  uploadAttachmentProxyPart,
} from '../api/workflow';
import type { WorkflowAttachmentInitVO } from '../api/types';

/**
 * 审批工作流受控附件三模自适应上传与现签短链下载协调器。
 * 兼容 PRESIGNED_SINGLE、PRESIGNED_MULTIPART（纯净 fetch credentials: 'omit'）
 * 与 SERVER_PROXY（流式二进制分片，守住核心服务 5MB Multipart 限额）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

export const MAX_WORKFLOW_ATTACHMENT_PART_CONCURRENCY = 3;

export interface WorkflowAttachmentUploadOptions {
  file: File;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('已取消上传', 'AbortError');
  }
  const err = new Error('已取消上传');
  err.name = 'AbortError';
  return err;
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  signal: AbortSignal | undefined,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  const concurrency = Math.max(1, Math.min(limit, items.length));
  let cursor = 0;

  async function loop(): Promise<void> {
    while (!signal?.aborted) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) {
        return;
      }
      const item = items[idx];
      if (item === undefined) {
        return;
      }
      await worker(item);
    }
    throw createAbortError();
  }

  await Promise.all(Array.from({ length: concurrency }, () => loop()));
}

function emitProgress(
  totalSize: number,
  loadedMap: Map<number, number>,
  onProgress?: (percent: number) => void,
): void {
  if (!onProgress) {
    return;
  }
  let loaded = 0;
  for (const val of loadedMap.values()) {
    loaded += val;
  }
  const percent = totalSize > 0 ? Math.min(95, Math.round((loaded / totalSize) * 95)) : 95;
  onProgress(percent);
}

async function uploadParts(
  file: File,
  initRes: WorkflowAttachmentInitVO,
  signal: AbortSignal | undefined,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const partSize = Math.max(1, Number(initRes.partSize) || file.size || 1);
  const loadedMap = new Map<number, number>();

  if (initRes.uploadMode === 'PRESIGNED_SINGLE') {
    const uploadUrl = initRes.uploadUrl?.trim();
    if (!uploadUrl) {
      throw new Error('初始化附件上传未返回预签名地址');
    }
    await putAttachmentPresignedObject(uploadUrl, file, initRes.uploadHeaders, signal);
    onProgress?.(95);
    return;
  }

  if (initRes.uploadMode === 'PRESIGNED_MULTIPART') {
    const sortedParts = [...(initRes.partUrls ?? [])].sort(
      (left, right) => left.partNumber - right.partNumber,
    );
    if (sortedParts.length === 0) {
      throw new Error('初始化附件上传未返回分片预签名列表');
    }
    await runWithConcurrency(sortedParts, MAX_WORKFLOW_ATTACHMENT_PART_CONCURRENCY, signal, async part => {
      const start = (part.partNumber - 1) * partSize;
      const end = Math.min(file.size, start + partSize);
      const chunk = file.slice(start, end);
      await putAttachmentPresignedObject(part.uploadUrl, chunk, part.headers, signal);
      loadedMap.set(part.partNumber, chunk.size);
      emitProgress(file.size, loadedMap, onProgress);
    });
    return;
  }

  const totalParts = Math.max(1, Number(initRes.totalParts) || 1);
  const partNumbers = Array.from({ length: totalParts }, (_, i) => i + 1);
  await runWithConcurrency(partNumbers, MAX_WORKFLOW_ATTACHMENT_PART_CONCURRENCY, signal, async partNumber => {
    const start = (partNumber - 1) * partSize;
    const end = Math.min(file.size, start + partSize);
    const chunk = file.slice(start, end);
    await uploadAttachmentProxyPart(initRes.uploadToken, partNumber, chunk, {
      signal,
      onUploadProgress: loaded => {
        loadedMap.set(partNumber, Math.min(chunk.size, loaded));
        emitProgress(file.size, loadedMap, onProgress);
      },
    });
    loadedMap.set(partNumber, chunk.size);
    emitProgress(file.size, loadedMap, onProgress);
  });
}

/**
 * 执行单个审批附件三模上传并落库为 DRAFT 记录，返回精简表单存储条目（绝不暴露内部路径）。
 *
 * @param options 上传配置
 * @returns 符合 FormUploadFileItem 的脱敏附件条目
 */
export async function uploadWorkflowAttachment(
  options: WorkflowAttachmentUploadOptions,
): Promise<FormUploadFileItem> {
  const { file, signal, onProgress } = options;
  if (file.size <= 0) {
    throw new Error('不支持上传 0 字节空文件');
  }
  assertNotAborted(signal);
  onProgress?.(0);

  try {
    const initRes = await initAttachmentUpload(
      {
        fileName: file.name,
        fileSize: file.size,
        contentType: file.type || undefined,
      },
      signal,
    );
    assertNotAborted(signal);

    await uploadParts(file, initRes, signal, onProgress);
    assertNotAborted(signal);

    const completed = await completeAttachmentUpload({ uploadToken: initRes.uploadToken }, signal);
    onProgress?.(100);

    return {
      fileId: completed.fileId,
      fileName: completed.fileName,
      fileUrl: '',
      size: completed.fileSize,
      contentType: completed.contentType,
    };
  } catch (error) {
    if (signal?.aborted && !isAbortError(error)) {
      throw createAbortError();
    }
    throw error;
  }
}

/**
 * 现签 5 分钟受控下载短链并触发浏览器附件下载（强制 attachment，防脚本执行）。
 *
 * @param fileId 附件主键 ID
 */
export async function downloadWorkflowAttachment(fileId: string): Promise<void> {
  const info = await getAttachmentDownloadUrl(fileId);
  const anchor = document.createElement('a');
  anchor.href = info.downloadUrl;
  anchor.download = info.fileName;
  anchor.rel = 'noopener noreferrer';
  anchor.target = '_blank';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
