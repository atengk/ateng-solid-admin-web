import { createPageResult, type PageResult } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';
import type {
  WorkflowAdminReassignRequest,
  WorkflowAdminTerminateRequest,
  WorkflowApproveTaskRequest,
  WorkflowAttachmentCompleteRequest,
  WorkflowAttachmentDownloadVO,
  WorkflowAttachmentInitRequest,
  WorkflowAttachmentInitVO,
  WorkflowAttachmentVO,
  WorkflowAvailableDefinitionVO,
  WorkflowCcPageQuery,
  WorkflowCcProcessRequest,
  WorkflowCcReadBatchRequest,
  WorkflowCcRecordVO,
  WorkflowDefinitionPageQuery,
  WorkflowDefinitionVersionVO,
  WorkflowDefinitionVO,
  WorkflowInstanceDetailVO,
  WorkflowInstancePageQuery,
  WorkflowInstanceResubmitRequest,
  WorkflowInstanceStartRequest,
  WorkflowInstanceVO,
  WorkflowInstanceWithdrawRequest,
  WorkflowPresetVO,
  WorkflowRecipientOptionsVO,
  WorkflowRejectTaskRequest,
  WorkflowReturnableNodeVO,
  WorkflowReturnTaskRequest,
  WorkflowSaveDraftRequest,
  WorkflowServiceHandlerVO,
  WorkflowTaskDetailVO,
  WorkflowTaskPageQuery,
  WorkflowTaskVO,
  WorkflowTransferTaskRequest,
  WorkflowValidateDefinitionRequest,
  WorkflowValidationVO,
  WorkflowWorkbenchCountsVO,
} from './types';

/**
 * 轻量审批工作流全量 REST HTTP API 封装（精确对齐后端 5 个工作流控制器 40 个端点）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

const WORKFLOW_BASE = '/admin/ext/workflow';

const DIRECT_FORBIDDEN_HEADER_NAMES = new Set([
  'satoken-admin',
  'authorization',
  'x-tenant-id',
  'content-length',
  'host',
  'connection',
]);

/**
 * 清洗对象存储预签名直传请求头，剥离认证头、租户头与浏览器禁止覆写头。
 *
 * @param rawHeaders 后端返回的预签名请求头映射
 * @returns 可安全传给纯净 fetch 的请求头对象
 */
export function sanitizeAttachmentDirectUploadHeaders(
  rawHeaders?: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!rawHeaders) {
    return {};
  }
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    const cleanKey = key.trim();
    if (!cleanKey || DIRECT_FORBIDDEN_HEADER_NAMES.has(cleanKey.toLowerCase())) {
      continue;
    }
    if (typeof value === 'string' && value.length > 0) {
      sanitized[cleanKey] = value;
    }
  }
  return sanitized;
}

function normalizePage<T>(page: PageResult<T> | null | undefined): PageResult<T> {
  return createPageResult(page?.records ?? [], page?.total, {
    current: page?.current,
    size: page?.size,
    pages: page?.pages,
  });
}

// ---------- 流程定义治理与通用选项 ----------

export async function listServiceHandlers(): Promise<WorkflowServiceHandlerVO[]> {
  return (await adminHttpClient.get<WorkflowServiceHandlerVO[]>(`${WORKFLOW_BASE}/service-handlers`)) ?? [];
}

export async function listWorkflowPresets(): Promise<WorkflowPresetVO[]> {
  return (await adminHttpClient.get<WorkflowPresetVO[]>(`${WORKFLOW_BASE}/definitions/presets`)) ?? [];
}

export async function getDefinitionPage(
  params?: WorkflowDefinitionPageQuery,
): Promise<PageResult<WorkflowDefinitionVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowDefinitionVO>>(
    `${WORKFLOW_BASE}/definitions/page`,
    { params },
  );
  return normalizePage(page);
}

export async function getDefinitionDetail(processKey: string): Promise<WorkflowDefinitionVO> {
  return adminHttpClient.get<WorkflowDefinitionVO>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}`,
  );
}

export async function listDefinitionVersions(
  processKey: string,
): Promise<WorkflowDefinitionVersionVO[]> {
  return (
    (await adminHttpClient.get<WorkflowDefinitionVersionVO[]>(
      `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}/versions`,
    )) ?? []
  );
}

export async function getDefinitionVersionDetail(
  processKey: string,
  versionNo: number,
): Promise<WorkflowDefinitionVersionVO> {
  return adminHttpClient.get<WorkflowDefinitionVersionVO>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}/versions/${versionNo}`,
  );
}

export async function validateDefinition(
  data: WorkflowValidateDefinitionRequest,
): Promise<WorkflowValidationVO> {
  const result = await adminHttpClient.post<WorkflowValidationVO, WorkflowValidateDefinitionRequest>(
    `${WORKFLOW_BASE}/definitions/validate`,
    data,
  );
  return {
    valid: Boolean(result?.valid),
    issues: result?.issues ?? [],
  };
}

export async function saveDefinitionDraft(
  data: WorkflowSaveDraftRequest,
): Promise<WorkflowDefinitionVO> {
  return adminHttpClient.post<WorkflowDefinitionVO, WorkflowSaveDraftRequest>(
    `${WORKFLOW_BASE}/definitions/draft`,
    data,
  );
}

export async function publishDefinition(processKey: string): Promise<WorkflowDefinitionVersionVO> {
  return adminHttpClient.post<WorkflowDefinitionVersionVO>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}/publish`,
  );
}

export async function suspendDefinition(processKey: string): Promise<WorkflowDefinitionVO> {
  return adminHttpClient.put<WorkflowDefinitionVO>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}/suspend`,
  );
}

export async function resumeDefinition(processKey: string): Promise<WorkflowDefinitionVO> {
  return adminHttpClient.put<WorkflowDefinitionVO>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}/resume`,
  );
}

export async function deleteDefinition(processKey: string): Promise<void> {
  await adminHttpClient.delete<void>(
    `${WORKFLOW_BASE}/definitions/${encodeURIComponent(processKey.trim())}`,
  );
}

export async function getRecipientOptions(params?: {
  keyword?: string;
  limit?: number;
}): Promise<WorkflowRecipientOptionsVO> {
  const res = await adminHttpClient.get<WorkflowRecipientOptionsVO>(
    `${WORKFLOW_BASE}/recipients/options`,
    { params },
  );
  return {
    departments: res?.departments ?? [],
    roles: res?.roles ?? [],
    users: res?.users ?? [],
  };
}

// ---------- 发起申请与个人视角实例 ----------

export async function listAvailableDefinitions(): Promise<WorkflowAvailableDefinitionVO[]> {
  return (
    (await adminHttpClient.get<WorkflowAvailableDefinitionVO[]>(
      `${WORKFLOW_BASE}/definitions/available`,
    )) ?? []
  );
}

export async function startWorkflowInstance(
  data: WorkflowInstanceStartRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowInstanceStartRequest>(
    `${WORKFLOW_BASE}/instances/start`,
    data,
  );
}

export async function resubmitWorkflowInstance(
  instanceId: string,
  data?: WorkflowInstanceResubmitRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowInstanceResubmitRequest>(
    `${WORKFLOW_BASE}/instances/${encodeURIComponent(instanceId.trim())}/resubmit`,
    data ?? {},
  );
}

export async function withdrawWorkflowInstance(
  instanceId: string,
  data?: WorkflowInstanceWithdrawRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowInstanceWithdrawRequest>(
    `${WORKFLOW_BASE}/instances/${encodeURIComponent(instanceId.trim())}/withdraw`,
    data ?? {},
  );
}

export async function getMyStartedInstancePage(
  params?: WorkflowInstancePageQuery,
): Promise<PageResult<WorkflowInstanceVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowInstanceVO>>(
    `${WORKFLOW_BASE}/instances/my-started/page`,
    { params },
  );
  return normalizePage(page);
}

export async function getPersonalInstanceDetail(
  instanceId: string,
): Promise<WorkflowInstanceDetailVO> {
  return adminHttpClient.get<WorkflowInstanceDetailVO>(
    `${WORKFLOW_BASE}/instances/${encodeURIComponent(instanceId.trim())}`,
  );
}

// ---------- 我的审批工作台 ----------

export async function getTodoTaskPage(
  params?: WorkflowTaskPageQuery,
): Promise<PageResult<WorkflowTaskVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowTaskVO>>(
    `${WORKFLOW_BASE}/tasks/todo/page`,
    { params },
  );
  return normalizePage(page);
}

export async function getDoneTaskPage(
  params?: WorkflowTaskPageQuery,
): Promise<PageResult<WorkflowTaskVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowTaskVO>>(
    `${WORKFLOW_BASE}/tasks/done/page`,
    { params },
  );
  return normalizePage(page);
}

export async function getWorkbenchCounts(): Promise<WorkflowWorkbenchCountsVO> {
  const counts = await adminHttpClient.get<WorkflowWorkbenchCountsVO>(
    `${WORKFLOW_BASE}/tasks/workbench-counts`,
  );
  return {
    todoCount: Number(counts?.todoCount ?? 0),
    unreadCcCount: Number(counts?.unreadCcCount ?? 0),
    returnedCount: Number(counts?.returnedCount ?? 0),
  };
}

export async function getTaskDetail(taskId: string): Promise<WorkflowTaskDetailVO> {
  return adminHttpClient.get<WorkflowTaskDetailVO>(
    `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}`,
  );
}

export async function approveTask(
  taskId: string,
  data?: WorkflowApproveTaskRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowApproveTaskRequest>(
    `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}/approve`,
    data ?? {},
  );
}

export async function rejectTask(
  taskId: string,
  data?: WorkflowRejectTaskRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowRejectTaskRequest>(
    `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}/reject`,
    data ?? {},
  );
}

export async function getReturnableNodes(taskId: string): Promise<WorkflowReturnableNodeVO[]> {
  return (
    (await adminHttpClient.get<WorkflowReturnableNodeVO[]>(
      `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}/returnable-nodes`,
    )) ?? []
  );
}

export async function returnTask(
  taskId: string,
  data: WorkflowReturnTaskRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowReturnTaskRequest>(
    `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}/return`,
    data,
  );
}

export async function transferTask(
  taskId: string,
  data: WorkflowTransferTaskRequest,
): Promise<WorkflowTaskVO> {
  return adminHttpClient.post<WorkflowTaskVO, WorkflowTransferTaskRequest>(
    `${WORKFLOW_BASE}/tasks/${encodeURIComponent(taskId.trim())}/transfer`,
    data,
  );
}

export async function ccWorkflowInstance(
  instanceId: string,
  data: WorkflowCcProcessRequest,
): Promise<void> {
  await adminHttpClient.post<void, WorkflowCcProcessRequest>(
    `${WORKFLOW_BASE}/instances/${encodeURIComponent(instanceId.trim())}/cc`,
    data,
  );
}

export async function getCcPage(
  params?: WorkflowCcPageQuery,
): Promise<PageResult<WorkflowCcRecordVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowCcRecordVO>>(
    `${WORKFLOW_BASE}/cc/page`,
    { params },
  );
  return normalizePage(page);
}

export async function markCcRead(ccId: string): Promise<void> {
  await adminHttpClient.put<void>(`${WORKFLOW_BASE}/cc/${encodeURIComponent(ccId.trim())}/read`);
}

export async function markCcReadBatch(ccIds: string[]): Promise<number> {
  const count = await adminHttpClient.put<number, WorkflowCcReadBatchRequest>(
    `${WORKFLOW_BASE}/cc/read-batch`,
    { ccIds },
  );
  return Number(count ?? 0);
}

// ---------- 实例监控与特权干预 ----------

export async function getManageInstancePage(
  params?: WorkflowInstancePageQuery,
): Promise<PageResult<WorkflowInstanceVO>> {
  const page = await adminHttpClient.get<PageResult<WorkflowInstanceVO>>(
    `${WORKFLOW_BASE}/manage/instances/page`,
    { params },
  );
  return normalizePage(page);
}

export async function getManageInstanceDetail(
  instanceId: string,
): Promise<WorkflowInstanceDetailVO> {
  return adminHttpClient.get<WorkflowInstanceDetailVO>(
    `${WORKFLOW_BASE}/manage/instances/${encodeURIComponent(instanceId.trim())}`,
  );
}

export async function reassignManageTask(
  taskId: string,
  data: WorkflowAdminReassignRequest,
): Promise<WorkflowTaskVO> {
  return adminHttpClient.post<WorkflowTaskVO, WorkflowAdminReassignRequest>(
    `${WORKFLOW_BASE}/manage/tasks/${encodeURIComponent(taskId.trim())}/reassign`,
    data,
  );
}

export async function terminateManageInstance(
  instanceId: string,
  data?: WorkflowAdminTerminateRequest,
): Promise<WorkflowInstanceVO> {
  return adminHttpClient.post<WorkflowInstanceVO, WorkflowAdminTerminateRequest>(
    `${WORKFLOW_BASE}/manage/instances/${encodeURIComponent(instanceId.trim())}/terminate`,
    data ?? {},
  );
}

// ---------- 受控审批附件三模上传与现签下载 ----------

export async function initAttachmentUpload(
  data: WorkflowAttachmentInitRequest,
  signal?: AbortSignal,
): Promise<WorkflowAttachmentInitVO> {
  const res = await adminHttpClient.post<WorkflowAttachmentInitVO, WorkflowAttachmentInitRequest>(
    `${WORKFLOW_BASE}/attachments/upload-init`,
    data,
    { signal },
  );
  return {
    ...res,
    uploadHeaders: res.uploadHeaders ?? {},
    partUrls: res.partUrls ?? [],
  };
}

/**
 * 使用无凭据纯净 fetch 向对象存储预签名地址直传单文件或单个分片。
 */
export async function putAttachmentPresignedObject(
  uploadUrl: string,
  payload: Blob,
  rawHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<void> {
  const headers = sanitizeAttachmentDirectUploadHeaders(rawHeaders);
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    body: payload,
    headers,
    signal,
    credentials: 'omit',
  });
  if (!response.ok) {
    throw new Error(`附件对象存储直传失败（HTTP ${response.status}）`);
  }
}

export async function uploadAttachmentProxyPart(
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  options?: {
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<void> {
  await adminHttpClient.put<void, Blob>(
    `${WORKFLOW_BASE}/attachments/upload-parts/${encodeURIComponent(uploadToken)}/${partNumber}`,
    chunk,
    {
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      timeout: 120_000,
      signal: options?.signal,
      onUploadProgress: options?.onUploadProgress
        ? event => {
            const total = event.total ?? chunk.size;
            options.onUploadProgress?.(event.loaded, total);
          }
        : undefined,
    },
  );
}

export async function completeAttachmentUpload(
  data: WorkflowAttachmentCompleteRequest,
  signal?: AbortSignal,
): Promise<WorkflowAttachmentVO> {
  return adminHttpClient.post<WorkflowAttachmentVO, WorkflowAttachmentCompleteRequest>(
    `${WORKFLOW_BASE}/attachments/upload-complete`,
    data,
    { signal },
  );
}

export async function getAttachmentDownloadUrl(
  fileId: string,
): Promise<WorkflowAttachmentDownloadVO> {
  return adminHttpClient.get<WorkflowAttachmentDownloadVO>(
    `${WORKFLOW_BASE}/attachments/${encodeURIComponent(fileId.trim())}/download-url`,
  );
}
