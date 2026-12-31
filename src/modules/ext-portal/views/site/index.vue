<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref } from 'vue';
import {
  ElAlert,
  ElButton,
  ElColorPicker,
  ElDivider,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag,
  ElTooltip,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Delete, Edit, Plus, Refresh, Star } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  bindPortalDomain,
  createPortalNav,
  deletePortalDomain,
  deletePortalNav,
  getPortalSite,
  listPortalDomains,
  listPortalNavs,
  listPortalRecipients,
  setPortalPrimaryDomain,
  updatePortalDomainStatus,
  updatePortalNav,
  updatePortalSite,
  type PortalColorMode,
  type PortalDomainVO,
  type PortalNavLinkType,
  type PortalNavPosition,
  type PortalNavSaveRequest,
  type PortalNavVO,
  type PortalRecipientOptionVO,
  type PortalSiteI18nVO,
  type PortalSiteUpdateRequest,
  type PortalSocialLinkItem,
} from '../../api/portal';
import PortalMediaUploader from '../../components/PortalMediaUploader.vue';
import {
  PORTAL_LOCALE_OPTIONS,
  PORTAL_NAV_LINK_TYPE_OPTIONS,
  PORTAL_NAV_POSITION_OPTIONS,
  PORTAL_PERMS,
  PRIMARY_DOMAIN_DELETE_FORBIDDEN_TIP,
  isPrimaryDomainDeleteForbiddenError,
  resolveLocalizedText,
  validateSafePortalUrl,
} from '../../portalHelper';

/**
 * 门户站点配置管理页（ext/portal/site/index · 菜单 70100）：
 * 承载「基础品牌与多语」「备案与留资触达」「独立域名绑定」「页头/页脚导航树」四标签页治理，
 * 支持站点懒初始化回显、在线/维护切换、主域名原子切换与存在他域禁删主域防呆保护。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalSite' });

const authStore = useAuthStore();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.SITE_VIEW),
);
const canUpdateSite = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.SITE_UPDATE));
const canManageDomain = computed<boolean>(() =>
  authStore.hasPermission(PORTAL_PERMS.DOMAIN_MANAGE),
);
const canManageNav = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.NAV_MANAGE));

const activeTab = ref<'brand' | 'contact' | 'domains' | 'navs'>('brand');
const loadingSite = ref<boolean>(false);
const savingSite = ref<boolean>(false);
const siteError = ref<string>('');
const siteVersion = ref<number>(1);
const primaryDomainSnapshot = ref<string>('');

const activeLocaleTab = ref<string>('zh-CN');
const recipients = ref<PortalRecipientOptionVO[]>([]);

const siteForm = reactive<{
  siteCode: string;
  online: boolean;
  defaultLocale: string;
  enabledLocales: string[];
  themePrimaryColor: string;
  defaultColorMode: PortalColorMode;
  logoKey: string;
  logoUrl: string;
  darkLogoKey: string;
  darkLogoUrl: string;
  faviconKey: string;
  faviconUrl: string;
  icpNumber: string;
  icpUrl: string;
  policeNumber: string;
  policeUrl: string;
  contactEmail: string;
  contactPhone: string;
  socialLinks: PortalSocialLinkItem[];
  leadNotifyUserIds: string[];
  leadMessageTemplateCode: string;
  leadMessageReceiversText: string;
}>({
  siteCode: '',
  online: true,
  defaultLocale: 'zh-CN',
  enabledLocales: ['zh-CN', 'en-US'],
  themePrimaryColor: '',
  defaultColorMode: 'system',
  logoKey: '',
  logoUrl: '',
  darkLogoKey: '',
  darkLogoUrl: '',
  faviconKey: '',
  faviconUrl: '',
  icpNumber: '',
  icpUrl: '',
  policeNumber: '',
  policeUrl: '',
  contactEmail: '',
  contactPhone: '',
  socialLinks: [],
  leadNotifyUserIds: [],
  leadMessageTemplateCode: '',
  leadMessageReceiversText: '',
});

const translations = ref<PortalSiteI18nVO[]>([]);
const activeTranslation = computed<PortalSiteI18nVO | undefined>(() =>
  translations.value.find(item => item.localeCode === activeLocaleTab.value),
);

// ==================== 独立域名绑定状态 ====================

const loadingDomains = ref<boolean>(false);
const domains = ref<PortalDomainVO[]>([]);
const domainDialogVisible = ref<boolean>(false);
const domainFormRef = ref<FormInstance>();
const domainFormError = ref<string>('');
const domainForm = reactive<{
  domain: string;
  primary: boolean;
  remark: string;
}>({
  domain: '',
  primary: false,
  remark: '',
});

const domainRules: FormRules = {
  domain: [
    { required: true, message: '请输入标准 FQDN 域名（不含协议与路径）', trigger: 'blur' },
    {
      pattern: /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/,
      message: '请输入合法域名格式，如 www.example.com',
      trigger: 'blur',
    },
  ],
};

function isPrimaryDeleteBlocked(row: PortalDomainVO): boolean {
  return row.primary && domains.value.length > 1;
}

// ==================== 页头/页脚两级导航状态 ====================

const activeNavPosition = ref<PortalNavPosition>('HEADER');
const loadingNavs = ref<boolean>(false);
const navTree = ref<PortalNavVO[]>([]);
const navDialogVisible = ref<boolean>(false);
const editingNavId = ref<string>('');
const navFormError = ref<string>('');
const navForm = reactive<{
  position: PortalNavPosition;
  parentId: string;
  titleI18n: Record<string, string>;
  linkType: PortalNavLinkType;
  linkUrl: string;
  openNewTab: boolean;
  sort: number;
  visible: boolean;
}>({
  position: 'HEADER',
  parentId: '0',
  titleI18n: {},
  linkType: 'INTERNAL',
  linkUrl: '',
  openNewTab: false,
  sort: 10,
  visible: true,
});

const topLevelNavOptions = computed<Array<{ id: string; label: string }>>(() =>
  navTree.value
    .filter(node => node.id !== editingNavId.value)
    .map(node => ({
      id: node.id,
      label: resolveLocalizedText(node.titleI18n, siteForm.defaultLocale, node.title || node.id),
    })),
);

function syncTranslationBuckets(): void {
  const existing = new Map<string, PortalSiteI18nVO>();
  for (const item of translations.value) {
    existing.set(item.localeCode, item);
  }
  const locales =
    siteForm.enabledLocales.length > 0 ? siteForm.enabledLocales : [siteForm.defaultLocale || 'zh-CN'];
  translations.value = locales.map(
    code =>
      existing.get(code) ?? {
        localeCode: code,
        siteName: '',
        siteTagline: '',
        slogan: '',
        seoTitleSuffix: '',
        seoDescription: '',
        seoKeywords: '',
        contactAddress: '',
        copyrightText: '',
        footerSummary: '',
      },
  );
  if (!locales.includes(siteForm.defaultLocale)) {
    siteForm.defaultLocale = locales[0] || 'zh-CN';
  }
  if (!locales.includes(activeLocaleTab.value)) {
    activeLocaleTab.value = siteForm.defaultLocale;
  }
}

async function loadSite(): Promise<void> {
  if (!extensionReady.value) {
    return;
  }
  loadingSite.value = true;
  siteError.value = '';
  try {
    const data = await getPortalSite();
    siteVersion.value = data.siteVersion;
    primaryDomainSnapshot.value = data.primaryDomain ?? '';
    siteForm.siteCode = data.siteCode;
    siteForm.online = data.status === 1;
    siteForm.defaultLocale = data.defaultLocale || 'zh-CN';
    siteForm.enabledLocales =
      data.enabledLocales.length > 0 ? [...data.enabledLocales] : [siteForm.defaultLocale];
    siteForm.themePrimaryColor = data.themePrimaryColor ?? '';
    siteForm.defaultColorMode = (data.defaultColorMode as PortalColorMode) || 'system';
    siteForm.logoKey = data.logoKey ?? '';
    siteForm.logoUrl = data.logoUrl ?? '';
    siteForm.darkLogoKey = data.darkLogoKey ?? '';
    siteForm.darkLogoUrl = data.darkLogoUrl ?? '';
    siteForm.faviconKey = data.faviconKey ?? '';
    siteForm.faviconUrl = data.faviconUrl ?? '';
    siteForm.icpNumber = data.icpNumber ?? '';
    siteForm.icpUrl = data.icpUrl ?? '';
    siteForm.policeNumber = data.policeNumber ?? '';
    siteForm.policeUrl = data.policeUrl ?? '';
    siteForm.contactEmail = data.contactEmail ?? '';
    siteForm.contactPhone = data.contactPhone ?? '';
    siteForm.socialLinks = data.socialLinks.map(item => ({
      label: item.label,
      icon: item.icon ?? '',
      url: item.url,
    }));
    siteForm.leadNotifyUserIds = [...data.leadNotifyUserIds];
    siteForm.leadMessageTemplateCode = data.leadMessageTemplateCode ?? '';
    siteForm.leadMessageReceiversText = data.leadMessageReceivers.join(', ');

    translations.value = data.translations.map(tr => ({
      localeCode: tr.localeCode,
      siteName: tr.siteName ?? '',
      siteTagline: tr.siteTagline ?? '',
      slogan: tr.slogan ?? '',
      seoTitleSuffix: tr.seoTitleSuffix ?? '',
      seoDescription: tr.seoDescription ?? '',
      seoKeywords: tr.seoKeywords ?? '',
      contactAddress: tr.contactAddress ?? '',
      copyrightText: tr.copyrightText ?? '',
      footerSummary: tr.footerSummary ?? '',
    }));
    syncTranslationBuckets();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      siteError.value = resolveContextualErrorMessage(error, '加载站点配置失败');
    }
  } finally {
    loadingSite.value = false;
  }
}

async function loadDomains(): Promise<void> {
  if (!extensionReady.value) return;
  loadingDomains.value = true;
  try {
    domains.value = await listPortalDomains();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载独立域名列表失败'));
    }
  } finally {
    loadingDomains.value = false;
  }
}

async function loadNavs(): Promise<void> {
  if (!extensionReady.value) return;
  loadingNavs.value = true;
  try {
    navTree.value = await listPortalNavs(activeNavPosition.value);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载站点导航树失败'));
    }
  } finally {
    loadingNavs.value = false;
  }
}

async function loadRecipients(): Promise<void> {
  if (!canUpdateSite.value) return;
  try {
    recipients.value = await listPortalRecipients(undefined, 100);
  } catch {
    recipients.value = [];
  }
}

async function handleSaveSite(): Promise<void> {
  if (!canUpdateSite.value || savingSite.value) return;
  siteError.value = '';
  syncTranslationBuckets();

  const defaultTr = translations.value.find(tr => tr.localeCode === siteForm.defaultLocale);
  if (!defaultTr?.siteName.trim()) {
    siteError.value = `请填写默认语种（${siteForm.defaultLocale}）的站点名称`;
    activeTab.value = 'brand';
    activeLocaleTab.value = siteForm.defaultLocale;
    return;
  }

  for (const link of [
    { label: 'ICP 备案链接', url: siteForm.icpUrl },
    { label: '公安备案链接', url: siteForm.policeUrl },
  ]) {
    if (link.url.trim()) {
      const err = validateSafePortalUrl(link.url, false);
      if (err) {
        siteError.value = `${link.label}：${err}`;
        return;
      }
    }
  }

  const validSocialLinks: PortalSocialLinkItem[] = [];
  for (const item of siteForm.socialLinks) {
    if (!item.label.trim() && !item.url.trim()) continue;
    const err = validateSafePortalUrl(item.url, false);
    if (!item.label.trim() || err) {
      siteError.value = `社媒链接配置不完整或协议非法：${err || '请填写展示名称'}`;
      return;
    }
    validSocialLinks.push({
      label: item.label.trim(),
      icon: item.icon?.trim() || null,
      url: item.url.trim(),
    });
  }

  const payload: PortalSiteUpdateRequest = {
    siteCode: siteForm.siteCode.trim() || undefined,
    status: siteForm.online ? 1 : 0,
    defaultLocale: siteForm.defaultLocale,
    enabledLocales: siteForm.enabledLocales,
    themePrimaryColor: siteForm.themePrimaryColor.trim() || null,
    defaultColorMode: siteForm.defaultColorMode,
    logoKey: siteForm.logoKey.trim() || null,
    darkLogoKey: siteForm.darkLogoKey.trim() || null,
    faviconKey: siteForm.faviconKey.trim() || null,
    icpNumber: siteForm.icpNumber.trim() || null,
    icpUrl: siteForm.icpUrl.trim() || null,
    policeNumber: siteForm.policeNumber.trim() || null,
    policeUrl: siteForm.policeUrl.trim() || null,
    contactEmail: siteForm.contactEmail.trim() || null,
    contactPhone: siteForm.contactPhone.trim() || null,
    socialLinks: validSocialLinks,
    leadNotifyUserIds: siteForm.leadNotifyUserIds,
    leadMessageTemplateCode: siteForm.leadMessageTemplateCode.trim() || null,
    leadMessageReceivers: siteForm.leadMessageReceiversText
      .split(/[,，\n]/)
      .map(s => s.trim())
      .filter(Boolean),
    translations: translations.value.map(tr => ({
      localeCode: tr.localeCode,
      siteName: tr.siteName.trim() || defaultTr.siteName.trim(),
      siteTagline: tr.siteTagline?.trim() || null,
      slogan: tr.slogan?.trim() || null,
      seoTitleSuffix: tr.seoTitleSuffix?.trim() || null,
      seoDescription: tr.seoDescription?.trim() || null,
      seoKeywords: tr.seoKeywords?.trim() || null,
      contactAddress: tr.contactAddress?.trim() || null,
      copyrightText: tr.copyrightText?.trim() || null,
      footerSummary: tr.footerSummary?.trim() || null,
    })),
  };

  savingSite.value = true;
  try {
    const updated = await updatePortalSite(payload);
    siteVersion.value = updated.siteVersion;
    ElMessage.success('门户站点配置已保存并刷新站点版本号');
  } catch (error) {
    siteError.value = resolveContextualErrorMessage(error, '保存站点配置失败');
  } finally {
    savingSite.value = false;
  }
}

// ==================== 域名动作 ====================

function openBindDomainDialog(): void {
  domainFormError.value = '';
  domainForm.domain = '';
  domainForm.primary = domains.value.length === 0;
  domainForm.remark = '';
  domainFormRef.value?.clearValidate();
  domainDialogVisible.value = true;
}

async function handleBindDomain(): Promise<boolean> {
  domainFormError.value = '';
  try {
    await bindPortalDomain({
      domain: domainForm.domain.trim().toLowerCase(),
      primary: domainForm.primary,
      remark: domainForm.remark.trim() || null,
    });
    ElMessage.success('已绑定新域名');
    await Promise.all([loadDomains(), loadSite()]);
    return true;
  } catch (error) {
    domainFormError.value = resolveContextualErrorMessage(error, '绑定域名失败');
    return false;
  }
}

async function handleSetPrimaryDomain(row: PortalDomainVO): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确认将【${row.domain}】设为本站权威主域名吗？对外 Canonical 与 Sitemap 链接将同步切换至该域名。`,
      '切换权威主域名',
      { type: 'info', confirmButtonText: '确认切换', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }

  try {
    await setPortalPrimaryDomain(row.id);
    ElMessage.success(`已将 ${row.domain} 设为主域名`);
    await Promise.all([loadDomains(), loadSite()]);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换主域名失败'));
    }
  }
}

async function handleToggleDomainStatus(row: PortalDomainVO): Promise<void> {
  const nextStatus: 0 | 1 = row.status === 1 ? 0 : 1;
  try {
    await updatePortalDomainStatus(row.id, nextStatus);
    row.status = nextStatus;
    ElMessage.success(nextStatus === 1 ? '已启用域名' : '已停用域名');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换域名状态失败'));
    }
  }
}

async function handleDeleteDomain(row: PortalDomainVO): Promise<void> {
  if (isPrimaryDeleteBlocked(row)) {
    ElMessage.warning(PRIMARY_DOMAIN_DELETE_FORBIDDEN_TIP);
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认解绑域名【${row.domain}】吗？解绑后该域名将立即失效并允许重新绑定。`,
      '解绑域名确认',
      { type: 'warning', confirmButtonText: '确认解绑', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }

  try {
    await deletePortalDomain(row.id);
    ElMessage.success(`已解绑域名 ${row.domain}`);
    await Promise.all([loadDomains(), loadSite()]);
  } catch (error) {
    if (isPrimaryDomainDeleteForbiddenError(error)) {
      await ElMessageBox.alert(PRIMARY_DOMAIN_DELETE_FORBIDDEN_TIP, '禁止直接删除主域名', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '解绑域名失败'));
    }
  }
}

// ==================== 导航动作 ====================

function resetNavForm(): void {
  editingNavId.value = '';
  navFormError.value = '';
  navForm.position = activeNavPosition.value;
  navForm.parentId = '0';
  navForm.titleI18n = Object.fromEntries(siteForm.enabledLocales.map(code => [code, '']));
  navForm.linkType = 'INTERNAL';
  navForm.linkUrl = '';
  navForm.openNewTab = false;
  navForm.sort = 10;
  navForm.visible = true;
}

function openCreateNav(parentId = '0'): void {
  resetNavForm();
  navForm.parentId = parentId;
  navDialogVisible.value = true;
}

function openEditNav(row: PortalNavVO): void {
  resetNavForm();
  editingNavId.value = row.id;
  navForm.position = (row.position as PortalNavPosition) || activeNavPosition.value;
  navForm.parentId = row.parentId || '0';
  for (const locale of siteForm.enabledLocales) {
    navForm.titleI18n[locale] = row.titleI18n[locale] ?? '';
  }
  navForm.linkType = (row.linkType as PortalNavLinkType) || 'INTERNAL';
  navForm.linkUrl = row.linkUrl ?? '';
  navForm.openNewTab = row.openNewTab;
  navForm.sort = row.sort;
  navForm.visible = row.visible;
  navDialogVisible.value = true;
}

async function handleSaveNav(): Promise<boolean> {
  navFormError.value = '';
  const defaultTitle = (navForm.titleI18n[siteForm.defaultLocale] ?? '').trim();
  if (!defaultTitle) {
    navFormError.value = `请填写默认语种（${siteForm.defaultLocale}）的导航标题`;
    return false;
  }
  if (navForm.linkType !== 'GROUP') {
    if (!navForm.linkUrl.trim()) {
      navFormError.value = '非分组类型导航必须填写跳转地址';
      return false;
    }
    const urlErr = validateSafePortalUrl(navForm.linkUrl, navForm.linkType === 'INTERNAL');
    if (urlErr) {
      navFormError.value = urlErr;
      return false;
    }
  }

  const titleI18n: Record<string, string> = {};
  for (const locale of siteForm.enabledLocales) {
    const val = (navForm.titleI18n[locale] ?? '').trim();
    if (val) titleI18n[locale] = val;
  }

  const payload: PortalNavSaveRequest = {
    position: navForm.position,
    parentId: navForm.parentId || '0',
    titleI18n,
    linkType: navForm.linkType,
    linkUrl: navForm.linkType === 'GROUP' ? null : navForm.linkUrl.trim(),
    openNewTab: navForm.openNewTab,
    sort: navForm.sort,
    visible: navForm.visible,
  };

  try {
    if (editingNavId.value) {
      await updatePortalNav(editingNavId.value, payload);
      ElMessage.success('导航节点已更新');
    } else {
      await createPortalNav(payload);
      ElMessage.success('导航节点已新增');
    }
    await loadNavs();
    return true;
  } catch (error) {
    navFormError.value = resolveContextualErrorMessage(error, '保存导航节点失败');
    return false;
  }
}

async function handleDeleteNav(row: PortalNavVO): Promise<void> {
  const title = resolveLocalizedText(row.titleI18n, siteForm.defaultLocale, row.title || row.id);
  try {
    await ElMessageBox.confirm(`确认删除导航节点【${title}】吗？`, '删除导航确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deletePortalNav(row.id);
    ElMessage.success(`已删除导航【${title}】`);
    await loadNavs();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除导航失败'));
    }
  }
}

async function bootstrapAll(): Promise<void> {
  await Promise.all([loadSite(), loadDomains(), loadNavs(), loadRecipients()]);
}

onMounted(() => {
  void bootstrapAll();
});

let activatedOnce = false;
onActivated(() => {
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void bootstrapAll();
  }
});
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-portal-site-page"
    class="flex flex-col gap-4"
  >
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface px-5 py-4"
    >
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-2">
          <h2 class="m-0 text-base font-semibold text-ink">企业官网站点配置</h2>
          <el-tag :type="siteForm.online ? 'success' : 'warning'" size="small">
            {{ siteForm.online ? '正常在线' : '维护下线' }}
          </el-tag>
          <span class="tabular-nums text-xs text-ink-muted">
            站点码：{{ siteForm.siteCode || '-' }} · 版本 v{{ siteVersion }}
          </span>
        </div>
        <span class="text-xs text-ink-muted">
          权威主域名：{{ primaryDomainSnapshot || '暂未绑定（请在「独立域名绑定」页签添加）' }}
        </span>
      </div>

      <div class="flex items-center gap-2">
        <el-button native-type="button" :icon="Refresh" @click="bootstrapAll">刷新</el-button>
        <el-button
          v-if="canUpdateSite && (activeTab === 'brand' || activeTab === 'contact')"
          data-testid="portal-site-save-btn"
          native-type="button"
          type="primary"
          :loading="savingSite"
          @click="handleSaveSite"
        >
          保存站点配置
        </el-button>
      </div>
    </div>

    <div
      v-loading="loadingSite"
      class="rounded-[var(--solid-radius-md)] border border-border bg-surface p-5"
    >
      <FormErrorBanner :message="siteError" test-id="portal-site-error" class="mb-3" />

      <el-tabs v-model="activeTab">
        <!-- Tab 1: 基础品牌与多语 -->
        <el-tab-pane label="基础品牌与多语" name="brand">
          <el-form label-position="top" :disabled="!canUpdateSite">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
              <el-form-item label="站点运行状态">
                <el-switch
                  v-model="siteForm.online"
                  data-testid="portal-site-status-switch"
                  active-text="正常在线"
                  inactive-text="维护下线"
                />
              </el-form-item>

              <el-form-item label="站点兜底编码（siteCode）">
                <el-input v-model="siteForm.siteCode" maxlength="32" placeholder="如 acme" />
              </el-form-item>

              <el-form-item label="默认色模策略">
                <el-radio-group v-model="siteForm.defaultColorMode">
                  <el-radio-button value="system">跟随系统</el-radio-button>
                  <el-radio-button value="light">浅色</el-radio-button>
                  <el-radio-button value="dark">深色</el-radio-button>
                </el-radio-group>
              </el-form-item>

              <el-form-item label="启用语种集合">
                <el-select
                  v-model="siteForm.enabledLocales"
                  multiple
                  class="w-full"
                  @change="syncTranslationBuckets"
                >
                  <el-option
                    v-for="loc in PORTAL_LOCALE_OPTIONS"
                    :key="loc.code"
                    :label="loc.label"
                    :value="loc.code"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="默认主语种">
                <el-select v-model="siteForm.defaultLocale" class="w-full">
                  <el-option
                    v-for="code in siteForm.enabledLocales"
                    :key="code"
                    :label="code"
                    :value="code"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="品牌主题主色（可选）">
                <div class="flex items-center gap-2">
                  <el-color-picker v-model="siteForm.themePrimaryColor" />
                  <el-input
                    v-model="siteForm.themePrimaryColor"
                    maxlength="16"
                    placeholder="如 #1D4ED8"
                    class="w-40"
                  />
                </div>
              </el-form-item>
            </div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
              <el-form-item label="浅色 Logo">
                <PortalMediaUploader
                  v-model="siteForm.logoKey"
                  v-model:preview-url="siteForm.logoUrl"
                  folder="site"
                  compact
                  alt="浅色 Logo"
                  test-id="portal-site-logo-uploader"
                />
              </el-form-item>
              <el-form-item label="暗黑模式 Logo">
                <PortalMediaUploader
                  v-model="siteForm.darkLogoKey"
                  v-model:preview-url="siteForm.darkLogoUrl"
                  folder="site"
                  compact
                  alt="暗色 Logo"
                  test-id="portal-site-dark-logo-uploader"
                />
              </el-form-item>
              <el-form-item label="浏览器图标 Favicon">
                <PortalMediaUploader
                  v-model="siteForm.faviconKey"
                  v-model:preview-url="siteForm.faviconUrl"
                  folder="site"
                  compact
                  alt="站点图标"
                  test-id="portal-site-favicon-uploader"
                />
              </el-form-item>
            </div>

            <el-divider content-position="left">多语种品牌名称、Slogan 与 SEO 兜底</el-divider>

            <el-tabs v-model="activeLocaleTab">
              <el-tab-pane
                v-for="tr in translations"
                :key="tr.localeCode"
                :label="tr.localeCode"
                :name="tr.localeCode"
              />
            </el-tabs>

            <div v-if="activeTranslation" class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item :label="`站点品牌名 (${activeTranslation.localeCode}) *`">
                <el-input
                  v-model="activeTranslation.siteName"
                  data-testid="portal-site-name-input"
                  maxlength="128"
                  placeholder="请输入对外展示的品牌名称"
                />
              </el-form-item>
              <el-form-item :label="`站点副标 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.siteTagline" maxlength="255" />
              </el-form-item>
              <el-form-item :label="`品牌 Slogan (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.slogan" maxlength="255" />
              </el-form-item>
              <el-form-item :label="`SEO 标题后缀 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.seoTitleSuffix" maxlength="128" />
              </el-form-item>
              <el-form-item :label="`SEO 关键词 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.seoKeywords" maxlength="255" />
              </el-form-item>
              <el-form-item :label="`版权声明 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.copyrightText" maxlength="255" />
              </el-form-item>
              <el-form-item :label="`办公地址 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.contactAddress" maxlength="255" />
              </el-form-item>
              <el-form-item :label="`页脚简介 (${activeTranslation.localeCode})`">
                <el-input v-model="activeTranslation.footerSummary" maxlength="512" />
              </el-form-item>
              <el-form-item
                :label="`SEO 描述 (${activeTranslation.localeCode})`"
                class="md:col-span-2"
              >
                <el-input
                  v-model="activeTranslation.seoDescription"
                  type="textarea"
                  :rows="2"
                  maxlength="512"
                />
              </el-form-item>
            </div>
          </el-form>
        </el-tab-pane>

        <!-- Tab 2: 备案与留资触达 -->
        <el-tab-pane label="备案与留资触达" name="contact">
          <el-form label-position="top" :disabled="!canUpdateSite">
            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item label="ICP 备案号">
                <el-input v-model="siteForm.icpNumber" maxlength="128" placeholder="如 京ICP备XXXXXXXX号" />
              </el-form-item>
              <el-form-item label="ICP 备案链接">
                <el-input v-model="siteForm.icpUrl" maxlength="255" placeholder="https://beian.miit.gov.cn/" />
              </el-form-item>
              <el-form-item label="公安联网备案号">
                <el-input v-model="siteForm.policeNumber" maxlength="128" />
              </el-form-item>
              <el-form-item label="公安备案链接">
                <el-input v-model="siteForm.policeUrl" maxlength="255" placeholder="https://beian.mps.gov.cn/" />
              </el-form-item>
              <el-form-item label="公开联系邮箱">
                <el-input v-model="siteForm.contactEmail" maxlength="128" placeholder="contact@example.com" />
              </el-form-item>
              <el-form-item label="公开联系电话">
                <el-input v-model="siteForm.contactPhone" maxlength="64" placeholder="400-XXX-XXXX" />
              </el-form-item>
            </div>

            <el-divider content-position="left">商机留资即时触达配置</el-divider>

            <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              <el-form-item label="站内信通知接收人（本租户在职员工）">
                <el-select
                  v-model="siteForm.leadNotifyUserIds"
                  data-testid="portal-site-notify-users"
                  multiple
                  filterable
                  clearable
                  placeholder="留资提交后自动通过站内信提醒所选员工"
                  class="w-full"
                >
                  <el-option
                    v-for="user in recipients"
                    :key="user.userId"
                    :label="user.nickname ? `${user.nickname} (${user.username})` : user.username"
                    :value="user.userId"
                  />
                </el-select>
              </el-form-item>

              <el-form-item label="外部消息模板编码（可选，需启用消息扩展）">
                <el-input
                  v-model="siteForm.leadMessageTemplateCode"
                  maxlength="64"
                  placeholder="如 PORTAL_NEW_LEAD"
                />
              </el-form-item>

              <el-form-item label="外部消息接收目标（可选，逗号分隔）" class="md:col-span-2">
                <el-input
                  v-model="siteForm.leadMessageReceiversText"
                  placeholder="如 sales@example.com, ops@example.com"
                />
              </el-form-item>
            </div>

            <el-divider content-position="left">社媒外链列表</el-divider>
            <div class="flex flex-col gap-2">
              <div
                v-for="(item, idx) in siteForm.socialLinks"
                :key="idx"
                class="grid grid-cols-1 gap-2 md:grid-cols-7"
              >
                <el-input v-model="item.label" placeholder="名称（如 GitHub）" class="md:col-span-2" />
                <el-input v-model="item.icon" placeholder="图标键（可选）" class="md:col-span-1" />
                <el-input v-model="item.url" placeholder="https://..." class="md:col-span-3" />
                <div class="flex items-center">
                  <el-button
                    native-type="button"
                    type="danger"
                    link
                    :icon="Delete"
                    @click="siteForm.socialLinks.splice(idx, 1)"
                  >
                    删除
                  </el-button>
                </div>
              </div>
              <div>
                <el-button
                  native-type="button"
                  size="small"
                  plain
                  :icon="Plus"
                  @click="siteForm.socialLinks.push({ label: '', icon: '', url: '' })"
                >
                  添加社媒外链
                </el-button>
              </div>
            </div>
          </el-form>
        </el-tab-pane>

        <!-- Tab 3: 独立域名绑定 -->
        <el-tab-pane label="独立域名绑定" name="domains">
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <el-alert
                type="info"
                :closable="false"
                show-icon
                title="每个独立域名全局唯一；若站点存在多个域名，需先将其他域名设为主域名后方可解绑原主域名。"
                class="flex-1"
              />
              <el-button
                v-if="canManageDomain"
                data-testid="portal-domain-bind-btn"
                native-type="button"
                type="primary"
                :icon="Plus"
                @click="openBindDomainDialog"
              >
                绑定独立域名
              </el-button>
            </div>

            <el-table
              v-loading="loadingDomains"
              :data="domains"
              row-key="id"
              border
              data-testid="portal-domains-table"
            >
              <el-table-column prop="domain" label="绑定域名" min-width="220" />
              <el-table-column label="主域名标识" width="120" align="center">
                <template #default="{ row }">
                  <el-tag v-if="(row as PortalDomainVO).primary" type="primary" size="small">
                    权威主域名
                  </el-tag>
                  <span v-else class="text-xs text-ink-muted">辅域名</span>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="100" align="center">
                <template #default="{ row }">
                  <el-tag :type="(row as PortalDomainVO).status === 1 ? 'success' : 'info'" size="small">
                    {{ (row as PortalDomainVO).status === 1 ? '已启用' : '已停用' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="remark" label="备注" min-width="160">
                <template #default="{ row }">{{ (row as PortalDomainVO).remark || '-' }}</template>
              </el-table-column>
              <el-table-column
                v-if="canManageDomain"
                label="操作"
                width="240"
                fixed="right"
                align="center"
              >
                <template #default="{ row }">
                  <el-button
                    v-if="!(row as PortalDomainVO).primary"
                    :data-testid="`portal-domain-primary-${(row as PortalDomainVO).id}`"
                    native-type="button"
                    type="primary"
                    link
                    size="small"
                    :icon="Star"
                    @click="handleSetPrimaryDomain(row as PortalDomainVO)"
                  >
                    设为主域名
                  </el-button>
                  <el-button
                    native-type="button"
                    type="primary"
                    link
                    size="small"
                    @click="handleToggleDomainStatus(row as PortalDomainVO)"
                  >
                    {{ (row as PortalDomainVO).status === 1 ? '停用' : '启用' }}
                  </el-button>
                  <el-tooltip
                    v-if="isPrimaryDeleteBlocked(row as PortalDomainVO)"
                    :content="PRIMARY_DOMAIN_DELETE_FORBIDDEN_TIP"
                    placement="top"
                  >
                    <span>
                      <el-button
                        :data-testid="`portal-domain-delete-${(row as PortalDomainVO).id}`"
                        native-type="button"
                        type="danger"
                        link
                        size="small"
                        disabled
                      >
                        解绑
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-button
                    v-else
                    :data-testid="`portal-domain-delete-${(row as PortalDomainVO).id}`"
                    native-type="button"
                    type="danger"
                    link
                    size="small"
                    @click="handleDeleteDomain(row as PortalDomainVO)"
                  >
                    解绑
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <!-- Tab 4: 页头/页脚导航树 -->
        <el-tab-pane label="页头/页脚导航树" name="navs">
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <el-radio-group v-model="activeNavPosition" @change="loadNavs">
                <el-radio-button
                  v-for="pos in PORTAL_NAV_POSITION_OPTIONS"
                  :key="pos.value"
                  :value="pos.value"
                >
                  {{ pos.label }}
                </el-radio-button>
              </el-radio-group>

              <el-button
                v-if="canManageNav"
                data-testid="portal-nav-create-btn"
                native-type="button"
                type="primary"
                :icon="Plus"
                @click="openCreateNav('0')"
              >
                新增一级导航
              </el-button>
            </div>

            <el-table
              v-loading="loadingNavs"
              :data="navTree"
              row-key="id"
              default-expand-all
              border
              data-testid="portal-navs-table"
            >
              <el-table-column label="导航标题" min-width="180">
                <template #default="{ row }">
                  {{ resolveLocalizedText((row as PortalNavVO).titleI18n, siteForm.defaultLocale, (row as PortalNavVO).title || '-') }}
                </template>
              </el-table-column>
              <el-table-column prop="linkType" label="链接类型" width="110" align="center" />
              <el-table-column prop="linkUrl" label="目标地址" min-width="180">
                <template #default="{ row }">{{ (row as PortalNavVO).linkUrl || '-' }}</template>
              </el-table-column>
              <el-table-column prop="sort" label="排序" width="80" align="center" />
              <el-table-column label="可见" width="80" align="center">
                <template #default="{ row }">
                  <el-tag :type="(row as PortalNavVO).visible ? 'success' : 'info'" size="small">
                    {{ (row as PortalNavVO).visible ? '显示' : '隐藏' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column
                v-if="canManageNav"
                label="操作"
                width="200"
                fixed="right"
                align="center"
              >
                <template #default="{ row }">
                  <el-button
                    v-if="(row as PortalNavVO).parentId === '0'"
                    native-type="button"
                    type="primary"
                    link
                    size="small"
                    :icon="Plus"
                    @click="openCreateNav((row as PortalNavVO).id)"
                  >
                    子项
                  </el-button>
                  <el-button
                    native-type="button"
                    type="primary"
                    link
                    size="small"
                    :icon="Edit"
                    @click="openEditNav(row as PortalNavVO)"
                  >
                    编辑
                  </el-button>
                  <el-button
                    native-type="button"
                    type="danger"
                    link
                    size="small"
                    :icon="Delete"
                    @click="handleDeleteNav(row as PortalNavVO)"
                  >
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 绑定域名弹窗 -->
    <AtengDialog
      v-model="domainDialogVisible"
      title="绑定站点独立域名"
      width="480px"
      :form-ref="domainFormRef"
      :before-confirm="handleBindDomain"
    >
      <FormErrorBanner :message="domainFormError" test-id="portal-domain-form-error" />
      <el-form ref="domainFormRef" :model="domainForm" :rules="domainRules" label-position="top">
        <el-form-item label="独立域名（FQDN）" prop="domain">
          <el-input
            v-model="domainForm.domain"
            data-testid="portal-domain-input"
            placeholder="如 www.acme.com"
            maxlength="255"
          />
        </el-form-item>
        <el-form-item label="设为权威主域名">
          <el-switch v-model="domainForm.primary" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="domainForm.remark" maxlength="255" placeholder="可选用途说明" />
        </el-form-item>
      </el-form>
    </AtengDialog>

    <!-- 导航编辑弹窗 -->
    <AtengDialog
      v-model="navDialogVisible"
      :title="editingNavId ? '编辑导航节点' : '新增导航节点'"
      width="540px"
      :before-confirm="handleSaveNav"
    >
      <FormErrorBanner :message="navFormError" test-id="portal-nav-form-error" />
      <el-form label-position="top">
        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <el-form-item label="所属一级导航（限 2 级）">
            <el-select v-model="navForm.parentId" class="w-full">
              <el-option label="无（作为一级导航）" value="0" />
              <el-option
                v-for="item in topLevelNavOptions"
                :key="item.id"
                :label="item.label"
                :value="item.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="链接类型">
            <el-select v-model="navForm.linkType" class="w-full">
              <el-option
                v-for="item in PORTAL_NAV_LINK_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </div>

        <el-form-item
          v-for="locale in siteForm.enabledLocales"
          :key="`nav-${locale}`"
          :label="`导航标题 (${locale})${locale === siteForm.defaultLocale ? ' *' : ''}`"
        >
          <el-input v-model="navForm.titleI18n[locale]" maxlength="80" placeholder="请输入导航展示文案" />
        </el-form-item>

        <el-form-item v-if="navForm.linkType !== 'GROUP'" label="目标链接地址 *">
          <el-input
            v-model="navForm.linkUrl"
            maxlength="512"
            :placeholder="navForm.linkType === 'INTERNAL' ? '如 /products、/docs' : 'https://...'"
          />
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 md:grid-cols-3">
          <el-form-item label="排序权重">
            <el-input-number v-model="navForm.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
          <el-form-item label="新窗口打开">
            <el-switch v-model="navForm.openNewTab" />
          </el-form-item>
          <el-form-item label="前台可见">
            <el-switch v-model="navForm.visible" />
          </el-form-item>
        </div>
      </el-form>
    </AtengDialog>
  </section>
</template>

<style scoped></style>
