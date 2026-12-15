import { h } from 'vue';
import {
  FormWidgetRegistry,
  type FormWidgetAdapter,
  type WidgetRenderContext,
} from '@atengk/form-designer-vue/renderer';
import {
  elDatePickerAdapter,
  elInputAdapter,
  elInputNumberAdapter,
  elRadioAdapter,
  elSelectAdapter,
  elSwitchAdapter,
  elTextareaAdapter,
  elTimePickerAdapter,
} from '@atengk/form-designer-vue/presets/element-plus';
import WorkflowCheckboxField from './WorkflowCheckboxField.vue';
import WorkflowDateRangeField from './WorkflowDateRangeField.vue';
import WorkflowDeptPickerField from './WorkflowDeptPickerField.vue';
import WorkflowDictSelectField from './WorkflowDictSelectField.vue';
import WorkflowFileUploadField from './WorkflowFileUploadField.vue';
import WorkflowUserPickerField from './WorkflowUserPickerField.vue';

/**
 * 轻量审批工作流独立表单控件注册中心工厂：
 * 严格限定仅注册双端同源 14 类规范叶子控件，零富文本、代码编辑器与手写签名板副作用；
 * 仅导入 renderer 与 presets/element-plus 子路径，保障运行态不拉入 sortablejs 与设计器主包。
 *
 * @author Ateng
 * @since 2026-12-15
 */

function wrapCanonicalAdapter(canonicalType: string, source: FormWidgetAdapter): FormWidgetAdapter {
  const aliases = Array.from(
    new Set([source.type, ...(source.aliases ?? [])].filter(item => item !== canonicalType)),
  );
  return {
    ...source,
    type: canonicalType,
    aliases,
  };
}

function renderCustomWidget(
  component: FormWidgetAdapter['component'],
  ctx: WidgetRenderContext,
) {
  return h(component, {
    widget: ctx.widget,
    modelValue: ctx.modelValue,
    'onUpdate:modelValue': ctx['onUpdate:modelValue'],
    disabled: ctx.disabled,
    readonly: ctx.readonly,
    onBlur: ctx.onBlur,
  });
}

let sharedRegistry: FormWidgetRegistry | null = null;

/**
 * 创建并返回一个严格受控于 14 类白名单的独立 FormWidgetRegistry 实例。
 */
export function createWorkflowFormRegistry(): FormWidgetRegistry {
  const registry = new FormWidgetRegistry();

  const standardAdapters: FormWidgetAdapter[] = [
    wrapCanonicalAdapter('input', elInputAdapter),
    wrapCanonicalAdapter('textarea', elTextareaAdapter),
    wrapCanonicalAdapter('input-number', elInputNumberAdapter),
    wrapCanonicalAdapter('select', elSelectAdapter),
    wrapCanonicalAdapter('radio', elRadioAdapter),
    wrapCanonicalAdapter('switch', elSwitchAdapter),
    wrapCanonicalAdapter('date-picker', elDatePickerAdapter),
    wrapCanonicalAdapter('time-picker', elTimePickerAdapter),
  ];

  const customAdapters: FormWidgetAdapter[] = [
    {
      type: 'checkbox',
      aliases: ['el-checkbox', 'checkbox-group', 'el-checkbox-group'],
      label: '复选框',
      category: 'basic',
      component: WorkflowCheckboxField,
      render: ctx => renderCustomWidget(WorkflowCheckboxField, ctx),
    },
    {
      type: 'date-range',
      aliases: ['el-date-range'],
      label: '日期区间',
      category: 'basic',
      defaultProps: { valueFormat: 'YYYY-MM-DD', pickerType: 'daterange' },
      component: WorkflowDateRangeField,
      render: ctx => renderCustomWidget(WorkflowDateRangeField, ctx),
    },
    {
      type: 'dict-select',
      label: '字典下拉',
      category: 'advanced',
      defaultProps: { dictCode: '', multiple: false },
      component: WorkflowDictSelectField,
      render: ctx => renderCustomWidget(WorkflowDictSelectField, ctx),
    },
    {
      type: 'user-picker',
      label: '人员选择',
      category: 'advanced',
      defaultProps: { multiple: false },
      component: WorkflowUserPickerField,
      render: ctx => renderCustomWidget(WorkflowUserPickerField, ctx),
    },
    {
      type: 'dept-picker',
      label: '部门选择',
      category: 'advanced',
      defaultProps: { multiple: false },
      component: WorkflowDeptPickerField,
      render: ctx => renderCustomWidget(WorkflowDeptPickerField, ctx),
    },
    {
      type: 'file-upload',
      label: '受控附件',
      category: 'advanced',
      defaultProps: { limit: 5 },
      component: WorkflowFileUploadField,
      render: ctx => renderCustomWidget(WorkflowFileUploadField, ctx),
    },
  ];

  registry.registerBatch([...standardAdapters, ...customAdapters]);
  return registry;
}

/**
 * 获取工作流模块共享的 14 控件独立注册表单例（不污染全局 defaultWidgetRegistry）。
 */
export function getWorkflowFormRegistry(): FormWidgetRegistry {
  if (!sharedRegistry) {
    sharedRegistry = createWorkflowFormRegistry();
  }
  return sharedRegistry;
}
