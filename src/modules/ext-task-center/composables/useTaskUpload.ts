import { isAbortError } from '@atengk/core';
import type {
  AsyncTaskReceipt,
  AsyncTaskUploadProgress,
  AsyncTaskUploadSubmitOptions,
} from '@/extensions/asyncTaskBridge';
import {
  abortTaskUpload,
  createMyTask,
  initTaskUpload,
  putTaskPresignedObject,
  uploadTaskProxyPart,
  type TaskUploadInitVO,
} from '../api/task';

/**
 * 异步任务导入源文件三模自适应上传与一步原子提交协调器：
 * 自动兼容 PRESIGNED_SINGLE、PRESIGNED_MULTIPART（S3 纯净 fetch(credentials: 'omit')）
 * 与 SERVER_PROXY（流式分片代理）三种传输通道，失败或中断自动清理未决上传会话。
 *
 * @author Ateng
 * @since 2026-12-15
 */

/**
 * 单文件分片级最大并发上传数。
 */
export const MAX_TASK_UPLOAD_PART_CONCURRENCY = 3;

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

  async function nextLoop(): Promise<void> {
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

  await Promise.all(Array.from({ length: concurrency }, () => nextLoop()));
}

function emitByteProgress(
  fileSize: number,
  partLoadedMap: Map<number, number>,
  onProgress?: (progress: AsyncTaskUploadProgress) => void,
): void {
  if (!onProgress) {
    return;
  }
  let loaded = 0;
  for (const partBytes of partLoadedMap.values()) {
    loaded += partBytes;
  }
  const clampedLoaded = Math.min(fileSize, Math.max(0, loaded));
  const percent = fileSize > 0 ? Math.min(95, Math.round((clampedLoaded / fileSize) * 95)) : 95;
  onProgress({
    loaded: clampedLoaded,
    total: fileSize,
    percent,
    phase: 'uploading',
  });
}

async function uploadSourceParts(
  file: File,
  initResult: TaskUploadInitVO,
  signal: AbortSignal | undefined,
  onProgress?: (progress: AsyncTaskUploadProgress) => void,
): Promise<void> {
  const partLoadedMap = new Map<number, number>();
  const partSize = Math.max(1, Number(initResult.partSize) || file.size || 1);

  if (initResult.uploadMode === 'PRESIGNED_SINGLE') {
    const uploadUrl = initResult.uploadUrl?.trim();
    if (!uploadUrl) {
      throw new Error('初始化上传接口未返回预签名直传地址');
    }
    await putTaskPresignedObject(uploadUrl, file, initResult.uploadHeaders, signal);
    onProgress?.({
      loaded: file.size,
      total: file.size,
      percent: 95,
      phase: 'uploading',
    });
    return;
  }

  if (initResult.uploadMode === 'PRESIGNED_MULTIPART') {
    const sortedParts = [...(initResult.partUrls ?? [])].sort(
      (left, right) => left.partNumber - right.partNumber,
    );
    if (sortedParts.length === 0) {
      throw new Error('初始化上传接口未返回分片预签名列表');
    }
    await runWithConcurrency(sortedParts, MAX_TASK_UPLOAD_PART_CONCURRENCY, signal, async part => {
      const start = (part.partNumber - 1) * partSize;
      const end = Math.min(file.size, start + partSize);
      const chunk = file.slice(start, end);
      await putTaskPresignedObject(part.uploadUrl, chunk, part.headers, signal);
      partLoadedMap.set(part.partNumber, chunk.size);
      emitByteProgress(file.size, partLoadedMap, onProgress);
    });
    return;
  }

  const totalParts = Math.max(1, Number(initResult.totalParts) || 1);
  const partNumbers = Array.from({ length: totalParts }, (_, idx) => idx + 1);
  await runWithConcurrency(partNumbers, MAX_TASK_UPLOAD_PART_CONCURRENCY, signal, async partNumber => {
    const start = (partNumber - 1) * partSize;
    const end = Math.min(file.size, start + partSize);
    const chunk = file.slice(start, end);
    await uploadTaskProxyPart(initResult.uploadToken, partNumber, chunk, {
      signal,
      onUploadProgress: loaded => {
        partLoadedMap.set(partNumber, Math.min(chunk.size, loaded));
        emitByteProgress(file.size, partLoadedMap, onProgress);
      },
    });
    partLoadedMap.set(partNumber, chunk.size);
    emitByteProgress(file.size, partLoadedMap, onProgress);
  });
}

function abortUploadSafely(token: string): void {
  const clean = token.trim();
  if (!clean) {
    return;
  }
  void abortTaskUpload(clean).catch(() => {
    // 会话可能已被安全闸销毁或过期，静默清理避免掩盖原始错误
  });
}

/**
 * 执行三模源文件上传并一步消费 uploadToken 提交异步任务。
 *
 * @param options 上传与任务提交配置
 * @returns 异步任务入队回执
 */
export async function uploadAndSubmitTaskFile(
  options: AsyncTaskUploadSubmitOptions,
): Promise<AsyncTaskReceipt> {
  const { file, taskCode, taskName, params, signal, onProgress } = options;
  if (file.size <= 0) {
    throw new Error('不支持上传空文件（0 字节）');
  }
  assertNotAborted(signal);

  onProgress?.({
    loaded: 0,
    total: file.size,
    percent: 0,
    phase: 'init',
  });

  let uploadToken = '';
  let tokenConsumed = false;

  try {
    const initResult = await initTaskUpload(
      {
        taskCode,
        originalName: file.name,
        contentType: file.type || undefined,
        fileSize: file.size,
      },
      signal,
    );
    uploadToken = initResult.uploadToken;
    assertNotAborted(signal);

    await uploadSourceParts(file, initResult, signal, onProgress);
    assertNotAborted(signal);

    onProgress?.({
      loaded: file.size,
      total: file.size,
      percent: 96,
      phase: 'submitting',
    });

    tokenConsumed = true;
    const receipt = await createMyTask(
      {
        taskCode,
        taskName,
        params,
        uploadToken,
      },
      signal,
    );

    onProgress?.({
      loaded: file.size,
      total: file.size,
      percent: 100,
      phase: 'submitting',
    });

    return {
      taskId: receipt.taskId,
      taskCode: receipt.taskCode,
      status: receipt.status,
      message: receipt.message,
    };
  } catch (error) {
    if (!tokenConsumed && uploadToken) {
      abortUploadSafely(uploadToken);
    }
    if (signal?.aborted && !isAbortError(error)) {
      throw createAbortError();
    }
    throw error;
  }
}
