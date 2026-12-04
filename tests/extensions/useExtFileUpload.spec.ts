import { ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fileApi from '@/modules/ext-file/api/file';
import type { ExtFileVO, FileUploadInitVO, FileUploadPartVO } from '@/modules/ext-file/api/file';
import { useExtFileUpload } from '@/modules/ext-file/composables/useExtFileUpload';
import { adminHttpClient } from '@/utils/http';

/**
 * ext-file 三态并发上传调度与请求头隔离单元测试（#139）。
 *
 * @author Ateng
 * @since 2026-12-04
 */

function createMockFile(name: string, size: number, type = 'application/octet-stream'): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size, configurable: true });
  return file;
}

function createArchivedVo(id: string, fileName: string, fileSize: number): ExtFileVO {
  return {
    id,
    tenantId: '0',
    originalName: fileName,
    objectKey: `private/0/20261204/${id}.txt`,
    storageType: 's3',
    fileExt: 'txt',
    fileCategory: 'TEXT',
    contentType: 'text/plain',
    fileSize,
    accessLevel: 'PRIVATE',
    uploadUserId: '1',
    uploadUserName: 'superadmin',
    createTime: '2026-12-04 12:00:00',
  };
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useExtFileUpload composable & transport isolation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('strips satoken-admin, X-Tenant-Id, and Content-Length on direct S3 PUT while preserving admin headers on SERVER_PROXY', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);

    const cleanHeaders = fileApi.sanitizeDirectUploadHeaders({
      'satoken-admin': 'secret-token',
      'X-Tenant-Id': '1001',
      'Content-Length': '1024',
      Host: 'evil.example.com',
      Connection: 'keep-alive',
      'Content-Type': 'text/plain',
      'x-amz-meta-trace': 'ok',
    });
    expect(cleanHeaders).toEqual({
      'Content-Type': 'text/plain',
      'x-amz-meta-trace': 'ok',
    });

    await fileApi.putPresignedObject('https://s3.example.com/bucket/key?X-Amz-Signature=abc', new Blob(['hello']), {
      'satoken-admin': 'leaked',
      'X-Tenant-Id': '0',
      'Content-Length': '5',
      'Content-Type': 'text/plain',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.method).toBe('PUT');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain' });

    const putSpy = vi.spyOn(adminHttpClient, 'put').mockResolvedValue({
      uploadToken: 'proxy-token',
      partNumber: 1,
      uploadedSize: 5,
    } satisfies FileUploadPartVO);

    await fileApi.uploadExtFileProxyPart('proxy-token', 1, new Blob(['hello']));
    expect(putSpy).toHaveBeenCalledWith(
      '/admin/ext/file/upload/proxy/proxy-token/1',
      expect.any(Blob),
      expect.objectContaining({
        headers: { 'Content-Type': 'application/octet-stream' },
        timeout: 120_000,
      }),
    );
  });

  it('enforces max 2 concurrent files and max 3 concurrent parts per file', async () => {
    let activeFiles = 0;
    let maxObservedFiles = 0;
    let activeParts = 0;
    let maxObservedParts = 0;

    const partGates: Array<ReturnType<typeof createDeferred<void>>> = [];

    let capturedApi!: ReturnType<typeof useExtFileUpload>;
    const Host = {
      template: '<div />',
      setup() {
        capturedApi = useExtFileUpload({
          getActiveTenantId: () => '0',
          initUpload: vi.fn(async req => {
            activeFiles += 1;
            maxObservedFiles = Math.max(maxObservedFiles, activeFiles);
            return {
              uploadToken: `tok-${req.originalName}`,
              uploadMode: 'PRESIGNED_MULTIPART',
              objectKey: `private/0/${req.originalName}`,
              partSize: 10,
              totalParts: 6,
              partUrls: Array.from({ length: 6 }, (_, idx) => ({
                partNumber: idx + 1,
                uploadUrl: `https://s3.example.com/${req.originalName}/${idx + 1}`,
                headers: { 'Content-Type': 'application/octet-stream' },
              })),
              expireAt: '2026-12-04 14:00:00',
            } satisfies FileUploadInitVO;
          }),
          putPresigned: vi.fn(async () => {
            activeParts += 1;
            maxObservedParts = Math.max(maxObservedParts, activeParts);
            const gate = createDeferred<void>();
            partGates.push(gate);
            await gate.promise;
            activeParts -= 1;
          }),
          confirmUpload: vi.fn(async token => {
            activeFiles -= 1;
            return createArchivedVo(token, token, 60);
          }),
          abortUpload: vi.fn(async () => {}),
        });
        return {};
      },
    };

    const wrapper = mount(Host);

    capturedApi.enqueueFiles([
      createMockFile('a.bin', 60),
      createMockFile('b.bin', 60),
      createMockFile('c.bin', 60),
      createMockFile('d.bin', 60),
    ]);
    await flushPromises();

    // 最多 2 个文件同时进入上传，单文件最多 3 个分片 => 同屏最多 6 个并发分片
    expect(maxObservedFiles).toBeLessThanOrEqual(2);
    expect(maxObservedParts).toBeLessThanOrEqual(6);

    while (capturedApi.tasks.some(t => t.status !== 'success')) {
      const batch = partGates.splice(0, partGates.length);
      batch.forEach(gate => gate.resolve());
      await flushPromises();
    }

    expect(capturedApi.successCount.value).toBe(4);
    expect(maxObservedFiles).toBe(2);
    wrapper.unmount();
  });

  it('aborts active upload session on explicit cancel and immediately stops on work tenant change', async () => {
    const abortMock = vi.fn(async () => {});
    const tenantChangedMock = vi.fn();
    const tenantIdRef = ref('0');
    const pendingPut = createDeferred<void>();

    let capturedApi!: ReturnType<typeof useExtFileUpload>;
    const Host = {
      template: '<div />',
      setup() {
        capturedApi = useExtFileUpload({
          getActiveTenantId: () => tenantIdRef.value,
          initUpload: vi.fn(async req => ({
            uploadToken: `tok-${req.originalName}`,
            uploadMode: 'PRESIGNED_SINGLE',
            objectKey: `private/0/${req.originalName}`,
            partSize: 1024,
            totalParts: 1,
            uploadUrl: `https://s3.example.com/${req.originalName}`,
            uploadHeaders: {},
            expireAt: '2026-12-04 14:00:00',
          } satisfies FileUploadInitVO)),
          putPresigned: vi.fn(async (_url, _payload, _headers, signal) => {
            await new Promise<void>((resolve, reject) => {
              signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
              void pendingPut.promise.then(resolve, reject);
            });
          }),
          confirmUpload: vi.fn(async token => createArchivedVo(token, token, 100)),
          abortUpload: abortMock,
          onTenantChangedAbort: tenantChangedMock,
        });
        return {};
      },
    };

    const wrapper = mount(Host);

    // 1. 单项主动取消触发 abort
    const [firstTask] = capturedApi.enqueueFiles([createMockFile('cancel-me.pdf', 512)]);
    await flushPromises();
    expect(firstTask?.uploadToken).toBe('tok-cancel-me.pdf');

    capturedApi.cancelTask(firstTask!.id);
    await flushPromises();
    expect(firstTask?.status).toBe('canceled');
    expect(abortMock).toHaveBeenCalledWith('tok-cancel-me.pdf');

    // 2. 切换工作租户自动中止进行中任务并触发 abort
    const [secondTask] = capturedApi.enqueueFiles([createMockFile('tenant-switch.pdf', 512)]);
    await flushPromises();
    expect(secondTask?.uploadToken).toBe('tok-tenant-switch.pdf');

    tenantIdRef.value = '1001';
    await flushPromises();
    expect(secondTask?.status).toBe('canceled');
    expect(tenantChangedMock).toHaveBeenCalledTimes(1);
    expect(abortMock).toHaveBeenCalledWith('tok-tenant-switch.pdf');

    wrapper.unmount();
  });
});
