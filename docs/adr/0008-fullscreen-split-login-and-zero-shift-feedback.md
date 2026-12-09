# ADR-0008: 登录页全屏双栏分屏、顶部锚定与零跳动分层反馈架构

- **状态**：`Accepted`（与 [ADR-0006](./0006-stable-form-validation-slot-and-single-line-copy.md) 互补：ADR-0006 负责非行内表单字段单行绝对定位校验槽位，本决策负责 `/login` 页面级构图、页签对齐与非文档流反馈架构）
- **日期**：2026-12-09
- **作者**：Ateng
- **关联范围**：[`src/views/login/index.vue`](../../src/views/login/index.vue)、[`useLoginAuth.ts`](../../src/views/login/useLoginAuth.ts)、[`LoginBrandPanel.vue`](../../src/views/login/components/LoginBrandPanel.vue)、[`src/extensions/types.ts`](../../src/extensions/types.ts)、[`OtpLoginTab.vue`](../../src/modules/ext-auth-otp/components/OtpLoginTab.vue)、[`SocialLoginExtra.vue`](../../src/modules/ext-auth-social/components/SocialLoginExtra.vue)

---

## 1. 背景

虽然 [ADR-0006](./0006-stable-form-validation-slot-and-single-line-copy.md) 消除了单行表单字段报错引起的容器伸缩，但原生管理端 `/login` 页面在实际切换登录方式及触发反馈提示时，仍存在 5 类页面级高度跳动与位移根因：

1. **居中浮动卡片无定高 + `my-auto` 垂直居中**：原方案 C 采用 `1040px` 居中双栏卡片且右侧表单块动态居中，任何 `1px` 高度差异都会同时推拉卡片外框、页脚及主标题/Tab 的纵坐标；
2. **密码页签与 OTP 页签辅助行不对称**：密码登录比短信/邮箱登录多出一行“记住账号”勾选框（含下边距约 `44px`），导致切换平级页签时提交按钮与社交登录区明显跳动；
3. **系统级横幅流式插入**：前置配置失败重试条、普通登录错误 / `101004` 防爆破倒计时提示条以及社交首登待绑定 `loginOverlay` 横幅均以 `v-if` 直接插入表单上方文档流，出现与消失瞬间将表单下推 `48~90px`；
4. **字段内与表单内流式状态块**：密码框 `Caps Lock` 警告、OTP 图形验证码已验证提示与发码成功提示框直接占高，每次输入触发都伴随局部跳动；
5. **首屏配置异步加载闪烁与多社交渠道折行**：`login-config` 响应抵达前缺乏稳定视觉骨架占位，且当后台启用超过 3 个社交渠道时按钮自由折行撑高底部区域。

---

## 2. 备选方案对比

### 2.1 整体构图与表单锚点

| 维度 | 方案 A：全屏 `100vh` 双栏分屏 + 顶部锚定（采纳） | 方案 B：保留居中双栏卡片并硬锁固定像素高度（否决） |
| :--- | :--- | :--- |
| **外框稳定性** | 桌面端左右铺满视口、窄屏去卡片整屏平铺，彻底消除外部卡片边框与底部页脚的伸缩参照 | 卡片内须按“多租户+验证码+所有扩展+横幅”最大包络锁死高度，单租户零扩展时留出大块空洞 |
| **交互重心稳定度** | 表单从右栏固定上偏移起排，切换 Tab 与显隐提示时主标题、Tab 栏与首行输入框坐标完全静止 | 垂直居中（`my-auto`）使标题和鼠标正在点击的控件随内容高矮上下漂移 |
| **矮屏适应性** | 仅右侧认证工作区独立纵向滚动，左侧深岩品牌画布始终静止铺满 | 固定高度卡片在 `700px` 矮屏下容易顶出视口或嵌套双滚动条 |

### 2.2 错误、成功提示与扩展覆盖层承载

| 维度 | 方案 A：顶部呼吸带单槽浮条 + `<header>` 原地接管（采纳） | 方案 B：标题与 Tab 间永久预留固定空槽（否决） | 方案 C：全量交由全局 `ElMessage` Toast（否决） |
| :--- | :--- | :--- | :--- |
| **文档流推挤** | **0px 推挤**：4 类互斥反馈绝对定位悬浮于顶栏下方的呼吸带内；`loginOverlay` 原地替换锁定 `56px` 的 `<header>` 标题区 | 常态白白浪费约 `56px` 固定空白，或超长提示/重试按钮依然溢出 | 无推挤，但居中 Toast 横跨在左右深浅色分屏交界缝上且会遮挡顶部 |
| **多态共存能力** | `loginOverlay`（待绑定）与顶部报错浮条（如密码错）分处不同空间层级，天然并存互不冲突 | 绑定条与报错条同时出现仍会二次推挤 | `101004` 秒级倒计时与 `[重新获取]` 持久重试交互不适合临时 Toast |

### 2.3 页签切换对齐策略

| 维度 | 方案 A：Label 同行微标 + 等高辅助行（采纳） | 方案 B：允许主按钮随不同页签自然落位（否决） |
| :--- | :--- | :--- |
| **切换一致性** | 密码页“记住账号”与 OTP 页“仅支持已绑定手机/邮箱的后台账号登录”共享严格 `24px` + `mb-5` 辅助行，切换 Tab 时提交按钮与社交区 **0px 位移** | 在密码/短信/邮箱三个平级 Tab 间来回切换时，提交按钮及下方社交登录区上下跳动 `44px` |

---

## 3. 核心决策

1. **全屏双栏分屏与顶部稳定锚定（`src/views/login/index.vue`、`LoginBrandPanel.vue`）**：
   - 桌面端（`>= 960px`）采用 `grid-cols-[minmax(380px,44%)_1fr]` `h-screen` 全屏铺满：左侧 `LoginBrandPanel` 移除 `min-h-[460px]` 并显式声明 `box-border h-full`（防御禁用 Tailwind Preflight 下 `py-*` 撑高溢出裁切），形成「顶部 `h-14` 组合标与右侧顶栏齐平 + 中区 `flex-1` 居中呈现三阶精密基座制图主视觉 + 底部钴蓝结构标识线与 `26~30px` 主副标语」的建筑平衡构图；右侧 `login-auth-pane` 为独立纵向滚动工作区（固定 `56px` 顶栏 + `padding-top: clamp(72px, 10vh, 116px)` 顶部锚定认证区 + 固定 `44px` 贴底运行态页脚）；
   - 窄屏（`< 960px`）去除外层边框与圆角卡片套壳，采用整屏单列平铺（`56px` 顶栏左置 `BrandLogo` 右置 `ThemeToggle`，表单列最大宽 `400px`）。
2. **右栏顶部呼吸带绝对定位单槽浮条（`login-feedback-layer`）**：
   - 在认证舞台顶部呼吸带（`top-2.5`）居中绝对定位单一浮条槽位（宽 `min(calc(100%-40px),440px)`，`pointer-events-none` 外层 + `pointer-events-auto` 浮条），按严格互斥优先级渲染：
     1. 前置配置获取失败 + `[重新获取]`（持久不可关闭）；
     2. `101004` 账号/IP 防爆破锁定倒计时（持久不可关闭）；
     3. 常规认证/发码错误（附 `login-error-close-btn` 关闭按钮，用户修改输入时由 `clearTransientFeedback()` 自动清理且不误清锁定，切页签清理）；
     4. 扩展通知 `activeNotice`（通过 `SolidLoginTabSlotProps` 新增的 `reportNotice` / `clearNotice` 上报，附 `login-notice-close-btn`，供 `OtpLoginTab` 承载 `login-otp-sent-notice` 替代原表单内提示块）。
3. **`loginOverlay` 原地接管 `<header>`（0px 增高）**：
   - `<header>` 严格锁定 `h-14`（`56px`）：常态显示 `登录管理后台` 与自适应副标题；激活 `loginOverlay`（如社交首登待绑定）时，原地切换为带左侧 `3px` 主色指示条、单行截断标题（配 `title` 全文悬停）+ 右侧 `[取消绑定]` 与单行引导文案，与上方报错浮条并发互不挤压。
4. **Label 同行微标与 OTP 等高辅助行**：
   - 通过 `:deep(.el-form-item__label)` 将所有字段标签统一为 `22px` 高的 Flex 两端对齐容器（`margin-bottom: 6px`，零 `!important`），将密码 `大写锁定已开启`、`租户编码` `已锁定` 及 OTP 图形码 `已验证` 均收口至 Label 右侧同行；
   - `OtpLoginTab.vue` 移除提交按钮多余 `mt-1`，在动态验证码与主按钮之间补齐与密码页 `记住账号` 严格等高的 `24px + mb-5` 辅助说明行（`data-testid="login-otp-aux-hint"`）。
5. **首屏视觉骨架遮罩与社交多渠道单行收敛**：
   - `useLoginAuth.ts` 仅在首次 `getLoginConfig` 挂起期间激活 `initialConfigPending`（由 `hasAttemptedLoginConfig` 门控，失败点 `[重新获取]` 不重现骨架），在表单列上方覆一层 `absolute inset-0 z-10` 视觉骨架遮罩防 CLS，**不卸载底层真实表单 DOM** 以保证冷/热启动契约与首帧缓存渲染稳定；
   - `SocialLoginExtra.vue` 固定单行高度 `h-9`（`<= 3` 个渠道展示图文按钮，`> 3` 个渠道自动收敛为 `36×36` 纯图标按钮 + `ElTooltip` + `aria-label`），杜绝底部多渠道折行高度变化。

---

## 4. 下游影响

- 已同步更新 [`CONTEXT.md`](../../CONTEXT.md)（优化「登录扩展覆盖层」词条去实现化定义）、[ADR 索引](./README.md)、[`views-and-routes-spec.md`](../specs/views-and-routes-spec.md)、[`llms.txt`](../../llms.txt) 与根仓认证域 PRD（`docs/specs/prd/01-auth-and-workspace.md` §2.1）；
- 原生端三组认证测试（[`LoginView.spec.ts`](../../tests/components/LoginView.spec.ts)、[`extAuthOtpLogin.spec.ts`](../../tests/extensions/extAuthOtpLogin.spec.ts)、[`extAuthSocialViews.spec.ts`](../../tests/extensions/extAuthSocialViews.spec.ts)）已同步覆盖新交互与现有回归断言，保留全部核心 `data-testid` 契约以保证跨仓 E2E 兼容；
- 本决策完全收口于原生 `ateng-solid-admin-web` 应用层，不修改后端接口、`ateng-ui` 底座及 `ateng-solid-admin-web-vben`。
