<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElButton, ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { getPayMerchantOptions, type PayMerchantOptionVO } from '../api/pay';
import PayMerchantTab from '../components/PayMerchantTab.vue';
import PayNotifyLogTab from '../components/PayNotifyLogTab.vue';
import PayOrderDetailDrawer from '../components/PayOrderDetailDrawer.vue';
import PayOrderTab from '../components/PayOrderTab.vue';
import PayReconcileTab from '../components/PayReconcileTab.vue';
import PayRefundTab from '../components/PayRefundTab.vue';
import PaySandboxDialog from '../components/PaySandboxDialog.vue';
import { PAY_PERMS } from '../payHelper';

/**
 * 统一商业支付中心单页五 Tab 控制台（ext/pay/index · 菜单 65000）：
 * 统一承载商户通道配置、支付订单、退款单、异步通知日志与日终对账差异五大治理域，
 * 支持按 11 项权限自适应默认页签、按需懒挂载、共享订单详情抽屉与沙箱收银测试弹窗联动。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtPay' });

type PayTabKey = 'merchants' | 'orders' | 'refunds' | 'notify-logs' | 'reconcile';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canQueryMerchant = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.MERCHANT_QUERY));
const canQueryOrder = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.ORDER_QUERY));
const canQueryRefund = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.REFUND_QUERY));
const canQueryNotify = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.NOTIFY_QUERY));
const canQueryReconcile = computed<boolean>(() =>
  authStore.hasPermission(PAY_PERMS.RECONCILE_QUERY),
);
const canTestSandbox = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.SANDBOX_TEST));

const availableTabs = computed<PayTabKey[]>(() => {
  const tabs: PayTabKey[] = [];
  if (canQueryMerchant.value) {
    tabs.push('merchants');
  }
  if (canQueryOrder.value) {
    tabs.push('orders');
  }
  if (canQueryRefund.value) {
    tabs.push('refunds');
  }
  if (canQueryNotify.value) {
    tabs.push('notify-logs');
  }
  if (canQueryReconcile.value) {
    tabs.push('reconcile');
  }
  return tabs;
});

const activeTab = ref<PayTabKey>('merchants');
const visitedTabs = reactive<Set<PayTabKey>>(new Set());
const merchantOptions = ref<PayMerchantOptionVO[]>([]);

const sandboxVisible = ref<boolean>(false);
const orderDetailVisible = ref<boolean>(false);
const activeOrderId = ref<string | undefined>(undefined);

const orderTabRef = ref<InstanceType<typeof PayOrderTab>>();
const refundTabRef = ref<InstanceType<typeof PayRefundTab>>();
const notifyTabRef = ref<InstanceType<typeof PayNotifyLogTab>>();

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'merchants';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as PayTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function refreshMerchantOptions(): Promise<void> {
  if (!canQueryMerchant.value) {
    merchantOptions.value = [];
    return;
  }
  try {
    merchantOptions.value = await getPayMerchantOptions();
  } catch {
    merchantOptions.value = [];
  }
}

function openOrderDetail(orderId: string): void {
  if (!orderId) {
    return;
  }
  activeOrderId.value = orderId;
  orderDetailVisible.value = true;
}

async function handleOrderRelatedChanged(): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (visitedTabs.has('orders') && orderTabRef.value) {
    tasks.push(orderTabRef.value.refresh());
  }
  if (visitedTabs.has('refunds') && refundTabRef.value) {
    tasks.push(refundTabRef.value.refresh());
  }
  if (visitedTabs.has('notify-logs') && notifyTabRef.value) {
    tasks.push(notifyTabRef.value.refresh());
  }
  await Promise.allSettled(tasks);
}

watch(
  availableTabs,
  () => {
    syncActiveTabWithPermissions();
  },
  { immediate: true },
);

onMounted(() => {
  syncActiveTabWithPermissions();
  if (canQueryMerchant.value) {
    void refreshMerchantOptions();
  }
});
</script>

<template>
  <section data-testid="ext-pay-page" :class="pageContainerClass">
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-3"
    >
      <div class="flex flex-col gap-0.5">
        <h1 class="m-0 text-base font-semibold text-ink">支付中心</h1>
        <p class="m-0 text-xs text-ink-secondary">
          多租户直连微信支付、支付宝与 MOCK 模拟通道，统一收单、退款、验签通知与三源日终对账。
        </p>
      </div>

      <el-button
        v-permission="PAY_PERMS.SANDBOX_TEST"
        data-testid="ext-pay-open-sandbox-btn"
        native-type="button"
        type="primary"
        @click="sandboxVisible = true"
      >
        沙箱收银测试
      </el-button>
    </header>

    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无支付中心查询权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="ext-pay-tabs"
      class="ext-pay-tabs"
      :class="{ 'ext-pay-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canQueryMerchant" name="merchants">
        <template #label>
          <span data-testid="ext-pay-tab-merchants">商户通道配置</span>
        </template>
        <PayMerchantTab
          v-if="visitedTabs.has('merchants')"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @merchants-changed="refreshMerchantOptions"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQueryOrder" name="orders">
        <template #label>
          <span data-testid="ext-pay-tab-orders">支付订单台账</span>
        </template>
        <PayOrderTab
          v-if="visitedTabs.has('orders')"
          ref="orderTabRef"
          :merchant-options="merchantOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @view-order="openOrderDetail"
          @refunded="handleOrderRelatedChanged"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQueryRefund" name="refunds">
        <template #label>
          <span data-testid="ext-pay-tab-refunds">退款单台账</span>
        </template>
        <PayRefundTab
          v-if="visitedTabs.has('refunds')"
          ref="refundTabRef"
          :merchant-options="merchantOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @view-order="openOrderDetail"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQueryNotify" name="notify-logs">
        <template #label>
          <span data-testid="ext-pay-tab-notify-logs">异步通知日志</span>
        </template>
        <PayNotifyLogTab
          v-if="visitedTabs.has('notify-logs')"
          ref="notifyTabRef"
          :merchant-options="merchantOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canQueryReconcile" name="reconcile">
        <template #label>
          <span data-testid="ext-pay-tab-reconcile">日终对账与差异</span>
        </template>
        <PayReconcileTab
          v-if="visitedTabs.has('reconcile')"
          :merchant-options="merchantOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>
    </el-tabs>

    <PayOrderDetailDrawer
      v-model="orderDetailVisible"
      :order-id="activeOrderId"
      @changed="handleOrderRelatedChanged"
    />

    <PaySandboxDialog
      v-if="canTestSandbox"
      v-model="sandboxVisible"
      :merchant-options="merchantOptions"
      @activity="handleOrderRelatedChanged"
    />
  </section>
</template>

<style scoped>
.ext-pay-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-pay-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-pay-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-pay-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-pay-tabs--stacked,
.ext-pay-tabs--stacked :deep(.el-tabs__content),
.ext-pay-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
