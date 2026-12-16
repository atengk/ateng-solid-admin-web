import { defineComponent } from 'vue';
import { createPageResult } from '@atengk/core';
import AtengElementPlus, { DictManager } from '@atengk/element-plus';
import { createAtengVue } from '@atengk/vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import ElementPlus, { ElMessage } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveDynamicViewComponent } from '@/extensions/viewResolver';
import extWorkflowDescriptor from '@/modules/ext-workflow';
import * as workflowApi from '@/modules/ext-workflow/api/workflow';
import { sanitizeAttachmentDirectUploadHeaders } from '@/modules/ext-workflow/api/workflow';
import type { ProcessGraph, WorkflowInstanceDetailVO } from '@/modules/ext-workflow/api/types';
import WorkflowEdgeFieldsPanel from '@/modules/ext-workflow/components/designer/WorkflowEdgeFieldsPanel.vue';
import WorkflowFormStencil from '@/modules/ext-workflow/components/designer/WorkflowFormStencil.vue';
import WorkflowInstanceDrawer from '@/modules/ext-workflow/components/WorkflowInstanceDrawer.vue';
import WorkflowJsonImportDialog from '@/modules/ext-workflow/components/WorkflowJsonImportDialog.vue';
import { uploadWorkflowAttachment } from '@/modules/ext-workflow/composables/useWorkflowAttachmentUpload';
import { resetWorkflowRecipientsCache } from '@/modules/ext-workflow/composables/useWorkflowRecipients';
import {
  buildFlowStatusMap,
  CANONICAL_CONTAINER_WIDGET_TYPES,
  CANONICAL_LEAF_WIDGET_TYPES,
  collectFormFieldEntries,
  fromFlowGraph,
  normalizeToFormSchema,
  sanitizeModelKey,
  serializeCanonicalFormSchema,
  toBackendFieldPermissions,
  toFlowGraph,
  toFrontendFieldPermissions,
} from '@/modules/ext-workflow/workflowHelper';
import { useAuthStore } from '@/stores/auth';
import { setupDictManager } from '@/utils/dict';
import { adminAuthManager, adminHttpClient, adminTenantManager } from '@/utils/http';

/**
 * ext-workflow 自研端适配器、几何保真、14+3 白名单、SpEL 显隐守卫、三模附件直传与监控干预单测（#266）。
 *
 * @author Ateng
 * @since 2026-12-15
 */

const wrappers: VueWrapper[] = [];

function trackWrapper(wrapper: VueWrapper): VueWrapper {
  wrappers.push(wrapper);
  return wrapper;
}

describe('ext-workflow adapters, designer guards & runtime views (#266)', () => {
  let pinia: ReturnType<typeof createPinia>;
  let atengVue: ReturnType<typeof createAtengVue>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    adminAuthManager.setToken('valid-token');
    adminTenantManager.setTenantId('0');
    useAuthStore().syncTokenFromManager();
    atengVue = createAtengVue({
      httpClient: adminHttpClient,
      authManager: adminAuthManager,
      tenantManager: adminTenantManager,
      superAdminRoles: ['super_admin'],
      defaultSize: 10,
    });
    DictManager.setProvider(async () => []);
    DictManager.setBatchProvider(async () => ({}));
  });

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    resetWorkflowRecipientsCache();
    setupDictManager();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('registers only fullscreen /ext/workflow/designer/:id without extra shell slots and resolves all 4 runtime views', () => {
    expect(extWorkflowDescriptor.id).toBe('workflow');
    expect(extWorkflowDescriptor.slots).toBeUndefined();
    expect(extWorkflowDescriptor.protectedRoutes).toHaveLength(1);
    expect(extWorkflowDescriptor.protectedRoutes?.[0]?.path).toBe('/ext/workflow/designer/:id');
    expect(extWorkflowDescriptor.protectedRoutes?.[0]?.meta?.noLayout).toBe(true);

    expect(resolveDynamicViewComponent('ext/workflow/start/index')).toBeTypeOf('function');
    expect(resolveDynamicViewComponent('ext/workflow/workbench/index')).toBeTypeOf('function');
    expect(resolveDynamicViewComponent('ext/workflow/definition/index')).toBeTypeOf('function');
    expect(resolveDynamicViewComponent('ext/workflow/instance/index')).toBeTypeOf('function');
  });

  it('preserves node geometry (x/y/width/height) and edge pointsList through bidirectional graph conversion and strips transient runtime keys', () => {
    const backendGraph: ProcessGraph = {
      nodes: [
        {
          nodeId: 'start',
          nodeName: '发起申请',
          nodeType: 'START',
          properties: { x: 100, y: 200, width: 120, height: 60, starterScopeType: 'ALL' },
        },
        {
          nodeId: 'approve_1',
          nodeName: '主管审批',
          nodeType: 'USER_TASK',
          signType: 'SINGLE',
          assigneeConfig: { type: 'DEPT_LEADER', params: { skipSelf: true } },
          emptyAssigneePolicy: 'FAIL_FAST',
          properties: {
            x: 360,
            y: 200,
            width: 180,
            height: 76,
            allowReturn: true,
            returnScope: 'START',
            executionStatus: 'processing',
            audit: [{ operator: '张三' }],
          },
        },
      ],
      edges: [
        {
          edgeId: 'e1',
          sourceNodeId: 'start',
          targetNodeId: 'approve_1',
          edgeName: '提交',
          priority: 1,
          defaultEdge: false,
          properties: {
            pointsList: [
              { x: 160, y: 200 },
              { x: 270, y: 200 },
            ],
            text: { x: 215, y: 186 },
            status: 'completed',
          },
        },
      ],
    };

    const flowGraph = toFlowGraph(backendGraph);
    expect(flowGraph.nodes[1]?.width).toBe(180);
    expect(flowGraph.nodes[1]?.height).toBe(76);
    expect(flowGraph.nodes[1]?.properties?.executionStatus).toBeUndefined();
    expect(flowGraph.edges[0]?.pointsList).toEqual([
      { x: 160, y: 200 },
      { x: 270, y: 200 },
    ]);

    const restored = fromFlowGraph(flowGraph);
    expect(restored.nodes[1]?.properties?.width).toBe(180);
    expect(restored.nodes[1]?.properties?.height).toBe(76);
    expect(restored.nodes[1]?.properties?.returnScope).toBe('START');
    expect(restored.nodes[1]?.properties?.audit).toBeUndefined();
    expect(restored.edges[0]?.properties?.pointsList).toEqual([
      { x: 160, y: 200 },
      { x: 270, y: 200 },
    ]);
    expect(restored.edges[0]?.properties?.text).toEqual({ x: 215, y: 186 });
    expect(restored.edges[0]?.properties?.status).toBeUndefined();
  });

  it('normalizes canonical 14+3 form schema, strips forbidden script keys, sanitizes modelKey, and converts permissions case', () => {
    expect(sanitizeModelKey('el-date-range-1')).toBe('el_date_range_1');
    const normalized = normalizeToFormSchema({
      widgets: [
        {
          type: 'el-input',
          modelKey: 'subject',
          label: '报销事由',
          props: { validator: 'evil()', onClick: 'alert(1)', maxlength: 100 },
        },
        {
          type: 'rich-editor',
          modelKey: 'badField',
          label: '非法富文本',
        },
        {
          type: 'subform',
          modelKey: 'items',
          label: '明细',
          children: [
            { type: 'input-number', modelKey: 'itemAmount', label: '金额' },
            { type: 'subform', modelKey: 'nested', label: '非法二层子表', children: [] },
          ],
        },
      ],
    });

    expect(normalized.widgetList.map(w => w.type)).toEqual(['input', 'subform']);
    expect(normalized.widgetList[1]?.children?.map(c => c.modelKey)).toEqual(['itemAmount']);
    expect(normalized.widgetList[0]?.props?.validator).toBeUndefined();
    expect(normalized.widgetList[0]?.props?.onClick).toBeUndefined();

    const serialized = serializeCanonicalFormSchema(normalized);
    expect(Array.isArray(serialized.widgets)).toBe(true);
    expect((serialized as { widgetList?: unknown }).widgetList).toBeUndefined();

    const entries = collectFormFieldEntries(normalized);
    expect(entries.map(e => e.path)).toEqual(['subject', 'items', 'items.itemAmount']);

    const frontPerms = toFrontendFieldPermissions({
      subject: 'REQUIRED',
      'items.itemAmount': 'HIDDEN',
    });
    expect(frontPerms).toEqual({ subject: 'required', 'items.itemAmount': 'hidden' });
    expect(toBackendFieldPermissions(frontPerms)).toEqual({
      subject: 'REQUIRED',
      'items.itemAmount': 'HIDDEN',
    });
  });

  it('maps backend uppercase statuses and histories to AtengFlowViewer lowercase FlowStatusMap', () => {
    const map = buildFlowStatusMap(
      { start: 'COMPLETED', dept: 'CURRENT', fin: 'PENDING' },
      [
        {
          id: '100',
          tenantId: '0',
          instanceId: '200',
          nodeId: 'start',
          nodeName: '发起',
          actionType: 'START',
          actionLabel: '发起申请',
          operatorName: '张三',
          operateTime: '2026-12-15 10:00:00',
        },
      ],
      {
        nodes: [],
        edges: [{ edgeId: 'e1', sourceNodeId: 'start', targetNodeId: 'dept' }],
      },
    );
    expect(map.start).toEqual(
      expect.objectContaining({
        status: 'completed',
        audit: [expect.objectContaining({ operator: '张三', statusText: '发起申请' })],
      }),
    );
    expect(map.dept).toBe('processing');
    expect(map.fin).toBe('pending');
    expect(map.e1).toBe('completed');
  });

  it('sanitizes direct presigned headers and uploads attachments with credentials omit', async () => {
    const cleaned = sanitizeAttachmentDirectUploadHeaders({
      'Content-Type': 'application/pdf',
      Authorization: 'Bearer secret',
      'satoken-admin': 'token',
      'X-Tenant-Id': '10',
      Host: 'evil.example.com',
    });
    expect(cleaned).toEqual({ 'Content-Type': 'application/pdf' });

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(workflowApi, 'initAttachmentUpload').mockResolvedValue({
      uploadToken: 'tk-1',
      uploadMode: 'PRESIGNED_SINGLE',
      partSize: 1024,
      totalParts: 1,
      uploadUrl: 'https://storage.example.com/put',
      uploadHeaders: { 'Content-Type': 'application/pdf', 'satoken-admin': 'leak' },
      partUrls: [],
      expireAt: '2026-12-15 12:00:00',
    });
    vi.spyOn(workflowApi, 'completeAttachmentUpload').mockResolvedValue({
      fileId: '999999999999999901',
      fileName: 'invoice.pdf',
      fileSize: 12,
      contentType: 'application/pdf',
    });

    const item = await uploadWorkflowAttachment({
      file: new File(['hello-world!'], 'invoice.pdf', { type: 'application/pdf' }),
    });
    expect(item.fileId).toBe('999999999999999901');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://storage.example.com/put',
      expect.objectContaining({
        method: 'PUT',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/pdf' },
      }),
    );
  });

  it('enforces 14+3 whitelist in WorkflowFormStencil and hides SpEL input when spelEnabled is false', () => {
    const stencilWrapper = trackWrapper(mount(WorkflowFormStencil));
    const renderedTypes = stencilWrapper
      .findAll('[data-widget-type]')
      .map(el => el.attributes('data-widget-type'));
    expect(renderedTypes).toHaveLength(
      CANONICAL_LEAF_WIDGET_TYPES.length + CANONICAL_CONTAINER_WIDGET_TYPES.length,
    );
    expect(renderedTypes).not.toContain('rich-editor');
    expect(renderedTypes).not.toContain('code-editor');
    expect(renderedTypes).not.toContain('signature');

    const edgeOff = trackWrapper(
      mount(WorkflowEdgeFieldsPanel, {
        props: {
          element: { id: 'e1', elementType: 'edge', type: 'polyline', properties: {} },
          updateProperty: vi.fn(),
          formFields: [],
          spelEnabled: false,
        },
        global: { plugins: [ElementPlus] },
      }),
    );
    expect(edgeOff.find('[data-testid="edge-spel-field"]').exists()).toBe(false);

    const edgeOn = trackWrapper(
      mount(WorkflowEdgeFieldsPanel, {
        props: {
          element: { id: 'e1', elementType: 'edge', type: 'polyline', properties: {} },
          updateProperty: vi.fn(),
          formFields: [],
          spelEnabled: true,
        },
        global: { plugins: [ElementPlus] },
      }),
    );
    expect(edgeOn.find('[data-testid="edge-spel-field"]').exists()).toBe(true);
  });

  it('highlights inactive assignee tasks in monitor mode and keeps intervene controls gated', async () => {
    const detail: WorkflowInstanceDetailVO = {
      instance: {
        id: '30001',
        tenantId: '0',
        processDefId: '100',
        processKey: 'expense_claim',
        processName: '费用报销',
        versionNo: 1,
        title: '差旅费报销单',
        starterId: '1',
        starterName: '张三',
        status: 'RUNNING',
        statusLabel: '审批中',
        formData: {},
        variables: {},
      },
      graph: { nodes: [], edges: [] },
      formSchema: { widgets: [] },
      effectiveFieldPermissions: {},
      nodeStatusMap: {},
      histories: [],
      pendingTasks: [
        {
          id: '40001',
          tenantId: '0',
          instanceId: '30001',
          nodeId: 'finance',
          nodeName: '财务复核',
          assigneeId: '99',
          assigneeName: '#99',
          assigneeInactive: true,
          status: 'PENDING',
        },
      ],
      viewMode: 'MONITOR',
      canWithdraw: false,
      canResubmit: false,
      canIntervene: true,
      starterSelectableNodes: [],
    };
    vi.spyOn(workflowApi, 'getManageInstanceDetail').mockResolvedValue(detail);
    vi.spyOn(workflowApi, 'getRecipientOptions').mockResolvedValue({
      departments: [],
      roles: [],
      users: [],
    });
    vi.spyOn(workflowApi, 'getManageInstancePage').mockResolvedValue(createPageResult([], 0));
    vi.spyOn(ElMessage, 'warning').mockImplementation(() => ({ close: () => undefined }));

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: defineComponent({ template: '<div />' }) }],
    });

    const wrapper = trackWrapper(
      mount(WorkflowInstanceDrawer, {
        props: {
          modelValue: true,
          mode: 'monitor',
          instanceId: '30001',
        },
        global: {
          plugins: [pinia, router, ElementPlus, atengVue, AtengElementPlus],
          stubs: {
            WorkflowFlowViewerCard: true,
            ElDrawer: { template: '<div><slot /></div>' },
          },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="inactive-assignee-badge-40001"]').text()).toContain(
      '受派人已停用/离职，请改派',
    );
    expect(wrapper.find('[data-testid="reassign-task-btn-40001"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="terminate-instance-btn"]').exists()).toBe(true);
  });

  it('renders styled file dropzone in WorkflowJsonImportDialog instead of raw visible file input', async () => {
    const dialogWrapper = trackWrapper(
      mount(WorkflowJsonImportDialog, {
        props: {
          modelValue: true,
        },
        global: {
          plugins: [pinia, ElementPlus, atengVue, AtengElementPlus],
          stubs: {
            ElDialog: { template: '<div><slot /><slot name="footer" /></div>' },
          },
        },
      }),
    );
    await flushPromises();

    const fileInput = dialogWrapper.find('[data-testid="wf-json-import-file-input"]');
    const dropzone = dialogWrapper.find('[data-testid="wf-json-import-dropzone"]');
    expect(fileInput.exists()).toBe(true);
    expect(fileInput.classes()).toContain('sr-only');
    expect(dropzone.exists()).toBe(true);
    expect(dropzone.text()).toContain('选择文件');
  });
});
