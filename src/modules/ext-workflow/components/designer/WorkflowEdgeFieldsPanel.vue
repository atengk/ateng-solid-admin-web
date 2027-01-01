<script setup lang="ts">
import { computed } from 'vue';
import type { FlowElementData } from '@atengk/flow-vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
  ElSwitch,
} from 'element-plus';
import { Delete, Plus } from '@element-plus/icons-vue';
import type {
  ConditionGroup,
  ConditionLogic,
  ConditionOperator,
  ConditionRule,
} from '../../api/types';
import type { FormFieldPathEntry } from '../../workflowHelper';

/**
 * 流程设计器连线条件扩展面板（挂载至 AtengFlowDesigner #edge-fields 插槽）：
 * 提供优先级、默认边开关、结构化条件树 DSL 编辑器；
 * 严格受服务端 spelEnabled 开关门禁：spelEnabled=false 时彻底隐藏 SpEL 输入框。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowEdgeFieldsPanel' });

const props = defineProps<{
  element: FlowElementData;
  disabled?: boolean;
  updateProperty: (key: string, value: unknown) => void;
  formFields: readonly FormFieldPathEntry[];
  spelEnabled: boolean;
}>();

const propsBag = computed(() => props.element.properties ?? {});

const conditionGroup = computed<ConditionGroup>(() => {
  const raw = propsBag.value.conditionGroup as ConditionGroup | undefined;
  if (raw && typeof raw === 'object') {
    return {
      logic: raw.logic === 'OR' ? 'OR' : 'AND',
      rules: Array.isArray(raw.rules) ? raw.rules : [],
    };
  }
  return { logic: 'AND', rules: [] };
});

const rules = computed<ConditionRule[]>(() => conditionGroup.value.rules ?? []);

const operatorOptions: Array<{ label: string; value: ConditionOperator }> = [
  { label: '等于 (EQ)', value: 'EQ' },
  { label: '不等于 (NE)', value: 'NE' },
  { label: '大于 (GT)', value: 'GT' },
  { label: '大于等于 (GTE)', value: 'GTE' },
  { label: '小于 (LT)', value: 'LT' },
  { label: '小于等于 (LTE)', value: 'LTE' },
  { label: '包含于 (IN)', value: 'IN' },
  { label: '不包含于 (NOT_IN)', value: 'NOT_IN' },
  { label: '包含文本 (CONTAINS)', value: 'CONTAINS' },
  { label: '为空 (IS_EMPTY)', value: 'IS_EMPTY' },
  { label: '不为空 (IS_NOT_EMPTY)', value: 'IS_NOT_EMPTY' },
];

const suggestedFieldPaths = computed<Array<{ label: string; value: string }>>(() => [
  { label: '风控变量: vars.riskLevel', value: 'vars.riskLevel' },
  { label: '风控阈值: vars.riskThreshold', value: 'vars.riskThreshold' },
  ...props.formFields
    .filter(item => !item.isSubform && !item.isSubformChild)
    .map(item => ({
      label: `表单: ${item.label} (form.${item.path})`,
      value: `form.${item.path}`,
    })),
]);

function saveConditionGroup(next: ConditionGroup): void {
  if (!next.rules || next.rules.length === 0) {
    props.updateProperty('conditionGroup', undefined);
    return;
  }
  props.updateProperty('conditionGroup', next);
}

function setLogic(logic: ConditionLogic): void {
  saveConditionGroup({ ...conditionGroup.value, logic });
}

function addRule(): void {
  const defaultPath = suggestedFieldPaths.value[0]?.value ?? 'form.amount';
  saveConditionGroup({
    ...conditionGroup.value,
    rules: [...rules.value, { fieldPath: defaultPath, operator: 'EQ', value: '' }],
  });
}

function patchRule(index: number, patch: Partial<ConditionRule>): void {
  const nextRules = rules.value.map((rule, idx) =>
    idx === index ? { ...rule, ...patch } : rule,
  );
  saveConditionGroup({ ...conditionGroup.value, rules: nextRules });
}

function removeRule(index: number): void {
  const nextRules = rules.value.filter((_, idx) => idx !== index);
  saveConditionGroup({ ...conditionGroup.value, rules: nextRules });
}
</script>

<template>
  <el-form label-position="top" size="small" class="space-y-3 border-t border-border-subtle pt-3">
    <el-form-item label="分支优先级（数值越小越先匹配）">
      <el-input-number
        :model-value="Number(propsBag.priority ?? 0)"
        :min="0"
        :max="9999"
        :disabled="disabled"
        class="w-full"
        @update:model-value="val => updateProperty('priority', Number(val ?? 0))"
      />
    </el-form-item>

    <div class="flex items-center justify-between text-xs">
      <span>设为默认兜底分支（defaultEdge）</span>
      <el-switch
        :model-value="Boolean(propsBag.defaultEdge)"
        :disabled="disabled"
        @update:model-value="val => updateProperty('defaultEdge', val)"
      />
    </div>

    <div v-if="!propsBag.defaultEdge" class="space-y-2 border-t border-border-subtle pt-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-semibold text-ink-primary">结构化条件树（DSL）</span>
        <el-select
          :model-value="conditionGroup.logic"
          size="small"
          :disabled="disabled"
          class="w-24"
          @update:model-value="setLogic"
        >
          <el-option label="全部 AND" value="AND" />
          <el-option label="任一 OR" value="OR" />
        </el-select>
      </div>

      <div
        v-for="(rule, idx) in rules"
        :key="idx"
        class="space-y-1.5 rounded border border-border-subtle bg-surface-subtle p-2"
      >
        <div class="flex items-center justify-between gap-1">
          <span class="text-[11px] font-medium text-ink-secondary">条件 {{ idx + 1 }}</span>
          <el-button
            type="danger"
            link
            size="small"
            :icon="Delete"
            :disabled="disabled"
            aria-label="删除条件"
            @click="removeRule(idx)"
          />
        </div>
        <el-select
          :model-value="rule.fieldPath"
          filterable
          allow-create
          default-first-option
          :disabled="disabled"
          placeholder="如 form.days 或 vars.riskLevel"
          class="w-full"
          @update:model-value="val => patchRule(idx, { fieldPath: String(val ?? '') })"
        >
          <el-option
            v-for="opt in suggestedFieldPaths"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
        <el-select
          :model-value="rule.operator"
          :disabled="disabled"
          class="w-full"
          @update:model-value="val => patchRule(idx, { operator: val })"
        >
          <el-option
            v-for="opt in operatorOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
        <el-input
          v-if="rule.operator !== 'IS_EMPTY' && rule.operator !== 'IS_NOT_EMPTY'"
          :model-value="rule.value === undefined || rule.value === null ? '' : String(rule.value)"
          :disabled="disabled"
          placeholder="比较值（如 HIGH 或 3）"
          @update:model-value="val => patchRule(idx, { value: val })"
        />
      </div>

      <el-button
        plain
        size="small"
        :icon="Plus"
        :disabled="disabled"
        class="w-full"
        @click="addRule"
      >
        添加条件规则
      </el-button>
    </div>

    <!-- 仅当服务端显式开放 spelEnabled 时渲染 SpEL 输入框 -->
    <el-form-item
      v-if="spelEnabled && !propsBag.defaultEdge"
      label="SpEL 条件表达式（高级）"
      data-testid="edge-spel-field"
    >
      <el-input
        :model-value="String(propsBag.spelExpression ?? '')"
        :disabled="disabled"
        type="textarea"
        :rows="2"
        placeholder="#form['days'] > 3"
        @update:model-value="val => updateProperty('spelExpression', val)"
      />
    </el-form-item>
  </el-form>
</template>
