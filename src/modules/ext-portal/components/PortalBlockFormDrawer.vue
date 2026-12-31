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
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Delete, Plus } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalBlock,
  getPortalBlockDetail,
  getPortalEntryPage,
  updatePortalBlock,
  type PortalBlockAdminVO,
  type PortalBlockI18nVO,
  type PortalBlockSaveRequest,
  type PortalBlockType,
} from '../api/portal';
import {
  PORTAL_BLOCK_TYPE_OPTIONS,
  resolveBlockTypeMeta,
  validatePortalBlockPayload,
} from '../portalHelper';
import PortalMediaUploader from './PortalMediaUploader.vue';

/**
 * 门户首页 10 类受控结构化区块新增/编辑右侧强类型属性抽屉（720px）：
 * 根据 blockType 动态呈现对应强类型表单（hero/cta_banner/stats/features/logo_wall/testimonials/faq/三类橱窗），
 * 支持多语种标签页同步编辑并前置执行结构与链接安全校验。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'PortalBlockFormDrawer' });

interface CtaDraft {
  label: string;
  href: string;
}

interface StatItemDraft {
  label: string;
  value: string;
  suffix: string;
  description: string;
}

interface FeatureItemDraft {
  title: string;
  description: string;
  icon: string;
  href: string;
}

interface LogoItemDraft {
  name: string;
  logoKey: string;
  logoPreviewUrl: string;
  url: string;
}

interface TestimonialItemDraft {
  quote: string;
  author: string;
  role: string;
  company: string;
}

interface FaqItemDraft {
  question: string;
  answer: string;
}

interface LocaleBlockDraft {
  localeCode: string;
  title: string;
  subtitle: string;
  primaryCta: CtaDraft;
  secondaryCta: CtaDraft;
  moreCta: CtaDraft;
  statsItems: StatItemDraft[];
  featureItems: FeatureItemDraft[];
  logoItems: LogoItemDraft[];
  testimonialItems: TestimonialItemDraft[];
  faqItems: FaqItemDraft[];
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    mode: 'create' | 'edit';
    blockId?: string;
    locales?: string[];
    defaultLocale?: string;
  }>(),
  {
    blockId: '',
    locales: () => ['zh-CN', 'en-US'],
    defaultLocale: 'zh-CN',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const drawerTitle = computed<string>(() => (isEditMode.value ? '编辑首页区块' : '新增首页区块'));

const formRef = ref<FormInstance>();
const loadingDetail = ref<boolean>(false);
const submitError = ref<string>('');
const activeLocale = ref<string>('zh-CN');
const showcaseOptions = ref<Array<{ id: string; label: string }>>([]);

const form = reactive<{
  blockType: PortalBlockType;
  blockCode: string;
  enabled: boolean;
  sort: number;
  backgroundImageKey: string;
  backgroundImageUrl: string;
  showcaseMode: 'AUTO' | 'MANUAL';
  showcaseLimit: number;
  showcaseItemIds: string[];
  columns: number;
}>({
  blockType: 'hero',
  blockCode: '',
  enabled: true,
  sort: 10,
  backgroundImageKey: '',
  backgroundImageUrl: '',
  showcaseMode: 'AUTO',
  showcaseLimit: 6,
  showcaseItemIds: [],
  columns: 3,
});

const localeDrafts = ref<LocaleBlockDraft[]>([]);

const currentBlockMeta = computed(() => resolveBlockTypeMeta(form.blockType));
const effectiveLocales = computed<string[]>(() =>
  props.locales.length > 0 ? props.locales : ['zh-CN', 'en-US'],
);

const activeDraft = computed<LocaleBlockDraft | undefined>(() =>
  localeDrafts.value.find(item => item.localeCode === activeLocale.value),
);

const rules: FormRules = {
  blockType: [{ required: true, message: '请选择区块类型', trigger: 'change' }],
  blockCode: [
    { required: true, message: '请输入区块唯一编码', trigger: 'blur' },
    {
      pattern: /^[a-z0-9][a-z0-9_-]{1,63}$/,
      message: '编码仅支持小写字母、数字、下划线或连字符（2~64 位）',
      trigger: 'blur',
    },
  ],
};

function createEmptyLocaleDraft(localeCode: string): LocaleBlockDraft {
  return {
    localeCode,
    title: '',
    subtitle: '',
    primaryCta: { label: '', href: '' },
    secondaryCta: { label: '', href: '' },
    moreCta: { label: '', href: '' },
    statsItems: [{ label: '', value: '', suffix: '', description: '' }],
    featureItems: [{ title: '', description: '', icon: '', href: '' }],
    logoItems: [{ name: '', logoKey: '', logoPreviewUrl: '', url: '' }],
    testimonialItems: [{ quote: '', author: '', role: '', company: '' }],
    faqItems: [{ question: '', answer: '' }],
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseCta(raw: unknown): CtaDraft {
  const rec = asRecord(raw);
  return {
    label: String(rec.label ?? ''),
    href: String(rec.href ?? ''),
  };
}

function applyTranslationToDraft(localeCode: string, tr?: PortalBlockI18nVO): LocaleBlockDraft {
  const draft = createEmptyLocaleDraft(localeCode);
  if (!tr) {
    return draft;
  }
  draft.title = tr.title ?? '';
  draft.subtitle = tr.subtitle ?? '';
  const content = asRecord(tr.content);
  draft.primaryCta = parseCta(content.primaryCta);
  draft.secondaryCta = parseCta(content.secondaryCta);
  draft.moreCta = parseCta(content.moreCta);

  const rawItems = Array.isArray(content.items) ? content.items : [];
  if (rawItems.length > 0) {
    if (form.blockType === 'stats') {
      draft.statsItems = rawItems.map(item => {
        const rec = asRecord(item);
        return {
          label: String(rec.label ?? ''),
          value: String(rec.value ?? ''),
          suffix: String(rec.suffix ?? ''),
          description: String(rec.description ?? ''),
        };
      });
    } else if (form.blockType === 'features') {
      draft.featureItems = rawItems.map(item => {
        const rec = asRecord(item);
        return {
          title: String(rec.title ?? ''),
          description: String(rec.description ?? ''),
          icon: String(rec.icon ?? ''),
          href: String(rec.href ?? ''),
        };
      });
    } else if (form.blockType === 'logo_wall') {
      draft.logoItems = rawItems.map(item => {
        const rec = asRecord(item);
        return {
          name: String(rec.name ?? ''),
          logoKey: String(rec.logoKey ?? ''),
          logoPreviewUrl: String(rec.logoUrl ?? ''),
          url: String(rec.url ?? ''),
        };
      });
    } else if (form.blockType === 'testimonials') {
      draft.testimonialItems = rawItems.map(item => {
        const rec = asRecord(item);
        return {
          quote: String(rec.quote ?? ''),
          author: String(rec.author ?? ''),
          role: String(rec.role ?? ''),
          company: String(rec.company ?? ''),
        };
      });
    } else if (form.blockType === 'faq') {
      draft.faqItems = rawItems.map(item => {
        const rec = asRecord(item);
        return {
          question: String(rec.question ?? ''),
          answer: String(rec.answer ?? ''),
        };
      });
    }
  }
  return draft;
}

function resetForm(): void {
  submitError.value = '';
  form.blockType = 'hero';
  form.blockCode = '';
  form.enabled = true;
  form.sort = 10;
  form.backgroundImageKey = '';
  form.backgroundImageUrl = '';
  form.showcaseMode = 'AUTO';
  form.showcaseLimit = 6;
  form.showcaseItemIds = [];
  form.columns = 3;
  activeLocale.value = props.defaultLocale || effectiveLocales.value[0] || 'zh-CN';
  localeDrafts.value = effectiveLocales.value.map(code => createEmptyLocaleDraft(code));
  formRef.value?.clearValidate();
}

async function loadShowcaseCandidates(): Promise<void> {
  const entryType = currentBlockMeta.value.showcaseEntryType;
  if (!entryType) {
    showcaseOptions.value = [];
    return;
  }
  try {
    const page = await getPortalEntryPage({
      entryType,
      status: 'PUBLISHED',
      current: 1,
      size: 50,
    });
    showcaseOptions.value = page.records.map(item => ({
      id: item.id,
      label: item.defaultTitle ? `${item.defaultTitle} (${item.slug})` : item.slug,
    }));
  } catch {
    showcaseOptions.value = [];
  }
}

async function hydrateDetail(): Promise<void> {
  resetForm();
  if (!isEditMode.value || !props.blockId) {
    void loadShowcaseCandidates();
    return;
  }
  loadingDetail.value = true;
  try {
    const detail: PortalBlockAdminVO = await getPortalBlockDetail(props.blockId);
    form.blockType = detail.blockType as PortalBlockType;
    form.blockCode = detail.blockCode;
    form.enabled = detail.enabled === 1;
    form.sort = detail.sort;

    const cfg = asRecord(detail.config);
    form.backgroundImageKey = String(cfg.backgroundImageKey ?? '');
    form.backgroundImageUrl = String(cfg.backgroundImageUrl ?? '');
    form.showcaseMode = String(cfg.mode ?? 'AUTO').toUpperCase() === 'MANUAL' ? 'MANUAL' : 'AUTO';
    form.showcaseLimit = Number(cfg.limit ?? 6) || 6;
    form.showcaseItemIds = Array.isArray(cfg.itemIds) ? cfg.itemIds.map(String) : [];
    form.columns = Number(cfg.columns ?? 3) || 3;

    const mapByLocale = new Map<string, PortalBlockI18nVO>();
    for (const tr of detail.translations) {
      mapByLocale.set(tr.localeCode, tr);
    }
    const mergedLocales = Array.from(new Set([...effectiveLocales.value, ...mapByLocale.keys()]));
    localeDrafts.value = mergedLocales.map(code =>
      applyTranslationToDraft(code, mapByLocale.get(code)),
    );
    activeLocale.value = props.defaultLocale || mergedLocales[0] || 'zh-CN';
    await loadShowcaseCandidates();
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '加载区块详情失败，请稍后重试');
  } finally {
    loadingDetail.value = false;
  }
}

function buildConfigPayload(): Record<string, unknown> {
  const cfg: Record<string, unknown> = {};
  if (form.blockType === 'hero' || form.blockType === 'cta_banner') {
    if (form.backgroundImageKey.trim()) {
      cfg.backgroundImageKey = form.backgroundImageKey.trim();
    }
  } else if (currentBlockMeta.value.isShowcase) {
    cfg.mode = form.showcaseMode;
    cfg.limit = form.showcaseLimit;
    if (form.showcaseMode === 'MANUAL') {
      cfg.itemIds = form.showcaseItemIds;
    }
  } else if (form.blockType === 'features' || form.blockType === 'stats') {
    cfg.columns = form.columns;
  }
  return cfg;
}

function buildCtaOrUndefined(cta: CtaDraft): { label: string; href: string } | undefined {
  const label = cta.label.trim();
  const href = cta.href.trim();
  if (!label && !href) {
    return undefined;
  }
  return { label, href };
}

function buildTranslationsPayload(): PortalBlockI18nVO[] {
  return localeDrafts.value.map(draft => {
    const content: Record<string, unknown> = {};
    if (form.blockType === 'hero' || form.blockType === 'cta_banner') {
      const primary = buildCtaOrUndefined(draft.primaryCta);
      const secondary = buildCtaOrUndefined(draft.secondaryCta);
      if (primary) content.primaryCta = primary;
      if (secondary) content.secondaryCta = secondary;
    } else if (currentBlockMeta.value.isShowcase) {
      const more = buildCtaOrUndefined(draft.moreCta);
      if (more) content.moreCta = more;
    } else if (form.blockType === 'stats') {
      content.items = draft.statsItems
        .filter(i => i.label.trim() || i.value.trim())
        .map(i => ({
          label: i.label.trim(),
          value: i.value.trim(),
          suffix: i.suffix.trim() || undefined,
          description: i.description.trim() || undefined,
        }));
    } else if (form.blockType === 'features') {
      content.items = draft.featureItems
        .filter(i => i.title.trim() || i.description.trim())
        .map(i => ({
          title: i.title.trim(),
          description: i.description.trim() || undefined,
          icon: i.icon.trim() || undefined,
          href: i.href.trim() || undefined,
        }));
    } else if (form.blockType === 'logo_wall') {
      content.items = draft.logoItems
        .filter(i => i.name.trim() || i.logoKey.trim())
        .map(i => ({
          name: i.name.trim(),
          logoKey: i.logoKey.trim() || undefined,
          url: i.url.trim() || undefined,
        }));
    } else if (form.blockType === 'testimonials') {
      content.items = draft.testimonialItems
        .filter(i => i.quote.trim() || i.author.trim())
        .map(i => ({
          quote: i.quote.trim(),
          author: i.author.trim(),
          role: i.role.trim() || undefined,
          company: i.company.trim() || undefined,
        }));
    } else if (form.blockType === 'faq') {
      content.items = draft.faqItems
        .filter(i => i.question.trim() || i.answer.trim())
        .map(i => ({
          question: i.question.trim(),
          answer: i.answer.trim(),
        }));
    }

    return {
      localeCode: draft.localeCode,
      title: draft.title.trim() || null,
      subtitle: draft.subtitle.trim() || null,
      content,
    };
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const config = buildConfigPayload();
  const translations = buildTranslationsPayload();
  const validationError = validatePortalBlockPayload(form.blockType, config, translations);
  if (validationError) {
    submitError.value = validationError;
    return false;
  }

  const payload: PortalBlockSaveRequest = {
    pageKey: 'HOME',
    blockType: form.blockType,
    blockCode: form.blockCode.trim(),
    enabled: form.enabled ? 1 : 0,
    sort: form.sort,
    config,
    translations,
  };

  try {
    if (isEditMode.value && props.blockId) {
      await updatePortalBlock(props.blockId, payload);
      ElMessage.success('首页区块配置已更新');
    } else {
      await createPortalBlock(payload);
      ElMessage.success('已新增首页区块（默认草稿态）');
    }
    emit('saved');
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '保存首页区块失败，请检查配置');
    return false;
  }
}

watch(
  () => form.blockType,
  () => {
    void loadShowcaseCandidates();
  },
);

watch(
  () => [props.modelValue, props.mode, props.blockId] as const,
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
    size="720px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div v-loading="loadingDetail" data-testid="portal-block-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="portal-block-form-error" />

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="受控区块类型" prop="blockType">
            <el-select
              v-model="form.blockType"
              data-testid="portal-block-type-select"
              :disabled="isEditMode"
              class="w-full"
            >
              <el-option
                v-for="item in PORTAL_BLOCK_TYPE_OPTIONS"
                :key="item.value"
                :label="`${item.label} (${item.value})`"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="区块唯一编码" prop="blockCode">
            <el-input
              v-model="form.blockCode"
              data-testid="portal-block-code-input"
              placeholder="如 home-hero、core-stats"
              maxlength="64"
            />
          </el-form-item>

          <el-form-item label="排序权重（升序）">
            <el-input-number v-model="form.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>

          <el-form-item label="前台显隐开关">
            <el-switch v-model="form.enabled" active-text="启用展示" inactive-text="隐藏" />
          </el-form-item>
        </div>

        <p class="mb-3 text-xs text-ink-muted">{{ currentBlockMeta.description }}</p>

        <!-- 语种无关结构配置 -->
        <template v-if="form.blockType === 'hero' || form.blockType === 'cta_banner'">
          <el-form-item label="背景主图（可选，持久化 objectKey）">
            <PortalMediaUploader
              v-model="form.backgroundImageKey"
              v-model:preview-url="form.backgroundImageUrl"
              folder="block"
              alt="区块背景图"
              test-id="portal-block-bg-uploader"
            />
          </el-form-item>
        </template>

        <template v-if="currentBlockMeta.isShowcase">
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <el-form-item label="内容拉取模式">
              <el-radio-group v-model="form.showcaseMode">
                <el-radio-button value="AUTO">自动拉取精选/最新</el-radio-button>
                <el-radio-button value="MANUAL">手动精选条目</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item label="最多展示数量（1~24）">
              <el-input-number v-model="form.showcaseLimit" :min="1" :max="24" class="w-full" />
            </el-form-item>
          </div>

          <el-form-item v-if="form.showcaseMode === 'MANUAL'" label="手选已发布条目">
            <el-select
              v-model="form.showcaseItemIds"
              multiple
              filterable
              clearable
              placeholder="选择要置入首页橱窗的已发布条目"
              class="w-full"
            >
              <el-option
                v-for="opt in showcaseOptions"
                :key="opt.id"
                :label="opt.label"
                :value="opt.id"
              />
            </el-select>
          </el-form-item>
        </template>

        <template v-if="form.blockType === 'features' || form.blockType === 'stats'">
          <el-form-item label="桌面网格列数">
            <el-input-number v-model="form.columns" :min="2" :max="6" />
          </el-form-item>
        </template>

        <el-divider content-position="left">多语种展示文案与区块内容</el-divider>

        <el-tabs v-model="activeLocale">
          <el-tab-pane
            v-for="draft in localeDrafts"
            :key="draft.localeCode"
            :label="draft.localeCode"
            :name="draft.localeCode"
          />
        </el-tabs>

        <div v-if="activeDraft" class="flex flex-col gap-2">
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
            <el-form-item :label="`区块主标题 (${activeDraft.localeCode})`">
              <el-input v-model="activeDraft.title" maxlength="200" placeholder="请输入区块主标题" />
            </el-form-item>
            <el-form-item :label="`区块副标题 (${activeDraft.localeCode})`">
              <el-input v-model="activeDraft.subtitle" maxlength="500" placeholder="请输入区块副标题" />
            </el-form-item>
          </div>

          <!-- hero / cta_banner 行动按钮 -->
          <template v-if="form.blockType === 'hero' || form.blockType === 'cta_banner'">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item :label="form.blockType === 'cta_banner' ? '主转化按钮文案 *' : '主按钮文案'">
                <el-input v-model="activeDraft.primaryCta.label" placeholder="如：预约产品演示" />
              </el-form-item>
              <el-form-item :label="form.blockType === 'cta_banner' ? '主转化按钮链接 *' : '主按钮链接'">
                <el-input v-model="activeDraft.primaryCta.href" placeholder="如：/contact 或 https://..." />
              </el-form-item>
              <el-form-item label="次按钮文案（可选）">
                <el-input v-model="activeDraft.secondaryCta.label" placeholder="如：浏览帮助文档" />
              </el-form-item>
              <el-form-item label="次按钮链接（可选）">
                <el-input v-model="activeDraft.secondaryCta.href" placeholder="如：/docs" />
              </el-form-item>
            </div>
          </template>

          <!-- 三类橱窗：更多链接 CTA -->
          <template v-if="currentBlockMeta.isShowcase">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item label="查看更多按钮文案（可选）">
                <el-input v-model="activeDraft.moreCta.label" placeholder="如：查看全部方案" />
              </el-form-item>
              <el-form-item label="查看更多链接（可选）">
                <el-input v-model="activeDraft.moreCta.href" placeholder="如：/products" />
              </el-form-item>
            </div>
          </template>

          <!-- stats 指标卡 -->
          <template v-if="form.blockType === 'stats'">
            <div
              v-for="(item, idx) in activeDraft.statsItems"
              :key="idx"
              class="rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3"
            >
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs font-medium text-ink">指标 #{{ idx + 1 }}</span>
                <el-button
                  v-if="activeDraft.statsItems.length > 1"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="activeDraft.statsItems.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
              <div class="grid grid-cols-1 gap-2 md:grid-cols-3">
                <el-input v-model="item.label" placeholder="指标名称（必填）" />
                <el-input v-model="item.value" placeholder="核心数值（必填，如 99.99%）" />
                <el-input v-model="item.description" placeholder="补充说明（可选）" />
              </div>
            </div>
            <el-button
              native-type="button"
              plain
              size="small"
              :icon="Plus"
              :disabled="activeDraft.statsItems.length >= 6"
              @click="activeDraft.statsItems.push({ label: '', value: '', suffix: '', description: '' })"
            >
              添加指标（最多 6 项）
            </el-button>
          </template>

          <!-- features 特性卡 -->
          <template v-if="form.blockType === 'features'">
            <div
              v-for="(item, idx) in activeDraft.featureItems"
              :key="idx"
              class="rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3"
            >
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs font-medium text-ink">特性 #{{ idx + 1 }}</span>
                <el-button
                  v-if="activeDraft.featureItems.length > 1"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="activeDraft.featureItems.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
              <div class="grid grid-cols-1 gap-2 md:grid-cols-2">
                <el-input v-model="item.title" placeholder="特性标题（必填）" />
                <el-input v-model="item.href" placeholder="跳转链接（可选）" />
              </div>
              <el-input
                v-model="item.description"
                type="textarea"
                :rows="2"
                placeholder="特性简述"
                class="mt-2"
              />
            </div>
            <el-button
              native-type="button"
              plain
              size="small"
              :icon="Plus"
              :disabled="activeDraft.featureItems.length >= 12"
              @click="activeDraft.featureItems.push({ title: '', description: '', icon: '', href: '' })"
            >
              添加特性（最多 12 项）
            </el-button>
          </template>

          <!-- logo_wall 客户 Logo -->
          <template v-if="form.blockType === 'logo_wall'">
            <div
              v-for="(item, idx) in activeDraft.logoItems"
              :key="idx"
              class="flex flex-col gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-ink">合作客户 #{{ idx + 1 }}</span>
                <el-button
                  v-if="activeDraft.logoItems.length > 1"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="activeDraft.logoItems.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
              <div class="grid grid-cols-1 gap-2 md:grid-cols-2">
                <el-input v-model="item.name" placeholder="客户名称" />
                <el-input v-model="item.url" placeholder="官网链接（可选）" />
              </div>
              <PortalMediaUploader
                v-model="item.logoKey"
                v-model:preview-url="item.logoPreviewUrl"
                folder="block"
                compact
                button-text="上传客户 Logo"
                alt="客户 Logo"
                :test-id="`portal-block-logo-${idx}`"
              />
            </div>
            <el-button
              native-type="button"
              plain
              size="small"
              :icon="Plus"
              :disabled="activeDraft.logoItems.length >= 36"
              @click="activeDraft.logoItems.push({ name: '', logoKey: '', logoPreviewUrl: '', url: '' })"
            >
              添加客户 Logo（最多 36 项）
            </el-button>
          </template>

          <!-- testimonials 客户证言 -->
          <template v-if="form.blockType === 'testimonials'">
            <div
              v-for="(item, idx) in activeDraft.testimonialItems"
              :key="idx"
              class="rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3"
            >
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs font-medium text-ink">客户证言 #{{ idx + 1 }}</span>
                <el-button
                  v-if="activeDraft.testimonialItems.length > 1"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="activeDraft.testimonialItems.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
              <el-input v-model="item.quote" type="textarea" :rows="2" placeholder="客户评价引语（必填）" />
              <div class="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
                <el-input v-model="item.author" placeholder="署名作者（必填）" />
                <el-input v-model="item.role" placeholder="职务头衔（可选）" />
                <el-input v-model="item.company" placeholder="所属企业（可选）" />
              </div>
            </div>
            <el-button
              native-type="button"
              plain
              size="small"
              :icon="Plus"
              :disabled="activeDraft.testimonialItems.length >= 12"
              @click="activeDraft.testimonialItems.push({ quote: '', author: '', role: '', company: '' })"
            >
              添加客户证言（最多 12 项）
            </el-button>
          </template>

          <!-- faq 常见问题 -->
          <template v-if="form.blockType === 'faq'">
            <div
              v-for="(item, idx) in activeDraft.faqItems"
              :key="idx"
              class="rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle p-3"
            >
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs font-medium text-ink">问答 #{{ idx + 1 }}</span>
                <el-button
                  v-if="activeDraft.faqItems.length > 1"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  :icon="Delete"
                  @click="activeDraft.faqItems.splice(idx, 1)"
                >
                  移除
                </el-button>
              </div>
              <el-input v-model="item.question" placeholder="常见问题标题（必填）" />
              <el-input
                v-model="item.answer"
                type="textarea"
                :rows="2"
                placeholder="详细解答内容（必填）"
                class="mt-2"
              />
            </div>
            <el-button
              native-type="button"
              plain
              size="small"
              :icon="Plus"
              :disabled="activeDraft.faqItems.length >= 30"
              @click="activeDraft.faqItems.push({ question: '', answer: '' })"
            >
              添加问答项（最多 30 项）
            </el-button>
          </template>
        </div>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
