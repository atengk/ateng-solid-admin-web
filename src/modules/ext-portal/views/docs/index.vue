<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs,
  ElTag,
  ElTree,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Clock, Delete, Document, Edit, Folder, FolderAdd, Plus, Refresh, View } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalCategory,
  createPortalDoc,
  createPortalPreviewToken,
  deletePortalCategory,
  deletePortalDoc,
  getPortalDocDetail,
  getPortalDocTree,
  getPortalSite,
  offlinePortalDoc,
  publishPortalDoc,
  updatePortalCategory,
  updatePortalDoc,
  type PortalCategorySaveRequest,
  type PortalDocTreeDocItem,
  type PortalDocTreeNodeVO,
  type PortalEntryAdminVO,
  type PortalEntryI18nVO,
  type PortalEntrySaveRequest,
  type PortalPreviewTokenVO,
} from '../../api/portal';
import PortalMarkdownEditor from '../../components/PortalMarkdownEditor.vue';
import PortalPreviewResultDialog from '../../components/PortalPreviewResultDialog.vue';
import {
  CATEGORY_IN_USE_DELETE_TIP,
  PORTAL_PERMS,
  isCategoryInUseError,
  resolveEntryStatusMeta,
} from '../../portalHelper';

/**
 * 门户帮助文档管理页（ext/portal/docs/index · 菜单 70400）：
 * 左栏多级文档目录树（增删改目录 + 挂接文档节点），右栏直连纯 Markdown 编辑器（@atengk/editor-vue）、
 * 多语种切换与立即/定时发布、下线及单篇草稿预览，全程受独立 ext:portal:doc:* 权限组门控。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalDocs' });

interface DocTreeDisplayNode {
  nodeKey: string;
  kind: 'category' | 'doc';
  label: string;
  category?: PortalDocTreeNodeVO;
  doc?: PortalDocTreeDocItem;
  children?: DocTreeDisplayNode[];
}

interface DocLocaleDraft {
  localeCode: string;
  title: string;
  summary: string;
  contentMd: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
}

const authStore = useAuthStore();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.DOC_LIST),
);
const canCreateDoc = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOC_CREATE));
const canUpdateDoc = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOC_UPDATE));
const canPublishDoc = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOC_PUBLISH));
const canDeleteDoc = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOC_DELETE));
const canManageCategory = computed<boolean>(() =>
  authStore.hasPermission(PORTAL_PERMS.CATEGORY_MANAGE),
);
const canPreview = computed<boolean>(
  () =>
    authStore.hasPermission(PORTAL_PERMS.PREVIEW_CREATE) ||
    authStore.hasPermission(PORTAL_PERMS.DOC_UPDATE),
);

const siteLocales = ref<string[]>(['zh-CN', 'en-US']);
const defaultLocale = ref<string>('zh-CN');

const loadingTree = ref<boolean>(false);
const rawDocTree = ref<PortalDocTreeNodeVO[]>([]);

const loadingDoc = ref<boolean>(false);
const savingDoc = ref<boolean>(false);
const docError = ref<string>('');
const activeDocId = ref<string>('');
const activeDocMode = ref<'empty' | 'create' | 'edit'>('empty');
const activeDocStatus = ref<string>('DRAFT');
const activeDocPublishTime = ref<string | null>(null);
const activeLocale = ref<string>('zh-CN');

const docForm = reactive<{
  categoryId: string;
  slug: string;
  sort: number;
}>({
  categoryId: '',
  slug: '',
  sort: 0,
});

const localeDrafts = ref<DocLocaleDraft[]>([]);
const activeDraft = computed<DocLocaleDraft | undefined>(() =>
  localeDrafts.value.find(item => item.localeCode === activeLocale.value),
);

// 目录编辑弹窗
const dirDialogVisible = ref<boolean>(false);
const editingDirId = ref<string>('');
const dirFormRef = ref<FormInstance>();
const dirFormError = ref<string>('');
const dirForm = reactive<{
  parentId: string;
  code: string;
  nameI18n: Record<string, string>;
  sort: number;
  enabled: boolean;
}>({
  parentId: '0',
  code: '',
  nameI18n: {},
  sort: 0,
  enabled: true,
});

const dirRules: FormRules = {
  code: [
    { required: true, message: '请输入目录编码', trigger: 'blur' },
    {
      pattern: /^[a-z0-9][a-z0-9_-]{1,63}$/,
      message: '编码仅支持小写字母、数字、下划线或连字符（2~64 位）',
      trigger: 'blur',
    },
  ],
};

// 定时发布与草稿预览弹窗
const scheduleDialogVisible = ref<boolean>(false);
const scheduleTime = ref<string>('');
const previewDialogVisible = ref<boolean>(false);
const previewResult = ref<PortalPreviewTokenVO | null>(null);

const flatDirOptions = computed<Array<{ id: string; label: string }>>(() => {
  const result: Array<{ id: string; label: string }> = [];
  function walk(nodes: PortalDocTreeNodeVO[], depth: number): void {
    for (const node of nodes) {
      result.push({
        id: node.categoryId,
        label: `${depth > 0 ? '─ '.repeat(depth) : ''}${node.name || node.code}`,
      });
      if (node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  }
  walk(rawDocTree.value, 0);
  return result;
});

function toDisplayNodes(nodes: PortalDocTreeNodeVO[]): DocTreeDisplayNode[] {
  return nodes.map(cat => ({
    nodeKey: `cat:${cat.categoryId}`,
    kind: 'category',
    label: cat.name || cat.code,
    category: cat,
    children: [
      ...toDisplayNodes(cat.children),
      ...cat.docs.map<DocTreeDisplayNode>(doc => ({
        nodeKey: `doc:${doc.id}`,
        kind: 'doc',
        label: doc.title || doc.slug,
        doc,
      })),
    ],
  }));
}

const displayTree = computed<DocTreeDisplayNode[]>(() => toDisplayNodes(rawDocTree.value));

function createEmptyDraft(localeCode: string): DocLocaleDraft {
  return {
    localeCode,
    title: '',
    summary: '',
    contentMd: '',
    seoTitle: '',
    seoDescription: '',
    seoKeywords: '',
  };
}

async function loadSiteLocales(): Promise<void> {
  if (!authStore.hasPermission(PORTAL_PERMS.SITE_VIEW)) return;
  try {
    const site = await getPortalSite();
    if (site.enabledLocales.length > 0) {
      siteLocales.value = site.enabledLocales;
      defaultLocale.value = site.defaultLocale || site.enabledLocales[0] || 'zh-CN';
    }
  } catch {
    // 忽略无站点配置权限场景
  }
}

async function loadDocTree(): Promise<void> {
  if (!extensionReady.value) return;
  loadingTree.value = true;
  try {
    rawDocTree.value = await getPortalDocTree();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载帮助文档目录树失败'));
    }
  } finally {
    loadingTree.value = false;
  }
}

function applyDocDetail(detail: PortalEntryAdminVO): void {
  activeDocId.value = detail.id;
  activeDocMode.value = 'edit';
  activeDocStatus.value = detail.status;
  activeDocPublishTime.value = detail.publishTime ?? null;
  docForm.categoryId = detail.categoryId ?? '';
  docForm.slug = detail.slug;
  docForm.sort = detail.sort;

  const mapByLocale = new Map<string, PortalEntryI18nVO>();
  for (const tr of detail.translations) {
    mapByLocale.set(tr.localeCode, tr);
  }
  const merged = Array.from(new Set([...siteLocales.value, ...mapByLocale.keys()]));
  localeDrafts.value = merged.map(code => {
    const tr = mapByLocale.get(code);
    return {
      localeCode: code,
      title: tr?.title ?? '',
      summary: tr?.summary ?? '',
      contentMd: tr?.contentMd ?? '',
      seoTitle: tr?.seoTitle ?? '',
      seoDescription: tr?.seoDescription ?? '',
      seoKeywords: tr?.seoKeywords ?? '',
    };
  });
  activeLocale.value = defaultLocale.value || merged[0] || 'zh-CN';
}

async function selectDoc(docId: string): Promise<void> {
  loadingDoc.value = true;
  docError.value = '';
  try {
    const detail = await getPortalDocDetail(docId);
    applyDocDetail(detail);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      docError.value = resolveContextualErrorMessage(error, '加载文档详情失败');
    }
  } finally {
    loadingDoc.value = false;
  }
}

function startCreateDoc(categoryId = ''): void {
  if (!canCreateDoc.value) return;
  docError.value = '';
  activeDocId.value = '';
  activeDocMode.value = 'create';
  activeDocStatus.value = 'DRAFT';
  activeDocPublishTime.value = null;
  docForm.categoryId = categoryId || flatDirOptions.value[0]?.id || '';
  docForm.slug = '';
  docForm.sort = 0;
  localeDrafts.value = siteLocales.value.map(code => createEmptyDraft(code));
  activeLocale.value = defaultLocale.value || siteLocales.value[0] || 'zh-CN';
}

function handleTreeNodeClick(node: DocTreeDisplayNode): void {
  if (node.kind === 'doc' && node.doc) {
    void selectDoc(node.doc.id);
  }
}

async function handleSaveDoc(): Promise<void> {
  if (savingDoc.value) return;
  docError.value = '';
  if (!docForm.slug.trim() || !/^[a-z0-9][a-z0-9-]{1,127}$/.test(docForm.slug.trim())) {
    docError.value = '请输入合法的文档 Slug（2~128 位小写字母、数字或连字符）';
    return;
  }

  const validTranslations: PortalEntryI18nVO[] = [];
  for (const draft of localeDrafts.value) {
    const title = draft.title.trim();
    if (!title && !draft.summary.trim() && !draft.contentMd.trim()) {
      continue;
    }
    if (!title) {
      docError.value = `请填写 ${draft.localeCode} 语种的文档标题`;
      return;
    }
    validTranslations.push({
      localeCode: draft.localeCode,
      title,
      summary: draft.summary.trim() || null,
      contentMd: draft.contentMd ?? '',
      seoTitle: draft.seoTitle.trim() || null,
      seoDescription: draft.seoDescription.trim() || null,
      seoKeywords: draft.seoKeywords.trim() || null,
    });
  }

  if (validTranslations.length === 0) {
    docError.value = '请至少填写一种语种的文档标题与正文';
    return;
  }

  const payload: PortalEntrySaveRequest = {
    entryType: 'DOC',
    categoryId: docForm.categoryId || null,
    slug: docForm.slug.trim(),
    sort: docForm.sort,
    translations: validTranslations,
  };

  savingDoc.value = true;
  try {
    const saved =
      activeDocMode.value === 'edit' && activeDocId.value
        ? await updatePortalDoc(activeDocId.value, payload)
        : await createPortalDoc(payload);
    applyDocDetail(saved);
    ElMessage.success('帮助文档已保存');
    await loadDocTree();
  } catch (error) {
    docError.value = resolveContextualErrorMessage(error, '保存帮助文档失败');
  } finally {
    savingDoc.value = false;
  }
}

async function handleInstantPublishDoc(): Promise<void> {
  if (!activeDocId.value || !canPublishDoc.value) return;
  try {
    const updated = await publishPortalDoc(activeDocId.value);
    applyDocDetail(updated);
    ElMessage.success('帮助文档已发布');
    await loadDocTree();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '发布帮助文档失败'));
    }
  }
}

function openScheduleDocDialog(): void {
  scheduleTime.value = activeDocPublishTime.value ?? '';
  scheduleDialogVisible.value = true;
}

async function handleConfirmScheduleDoc(): Promise<boolean> {
  if (!activeDocId.value || !scheduleTime.value) {
    ElMessage.warning('请选择晚于当前时间的定时发布时间');
    return false;
  }
  try {
    const updated = await publishPortalDoc(activeDocId.value, scheduleTime.value);
    applyDocDetail(updated);
    ElMessage.success('已设置帮助文档定时发布');
    await loadDocTree();
    return true;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '设置定时发布失败'));
    }
    return false;
  }
}

async function handleOfflineDoc(): Promise<void> {
  if (!activeDocId.value || !canPublishDoc.value) return;
  try {
    const updated = await offlinePortalDoc(activeDocId.value);
    applyDocDetail(updated);
    ElMessage.success('帮助文档已下线');
    await loadDocTree();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '下线帮助文档失败'));
    }
  }
}

async function handlePreviewDoc(): Promise<void> {
  if (!activeDocId.value || !canPreview.value) return;
  try {
    previewResult.value = await createPortalPreviewToken({
      targetType: 'ENTRY',
      targetId: activeDocId.value,
      locale: activeLocale.value,
    });
    previewDialogVisible.value = true;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '生成文档预览令牌失败'));
    }
  }
}

async function handleDeleteCurrentDoc(): Promise<void> {
  if (!activeDocId.value || !canDeleteDoc.value) return;
  try {
    await ElMessageBox.confirm('确认删除当前帮助文档吗？', '删除文档确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deletePortalDoc(activeDocId.value);
    activeDocId.value = '';
    activeDocMode.value = 'empty';
    ElMessage.success('已删除帮助文档');
    await loadDocTree();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除帮助文档失败'));
    }
  }
}

// ==================== 文档目录维护 ====================

function resetDirForm(): void {
  editingDirId.value = '';
  dirFormError.value = '';
  dirForm.parentId = '0';
  dirForm.code = '';
  dirForm.sort = 0;
  dirForm.enabled = true;
  dirForm.nameI18n = Object.fromEntries(siteLocales.value.map(c => [c, '']));
  dirFormRef.value?.clearValidate();
}

function openCreateDir(parentId = '0'): void {
  resetDirForm();
  dirForm.parentId = parentId;
  dirDialogVisible.value = true;
}

function openEditDir(cat: PortalDocTreeNodeVO): void {
  resetDirForm();
  editingDirId.value = cat.categoryId;
  dirForm.parentId = cat.parentId || '0';
  dirForm.code = cat.code;
  dirForm.sort = cat.sort;
  dirForm.enabled = cat.status === 1;
  for (const locale of siteLocales.value) {
    dirForm.nameI18n[locale] = cat.nameI18n[locale] ?? '';
  }
  dirDialogVisible.value = true;
}

async function handleSaveDir(): Promise<boolean> {
  dirFormError.value = '';
  const defaultName = (dirForm.nameI18n[defaultLocale.value] ?? '').trim();
  if (!defaultName) {
    dirFormError.value = `请填写默认语种（${defaultLocale.value}）的目录名称`;
    return false;
  }

  const nameI18n: Record<string, string> = {};
  for (const locale of siteLocales.value) {
    const val = (dirForm.nameI18n[locale] ?? '').trim();
    if (val) nameI18n[locale] = val;
  }

  const payload: PortalCategorySaveRequest = {
    entryType: 'DOC',
    parentId: dirForm.parentId || '0',
    code: dirForm.code.trim(),
    nameI18n,
    sort: dirForm.sort,
    status: dirForm.enabled ? 1 : 0,
  };

  try {
    if (editingDirId.value) {
      await updatePortalCategory(editingDirId.value, payload);
      ElMessage.success('文档目录已更新');
    } else {
      await createPortalCategory(payload);
      ElMessage.success('文档目录已新增');
    }
    await loadDocTree();
    return true;
  } catch (error) {
    dirFormError.value = resolveContextualErrorMessage(error, '保存文档目录失败');
    return false;
  }
}

async function handleDeleteDir(cat: PortalDocTreeNodeVO): Promise<void> {
  try {
    await ElMessageBox.confirm(`确认删除文档目录【${cat.name || cat.code}】吗？`, '删除目录确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deletePortalCategory(cat.categoryId);
    ElMessage.success('已删除文档目录');
    await loadDocTree();
  } catch (error) {
    if (isCategoryInUseError(error)) {
      await ElMessageBox.alert(CATEGORY_IN_USE_DELETE_TIP, '目录正在使用中', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除文档目录失败'));
    }
  }
}

onMounted(() => {
  void Promise.all([loadSiteLocales(), loadDocTree()]);
});

let activatedOnce = false;
onActivated(() => {
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void loadDocTree();
  }
});
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-portal-docs-page"
    class="grid min-h-[680px] grid-cols-1 gap-4 lg:grid-cols-12"
  >
    <!-- 左栏：多级帮助文档目录树 -->
    <aside
      v-loading="loadingTree"
      class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface p-4 lg:col-span-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <span class="text-sm font-semibold text-ink">帮助文档目录树</span>
        <div class="flex items-center gap-1">
          <el-button
            v-if="canManageCategory"
            data-testid="portal-doc-dir-create-btn"
            native-type="button"
            size="small"
            plain
            :icon="FolderAdd"
            @click="openCreateDir('0')"
          >
            目录
          </el-button>
          <el-button
            v-if="canCreateDoc"
            data-testid="portal-doc-create-btn"
            native-type="button"
            size="small"
            type="primary"
            :icon="Plus"
            @click="startCreateDoc()"
          >
            文档
          </el-button>
          <el-button
            native-type="button"
            size="small"
            :icon="Refresh"
            aria-label="刷新帮助文档树"
            @click="loadDocTree"
          />
        </div>
      </div>

      <el-tree
        v-if="displayTree.length > 0"
        data-testid="portal-doc-tree"
        :data="displayTree"
        node-key="nodeKey"
        default-expand-all
        highlight-current
        :expand-on-click-node="false"
        @node-click="handleTreeNodeClick"
      >
        <template #default="{ data }">
          <div class="flex w-full min-w-0 items-center justify-between gap-2 overflow-hidden pr-1">
            <div class="flex min-w-0 flex-1 items-center gap-1.5">
              <el-icon class="shrink-0 text-ink-muted">
                <Folder v-if="(data as DocTreeDisplayNode).kind === 'category'" />
                <Document v-else />
              </el-icon>
              <span
                class="truncate text-sm"
                :class="
                  (data as DocTreeDisplayNode).kind === 'category'
                    ? 'font-medium text-ink'
                    : 'text-ink'
                "
              >
                {{ (data as DocTreeDisplayNode).label }}
              </span>
              <el-tag
                v-if="(data as DocTreeDisplayNode).kind === 'doc' && (data as DocTreeDisplayNode).doc"
                class="shrink-0"
                :type="resolveEntryStatusMeta((data as DocTreeDisplayNode).doc!.status).tagType"
                size="small"
                effect="plain"
              >
                {{ resolveEntryStatusMeta((data as DocTreeDisplayNode).doc!.status).label }}
              </el-tag>
            </div>

            <div
              v-if="(data as DocTreeDisplayNode).kind === 'category' && (data as DocTreeDisplayNode).category"
              class="flex shrink-0 items-center gap-0.5"
              @click.stop
            >
              <el-button
                v-if="canCreateDoc"
                native-type="button"
                link
                size="small"
                type="primary"
                :icon="Plus"
                aria-label="在此目录下新增文档"
                @click="startCreateDoc((data as DocTreeDisplayNode).category!.categoryId)"
              />
              <el-button
                v-if="canManageCategory"
                native-type="button"
                link
                size="small"
                :icon="Edit"
                aria-label="编辑文档目录"
                @click="openEditDir((data as DocTreeDisplayNode).category!)"
              />
              <el-button
                v-if="canManageCategory"
                native-type="button"
                link
                size="small"
                type="danger"
                :icon="Delete"
                aria-label="删除文档目录"
                @click="handleDeleteDir((data as DocTreeDisplayNode).category!)"
              />
            </div>
          </div>
        </template>
      </el-tree>
      <el-empty v-else description="暂无帮助文档目录，请先新建目录与文档" :image-size="72" />
    </aside>

    <!-- 右栏：当前帮助文档 Markdown 编辑工作区 -->
    <main
      v-loading="loadingDoc"
      class="flex flex-col gap-4 rounded-[var(--solid-radius-md)] border border-border bg-surface p-5 lg:col-span-8"
    >
      <template v-if="activeDocMode !== 'empty'">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div class="flex items-center gap-2">
            <h3 class="m-0 text-base font-semibold text-ink">
              {{ activeDocMode === 'create' ? '新建帮助文档' : '编辑帮助文档' }}
            </h3>
            <el-tag :type="resolveEntryStatusMeta(activeDocStatus).tagType" size="small">
              {{ resolveEntryStatusMeta(activeDocStatus).label }}
            </el-tag>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <el-button
              v-if="activeDocMode === 'edit' && canPreview"
              data-testid="portal-doc-preview-btn"
              native-type="button"
              size="small"
              plain
              :icon="View"
              @click="handlePreviewDoc"
            >
              草稿预览
            </el-button>
            <el-button
              v-if="activeDocMode === 'edit' && canPublishDoc && activeDocStatus !== 'PUBLISHED'"
              data-testid="portal-doc-publish-btn"
              native-type="button"
              size="small"
              type="success"
              plain
              @click="handleInstantPublishDoc"
            >
              立即发布
            </el-button>
            <el-button
              v-if="activeDocMode === 'edit' && canPublishDoc && activeDocStatus !== 'PUBLISHED'"
              native-type="button"
              size="small"
              type="warning"
              plain
              :icon="Clock"
              @click="openScheduleDocDialog"
            >
              定时发布
            </el-button>
            <el-button
              v-if="activeDocMode === 'edit' && canPublishDoc && activeDocStatus === 'PUBLISHED'"
              native-type="button"
              size="small"
              type="warning"
              plain
              @click="handleOfflineDoc"
            >
              下线
            </el-button>
            <el-button
              v-if="activeDocMode === 'edit' && canDeleteDoc"
              native-type="button"
              size="small"
              type="danger"
              plain
              :icon="Delete"
              @click="handleDeleteCurrentDoc"
            >
              删除
            </el-button>
            <el-button
              v-if="
                (activeDocMode === 'create' && canCreateDoc) ||
                (activeDocMode === 'edit' && canUpdateDoc)
              "
              data-testid="portal-doc-save-btn"
              native-type="button"
              size="small"
              type="primary"
              :loading="savingDoc"
              @click="handleSaveDoc"
            >
              保存文档
            </el-button>
          </div>
        </div>

        <FormErrorBanner :message="docError" test-id="portal-doc-form-error" />

        <el-form
          label-position="top"
          :disabled="
            activeDocMode === 'create' ? !canCreateDoc : !canUpdateDoc
          "
        >
          <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
            <el-form-item label="文档 URL Slug *">
              <el-input
                v-model="docForm.slug"
                data-testid="portal-doc-slug-input"
                maxlength="128"
                placeholder="如 quick-start"
              />
            </el-form-item>

            <el-form-item label="所属文档目录">
              <el-select v-model="docForm.categoryId" clearable placeholder="选择目录" class="w-full">
                <el-option
                  v-for="dir in flatDirOptions"
                  :key="dir.id"
                  :label="dir.label"
                  :value="dir.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="同目录排序权重">
              <el-input-number v-model="docForm.sort" :min="0" :max="9999" class="w-full" />
            </el-form-item>
          </div>

          <el-tabs v-model="activeLocale">
            <el-tab-pane
              v-for="draft in localeDrafts"
              :key="draft.localeCode"
              :label="draft.localeCode"
              :name="draft.localeCode"
            />
          </el-tabs>

          <div v-if="activeDraft" class="flex flex-col gap-2">
            <el-form-item :label="`文档标题 (${activeDraft.localeCode}) *`">
              <el-input
                v-model="activeDraft.title"
                data-testid="portal-doc-title-input"
                maxlength="200"
                placeholder="请输入文档标题"
              />
            </el-form-item>

            <el-form-item :label="`文档导读摘要 (${activeDraft.localeCode})`">
              <el-input v-model="activeDraft.summary" maxlength="500" placeholder="可选导读摘要" />
            </el-form-item>

            <el-form-item :label="`文档正文 (${activeDraft.localeCode}) · 纯 Markdown`">
              <PortalMarkdownEditor
                v-model="activeDraft.contentMd"
                folder="doc"
                :min-height="380"
                :disabled="activeDocMode === 'create' ? !canCreateDoc : !canUpdateDoc"
                test-id="portal-doc-markdown-editor"
              />
            </el-form-item>
          </div>
        </el-form>
      </template>

      <div v-else class="flex flex-1 items-center justify-center">
        <el-empty description="在左侧目录树选择一篇文档进行编辑，或点击「文档」新建">
          <el-button
            v-if="canCreateDoc"
            native-type="button"
            type="primary"
            :icon="Plus"
            @click="startCreateDoc()"
          >
            新建帮助文档
          </el-button>
        </el-empty>
      </div>
    </main>

    <!-- 文档目录弹窗 -->
    <AtengDialog
      v-model="dirDialogVisible"
      :title="editingDirId ? '编辑文档目录' : '新增文档目录'"
      width="500px"
      :form-ref="dirFormRef"
      :before-confirm="handleSaveDir"
      @closed="resetDirForm"
    >
      <FormErrorBanner :message="dirFormError" test-id="portal-doc-dir-error" />
      <el-form ref="dirFormRef" :model="dirForm" :rules="dirRules" label-position="top">
        <el-form-item label="上级目录">
          <el-select v-model="dirForm.parentId" class="w-full">
            <el-option label="根目录" value="0" />
            <el-option
              v-for="dir in flatDirOptions.filter(d => d.id !== editingDirId)"
              :key="dir.id"
              :label="dir.label"
              :value="dir.id"
            />
          </el-select>
        </el-form-item>
        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="目录编码" prop="code">
            <el-input v-model="dirForm.code" maxlength="64" placeholder="如 getting-started" />
          </el-form-item>
          <el-form-item label="排序权重">
            <el-input-number v-model="dirForm.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
        </div>
        <el-form-item
          v-for="locale in siteLocales"
          :key="`dir-${locale}`"
          :label="`目录名称 (${locale})${locale === defaultLocale ? ' *' : ''}`"
        >
          <el-input v-model="dirForm.nameI18n[locale]" maxlength="100" placeholder="请输入目录名称" />
        </el-form-item>
        <el-form-item label="目录状态">
          <el-switch v-model="dirForm.enabled" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
    </AtengDialog>

    <!-- 定时发布弹窗 -->
    <AtengDialog
      v-model="scheduleDialogVisible"
      title="设置帮助文档定时发布"
      width="420px"
      :before-confirm="handleConfirmScheduleDoc"
    >
      <el-date-picker
        v-model="scheduleTime"
        type="datetime"
        value-format="YYYY-MM-DD HH:mm:ss"
        placeholder="选择定时发布时间"
        class="!w-full"
      />
    </AtengDialog>

    <PortalPreviewResultDialog v-model:visible="previewDialogVisible" :preview="previewResult" />
  </section>
</template>

<style scoped></style>
