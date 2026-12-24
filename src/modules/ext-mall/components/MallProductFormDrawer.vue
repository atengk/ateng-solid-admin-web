<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElDivider,
  ElForm,
  ElFormItem,
  ElImage,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Delete, Plus } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createMallProduct,
  getMallCategoryTree,
  getMallProductDetail,
  updateMallProduct,
  type MallDetailBlockDTO,
  type MallProductDetailVO,
  type MallProductSaveRequest,
  type MallSaleStatus,
  type MallSkuSaveItemDTO,
  type MallSpecGroupDTO,
  type MallSpecMode,
} from '../api/mall';
import {
  MALL_SALE_STATUS_OPTIONS,
  MALL_SPEC_MODE_OPTIONS,
  containsForbiddenHtml,
  flattenCategoryOptions,
  generateCartesianSkus,
  moveArrayItem,
  type EditableMallSkuRow,
  type MallFlatCategoryOption,
} from '../mallHelper';
import MallImageUploader from './MallImageUploader.vue';

/**
 * 后台商品 SPU 与 SKU 单事务聚合新增/编辑全宽抽屉（min(96vw, 1080px)）：
 * 支持 SINGLE / MULTI 规格模式切换与多规格笛卡尔表一键生成（精准保留既有 SKU 历史库存与销量），
 * 并内置纯结构化详情图文块编辑器（仅支持 TEXT/IMAGE 增删与上下排序，严禁 HTML 富文本）。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallProductFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create 新增 / edit 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标商品 SPU 主键。 */
  productId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

interface SliderImageItem {
  key: string;
  url: string;
}

interface EditableSpecGroup {
  uid: string;
  name: string;
  values: string[];
  draftValue: string;
}

interface EditableDetailBlock {
  uid: string;
  type: 'TEXT' | 'IMAGE';
  content: string;
  imageKey: string;
  previewUrl: string;
  caption: string;
}

let uidCounter = 0;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}

function createDefaultSingleSku(): EditableMallSkuRow {
  return {
    rowKey: 'single-default',
    skuCode: '',
    specLabel: '默认规格',
    specValues: [],
    price: 0,
    marketPrice: null,
    stock: 0,
    soldCount: 0,
    imageKey: '',
    imageUrl: '',
    status: 0,
  };
}

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const drawerTitle = computed<string>(() => (isEditMode.value ? '编辑商品' : '新增商品'));

const formRef = ref<FormInstance>();
const categoryOptions = ref<MallFlatCategoryOption[]>([]);
const sliderUploadKey = ref<string>('');
const sliderUploadPreview = ref<string>('');
const sliderItems = ref<SliderImageItem[]>([]);
const specGroups = ref<EditableSpecGroup[]>([]);
const skuRows = ref<EditableMallSkuRow[]>([createDefaultSingleSku()]);
const singleSkuSnapshot = ref<EditableMallSkuRow | null>(null);
const historicalMultiSkus = ref<EditableMallSkuRow[]>([]);
const detailBlocks = ref<EditableDetailBlock[]>([]);

interface ProductFormState {
  spuName: string;
  subtitle: string;
  spuCode: string;
  categoryId: string;
  coverKey: string;
  coverPreview: string;
  specMode: MallSpecMode;
  isRecommended: boolean;
  saleStatus: MallSaleStatus;
  sort: number;
}

const form = reactive<ProductFormState>({
  spuName: '',
  subtitle: '',
  spuCode: '',
  categoryId: '',
  coverKey: '',
  coverPreview: '',
  specMode: 'SINGLE',
  isRecommended: false,
  saleStatus: 'DRAFT',
  sort: 0,
});

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

const formRules: FormRules<ProductFormState> = {
  spuName: [
    { required: true, whitespace: true, message: '请输入商品名称', trigger: 'blur' },
    { max: 160, message: '商品名称长度不能超过 160 个字符', trigger: 'blur' },
  ],
  spuCode: [{ max: 64, message: '商品编码长度不能超过 64 个字符', trigger: 'blur' }],
  categoryId: [{ required: true, message: '请选择所属商品分类', trigger: 'change' }],
  coverKey: [{ required: true, message: '请上传商品主封面图', trigger: 'change' }],
};

function asSkuRow(row: unknown): EditableMallSkuRow {
  return row as EditableMallSkuRow;
}

function resetForm(): void {
  resetDialogState();
  form.spuName = '';
  form.subtitle = '';
  form.spuCode = '';
  form.categoryId = '';
  form.coverKey = '';
  form.coverPreview = '';
  form.specMode = 'SINGLE';
  form.isRecommended = false;
  form.saleStatus = 'DRAFT';
  form.sort = 0;
  sliderUploadKey.value = '';
  sliderUploadPreview.value = '';
  sliderItems.value = [];
  specGroups.value = [];
  skuRows.value = [createDefaultSingleSku()];
  singleSkuSnapshot.value = null;
  historicalMultiSkus.value = [];
  detailBlocks.value = [];
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: MallProductDetailVO): void {
  form.spuName = detail.spuName ?? '';
  form.subtitle = detail.subtitle ?? '';
  form.spuCode = detail.spuCode ?? '';
  form.categoryId = detail.categoryId ?? '';
  form.coverKey = detail.coverKey ?? '';
  form.coverPreview = detail.coverUrl ?? '';
  form.specMode = detail.specMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  form.isRecommended = detail.isRecommended === 1;
  form.saleStatus =
    detail.saleStatus === 'ON_SALE' || detail.saleStatus === 'OFF_SALE'
      ? detail.saleStatus
      : 'DRAFT';
  form.sort = detail.sort ?? 0;

  sliderItems.value = detail.sliderImageKeys.map((key, index) => ({
    key,
    url: detail.sliderImages[index] ?? '',
  }));

  specGroups.value = detail.specSchema.map(group => ({
    uid: nextUid('spec'),
    name: group.name,
    values: [...group.values],
    draftValue: '',
  }));

  const mappedSkus: EditableMallSkuRow[] = detail.skus.map(sku => ({
    rowKey: `sku-${sku.id}`,
    id: sku.id,
    skuCode: sku.skuCode,
    specLabel: sku.specLabel,
    specValues: sku.specValues.map(item => ({ name: item.name, value: item.value })),
    price: sku.price,
    marketPrice: sku.marketPrice ?? null,
    stock: sku.stock,
    soldCount: sku.soldCount,
    imageKey: sku.imageKey ?? '',
    imageUrl: sku.imageUrl ?? '',
    status: sku.status,
  }));

  if (form.specMode === 'SINGLE') {
    const first = mappedSkus[0] ?? createDefaultSingleSku();
    singleSkuSnapshot.value = { ...first };
    skuRows.value = [{ ...first }];
    historicalMultiSkus.value = [];
  } else {
    historicalMultiSkus.value = mappedSkus.map(item => ({ ...item }));
    skuRows.value = mappedSkus.length > 0 ? mappedSkus : [];
    singleSkuSnapshot.value = null;
  }

  detailBlocks.value = detail.detailBlocks.map(block => ({
    uid: nextUid('blk'),
    type: block.type === 'IMAGE' ? 'IMAGE' : 'TEXT',
    content: block.content ?? '',
    imageKey: block.imageKey ?? '',
    previewUrl: block.imageUrl ?? '',
    caption: block.caption ?? '',
  }));

  formRef.value?.clearValidate();
}

async function loadCategoryOptions(): Promise<void> {
  try {
    const tree = await getMallCategoryTree();
    categoryOptions.value = flattenCategoryOptions(tree);
  } catch {
    categoryOptions.value = [];
  }
}

async function prepareForm(): Promise<void> {
  resetForm();
  void loadCategoryOptions();
  if (!isEditMode.value) {
    return;
  }
  const targetId = props.productId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getMallProductDetail(targetId),
    onLoaded: applyDetailToForm,
    errorFallback: '加载商品详情失败，请关闭后重试',
  });
}

function handleSliderUploaded(payload: { objectKey: string; url: string }): void {
  if (!payload.objectKey) {
    return;
  }
  sliderItems.value.push({ key: payload.objectKey, url: payload.url });
  sliderUploadKey.value = '';
  sliderUploadPreview.value = '';
}

function moveSlider(index: number, direction: 'up' | 'down'): void {
  sliderItems.value = moveArrayItem(sliderItems.value, index, direction);
}

function removeSlider(index: number): void {
  sliderItems.value.splice(index, 1);
}

function handleSpecModeChange(nextVal: string | number | boolean | undefined): void {
  const mode: MallSpecMode = nextVal === 'MULTI' ? 'MULTI' : 'SINGLE';
  if (mode === 'SINGLE') {
    historicalMultiSkus.value = [...skuRows.value];
    skuRows.value = [singleSkuSnapshot.value ? { ...singleSkuSnapshot.value } : createDefaultSingleSku()];
    return;
  }
  if (specGroups.value.length === 0) {
    specGroups.value.push({
      uid: nextUid('spec'),
      name: '',
      values: [],
      draftValue: '',
    });
  }
  skuRows.value = historicalMultiSkus.value.map(item => ({ ...item }));
}

function addSpecGroup(): void {
  specGroups.value.push({
    uid: nextUid('spec'),
    name: '',
    values: [],
    draftValue: '',
  });
}

function removeSpecGroup(index: number): void {
  specGroups.value.splice(index, 1);
}

function addSpecValue(group: EditableSpecGroup): void {
  const trimmed = group.draftValue.trim();
  if (!trimmed) {
    return;
  }
  if (!group.values.includes(trimmed)) {
    group.values.push(trimmed);
  }
  group.draftValue = '';
}

function removeSpecValue(group: EditableSpecGroup, valueIndex: number): void {
  group.values.splice(valueIndex, 1);
}

function handleGenerateCartesianSkus(): void {
  const normalizedGroups: MallSpecGroupDTO[] = specGroups.value.map(group => ({
    name: group.name.trim(),
    values: group.values.map(val => val.trim()).filter(Boolean),
  }));
  const candidateHistory = [...historicalMultiSkus.value, ...skuRows.value];
  const dedupedHistory = new Map<string, EditableMallSkuRow>();
  for (const sku of candidateHistory) {
    if (sku.id) {
      dedupedHistory.set(`id:${sku.id}`, sku);
    } else if (sku.specValues.length > 0) {
      dedupedHistory.set(sku.rowKey, sku);
    }
  }
  const generated = generateCartesianSkus(normalizedGroups, Array.from(dedupedHistory.values()));
  if (generated.length === 0) {
    ElMessage.warning('请至少填写一个规格维度名称并添加可选规格值');
    return;
  }
  skuRows.value = generated;
  historicalMultiSkus.value = generated.map(item => ({ ...item }));
  ElMessage.success(`已生成 ${generated.length} 条规格组合（既有规格已保留历史库存与销量）`);
}

function addDetailBlock(type: 'TEXT' | 'IMAGE'): void {
  detailBlocks.value.push({
    uid: nextUid('blk'),
    type,
    content: '',
    imageKey: '',
    previewUrl: '',
    caption: '',
  });
}

function moveDetailBlock(index: number, direction: 'up' | 'down'): void {
  detailBlocks.value = moveArrayItem(detailBlocks.value, index, direction);
}

function removeDetailBlock(index: number): void {
  detailBlocks.value.splice(index, 1);
}

function validateAndBuildPayload(): { payload?: MallProductSaveRequest; error?: string } {
  if (skuRows.value.length === 0) {
    return {
      error:
        form.specMode === 'MULTI'
          ? '多规格商品请先点击「一键生成规格表」并填写售价'
          : '商品至少需要配置一个规格 SKU',
    };
  }

  let specSchema: MallSpecGroupDTO[] = [];
  if (form.specMode === 'MULTI') {
    specSchema = specGroups.value
      .map(group => ({
        name: group.name.trim(),
        values: group.values.map(val => val.trim()).filter(Boolean),
      }))
      .filter(group => group.name.length > 0 || group.values.length > 0);
    if (specSchema.length === 0 || specSchema.some(g => !g.name || g.values.length === 0)) {
      return { error: '请补全多规格维度名称及至少一个规格值' };
    }
  }

  if (form.saleStatus === 'ON_SALE') {
    const hasValidOnSaleSku = skuRows.value.some(sku => sku.status === 0 && Number(sku.price) > 0);
    if (!hasValidOnSaleSku) {
      return { error: '上架商品至少需要一个启用且售价大于 0 的规格 SKU' };
    }
  }

  const normalizedBlocks: MallDetailBlockDTO[] = [];
  for (let i = 0; i < detailBlocks.value.length; i += 1) {
    const blk = detailBlocks.value[i];
    if (!blk) {
      continue;
    }
    if (blk.type === 'TEXT') {
      const content = blk.content.trim();
      if (!content) {
        return { error: `第 ${i + 1} 项文本详情块内容不能为空` };
      }
      if (containsForbiddenHtml(content)) {
        return { error: `第 ${i + 1} 项文本详情块严禁包含 HTML 标签或脚本协议` };
      }
      normalizedBlocks.push({ type: 'TEXT', content });
    } else {
      const imageKey = blk.imageKey.trim();
      if (!imageKey) {
        return { error: `第 ${i + 1} 项图片详情块尚未上传图片` };
      }
      const caption = blk.caption.trim();
      if (caption && containsForbiddenHtml(caption)) {
        return { error: `第 ${i + 1} 项图片说明严禁包含 HTML 标签或脚本协议` };
      }
      normalizedBlocks.push({
        type: 'IMAGE',
        imageUrl: imageKey,
        caption: caption || null,
      });
    }
  }

  const normalizedSkus: MallSkuSaveItemDTO[] = skuRows.value.map(sku => {
    const item: MallSkuSaveItemDTO = {
      skuCode: sku.skuCode.trim() || null,
      specLabel: form.specMode === 'SINGLE' ? '默认规格' : sku.specLabel,
      specValues: form.specMode === 'SINGLE' ? [] : sku.specValues,
      price: Number(sku.price ?? 0),
      marketPrice: sku.marketPrice !== null && sku.marketPrice !== undefined ? Number(sku.marketPrice) : null,
      imageUrl: sku.imageKey.trim() || null,
      status: sku.status,
    };
    if (sku.id) {
      item.id = sku.id;
    } else {
      item.stock = Math.max(0, Math.trunc(Number(sku.stock ?? 0)));
    }
    return item;
  });

  return {
    payload: {
      spuCode: form.spuCode.trim() || null,
      spuName: form.spuName.trim(),
      subtitle: form.subtitle.trim() || null,
      categoryId: form.categoryId.trim(),
      specMode: form.specMode,
      specSchema,
      coverUrl: form.coverKey.trim(),
      sliderImages: sliderItems.value.map(item => item.key),
      detailBlocks: normalizedBlocks,
      isRecommended: form.isRecommended ? 1 : 0,
      saleStatus: form.saleStatus,
      sort: form.sort,
      skus: normalizedSkus,
    },
  };
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const { payload, error } = validateAndBuildPayload();
  if (!payload) {
    submitError.value = error ?? '请检查商品表单必填项';
    return false;
  }
  try {
    if (isEditMode.value && props.productId) {
      await updateMallProduct(props.productId, payload);
      ElMessage.success('已保存商品聚合信息');
    } else {
      await createMallProduct(payload);
      ElMessage.success('已创建商城商品');
    }
    emit('saved');
    return true;
  } catch (err) {
    recordSubmitError(
      err,
      isEditMode.value ? '保存商品失败，请检查规格与图文块内容' : '新增商品失败，请检查输入',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.productId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="min(96vw, 1080px)"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="mall-product-form-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="mall-product-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="10" animated />

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="108px"
      >
        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">基础档案</h3>
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <el-form-item label="商品名称" prop="spuName">
              <el-input
                v-model="form.spuName"
                data-testid="mall-product-name-input"
                maxlength="160"
                clearable
                placeholder="请输入商品名称"
              />
            </el-form-item>

            <el-form-item label="所属分类" prop="categoryId">
              <el-select
                v-model="form.categoryId"
                data-testid="mall-product-category-select"
                filterable
                clearable
                placeholder="选择一级或二级商品分类"
                class="w-full"
              >
                <el-option
                  v-for="opt in categoryOptions"
                  :key="opt.id"
                  :label="opt.label"
                  :value="opt.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="商品副标题" prop="subtitle">
              <el-input
                v-model="form.subtitle"
                maxlength="255"
                clearable
                placeholder="选填卖点或简要说明"
              />
            </el-form-item>

            <el-form-item label="商品编码" prop="spuCode">
              <el-input
                v-model="form.spuCode"
                maxlength="64"
                clearable
                class="font-mono-data"
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                placeholder="留空自动生成 SPU + 雪花 ID"
              />
            </el-form-item>

            <el-form-item label="上架状态" prop="saleStatus">
              <el-select v-model="form.saleStatus" class="w-full">
                <el-option
                  v-for="item in MALL_SALE_STATUS_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <div class="grid grid-cols-2 gap-x-3">
              <el-form-item label="首页推荐" prop="isRecommended">
                <el-switch
                  v-model="form.isRecommended"
                  inline-prompt
                  active-text="推荐"
                  inactive-text="常规"
                />
              </el-form-item>

              <el-form-item label="排序号" prop="sort">
                <el-input-number
                  v-model="form.sort"
                  :min="0"
                  :max="9999"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>
            </div>
          </div>

          <el-form-item label="主封面图" prop="coverKey">
            <MallImageUploader
              v-model="form.coverKey"
              v-model:preview-url="form.coverPreview"
              folder="product"
              test-id="mall-product-cover-uploader"
              alt="商品主封面图预览"
            />
          </el-form-item>

          <el-form-item label="商品轮播图">
            <div class="flex w-full flex-col gap-2">
              <div v-if="sliderItems.length > 0" class="flex flex-wrap gap-2">
                <div
                  v-for="(item, idx) in sliderItems"
                  :key="`${item.key}-${idx}`"
                  class="flex flex-col items-center gap-1 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-1.5"
                >
                  <el-image
                    v-if="item.url"
                    :src="item.url"
                    :preview-src-list="sliderItems.map(s => s.url).filter(Boolean)"
                    preview-teleported
                    fit="cover"
                    :alt="`商品轮播图 ${idx + 1}`"
                    class="h-16 w-16 rounded-[var(--solid-radius-sm)]"
                  />
                  <span v-else class="flex h-16 w-16 items-center justify-center text-xs text-ink-muted">
                    图 {{ idx + 1 }}
                  </span>
                  <div class="mall-inline-btns inline-flex items-center gap-1">
                    <el-button
                      native-type="button"
                      link
                      size="small"
                      :disabled="idx === 0"
                      :icon="ArrowLeft"
                      :aria-label="`轮播图 ${idx + 1} 左移`"
                      @click="moveSlider(idx, 'up')"
                    />
                    <el-button
                      native-type="button"
                      link
                      size="small"
                      :disabled="idx === sliderItems.length - 1"
                      :icon="ArrowRight"
                      :aria-label="`轮播图 ${idx + 1} 右移`"
                      @click="moveSlider(idx, 'down')"
                    />
                    <el-button
                      native-type="button"
                      type="danger"
                      link
                      size="small"
                      :icon="Delete"
                      :aria-label="`删除轮播图 ${idx + 1}`"
                      @click="removeSlider(idx)"
                    />
                  </div>
                </div>
              </div>
              <MallImageUploader
                v-model="sliderUploadKey"
                v-model:preview-url="sliderUploadPreview"
                folder="product"
                compact
                button-text="追加轮播图"
                test-id="mall-product-slider-uploader"
                alt="商品轮播图上传"
                @uploaded="handleSliderUploaded"
              />
            </div>
          </el-form-item>
        </section>

        <el-divider />

        <section class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="m-0 text-sm font-semibold text-ink">规格与 SKU 库存</h3>
            <span class="text-xs text-ink-muted">
              编辑已有 SKU 时将保留历史库存与净销量；调整库存请使用列表「调库存」操作。
            </span>
          </div>

          <el-form-item label="规格模式" prop="specMode">
            <el-radio-group
              v-model="form.specMode"
              data-testid="mall-product-spec-mode-group"
              @change="handleSpecModeChange"
            >
              <el-radio
                v-for="item in MALL_SPEC_MODE_OPTIONS"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-radio>
            </el-radio-group>
          </el-form-item>

          <div
            v-if="form.specMode === 'MULTI'"
            class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
          >
            <div
              v-for="(group, gIdx) in specGroups"
              :key="group.uid"
              class="flex flex-col gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface p-3"
            >
              <div class="flex flex-wrap items-center gap-2">
                <el-input
                  v-model="group.name"
                  :data-testid="`mall-spec-group-name-${gIdx}`"
                  maxlength="32"
                  placeholder="规格维度名（如：颜色、容量）"
                  class="w-56"
                />
                <el-input
                  v-model="group.draftValue"
                  :data-testid="`mall-spec-group-value-input-${gIdx}`"
                  maxlength="64"
                  placeholder="输入规格值后点击添加"
                  class="w-56"
                  @keydown.enter.prevent="addSpecValue(group)"
                />
                <el-button
                  :data-testid="`mall-spec-group-value-add-${gIdx}`"
                  native-type="button"
                  size="small"
                  @click="addSpecValue(group)"
                >
                  添加值
                </el-button>
                <el-button
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="removeSpecGroup(gIdx)"
                >
                  删除维度
                </el-button>
              </div>
              <div v-if="group.values.length > 0" class="flex flex-wrap gap-1.5">
                <el-tag
                  v-for="(val, vIdx) in group.values"
                  :key="`${group.uid}-${val}`"
                  closable
                  size="small"
                  @close="removeSpecValue(group, vIdx)"
                >
                  {{ val }}
                </el-tag>
              </div>
            </div>

            <div class="mall-inline-btns flex flex-wrap items-center gap-2">
              <el-button
                data-testid="mall-product-add-spec-group-btn"
                native-type="button"
                :icon="Plus"
                @click="addSpecGroup"
              >
                添加规格维度
              </el-button>
              <el-button
                data-testid="mall-product-generate-skus-btn"
                native-type="button"
                type="primary"
                plain
                @click="handleGenerateCartesianSkus"
              >
                一键生成规格表
              </el-button>
            </div>
          </div>

          <el-table
            :data="skuRows"
            data-testid="mall-product-sku-table"
            border
            size="small"
            row-key="rowKey"
            empty-text="请先添加规格维度并点击「一键生成规格表」"
          >
            <el-table-column prop="specLabel" label="规格组合" min-width="136">
              <template #default="{ row }">
                <span class="font-medium text-ink">{{ asSkuRow(row).specLabel }}</span>
              </template>
            </el-table-column>

            <el-table-column label="SKU 编码" width="150">
              <template #default="{ row }">
                <el-input
                  v-model="asSkuRow(row).skuCode"
                  size="small"
                  maxlength="64"
                  class="font-mono-data"
                  placeholder="留空自动生成"
                />
              </template>
            </el-table-column>

            <el-table-column label="售价(元)" width="126">
              <template #default="{ row }">
                <el-input-number
                  v-model="asSkuRow(row).price"
                  size="small"
                  :min="0"
                  :precision="2"
                  controls-position="right"
                  class="w-full"
                />
              </template>
            </el-table-column>

            <el-table-column label="划线价(元)" width="126">
              <template #default="{ row }">
                <el-input-number
                  v-model="asSkuRow(row).marketPrice"
                  size="small"
                  :min="0"
                  :precision="2"
                  controls-position="right"
                  placeholder="选填"
                  class="w-full"
                />
              </template>
            </el-table-column>

            <el-table-column label="库存" width="118" align="right">
              <template #default="{ row }">
                <span
                  v-if="asSkuRow(row).id"
                  :data-testid="`mall-sku-stock-readonly-${asSkuRow(row).id}`"
                  class="tabular-nums text-xs font-medium text-ink"
                >
                  {{ asSkuRow(row).stock }}（保留）
                </span>
                <el-input-number
                  v-else
                  v-model="asSkuRow(row).stock"
                  size="small"
                  :min="0"
                  :precision="0"
                  controls-position="right"
                  class="w-full"
                />
              </template>
            </el-table-column>

            <el-table-column label="净销量" width="76" align="right">
              <template #default="{ row }">
                <span
                  :data-testid="asSkuRow(row).id ? `mall-sku-sold-${asSkuRow(row).id}` : undefined"
                  class="tabular-nums text-xs text-ink-secondary"
                >
                  {{ asSkuRow(row).soldCount }}
                </span>
              </template>
            </el-table-column>

            <el-table-column label="规格图" width="124" align="center">
              <template #default="{ row }">
                <MallImageUploader
                  v-model="asSkuRow(row).imageKey"
                  v-model:preview-url="asSkuRow(row).imageUrl"
                  folder="sku"
                  compact
                  button-text="传图"
                  :alt="`${asSkuRow(row).specLabel}规格图`"
                />
              </template>
            </el-table-column>

            <el-table-column label="状态" width="84" align="center">
              <template #default="{ row }">
                <el-switch
                  :model-value="asSkuRow(row).status === 0"
                  inline-prompt
                  active-text="启用"
                  inactive-text="停用"
                  :aria-label="`切换规格 ${asSkuRow(row).specLabel} 状态`"
                  @change="val => (asSkuRow(row).status = val ? 0 : 1)"
                />
              </template>
            </el-table-column>
          </el-table>
        </section>

        <el-divider />

        <section class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="m-0 text-sm font-semibold text-ink">纯结构化详情图文块（零 HTML）</h3>
              <p class="m-0 mt-0.5 text-xs text-ink-muted">
                仅支持有序纯文本段与图片块，严禁输入 HTML 标签，天然免疫 XSS 并直通小程序原生渲染。
              </p>
            </div>
            <div class="mall-inline-btns flex items-center gap-2">
              <el-button
                data-testid="mall-detail-add-text-btn"
                native-type="button"
                size="small"
                :icon="Plus"
                @click="addDetailBlock('TEXT')"
              >
                添加文本块
              </el-button>
              <el-button
                data-testid="mall-detail-add-image-btn"
                native-type="button"
                size="small"
                :icon="Plus"
                @click="addDetailBlock('IMAGE')"
              >
                添加图片块
              </el-button>
            </div>
          </div>

          <div
            v-if="detailBlocks.length === 0"
            class="rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle p-4 text-center text-xs text-ink-muted"
          >
            暂无详情图文块，可点击上方按钮添加纯文本段或商品详情图。
          </div>

          <div v-else class="flex flex-col gap-2">
            <div
              v-for="(block, bIdx) in detailBlocks"
              :key="block.uid"
              :data-testid="`mall-detail-block-${bIdx}`"
              class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
            >
              <div class="flex items-center justify-between gap-2">
                <el-tag
                  size="small"
                  :type="block.type === 'TEXT' ? 'primary' : 'success'"
                  effect="light"
                >
                  #{{ bIdx + 1 }} · {{ block.type === 'TEXT' ? '纯文本块' : '图片块' }}
                </el-tag>
                <div class="mall-inline-btns inline-flex items-center gap-1">
                  <el-button
                    :data-testid="`mall-detail-block-up-${bIdx}`"
                    native-type="button"
                    size="small"
                    link
                    :disabled="bIdx === 0"
                    :icon="ArrowUp"
                    @click="moveDetailBlock(bIdx, 'up')"
                  >
                    上移
                  </el-button>
                  <el-button
                    :data-testid="`mall-detail-block-down-${bIdx}`"
                    native-type="button"
                    size="small"
                    link
                    :disabled="bIdx === detailBlocks.length - 1"
                    :icon="ArrowDown"
                    @click="moveDetailBlock(bIdx, 'down')"
                  >
                    下移
                  </el-button>
                  <el-button
                    :data-testid="`mall-detail-block-remove-${bIdx}`"
                    native-type="button"
                    type="danger"
                    size="small"
                    link
                    :icon="Delete"
                    @click="removeDetailBlock(bIdx)"
                  >
                    删除
                  </el-button>
                </div>
              </div>

              <el-input
                v-if="block.type === 'TEXT'"
                v-model="block.content"
                :data-testid="`mall-detail-block-text-${bIdx}`"
                type="textarea"
                :rows="3"
                maxlength="2000"
                show-word-limit
                placeholder="请输入纯文本商品详情说明（严禁包含 HTML 标签）"
              />

              <div v-else class="flex flex-col gap-2">
                <MallImageUploader
                  v-model="block.imageKey"
                  v-model:preview-url="block.previewUrl"
                  folder="product"
                  :test-id="`mall-detail-block-img-${bIdx}`"
                  :alt="`商品详情图片块 ${bIdx + 1}`"
                />
                <el-input
                  v-model="block.caption"
                  :data-testid="`mall-detail-block-caption-${bIdx}`"
                  maxlength="200"
                  clearable
                  placeholder="可选图片说明文字（纯文本）"
                />
              </div>
            </div>
          </div>
        </section>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="mall-product-submit-btn"
        native-type="button"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ isEditMode ? '保存商品' : '创建商品' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped>
.mall-inline-btns :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
