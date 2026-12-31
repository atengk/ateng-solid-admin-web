<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElDivider,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Delete, Plus, View } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalEntry,
  createPortalPreviewToken,
  getPortalDownloadPage,
  getPortalEntryDetail,
  getPortalEntryPage,
  updatePortalEntry,
  type PortalCategoryVO,
  type PortalEntryAdminVO,
  type PortalEntryI18nVO,
  type PortalEntrySaveRequest,
  type PortalGeneralEntryType,
  type PortalPreviewTokenVO,
} from '../api/portal';
import { flattenCategoryTree, resolveEntryTypeMeta } from '../portalHelper';
import PortalMarkdownEditor from './PortalMarkdownEditor.vue';
import PortalMediaUploader from './PortalMediaUploader.vue';

/**
 * 门户统一内容条目新增/编辑抽屉（860px）：
 * 支持多语种标签页切换编辑标题、摘要、SEO 与纯 Markdown 正文，
 * 并按 PRODUCT/CASE/NEWS/NOTICE/PAGE 动态呈现本地化扩展字段（extraI18n）与跨语种关联多选（extra）。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalEntryFormDrawer' });

interface KeyValuePairDraft {
  label: string;
  value: string;
}

interface EntryLocaleDraft {
  localeCode: string;
  title: string;
  summary: string;
  contentMd: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  // PRODUCT 本地化规格表
  specs: KeyValuePairDraft[];
  // CASE 本地化客户名、行业与量化指标
  clientName: string;
  industry: string;
  metrics: KeyValuePairDraft[];
  // NEWS / NOTICE 本地化来源、作者与标签
  source: string;
  author: string;
  tagsText: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    mode: 'create' | 'edit';
    entryType: PortalGeneralEntryType;
    entryId?: string;
    categories?: PortalCategoryVO[];
    locales?: string[];
    defaultLocale?: string;
    canPreview?: boolean;
  }>(),
  {
    entryId: '',
    categories: () => [],
    locales: () => ['zh-CN', 'en-US'],
    defaultLocale: 'zh-CN',
    canPreview: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
  (e: 'preview-ready', payload: PortalPreviewTokenVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const typeMeta = computed(() => resolveEntryTypeMeta(props.entryType));
const drawerTitle = computed<string>(() =>
  isEditMode.value ? `编辑${typeMeta.value.label}` : `新增${typeMeta.value.label}`,
);

const effectiveLocales = computed<string[]>(() =>
  props.locales.length > 0 ? props.locales : ['zh-CN', 'en-US'],
);

const categoryOptions = computed(() => flattenCategoryTree(props.categories, props.defaultLocale));

const formRef = ref<FormInstance>();
const loadingDetail = ref<boolean>(false);
const previewing = ref<boolean>(false);
const submitError = ref<string>('');
const activeLocale = ref<string>('zh-CN');

const relatedCaseOptions = ref<Array<{ id: string; label: string }>>([]);
const relatedProductOptions = ref<Array<{ id: string; label: string }>>([]);
const relatedDownloadOptions = ref<Array<{ id: string; label: string }>>([]);

const form = reactive<{
  categoryId: string;
  slug: string;
  coverKey: string;
  coverUrl: string;
  isPinned: boolean;
  isFeatured: boolean;
  sort: number;
  relatedCaseIds: string[];
  relatedProductIds: string[];
  relatedDownloadIds: string[];
}>({
  categoryId: '',
  slug: '',
  coverKey: '',
  coverUrl: '',
  isPinned: false,
  isFeatured: false,
  sort: 0,
  relatedCaseIds: [],
  relatedProductIds: [],
  relatedDownloadIds: [],
});

const localeDrafts = ref<EntryLocaleDraft[]>([]);
const activeDraft = computed<EntryLocaleDraft | undefined>(() =>
  localeDrafts.value.find(item => item.localeCode === activeLocale.value),
);

const rules: FormRules = {
  slug: [
    { required: true, message: '请输入 URL Slug', trigger: 'blur' },
    {
      pattern: /^[a-z0-9][a-z0-9-]{1,127}$/,
      message: 'Slug 仅支持小写字母、数字与连字符（2~128 位）',
      trigger: 'blur',
    },
  ],
};

function createEmptyLocaleDraft(localeCode: string): EntryLocaleDraft {
  return {
    localeCode,
    title: '',
    summary: '',
    contentMd: '',
    seoTitle: '',
    seoDescription: '',
    seoKeywords: '',
    specs: [],
    clientName: '',
    industry: '',
    metrics: [],
    source: '',
    author: '',
    tagsText: '',
  };
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function parsePairs(raw: unknown): KeyValuePairDraft[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map(item => {
    const rec = asRecord(item);
    return {
      label: String(rec.label ?? rec.name ?? ''),
      value: String(rec.value ?? ''),
    };
  });
}

function applyTranslation(localeCode: string, tr?: PortalEntryI18nVO): EntryLocaleDraft {
  const draft = createEmptyLocaleDraft(localeCode);
  if (!tr) {
    return draft;
  }
  draft.title = tr.title ?? '';
  draft.summary = tr.summary ?? '';
  draft.contentMd = tr.contentMd ?? '';
  draft.seoTitle = tr.seoTitle ?? '';
  draft.seoDescription = tr.seoDescription ?? '';
  draft.seoKeywords = tr.seoKeywords ?? '';

  const ext = asRecord(tr.extraI18n);
  draft.specs = parsePairs(ext.specs);
  draft.clientName = String(ext.clientName ?? '');
  draft.industry = String(ext.industry ?? '');
  draft.metrics = parsePairs(ext.metrics);
  draft.source = String(ext.source ?? '');
  draft.author = String(ext.author ?? '');
  if (Array.isArray(ext.tags)) {
    draft.tagsText = ext.tags.map(String).join(', ');
  }
  return draft;
}

function resetForm(): void {
  submitError.value = '';
  form.categoryId = '';
  form.slug = '';
  form.coverKey = '';
  form.coverUrl = '';
  form.isPinned = false;
  form.isFeatured = false;
  form.sort = 0;
  form.relatedCaseIds = [];
  form.relatedProductIds = [];
  form.relatedDownloadIds = [];
  activeLocale.value = props.defaultLocale || effectiveLocales.value[0] || 'zh-CN';
  localeDrafts.value = effectiveLocales.value.map(code => createEmptyLocaleDraft(code));
  formRef.value?.clearValidate();
}

async function loadRelationOptions(): Promise<void> {
  if (props.entryType === 'PRODUCT') {
    const [caseRes, downloadRes] = await Promise.allSettled([
      getPortalEntryPage({ entryType: 'CASE', current: 1, size: 50 }),
      getPortalDownloadPage({ current: 1, size: 50 }),
    ]);
    relatedCaseOptions.value =
      caseRes.status === 'fulfilled'
        ? caseRes.value.records.map(r => ({ id: r.id, label: r.defaultTitle || r.slug }))
        : [];
    relatedDownloadOptions.value =
      downloadRes.status === 'fulfilled'
        ? downloadRes.value.records.map(r => ({ id: r.id, label: r.defaultTitle || r.fileName }))
        : [];
  } else if (props.entryType === 'CASE') {
    const prodRes = await Promise.allSettled([
      getPortalEntryPage({ entryType: 'PRODUCT', current: 1, size: 50 }),
    ]);
    relatedProductOptions.value =
      prodRes[0].status === 'fulfilled'
        ? prodRes[0].value.records.map(r => ({ id: r.id, label: r.defaultTitle || r.slug }))
        : [];
  }
}

async function hydrateDetail(): Promise<void> {
  resetForm();
  void loadRelationOptions();
  if (!isEditMode.value || !props.entryId) {
    return;
  }
  loadingDetail.value = true;
  try {
    const detail: PortalEntryAdminVO = await getPortalEntryDetail(props.entryId);
    form.categoryId = detail.categoryId ?? '';
    form.slug = detail.slug;
    form.coverKey = detail.coverKey ?? '';
    form.coverUrl = detail.coverUrl ?? '';
    form.isPinned = detail.isPinned === 1;
    form.isFeatured = detail.isFeatured === 1;
    form.sort = detail.sort;

    const extra = asRecord(detail.extra);
    form.relatedCaseIds = Array.isArray(extra.relatedCaseIds) ? extra.relatedCaseIds.map(String) : [];
    form.relatedProductIds = Array.isArray(extra.relatedProductIds)
      ? extra.relatedProductIds.map(String)
      : [];
    form.relatedDownloadIds = Array.isArray(extra.relatedDownloadIds)
      ? extra.relatedDownloadIds.map(String)
      : [];

    const mapByLocale = new Map<string, PortalEntryI18nVO>();
    for (const tr of detail.translations) {
      mapByLocale.set(tr.localeCode, tr);
    }
    const mergedLocales = Array.from(new Set([...effectiveLocales.value, ...mapByLocale.keys()]));
    localeDrafts.value = mergedLocales.map(code => applyTranslation(code, mapByLocale.get(code)));
    activeLocale.value = props.defaultLocale || mergedLocales[0] || 'zh-CN';
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '加载内容详情失败');
  } finally {
    loadingDetail.value = false;
  }
}

function buildExtra(): Record<string, unknown> | null {
  const extra: Record<string, unknown> = {};
  if (props.entryType === 'PRODUCT') {
    if (form.relatedCaseIds.length > 0) extra.relatedCaseIds = form.relatedCaseIds;
    if (form.relatedDownloadIds.length > 0) extra.relatedDownloadIds = form.relatedDownloadIds;
  } else if (props.entryType === 'CASE') {
    if (form.relatedProductIds.length > 0) extra.relatedProductIds = form.relatedProductIds;
  }
  return Object.keys(extra).length > 0 ? extra : null;
}

function buildLocaleExtraI18n(draft: EntryLocaleDraft): Record<string, unknown> | null {
  const ext: Record<string, unknown> = {};
  if (props.entryType === 'PRODUCT') {
    const specs = draft.specs
      .filter(item => item.label.trim() && item.value.trim())
      .map(item => ({ label: item.label.trim(), value: item.value.trim() }));
    if (specs.length > 0) ext.specs = specs;
  } else if (props.entryType === 'CASE') {
    if (draft.clientName.trim()) ext.clientName = draft.clientName.trim();
    if (draft.industry.trim()) ext.industry = draft.industry.trim();
    const metrics = draft.metrics
      .filter(item => item.label.trim() && item.value.trim())
      .map(item => ({ label: item.label.trim(), value: item.value.trim() }));
    if (metrics.length > 0) ext.metrics = metrics;
  } else if (props.entryType === 'NEWS' || props.entryType === 'NOTICE') {
    if (draft.source.trim()) ext.source = draft.source.trim();
    if (draft.author.trim()) ext.author = draft.author.trim();
    const tags = draft.tagsText
      .split(/[,，]/)
      .map(s => s.trim())
      .filter(Boolean);
    if (tags.length > 0) ext.tags = tags;
  }
  return Object.keys(ext).length > 0 ? ext : null;
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const validTranslations: PortalEntryI18nVO[] = [];
  for (const draft of localeDrafts.value) {
    const title = draft.title.trim();
    const hasAnyContent = Boolean(title || draft.summary.trim() || draft.contentMd.trim());
    if (!hasAnyContent) {
      continue;
    }
    if (!title) {
      submitError.value = `请补全 ${draft.localeCode} 语种的标题`;
      return false;
    }
    validTranslations.push({
      localeCode: draft.localeCode,
      title,
      summary: draft.summary.trim() || null,
      contentMd: draft.contentMd ?? '',
      extraI18n: buildLocaleExtraI18n(draft),
      seoTitle: draft.seoTitle.trim() || null,
      seoDescription: draft.seoDescription.trim() || null,
      seoKeywords: draft.seoKeywords.trim() || null,
    });
  }

  if (validTranslations.length === 0) {
    submitError.value = '请至少填写一种语种的标题与正文内容';
    return false;
  }

  const payload: PortalEntrySaveRequest = {
    entryType: props.entryType,
    categoryId: form.categoryId || null,
    slug: form.slug.trim(),
    coverKey: form.coverKey.trim() || null,
    isPinned: form.isPinned ? 1 : 0,
    isFeatured: form.isFeatured ? 1 : 0,
    sort: form.sort,
    extra: buildExtra(),
    translations: validTranslations,
  };

  try {
    if (isEditMode.value && props.entryId) {
      await updatePortalEntry(props.entryId, payload);
      ElMessage.success(`已保存${typeMeta.value.label}`);
    } else {
      await createPortalEntry(payload);
      ElMessage.success(`已新增${typeMeta.value.label}（草稿态）`);
    }
    emit('saved');
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '保存内容失败，请检查表单');
    return false;
  }
}

async function handleGeneratePreview(): Promise<void> {
  if (!props.entryId || previewing.value) {
    return;
  }
  previewing.value = true;
  try {
    const tokenVo = await createPortalPreviewToken({
      targetType: 'ENTRY',
      targetId: props.entryId,
      locale: activeLocale.value,
    });
    emit('preview-ready', tokenVo);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '签发单篇预览令牌失败'));
  } finally {
    previewing.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.entryId, props.entryType] as const,
  ([opened]) => {
    if (opened) {
      void hydrateDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="860px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div v-loading="loadingDetail" data-testid="portal-entry-form-drawer" class="flex flex-col gap-3">
      <div v-if="isEditMode && canPreview" class="flex justify-end">
        <el-button
          data-testid="portal-entry-drawer-preview-btn"
          native-type="button"
          size="small"
          plain
          :icon="View"
          :loading="previewing"
          @click="handleGeneratePreview"
        >
          生成单篇草稿预览令牌
        </el-button>
      </div>

      <FormErrorBanner :message="submitError" test-id="portal-entry-form-error" />

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
          <el-form-item label="URL Slug（同类型唯一）" prop="slug">
            <el-input
              v-model="form.slug"
              data-testid="portal-entry-slug-input"
              maxlength="128"
              placeholder="如 cloud-erp-v3"
            />
          </el-form-item>

          <el-form-item v-if="entryType !== 'PAGE'" label="所属分类">
            <el-select v-model="form.categoryId" clearable placeholder="可选分类" class="w-full">
              <el-option
                v-for="opt in categoryOptions"
                :key="opt.id"
                :label="opt.label"
                :value="opt.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="排序权重">
            <el-input-number v-model="form.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
        </div>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="封面图片（可选，持久化 objectKey）">
            <PortalMediaUploader
              v-model="form.coverKey"
              v-model:preview-url="form.coverUrl"
              folder="entry"
              compact
              alt="内容封面"
              test-id="portal-entry-cover-uploader"
            />
          </el-form-item>

          <div class="flex items-center gap-6 pt-4">
            <el-form-item label="首页推荐/精选" class="!mb-0">
              <el-switch v-model="form.isFeatured" />
            </el-form-item>
            <el-form-item label="列表置顶" class="!mb-0">
              <el-switch v-model="form.isPinned" />
            </el-form-item>
          </div>
        </div>

        <!-- 跨语种关联推荐（PRODUCT / CASE） -->
        <template v-if="entryType === 'PRODUCT'">
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <el-form-item label="关联客户案例（跨语种共享）">
              <el-select v-model="form.relatedCaseIds" multiple filterable clearable class="w-full">
                <el-option
                  v-for="item in relatedCaseOptions"
                  :key="item.id"
                  :label="item.label"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="关联公开资料（跨语种共享）">
              <el-select
                v-model="form.relatedDownloadIds"
                multiple
                filterable
                clearable
                class="w-full"
              >
                <el-option
                  v-for="item in relatedDownloadOptions"
                  :key="item.id"
                  :label="item.label"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
          </div>
        </template>

        <template v-if="entryType === 'CASE'">
          <el-form-item label="关联产品方案（跨语种共享）">
            <el-select
              v-model="form.relatedProductIds"
              multiple
              filterable
              clearable
              class="w-full"
            >
              <el-option
                v-for="item in relatedProductOptions"
                :key="item.id"
                :label="item.label"
                :value="item.id"
              />
            </el-select>
          </el-form-item>
        </template>

        <el-divider content-position="left">多语种正文（纯 Markdown）与本地化扩展</el-divider>

        <el-tabs v-model="activeLocale">
          <el-tab-pane
            v-for="draft in localeDrafts"
            :key="draft.localeCode"
            :label="draft.localeCode"
            :name="draft.localeCode"
          />
        </el-tabs>

        <div v-if="activeDraft" class="flex flex-col gap-2">
          <el-form-item :label="`内容标题 (${activeDraft.localeCode}) *`">
            <el-input
              v-model="activeDraft.title"
              data-testid="portal-entry-title-input"
              maxlength="200"
              placeholder="请输入内容标题"
            />
          </el-form-item>

          <el-form-item :label="`内容摘要 (${activeDraft.localeCode})`">
            <el-input
              v-model="activeDraft.summary"
              type="textarea"
              :rows="2"
              maxlength="500"
              placeholder="用于列表卡片与检索摘录展示"
            />
          </el-form-item>

          <el-form-item :label="`正文内容 (${activeDraft.localeCode})`">
            <PortalMarkdownEditor
              v-model="activeDraft.contentMd"
              folder="entry"
              :test-id="`portal-entry-md-${activeDraft.localeCode}`"
            />
          </el-form-item>

          <!-- PRODUCT 本地化规格表 -->
          <template v-if="entryType === 'PRODUCT'">
            <el-form-item :label="`产品规格参数表 (${activeDraft.localeCode})`">
              <div class="flex w-full flex-col gap-2">
                <div
                  v-for="(row, idx) in activeDraft.specs"
                  :key="idx"
                  class="flex items-center gap-2"
                >
                  <el-input v-model="row.label" placeholder="参数项（如 部署方式）" />
                  <el-input v-model="row.value" placeholder="参数值（如 私有化/SaaS）" />
                  <el-button
                    native-type="button"
                    type="danger"
                    link
                    :icon="Delete"
                    @click="activeDraft.specs.splice(idx, 1)"
                  />
                </div>
                <el-button
                  native-type="button"
                  size="small"
                  plain
                  :icon="Plus"
                  @click="activeDraft.specs.push({ label: '', value: '' })"
                >
                  新增规格行
                </el-button>
              </div>
            </el-form-item>
          </template>

          <!-- CASE 本地化客户名、行业与量化指标 -->
          <template v-if="entryType === 'CASE'">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item label="标杆客户名称">
                <el-input v-model="activeDraft.clientName" placeholder="如：某头部制造集团" />
              </el-form-item>
              <el-form-item label="所属行业">
                <el-input v-model="activeDraft.industry" placeholder="如：先进制造 / 金融科技" />
              </el-form-item>
            </div>
            <el-form-item label="量化成果指标卡">
              <div class="flex w-full flex-col gap-2">
                <div
                  v-for="(row, idx) in activeDraft.metrics"
                  :key="idx"
                  class="flex items-center gap-2"
                >
                  <el-input v-model="row.label" placeholder="指标名（如 交付提效）" />
                  <el-input v-model="row.value" placeholder="指标值（如 +65%）" />
                  <el-button
                    native-type="button"
                    type="danger"
                    link
                    :icon="Delete"
                    @click="activeDraft.metrics.splice(idx, 1)"
                  />
                </div>
                <el-button
                  native-type="button"
                  size="small"
                  plain
                  :icon="Plus"
                  @click="activeDraft.metrics.push({ label: '', value: '' })"
                >
                  新增指标卡
                </el-button>
              </div>
            </el-form-item>
          </template>

          <!-- NEWS / NOTICE 来源、作者与标签 -->
          <template v-if="entryType === 'NEWS' || entryType === 'NOTICE'">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
              <el-form-item label="文章来源">
                <el-input v-model="activeDraft.source" placeholder="如：品牌中心" />
              </el-form-item>
              <el-form-item label="作者">
                <el-input v-model="activeDraft.author" placeholder="如：技术委员会" />
              </el-form-item>
              <el-form-item label="标签（逗号分隔）">
                <el-input v-model="activeDraft.tagsText" placeholder="如：发版, 架构升级" />
              </el-form-item>
            </div>
          </template>

          <!-- SEO 配置 -->
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <el-form-item label="SEO Title（可选）">
              <el-input v-model="activeDraft.seoTitle" maxlength="160" placeholder="留空自动使用标题" />
            </el-form-item>
            <el-form-item label="SEO Keywords（可选）">
              <el-input v-model="activeDraft.seoKeywords" maxlength="255" placeholder="关键词逗号分隔" />
            </el-form-item>
          </div>
          <el-form-item label="SEO Description（可选）">
            <el-input
              v-model="activeDraft.seoDescription"
              type="textarea"
              :rows="2"
              maxlength="300"
              placeholder="留空自动回退内容摘要"
            />
          </el-form-item>
        </div>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
