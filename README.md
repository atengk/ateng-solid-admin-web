# ateng-solid-admin-web

> **ateng-solid 全端企业级上层应用框架的自研管理后台 Web 前端工程** —— 基于 [`ateng-ui`](https://github.com/atengk/ateng-ui) 基础设施套件（`@atengk/core`、`@atengk/vue`、`@atengk/element-plus`）与 **TailwindCSS v4（禁用 Preflight）+ `Precision Slate & Cobalt` 自有令牌**混合样式架构构建，默认端口 `28000`，以零外部包依赖与手写强类型 `src/api/*` 契约透明兼容单体与 Cloud 微服务双态后端。

[![Frontend CI](https://github.com/atengk/ateng-solid-admin-web/actions/workflows/ci.yml/badge.svg)](https://github.com/atengk/ateng-solid-admin-web/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/atengk/ateng-solid-admin-web?style=flat-square&color=blue)](https://github.com/atengk/ateng-solid-admin-web/releases)
[![GHCR](https://img.shields.io/badge/GHCR-ateng--solid--admin--web-0ea5e9?style=flat-square)](https://github.com/atengk/ateng-solid-admin-web/pkgs/container/ateng-solid-admin-web)
[![Vue](https://img.shields.io/badge/Vue-3.5+-42b883.svg?style=flat-square)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178c6.svg?style=flat-square)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6+-646cff.svg?style=flat-square)](https://vitejs.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4%20(No%20Preflight)-06b6d4.svg?style=flat-square)](https://tailwindcss.com/)
[![AI-Ready](https://img.shields.io/badge/AI--Ready-llms.txt-00b4d8.svg?style=flat-square)](./llms.txt)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg?style=flat-square)](./LICENSE)

---

## 界面预览

> 基于 `1440×900` 桌面列宽基准与多租户开启态实拍，支持 `Precision Slate & Cobalt` 浅色 / 暗黑双态主题切换。

| 认证登录（浅色 · 图形验证码与多租户） | 工作台首页（浅色 · 租户切换与快捷导航） |
| :---: | :---: |
| ![认证登录](./docs/assets/screenshots/login-light.webp) | ![工作台首页](./docs/assets/screenshots/dashboard-light.webp) |

<details>
<summary>展开查看其余 6 张核心业务与暗黑模式界面截图</summary>

| 用户管理（左部门树 + 右分栏脱敏列表） | 菜单权限（树表与双向图标） |
| :---: | :---: |
| ![用户管理](./docs/assets/screenshots/user-management-light.webp) | ![菜单权限](./docs/assets/screenshots/menu-management-light.webp) |
| **动态数据字典（同屏双面板）** | **多租户管理（平台租户与切换器）** |
| ![动态数据字典](./docs/assets/screenshots/dict-management-light.webp) | ![多租户管理](./docs/assets/screenshots/tenant-management-light.webp) |
| **登录审计日志（只读检索与终端指纹）** | **暗黑模式（用户管理深色令牌态）** |
| ![登录审计日志](./docs/assets/screenshots/login-log-light.webp) | ![暗黑模式](./docs/assets/screenshots/user-management-dark.webp) |

</details>

### 可选扩展插件预览（23 项扩展全覆盖）

> 基于 `1440×900` 桌面视口、浅色模式与多租户开启态实拍，涵盖自研端全部 23 项可插拔扩展模块（含大屏与流程双可视化编排设计器、门户管理 6 视图，以及 `ext-job` 外接与内嵌双模式调度中心）。

| AI 智能对话（助手与模型切换、引导提问与配额展示） | 商城商品管理（SPU/SKU 与价格库存治理） |
| :---: | :---: |
| ![AI 智能对话](./docs/assets/screenshots/ext-ai-chat.webp) | ![商城商品管理](./docs/assets/screenshots/ext-mall-products.webp) |

<details>
<summary>展开查看认证安全、身份源与开发治理扩展（6 张）</summary>

| 多方式认证登录（邮箱验证码、图形验证码、社交登录与多语言） | 个人中心安全绑定（社交账号、TOTP 多因素认证与已授权应用） |
| :---: | :---: |
| ![多方式认证登录](./docs/assets/screenshots/ext-auth-login.webp) | ![个人中心安全绑定](./docs/assets/screenshots/ext-profile-security.webp) |
| **多因素认证台账（全局安全策略与绑定管理）** | **统一身份源（OIDC/OAuth2 客户端与密钥轮换）** |
| ![多因素认证台账](./docs/assets/screenshots/ext-auth-mfa.webp) | ![统一身份源](./docs/assets/screenshots/ext-sso-server.webp) |
| **数据变更审计（字段级前后值差异追踪）** | **开发期接口文档（Swagger UI 同源内嵌与令牌透传）** |
| ![数据变更审计](./docs/assets/screenshots/ext-audit-diff.webp) | ![开发期接口文档](./docs/assets/screenshots/ext-openapi.webp) |

</details>

<details>
<summary>展开查看基础运营、通信、文档、支付与实时大屏扩展（10 张）</summary>

| 文件管理（统一附件台账、分类分级与直传下载） | 通知公告（体裁级别、发布撤回与回执统计） |
| :---: | :---: |
| ![文件管理](./docs/assets/screenshots/ext-file.webp) | ![通知公告](./docs/assets/screenshots/ext-notice.webp) |
| **定时任务（静态与动态任务、分布式锁与日志）** | **开放平台（第三方应用、Webhook 与调用日志）** |
| ![定时任务](./docs/assets/screenshots/ext-job-local.webp) | ![开放平台](./docs/assets/screenshots/ext-open-platform.webp) |
| **消息中心（多通道配置、模板与发送台账）** | **异步任务中心（全租户任务进度与结果明细）** |
| ![消息中心](./docs/assets/screenshots/ext-message.webp) | ![异步任务中心](./docs/assets/screenshots/ext-task-center.webp) |
| **多语言管理（语种基线、词条行内补译与导入导出）** | **支付中心（多渠道商户、订单台账与沙箱收银）** |
| ![多语言管理](./docs/assets/screenshots/ext-i18n.webp) | ![支付中心](./docs/assets/screenshots/ext-pay.webp) |
| **文档中心（模板管理、视觉印章、PDF 治理与成文台账）** | **实时大屏运行态（WS 实时推流与多维可视化图表）** |
| ![文档中心](./docs/assets/screenshots/ext-document.webp) | ![实时大屏运行态](./docs/assets/screenshots/ext-screen-viewer.webp) |

</details>

<details>
<summary>展开查看审批中心、AI 中心与可视化编排扩展（10 张）</summary>

| 审批中心 · 发起申请（按分类浏览已发布流程） | 审批中心 · 我的审批（待办、已办、抄送与我发起的） |
| :---: | :---: |
| ![发起申请](./docs/assets/screenshots/ext-workflow-start.webp) | ![我的审批](./docs/assets/screenshots/ext-workflow-workbench.webp) |
| **审批中心 · 流程定义（版本发布、挂起与预设导入）** | **审批中心 · 实例监控（全流程状态与干预入口）** |
| ![流程定义](./docs/assets/screenshots/ext-workflow-definition.webp) | ![实例监控](./docs/assets/screenshots/ext-workflow-instance.webp) |
| **审批流程编排设计器（节点连线、表单与策略编排）** | **实时大屏编排设计器（物料拖拽、画布与属性配置）** |
| ![审批流程编排设计器](./docs/assets/screenshots/ext-workflow-designer.webp) | ![实时大屏编排设计器](./docs/assets/screenshots/ext-screen-designer.webp) |
| **AI 中心 · 知识库（混合检索、索引版本与切片统计）** | **AI 中心 · 助手与提示词（企业助手与版本化提示词）** |
| ![知识库](./docs/assets/screenshots/ext-ai-kb.webp) | ![助手与提示词](./docs/assets/screenshots/ext-ai-assistant.webp) |
| **AI 中心 · 模型管理（多厂商协议、探活与凭据掩码）** | **AI 中心 · 配额与审计（双层限额策略与调用审计）** |
| ![模型管理](./docs/assets/screenshots/ext-ai-model.webp) | ![配额与审计](./docs/assets/screenshots/ext-ai-quota.webp) |

</details>

<details>
<summary>展开查看 C 端会员中心与商城运营扩展（7 张）</summary>

| 会员管理（脱敏列表与强退离线） | 终端应用配置（四渠道 AppID 与掩码密钥） | 版本发布（Android / iOS 三态更新治理） |
| :---: | :---: | :---: |
| ![会员管理](./docs/assets/screenshots/ext-member-users.webp) | ![终端应用配置](./docs/assets/screenshots/ext-member-clients.webp) | ![版本发布](./docs/assets/screenshots/ext-member-versions.webp) |

| 商城首页配置（轮播与站内白名单跳转） | 商品分类管理（两级树形分类管理） |
| :---: | :---: |
| ![商城首页配置](./docs/assets/screenshots/ext-mall-banners.webp) | ![商品分类管理](./docs/assets/screenshots/ext-mall-categories.webp) |
| **订单管理（加密手机号检索与履约发货）** | **售后退款（整单审核与退货退款）** |
| ![订单管理](./docs/assets/screenshots/ext-mall-orders.webp) | ![售后退款](./docs/assets/screenshots/ext-mall-after-sales.webp) |

</details>

<details>
<summary>展开查看桌面工作台发版与终端治理扩展（2 张）</summary>

| 版本发布（平台独占 SemVer / 签名清单治理） | 终端治理（租户隔离、吊销、远程擦除与恢复信任） |
| :---: | :---: |
| ![版本发布](./docs/assets/screenshots/ext-desktop-releases.webp) | ![终端治理](./docs/assets/screenshots/ext-desktop-devices.webp) |

</details>

<details>
<summary>展开查看企业官网与多租户门户管理扩展（6 张）</summary>

| 站点配置（品牌多语、色模、备案与导航树） | 首页编排（10 类受控结构化区块与草稿预览） |
| :---: | :---: |
| ![站点配置](./docs/assets/screenshots/ext-portal-site.webp) | ![首页编排](./docs/assets/screenshots/ext-portal-blocks.webp) |
| **内容管理（产品、案例、新闻、公告与单页）** | **帮助文档（多级目录树与 Markdown 编辑）** |
| ![内容管理](./docs/assets/screenshots/ext-portal-entries.webp) | ![帮助文档](./docs/assets/screenshots/ext-portal-docs.webp) |
| **资料下载（公开 PDF/手册台账与上下线）** | **留资线索（脱敏展示、跟进状态与导出）** |
| ![资料下载](./docs/assets/screenshots/ext-portal-downloads.webp) | ![留资线索](./docs/assets/screenshots/ext-portal-leads.webp) |

</details>

<details>
<summary>展开查看分布式任务调度中心扩展（外接与内嵌双模式，4 张）</summary>

| 外接独立服务端 · 运行大盘（`mode=remote` · 远程执行器与吞吐趋势） | 外接独立服务端 · 任务定义（`mode=remote` · Cron 与动态切片编排） |
| :---: | :---: |
| ![外接模式运行大盘](./docs/assets/screenshots/ext-job-remote-overview.webp) | ![外接模式任务定义](./docs/assets/screenshots/ext-job-remote-definitions.webp) |
| **内嵌单进程模式 · 运行大盘（`mode=embedded` · 零额外进程）** | **内嵌单进程模式 · 任务定义（`mode=embedded` · 同源安全桥接）** |
| ![内嵌模式运行大盘](./docs/assets/screenshots/ext-job-embedded-overview.webp) | ![内嵌模式任务定义](./docs/assets/screenshots/ext-job-embedded-definitions.webp) |

</details>

---

## 1. 工程定位、核心亮点与双管理端对照

- **定位与技术基线**：Node.js `22+` / pnpm `11+` / Vue `3.5+` / Vite `6+` / TypeScript Strict / Vue Router / Pinia / Element Plus / TailwindCSS v4（无 Preflight），精确包版本真源见 [`package.json`](./package.json)。
- **核心亮点**：
  - **纯自有视觉令牌 + 无 Preflight 混用**：彻底剥离 `theme-pro.css` 与 `preflight.css`，由 `src/styles/tokens.css` 统一管理 Light (`#1D4ED8`) / Dark (`#3B82F6`) 双主色与防闪烁首屏注色；
  - **三单例强类型与 `100002` 无登出恢复**：`adminHttpClient` / `adminAuthManager` / `adminTenantManager` 统一注入 `satoken-admin` + `X-Tenant-Id`，拦截 `401`/`101005`/`100002`/`429`/`40003` 与 `Blob` JSON 异常；
  - **双轨字典与双向菜单图标**：`/[A-Z]/` 路由静态枚举、`snake_case` 路由动态字典，自动并发预加载防闪烁；兼容 PascalCase / kebab-case / `el-icon-*`；
  - **纯 Flex 视口满高列表 + 内存真明文分离**：全站 12 页（13 张表）桌面端自适应铺满视口（`autoHeightMode="fill"`）并严守 1440px 列宽预算，列表出界脱敏与详情弹窗真明文严格隔离。
- **双管理端选型对照**：与平行子仓 [`ateng-solid-admin-web-vben`](https://github.com/atengk/ateng-solid-admin-web-vben) 共享同一后端 `/admin/**` 契约、互不共享任何前端源码包：

| 对比维度 | `ateng-solid-admin-web`（本仓 · 自研极简版） | `ateng-solid-admin-web-vben`（平行仓 · VBen 生态版） |
| :--- | :--- | :--- |
| **UI 与组件栈** | Element Plus + `ateng-ui` + TailwindCSS v4（无 Preflight） | Vue Vben Admin v5 + `antdv-next` + VxeTable |
| **默认端口 / 命名空间** | `28000` / `BRAND_CONFIG.storagePrefix`（默认 `solid`） | `28001` / `solid-vben` |
| **适用场景** | 偏好极简可控目录结构、零冗余封装、深度复用 `ateng-ui` | 偏好开箱 VBen v5 生态体系、VxeGrid 与 `antdv-next` 风格 |

---

## 2. 极速上手与白标定制 (Quick Start)

### 2.1 方式一：Docker Compose 容器启动与双仓镜像发版

容器构建与编排文件统一置于 `deploy/` 目录，运行阶段复用非特权基础镜像 `ghcr.io/atengk/nginx-unprivileged:1.30-alpine`（端口 `8080`），并通过 [`deploy/docker/default.conf.template`](./deploy/docker/default.conf.template) 读取 `API_UPSTREAM` 环境变量开箱反向代理 `/admin/**` 与 `/storage/local/download`：

```bash
# 1. 使用 Docker Compose 快速拉起（默认映射 28000:8080，并代理至宿主机 28100 后端）
cp deploy/compose/.env.example deploy/compose/.env
docker compose -f deploy/compose/compose.yaml up -d --build

# 2. 直接单镜像构建与运行（裸 docker run 请将 API_UPSTREAM 指向可达的后端地址）
docker build -f deploy/docker/Dockerfile -t ateng-solid-admin-web:local .
docker run -d -p 28000:8080 -e API_UPSTREAM=http://host.docker.internal:28100 ateng-solid-admin-web:local
```

- **国内加速与发版同步**：本地构建可通过 `--build-arg BASE_NGINX_IMAGE=registry.cn-chengdu.aliyuncs.com/atengk/nginx-unprivileged:1.30-alpine` 与 `--build-arg PNPM_REGISTRY=https://registry.npmmirror.com` 切换国内源（`dev` 期若含 `file:.yalc` 本地联调依赖请基于已锁版 `main` 分支或直接拉取发布镜像）；[`.github/workflows/release.yml`](./.github/workflows/release.yml) 发版时自动推送双架构镜像至 GHCR，配置 `ACR_REGISTRY` / `ACR_NAMESPACE`（Variables）与 `ACR_USERNAME` / `ACR_PASSWORD`（Secrets）后自动非阻断同步至阿里云 ACR，并支持触发服务器 SSH 自动更新。

### 2.2 方式二：本地源码开发与推送前门禁

开发与生产公共变量分别收敛于受追踪的 `.env.development` 与 `.env.production`（完整模板见 [`.env.example`](./.env.example)），个人本机覆盖写入被 `.gitignore` 忽略的 `.env.local`。稳定发布以 `main` 分支为准，跨仓本地底座协同约定见 [`foundation-first-gate.md`](./docs/agents/foundation-first-gate.md)。

```bash
# 安装依赖并启动开发服务器（默认端口 28000，代理至 http://127.0.0.1:28100）
pnpm install
pnpm dev

# 推送至远端前统一执行四合一验证门禁
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

### 2.3 首次登录：默认账号、密码与租户

启动后端与前端后访问 `http://localhost:28000`（后端遵循零内置弱口令基线，首次空库启动由 `SuperAdminBootstrapper` 自动引导建号）：

| 登录项 | 默认值 / 行为说明 | 后端配置项 / 环境变量 |
| :--- | :--- | :--- |
| **默认租户** | 租户编码 `000000`（租户 ID `0`，名称 `平台默认租户`）；默认单租户态自动隐藏租户输入框并归属 `0`，开启多租户后登录页默认预填 `000000` | `SOLID_TENANT_ENABLED`（默认 `false`，联动 `ateng.solid.tenant.enabled` 与 `ateng.boot.mybatis-plus.tenant.enabled`） |
| **默认超管账号** | `superadmin`（角色编码 `super_admin`，默认昵称 `超级管理员`，归属根部门 `平台总部`） | `ateng.solid.init.super-admin-username` |
| **超管初始密码** | **零硬编码口令**：留空时首次启动自动生成 **16 位无歧义强随机口令**并在启动日志 `WARN` 框打印一次（容器看 `docker logs ateng-solid-server`，本地看 `logs/server.log`）；亦可在首次建号前显式注入强口令（`8~20` 位无空白，含大小写字母/数字/特殊字符至少 3 类） | `SOLID_INIT_SUPER_ADMIN_PASSWORD` / `ateng.solid.init.super-admin-password` |
| **图形验证码** | 默认开启，登录页自动拉取并展示图形验证码；本地联调或自动化测试可临时关闭 | `SOLID_AUTH_CAPTCHA_ENABLED`（默认 `true`） |
| **新建用户初始密码** | 由内置系统参数 `sys.user.initPassword` 托管，首次登录后可在「基础配置 ➔ 系统参数」查看与修改（受内置保护禁止删除） | `sys_config`（键名 `sys.user.initPassword`） |

> 安全提示：使用自动生成或预设的初始口令首次登录后，工作台顶部会提示尽快前往「个人中心」修改密码；改密成功后系统将强制注销当前及同账号全部活跃会话并要求重新登录。

### 2.4 实例品牌单源换标与单仓白标脱壳

- **手工轻度换标**：仅修改实例品牌或主色时，直接调整 [`src/config/brand.ts`](./src/config/brand.ts)（品牌名称、标语、`markMode`、`customLogoUrl`、`showLoginWatermark`、`storagePrefix`）、[`src/styles/tokens.css`](./src/styles/tokens.css) 顶部的品牌主色区块（`BRAND_PRIMARY_TOKENS` / `BRAND_EL_PRIMARY_*`）及 [`public/favicon.svg`](./public/favicon.svg) 即可，HTML `<title>` 与存储键均自动联动；
- **一键单仓脱壳（[`scripts/customize.sh`](./scripts/customize.sh)）**：若需前后端全栈改名或合并为 Monorepo，请在根工作区执行根仓定制脚本；若仅独立检出 `ateng-solid-admin-web` 单仓，可直接在当前目录运行：

```bash
# 1. 演练单仓全量脱壳（改写包名、brand.ts、tokens.css 主色色阶、Logo/Favicon、.env* 与存储前缀）
bash scripts/customize.sh --mode full --topology single \
  --slug acme-erp --brand "Acme ERP" --title "星辰 ERP 管理后台" \
  --primary-color "#1d4ed8" --dry-run --json

# 2. 执行全量脱壳并自动跑四合一校验（可加 --logo path/to/logo.svg --favicon path/to/fav.svg；无图默认切换首字母徽标）
bash scripts/customize.sh --mode full --topology single \
  --slug acme-erp --brand "Acme ERP" --title "星辰 ERP 管理后台" --verify

# 3. 轻度换标（保留仓库包名与定制脚本，仅换品牌、主色与 Logo）
bash scripts/customize.sh --mode brand --topology single \
  --slug star-oa --brand "Star OA" --title "星耀协同办公" --primary-color "#7c3aed"
```

> 门禁提示：引擎严格保护 `@atengk/*`、`Ateng*`、`ATENG_PRO_LAYOUT_KEY`、`--solid-*`/`.solid-*` 及个人未跟踪的 `.env.local`；若 `package.json` 处于 `file:.yalc` 本地联调期，脚本会默认拦截（建议基于已锁版 `main` 分支脱壳，测试联调可传 `--allow-prerelease` 放行）。

---

## 3. 核心链路与双轨分流架构

```mermaid
flowchart TD
    REQ["业务请求 (adminHttpClient)"] --> HDR["自动注入 satoken-admin + X-Tenant-Id"]
    HDR --> RES{"响应 / 异常分流"}
    RES -->|"200 & Result.code === 200"| UNWRAP["自动解包返回 Promise<T>"]
    RES -->|"401 / 已认证态 101005"| LOCK["防重入锁 -> 清凭据/字典/置租户'0' -> onSessionExpired"]
    RES -->|"100002"| TENANT["不注销会话 -> 仅置租户'0' + 清字典 -> onTenantInvalid"]
    RES -->|"101004 / AbortError"| PASS["静默透传至调用方"]
    RES -->|"429 / 40003"| RATE["2s 节流合并 Warning"]
    RES -->|"5xx / Blob JSON 异常"| ERR["转译 BusinessException 并附带 TraceId 提示"]
```

---

## 4. 全量功能域与源码全景速查矩阵 (五维契约 100% 覆盖)

<details>
<summary>展开查看全量前端基线模块、API、Store、12 业务视图与 26 个单测全景速查矩阵（100% 覆盖）</summary>

| 能力域          | 文件 / 导出成员                                                                                                                                                                                                                                                                                                         | 关键机制 / 契约路径                                                                                                                                                                                     | 核心职责与边界守卫                                                                                                                                           | 锚定验证测试 (`*.spec.ts`)                                                                     |
| :-------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| 实例品牌真源    | [`src/config/brand.ts`](./src/config/brand.ts)、[`vite.config.ts`](./vite.config.ts) | `BRAND_CONFIG`、`BrandMarkMode`、`brandStorageKey`、`resolveBrandMonogram`、8 个统一存储键常量、`createBrandHtmlPlugin` | 零 Vue/DOM 依赖品牌与存储命名空间单一真源，集中管理短名、标题、标语、页脚、主标模式（`default`/`monogram`/`custom`）、水印开关及前缀，并由 Vite 构建插件同步注入 HTML 入口 | [`ShellControls.spec.ts`](./tests/components/ShellControls.spec.ts) · [`LoginView.spec.ts`](./tests/components/LoginView.spec.ts) · [`auth.spec.ts`](./tests/stores/auth.spec.ts) |
| 首屏防闪烁与页标 | [`index.html`](./index.html)、[`public/favicon.svg`](./public/favicon.svg) | `THEME_MODE_STORAGE_KEY`（构建注入）、自适应矢量 Favicon | `<head>` 同步脚本预补 `html.dark`，并经 `createBrandHtmlPlugin` 从 `BRAND_CONFIG` 动态注入标题、摘要与防闪烁存储键 | `vite build` / 人工验证 |
| 自有视觉令牌    | [`src/styles/tokens.css`](./src/styles/tokens.css)                                                                                                                                                                                                                                                                      | `--solid-*`、`--solid-mark-*`、`--solid-scrollbar-*`、`--el-color-primary*`、`--at-shadow-focus-ring` | 全局唯一 Hex 真源，静态定义 Light (`#1D4ED8`) / Dark (`#3B82F6`) 双态、品牌主标双阶令牌与暗黑禁用态语义按钮色阶（`light-5`/`light-9` WCAG AA） | [`tests/styles/themeTokens.spec.ts`](./tests/styles/themeTokens.spec.ts) |
| 混合样式入口    | [`src/styles/main.css`](./src/styles/main.css)                                                                                                                                                                                                                                                                          | `@theme`、`@custom-variant dark`、`.tabular-nums`、全局薄滚动条样式 | 严格 6 段导入序，彻底剥离 `theme-pro.css` 且禁 `preflight.css`；统一 `@supports not selector(::-webkit-scrollbar)` / `::-webkit-scrollbar*` | [`tests/smoke.spec.ts`](./tests/smoke.spec.ts) · [`tests/styles/atengUiScopedHash.spec.ts`](./tests/styles/atengUiScopedHash.spec.ts) |
| HTTP 与会话单例 | [`src/utils/http.ts`](./src/utils/http.ts)、[`src/utils/httpError.ts`](./src/utils/httpError.ts) | `DEFAULT_TENANT_ID`、`DEFAULT_API_TIMEOUT_MS`、`resolveApiTimeoutMs`、`resetSessionExpiredCooldown`、`adminAuthManager`、`adminTenantManager`、`adminHttpClient`、`registerHttpErrorHandlers`、`resetHttpInterceptorState`、`isGlobalHandledHttpError`、`isInvalidTenantSwitchError`、`awaitAllSettledRequests`、`resolveErrorMessage`、`resolveContextualErrorMessage`、`formatBatchPathIds` | 注入 `satoken-admin` / `X-Tenant-Id`；`401` 经 `ERROR_DISPATCH_TABLE[401]` 与 2s 冷却期统一中止并发请求（登录时复位冷却）；精细分流 `5xx`/超时并清洗英文误透传；透传 `102002`/`102005`/`102007` | [`tests/utils/http.spec.ts`](./tests/utils/http.spec.ts) |
| 双轨字典引擎    | [`src/utils/dict.ts`](./src/utils/dict.ts)                                                                                                                                                                                                                                                                              | `setupDictManager`、`normalizeTagType`、`withDictPreload`                                                                                                                                                | `/[A-Z]/` 路由静态枚举、`snake_case` 路由动态字典，滤除 `'default'`，并提供列表数据与字典/枚举并发预加载封装                                                               | [`tests/utils/dict.spec.ts`](./tests/utils/dict.spec.ts)                                       |
| 图标解析工具    | [`src/utils/icon.ts`](./src/utils/icon.ts)                                                                                                                                                                                                                                                                              | `resolveMenuIcon`、`TAB_MENU_ICONS`、`ALL_ELEMENT_ICONS`、`EXTRA_ELEMENT_ICONS`                                                                                                                         | `Map` 安全解析 `@element-plus/icons-vue`，并导出剔除内建重复项的全量扩展图标集合供 `AtengIconSelect` 检索                                                    | [`tests/utils/icon.spec.ts`](./tests/utils/icon.spec.ts)                                       |
| 树形与区间工具  | [`src/utils/tree.ts`](./src/utils/tree.ts)、[`src/utils/dateRange.ts`](./src/utils/dateRange.ts)、[`src/composables/useTreeTableControls.ts`](./src/composables/useTreeTableControls.ts) | `collectTreeSubtreeIds`、`flattenTreeNodes`、`DEFAULT_RANGE_PICKER_TIME`、`createDateTimeRangeBinding`、`buildDateTimeShortcuts`、`resetQueryDateRange`、`useTreeTableControls` | 泛化子树防自环收集、用户/审计共享起止时间双向绑定/默认起止时间/重置与快捷预设、无分页树表防双发控制 | [`tests/components/OrgMenuViews.spec.ts`](./tests/components/OrgMenuViews.spec.ts) · [`AuditLogViews.spec.ts`](./tests/components/AuditLogViews.spec.ts) |
| 表单协同组合式  | [`useDetailDialogState.ts`](./src/composables/useDetailDialogState.ts)、[`useConfirmAction.ts`](./src/composables/useConfirmAction.ts)                                                                                                                                                                                  | `useDetailDialogState`（含 `detailReady`）、`runConfirmedAction`                                                                                                                                                            | 编辑弹窗/抽屉详情异步竞态序号守卫、加载骨架门控防假默认首帧跳变、加载失败禁确认、统一警告级二次确认与错误防重收敛 | [`tests/components/DictConfigViews.spec.ts`](./tests/components/DictConfigViews.spec.ts)       |
| 列表视口布局    | [`useListTableLayout.ts`](./src/composables/useListTableLayout.ts) | `QUERY_COLS_TWO_ITEMS`、`QUERY_COLS_THREE_ITEMS`、`TABLE_AUTO_HEIGHT_OFFSET`、`TABLE_AUTO_HEIGHT_MODE`、`QUERY_FORM_LOADING_DELAY`、`useListTableLayout`（导出 `pageContainerClass`） | 统一全站 12 个业务页（13 张表）检索单行断点列数、1440px 列宽预算（`1146px`/`904px` + `defaultHiddenColumns`）与桌面横排 `fill` 纯 Flex 容器满高（含 `h-full min-h-0` 容器链与分栏满高空卡，移动端退回整页滚动） | [`tests/components/ListTableLayout.spec.ts`](./tests/components/ListTableLayout.spec.ts) · [`tests/components/TableColumnBudget.spec.ts`](./tests/components/TableColumnBudget.spec.ts) |
| 通用与环境类型  | [`src/api/types.ts`](./src/api/types.ts)、[`src/types/router.ts`](./src/types/router.ts)、[`src/vite-env.d.ts`](./src/vite-env.d.ts) | `CommonStatus`、`GenderValue`、`MenuType`、`SidebarMenuGroup`、`OptionItem<T>`、`RouteMeta`、`ImportMetaEnv` 扩展 | 跨模块基础强类型原语、路由元数据扩展与只读环境变量契约（零 `any`、雪花 ID 一律 `string`） | `vue-tsc --noEmit` |
| 认证中心 API    | [`src/api/auth/index.ts`](./src/api/auth/index.ts)、[`src/api/auth/types.ts`](./src/api/auth/types.ts)                                                                                                                                                                                                                  | `getCaptcha`、`login`、`logout`、`getAuthInfo`、`getAuthRoutes`、`getPersonalProfile`、`updatePersonalProfile`、`uploadProfileAvatar`、`updatePassword`、`getOnlineSessionPage`、`kickoutOnlineSession` | 1:1 强类型覆盖 `/admin/auth/**` 全量 11 个端点；数组与 `PageResult<OnlineSessionVO>` 均空安全兜底 `[]` | [`tests/api/auth.spec.ts`](./tests/api/auth.spec.ts) |
| 多租户与套餐 API | [`src/api/system/tenant.ts`](./src/api/system/tenant.ts)、[`src/api/system/tenant-package.ts`](./src/api/system/tenant-package.ts) | `getTenantOptions`、`getTenantPage`/`Detail`/`createTenant`/`updateTenant`/`Status`/`deleteTenants` · `getTenantPackage*`、`previewPackageShrink` | 完整覆盖 SaaS 租户 4 步初始化（`CreateTenantVO`）、`0` 号保护与套餐全 CRUD 及缩减裁剪 `shrink-preview`（数组空值统一兜底 `[]`） | [`tests/api/auth.spec.ts`](./tests/api/auth.spec.ts) · [`tests/components/TenantPackageViews.spec.ts`](./tests/components/TenantPackageViews.spec.ts) |
| 静态枚举 API    | [`src/api/system/enum.ts`](./src/api/system/enum.ts)                                                                                                                                                                                                                                                                    | `getAllEnums`、`getEnumByName`、`getEnumsBatch`                                                                                                                                                         | 对接 `GET /admin/system/enums*` 与 `POST /admin/system/enums/batch`                                                                                          | [`tests/utils/dict.spec.ts`](./tests/utils/dict.spec.ts)                                       |
| 动态字典 API    | [`src/api/system/dict.ts`](./src/api/system/dict.ts)                                                                                                                                                                                                                                                                    | `getDictTypePage`/`Options`/`Detail`/`create`/`update`/`Status`/`delete`、`getDictDataPage`/`Detail`/`ByType`/`create`/`update`/`Status`/`delete`                                                       | 完整覆盖 `SysDictController` 全量 14 个端点（类型管理、明细维护及全租户只读消费）                                                                            | [`tests/components/DictConfigViews.spec.ts`](./tests/components/DictConfigViews.spec.ts)       |
| 系统参数 API    | [`src/api/system/config.ts`](./src/api/system/config.ts)                                                                                                                                                                                                                                                                | `getConfigPage`、`getConfigDetail`、`getConfigByKey`、`createConfig`、`updateConfig`、`deleteConfigs`                                                                                                   | 对接 `SysConfigController` 全量 6 个端点，覆盖租户级参数检索与键值回退读取                                                                                   | [`tests/components/DictConfigViews.spec.ts`](./tests/components/DictConfigViews.spec.ts)       |
| 组织与 RBAC API | [`src/api/system/dept.ts`](./src/api/system/dept.ts)、[`src/api/system/post.ts`](./src/api/system/post.ts)、[`src/api/system/menu.ts`](./src/api/system/menu.ts)、[`src/api/system/role.ts`](./src/api/system/role.ts)、[`src/api/system/user.ts`](./src/api/system/user.ts)、[`userTypes.ts`](./src/api/system/userTypes.ts) | `getDept*`、`getPost*`、`normalizeMenuTree`/`getMenu*`、`getRoleGrantableMenuTree`/`getRole*`/`updateRoleDataScope`、`getUser*`/`resetUserPassword`/`downloadUserImportTemplate`/`importUsers` (`120_000ms`)/`downloadImportFeedback`/`exportUsers` | 1:1 强类型覆盖部门、岗位、菜单、角色（5 级 `@DataScope`）与用户全量 CRUD 及 Fesod 导入批注导出 | [`OrgMenuViews.spec.ts`](./tests/components/OrgMenuViews.spec.ts) · [`MenuRouteSync.spec.ts`](./tests/components/MenuRouteSync.spec.ts) · [`RoleTreeHelpers.spec.ts`](./tests/components/RoleTreeHelpers.spec.ts) · [`UserImportDialog.spec.ts`](./tests/components/UserImportDialog.spec.ts) |
| 审计日志 API    | [`src/api/system/log.ts`](./src/api/system/log.ts)                                                                                                                                                                                                                                                                      | `getOperLogPage`、`getOperLogDetail`、`getLoginLogPage`                                                                                                                                                 | 1:1 强类型覆盖 `SysLogController` 只读审计检索 3 端点；雪花 ID 一律为 `string`，`status: 0 \| 1` 联合约束                                                    | [`tests/components/AuditLogViews.spec.ts`](./tests/components/AuditLogViews.spec.ts)           |
| 认证权限 Store  | [`src/stores/auth.ts`](./src/stores/auth.ts)                                                                                                                                                                                                                                                                            | `useAuthStore`、`PASSWORD_REMINDER_DISMISS_PREFIX`（`token`、`user`、`roles`、`permissions`、`isInitialized`、`tenantEnabled`、`tenantEnabledKnown`、`setTenantEnabled`、`login`、`fetchUserInfo`、`updateUserSummary`、`logout`、`clearLocalSession`、`hasPermission`、`hasRole`、`syncTokenFromManager`） | 代理 `useAuth({ authManager: adminAuthManager, superAdminRoles: ['super_admin'] })` 共享 `WeakMap`，杜绝 `admin` 免检；登录/清理同步复位初始改密会话暂隐标记与冷却态 | [`tests/stores/auth.spec.ts`](./tests/stores/auth.spec.ts)                                     |
| 多租户 Store    | [`src/stores/tenant.ts`](./src/stores/tenant.ts)                                                                                                                                                                                                                                                                        | `useTenantStore`（`ownerTenantId`、`activeTenantId`、`activeTenantName`、`tenantOptions`、`switching`、`isSuperAdminTenantSwitchAllowed`、`isObservingTenant`、`recordLoginTenant`、`initForUser`、`loadTenantOptions`、`switchTenant`、`resetToPlatform`、`setGuardInitializationActive`、`recoverFromInvalidTenant`、`handleHttpInvalidTenantSwitch`、`resetLocalTenant`） | 桥接 `adminTenantManager`；锁定普通用户归属租户；7 步强时序切租户；`100002` 回退 `'0'` 不断会话                                                              | [`tests/stores/tenant.spec.ts`](./tests/stores/tenant.spec.ts)                                 |
| 动态菜单 Store  | [`src/stores/permission.ts`](./src/stores/permission.ts)                                                                                                                                                                                                                                                                | `usePermissionStore`（`rawMenus`、`sidebarGroups`、`accessibleRoutePaths`、`hasAccessibleMenus`、`routesLoaded`、`registeredRouteNames`、`buildRoutes`、`resetRoutes`、`hasMenuPath`） | 纯内存维护；`import.meta.glob('../views/**/*.vue')` 动态映射与 404 安全降级；精确 `removeRoute`                                                              | [`tests/stores/permission.spec.ts`](./tests/stores/permission.spec.ts) · [`MenuRouteSync.spec.ts`](./tests/components/MenuRouteSync.spec.ts) |
| UI 偏好 Store   | [`src/stores/app.ts`](./src/stores/app.ts) | `useAppStore`、`initAppTheme`、`cleanupAppTheme`、`THEME_MODE_STORAGE_KEY` | 从 `src/config/brand.ts` 消费 `THEME_MODE_STORAGE_KEY`、`SIDEBAR_COLLAPSED_STORAGE_KEY` 与 `SHOW_TABS_STORAGE_KEY`；提供 `registerTabsResetHandler` 与 `dispose` 资源清理 | [`tests/stores/auth.spec.ts`](./tests/stores/auth.spec.ts) |
| 静态路由与守卫  | [`src/router/routes.ts`](./src/router/routes.ts)、[`src/router/guards.ts`](./src/router/guards.ts)、[`src/router/index.ts`](./src/router/index.ts)                                                                                                                                                                      | `staticRoutes`、`setupRouterGuards`、`sanitizeRedirectTarget`、`resolveAuthenticatedRedirectTarget`、`createAppRouter`                                                                                  | 匿名白名单、同源单斜杠 `redirect` 防开放重定向、首次并行拉取 `info`+`routes`、零菜单 `/403` 保护及 `AtengLoadingBar` 联动                                    | [`tests/router/guards.spec.ts`](./tests/router/guards.spec.ts)                                 |
| 强口令校验工具  | [`src/utils/password.ts`](./src/utils/password.ts)                                                                                                                                                                                                                                                                      | `evaluatePasswordPolicy`、`PASSWORD_MIN_LENGTH`、`PASSWORD_MAX_LENGTH`、`PASSWORD_MIN_CATEGORIES`、`PASSWORD_POLICY_MESSAGE`、`PASSWORD_POLICY_SHORT_MESSAGE`                                                                                                       | 1:1 等价对齐后端 `PasswordPolicyValidator`（`8~20` 位、禁 ISO 控制与空白字符、ASCII 4 类字符至少命中 3 类；配对清单字段提供简短提示 `PASSWORD_POLICY_SHORT_MESSAGE`） | [`tests/components/ProfileView.spec.ts`](./tests/components/ProfileView.spec.ts)               |
| 应用启动入口    | [`src/main.ts`](./src/main.ts)                                                                                                                                                                                                                                                                                          | 8 步确定性装配时序                                                                                                                                                                                      | `initAppTheme` ➔ `setupDictManager` ➔ `pinia` ➔ `ElementPlus` ➔ `createAtengVue` ➔ `AtengElementPlus` ➔ `guards+router` ➔ `mount`                            | `vue-tsc` / `vite build`                                                                       |
| 根组件容器      | [`src/App.vue`](./src/App.vue)                                                                                                                                                                                                                                                                                          | `<el-config-provider :locale="zhCn">` + `<router-view />`                                                                                                                                               | 全站注入 Element Plus 中文语言包并承载路由出口                                                                                                               | [`tests/smoke.spec.ts`](./tests/smoke.spec.ts)                                                 |
| 方案 A 布局壳   | [`AdminLayout.vue`](./src/layouts/AdminLayout.vue)、[`AdminSidebar.vue`](./src/layouts/AdminSidebar.vue)、[`AdminHeader.vue`](./src/layouts/AdminHeader.vue)、[`TenantObserveBanner.vue`](./src/layouts/TenantObserveBanner.vue)、[`layoutHelper.ts`](./src/layouts/layoutHelper.ts)                                    | `useTabsNav`、`AtengTabsNav`、`ATENG_PRO_LAYOUT_KEY`、`SOLID_LAYOUT_TABS_KEY`                                                                                                                           | `228px`/`60px` 平铺分组侧栏、`48px` 顶栏、`36px` 线型页签（单源批关闭）与观察态琥珀金通栏；含 `Esc` 退出最大化与 `<768px` 抽屉                               | [`tests/components/AdminLayout.spec.ts`](./tests/components/AdminLayout.spec.ts)               |
| 全局布局组件    | [`BrandLogo.vue`](./src/components/BrandLogo.vue)、[`TenantSwitcher.vue`](./src/components/TenantSwitcher.vue)、[`ThemeToggle.vue`](./src/components/ThemeToggle.vue)、[`CommandPalette.vue`](./src/components/CommandPalette.vue) | `BrandMarkMode`（`default`/`monogram`/`custom`）、`tenantEnabled`、`setThemeMode`、`Ctrl+K` / `Cmd+K` | 品牌组合标默认读取 `BRAND_CONFIG`（`custom` 空图自动降级 `monogram`）；超管可搜切租户 / 普通租户只读胶囊 / 单租户隐身；明暗主题切换；可见菜单快捷键搜索跳转 | [`tests/components/ShellControls.spec.ts`](./tests/components/ShellControls.spec.ts) · [`AdminLayout.spec.ts`](./tests/components/AdminLayout.spec.ts) |
| 通用协作组件    | [`FormErrorBanner.vue`](./src/components/FormErrorBanner.vue)、[`PasswordPolicyChecklist.vue`](./src/components/PasswordPolicyChecklist.vue)、[`TreeSelectionToolbar.vue`](./src/components/TreeSelectionToolbar.vue) | 内联报错横幅、3/4 项强口令实时清单（`inline`/`list` 双形态）、树形展开/全选/联动工具栏 | 全站统一收口弹窗/抽屉提交报错现场保留（配 `resolveContextualErrorMessage` 防重复泛型弹窗）、强口令实时反馈与角色/套餐菜单树操作工具栏 | [`PasswordPolicyChecklist.spec.ts`](./tests/components/PasswordPolicyChecklist.spec.ts) · [`RoleTreeHelpers.spec.ts`](./tests/components/RoleTreeHelpers.spec.ts) · [`UserImportDialog.spec.ts`](./tests/components/UserImportDialog.spec.ts) |
| 异常兜底页      | [`403.vue`](./src/views/error/403.vue)、[`404.vue`](./src/views/error/404.vue)、[`ErrorResultShell.vue`](./src/views/error/ErrorResultShell.vue)                                                                                                                                                                        | `/403`、`/:pathMatch(.*)*`                                                                                                                                                                              | 已登录刷新直达 `/403`/`/404` 优先完成会话与权限水合；零菜单受限提供 `[退出登录]` 防死锁，持菜单嵌入 `AdminLayout`（`/404` 隐藏未授权动态路径） | [`tests/components/ShellControls.spec.ts`](./tests/components/ShellControls.spec.ts) · [`tests/router/guards.spec.ts`](./tests/router/guards.spec.ts) |
| 登录认证视图    | [`login/index.vue`](./src/views/login/index.vue)、[`LoginBrandPanel.vue`](./src/views/login/components/LoginBrandPanel.vue)、[`useLoginAuth.ts`](./src/views/login/useLoginAuth.ts)                                                                                                                                     | `/login`（路由名 `Login`）、`GET /admin/auth/captcha`、`POST /admin/auth/login`                                                                                                                         | 方案 C 1040px 建筑双栏与深岩三阶线稿水印、内嵌单源 `ThemeToggle`、隐藏 `*` 红星、40px 等高 `AtengCaptcha :refresh`、`101004` ACCOUNT/IP 锁定倒计时、半态回滚与同源 `redirect` | [`tests/components/LoginView.spec.ts`](./tests/components/LoginView.spec.ts)                   |
| 轻量工作台视图  | [`dashboard/index.vue`](./src/views/dashboard/index.vue)                                                                                                                                                                                                                                                                | `/dashboard`（路由名 `Dashboard`，`affix: true, keepAlive: true`）                                                                                                                                      | 初始口令非阻塞提醒（同会话暂隐/重登恢复）、身份与租户观察摘要、动态权限快捷入口网格、0 菜单受限卡（附 `[退出登录]`）                                         | [`tests/components/DashboardAndOnline.spec.ts`](./tests/components/DashboardAndOnline.spec.ts) |
| 个人中心视图    | [`profile/index.vue`](./src/views/profile/index.vue)、[`ProfileBasicForm.vue`](./src/views/profile/components/ProfileBasicForm.vue)、[`ProfilePasswordForm.vue`](./src/views/profile/components/ProfilePasswordForm.vue)                                                                                                | `/profile`（路由名 `Profile`）、`/admin/auth/profile*`、`PUT /admin/auth/password`                                                                                                                      | `AtengDescriptions` 脱敏+真明文复制、`AtengUpload` 头像直传（`<=2MB`）、真明文资料编辑、4 项实时强口令清单及改密清会话重登                                   | [`tests/components/ProfileView.spec.ts`](./tests/components/ProfileView.spec.ts)               |
| 在线会话视图    | [`system/online/index.vue`](./src/views/system/online/index.vue)                                                                                                                                                                                                                                                        | `/system/online`（`auth:online:list`、`auth:online:kickout`，`keepAlive: false`）                                                                                                                       | `usePagination` + `AtengQueryForm` + `AtengTable`、`tokenMask`、`[当前会话]` 禁强退、CIDR IP 筛选、`101007` 收敛与确认强退                                   | [`tests/components/DashboardAndOnline.spec.ts`](./tests/components/DashboardAndOnline.spec.ts) |
| 部门树管理视图  | [`system/dept/index.vue`](./src/views/system/dept/index.vue)、[`DeptFormDialog.vue`](./src/views/system/dept/components/DeptFormDialog.vue)、[`deptHelper.ts`](./src/views/system/dept/deptHelper.ts)                                                                                                                   | `/system/dept`（路由名 `SysDept`，`system:dept:*`）                                                                                                                                                     | 树形表与展开/折叠、列表手机 `formatMaskPhone` 脱敏而弹窗真明文、编辑禁用自身与子孙防自环、负责人远程检索、停用禁加子级                                       | [`tests/components/OrgMenuViews.spec.ts`](./tests/components/OrgMenuViews.spec.ts)             |
| 岗位管理视图    | [`system/post/index.vue`](./src/views/system/post/index.vue)、[`PostFormDialog.vue`](./src/views/system/post/components/PostFormDialog.vue)                                                                                                                                                                             | `/system/post`（路由名 `SysPost`，`system:post:*`）                                                                                                                                                     | `usePagination` + `AtengQueryForm` + 多选批量删除（未选禁用）、状态 Switch 二次确认、`102002`/`102005` 精准提示                                              | [`tests/components/OrgMenuViews.spec.ts`](./tests/components/OrgMenuViews.spec.ts)             |
| 菜单权限视图    | [`system/menu/index.vue`](./src/views/system/menu/index.vue)、[`MenuFormDrawer.vue`](./src/views/system/menu/components/MenuFormDrawer.vue)、[`menuHelper.ts`](./src/views/system/menu/menuHelper.ts)、[`menuFormRules.ts`](./src/views/system/menu/menuFormRules.ts)                                                   | `/system/menu`（路由名 `SysMenu`，`system:menu:*`）                                                                                                                                                     | `M`/`C`/`F` 与外链动态表单抽屉（`500px`）、提交前字段清洗、防降级限制、`platformOnly` 继承锁定与全量图标检索                                                 | [`tests/components/OrgMenuViews.spec.ts`](./tests/components/OrgMenuViews.spec.ts)             |
| 角色权限视图    | [`system/role/index.vue`](./src/views/system/role/index.vue)、[`RoleFormDrawer.vue`](./src/views/system/role/components/RoleFormDrawer.vue)、[`RoleDataScopeDialog.vue`](./src/views/system/role/components/RoleDataScopeDialog.vue)、[`roleHelper.ts`](./src/views/system/role/roleHelper.ts) | `/system/role`（路由名 `SysRole`，`system:role:*`） | `super_admin` 平台内置保护、菜单授权抽屉（`540px` · 联动态叶子回显 + 半选合并）及 `520px` 5 级 `@DataScope` 弹窗（`CUSTOM` 自定部门必选） | [`tests/components/RoleTreeHelpers.spec.ts`](./tests/components/RoleTreeHelpers.spec.ts) |
| 用户管理视图    | [`system/user/index.vue`](./src/views/system/user/index.vue)、[`UserDeptSidebar.vue`](./src/views/system/user/components/UserDeptSidebar.vue)、[`UserFormDrawer.vue`](./src/views/system/user/components/UserFormDrawer.vue)、[`UserResetPwdDialog.vue`](./src/views/system/user/components/UserResetPwdDialog.vue)、[`UserImportDialog.vue`](./src/views/system/user/components/UserImportDialog.vue)、[`UserRowActions.vue`](./src/views/system/user/components/UserRowActions.vue)、[`userHelper.ts`](./src/views/system/user/userHelper.ts) | `/system/user`（路由名 `SysUser`，`system:user:*`） | `AtengSplitLayout` 左右分栏（左部门树子树过滤）、精确 11 位手机检索、脱敏/明文隔离、停用部门岗位回显兜底、超管/自身保护、`560px` 宽列抽屉、强口令重置及 120s 批量导入批注与流式导出 | [`tests/components/UserImportDialog.spec.ts`](./tests/components/UserImportDialog.spec.ts) |
| 多租户管理视图  | [`system/tenant/index.vue`](./src/views/system/tenant/index.vue)、[`TenantFormDrawer.vue`](./src/views/system/tenant/components/TenantFormDrawer.vue)、[`TenantInitCredentialDialog.vue`](./src/views/system/tenant/components/TenantInitCredentialDialog.vue)、[`tenantHelper.ts`](./src/views/system/tenant/tenantHelper.ts) | `/system/tenant`（路由名 `SysTenant`，`system:tenant:*`） | 仅多租户开启平台 `"0"` 可见；`0` 号默认租户保护、配额与过期标签、停用套餐回显、`560px` 宽列原子初始化抽屉及一次性凭据弹窗与停删强退警示 | [`tests/components/TenantPackageViews.spec.ts`](./tests/components/TenantPackageViews.spec.ts) |
| 租户套餐视图    | [`system/tenant-package/index.vue`](./src/views/system/tenant-package/index.vue)、[`PackageFormDrawer.vue`](./src/views/system/tenant-package/components/PackageFormDrawer.vue)、[`PackageShrinkConfirmDialog.vue`](./src/views/system/tenant-package/components/PackageShrinkConfirmDialog.vue)、[`tenantPackageHelper.ts`](./src/views/system/tenant-package/tenantPackageHelper.ts) | `/system/tenant-package`（路由名 `SysTenantPackage`，`system:tenant-package:*`） | 主动排除 `platformOnly` 与停用菜单双防线、停用不影响存量租户、`720px` 抽屉编辑缩减前置调用 `shrink-preview` 弹出受影响租户与移除菜单确认弹窗 | [`tests/components/TenantPackageViews.spec.ts`](./tests/components/TenantPackageViews.spec.ts) |
| 动态字典视图    | [`system/dict/index.vue`](./src/views/system/dict/index.vue)、[`DictDataPanel.vue`](./src/views/system/dict/components/DictDataPanel.vue)、[`DictTypeFormDialog.vue`](./src/views/system/dict/components/DictTypeFormDialog.vue)、[`DictDataFormDialog.vue`](./src/views/system/dict/components/DictDataFormDialog.vue) | `/system/dict`（路由名 `SysDict`，`system:dict:*`）                                                                                                                                                     | `AtengSplitLayout` 同屏双面板（`<1120px` 上下堆叠）、首条自动联动、编辑锁 `dictType`、6 档 `AtengDictTag` 预览与 `DictManager.clearCache(dictType)` 清理     | [`tests/components/DictConfigViews.spec.ts`](./tests/components/DictConfigViews.spec.ts)       |
| 系统参数视图    | [`system/config/index.vue`](./src/views/system/config/index.vue)、[`ConfigFormDialog.vue`](./src/views/system/config/components/ConfigFormDialog.vue)                                                                                                                                                                   | `/system/config`（路由名 `SysConfig`，`system:config:*`）                                                                                                                                               | 消费静态枚举 `configType`；内置参数 `Y` 禁选/禁删/锁键名、`sys.user.initPassword` 复用全站未裁剪强口令策略                                                   | [`tests/components/DictConfigViews.spec.ts`](./tests/components/DictConfigViews.spec.ts)       |
| 操作审计日志    | [`system/oper-log/index.vue`](./src/views/system/oper-log/index.vue)、[`OperLogDetailDrawer.vue`](./src/views/system/oper-log/components/OperLogDetailDrawer.vue)、[`AuditTraceCell.vue`](./src/views/system/log/components/AuditTraceCell.vue)、[`logHelper.ts`](./src/views/system/log/logHelper.ts)                  | `/system/oper-log`（路由名 `SysOperLog`，`keepAlive: false`）                                                                                                                                           | 严格只读（无增删改/清空/导出）；首行 4 筛选 + 展开 `traceId`/时间区间；`720px` 抽屉提供插槽防空短路、`240px` 限高滚动 JSON 美化与 `errorMsg` 摘要            | [`tests/components/AuditLogViews.spec.ts`](./tests/components/AuditLogViews.spec.ts)           |
| 登录审计日志    | [`system/login-log/index.vue`](./src/views/system/login-log/index.vue)、[`AuditTraceCell.vue`](./src/views/system/log/components/AuditTraceCell.vue)、[`logHelper.ts`](./src/views/system/log/logHelper.ts)                                                                                                             | `/system/login-log`（路由名 `SysLoginLog`，`keepAlive: false`）                                                                                                                                         | 严格只读（无增删改/清空/导出）；首行 3 筛选 + 展开 `traceId`/时间区间；空 `loginLocation` 安全回落 `--` 并复用 `TraceId` 一键复制                            | [`tests/components/AuditLogViews.spec.ts`](./tests/components/AuditLogViews.spec.ts)           |
| 测试隔离基线    | [`tests/setup.ts`](./tests/setup.ts)、[`vitest.config.ts`](./vitest.config.ts)                                                                                                                                                                                                                                          | `setupFiles: ['tests/setup.ts']`                                                                                                                                                                        | 每个用例前后清空 Storage、`DictManager`、`useAuth` `WeakMap`、租户状态与 Mock                                                                                | 全量 `vitest run`                                                                              |

</details>

---

## 5. 核心基线能力详解

### 5.1 `Precision Slate & Cobalt` 令牌与无 Preflight 样式（`tokens.css` / `main.css`）

1. **配置基线（`src/styles/main.css` 6 段导入序 + `initTheme`）**：
   - 彻底移除 `@atengk/element-plus/theme-pro.css`，按序导入 `element-plus/dist/index.css` ➔ `element-plus/theme-chalk/dark/css-vars.css` ➔ `@atengk/element-plus/style.css` ➔ `./tokens.css` ➔ `tailwindcss/theme.css` ➔ `tailwindcss/utilities.css`。
2. **启动装配（提取自 [`src/stores/app.ts`](./src/stores/app.ts) 与 [`src/main.ts`](./src/main.ts)）**：

```ts
// src/stores/app.ts
sharedThemeManager = initTheme({
  storageKey: THEME_MODE_STORAGE_KEY,
  defaultMode: 'light',
  listenSystemPreference: true,
});

// src/main.ts
initAppTheme();
```

3. **边界防御**：`initTheme` 严禁传入 `themeColor`，避免内联样式覆盖 Light (`#1D4ED8`) / Dark (`#3B82F6`) 双主色切换；除 `tokens.css` 外全站样式与组件禁止硬编码十六进制颜色。

### 5.2 三单例 HTTP 客户端与全局错误分流（`src/utils/http.ts`）

1. **配置项（`.env.example`）**：

```ini
VITE_API_BASE_URL=
VITE_PROXY_TARGET=http://127.0.0.1:28100
```

2. **上层解耦回调注册（提取自 [`src/utils/http.ts`](./src/utils/http.ts)）**：

```ts
registerHttpErrorHandlers({
  onSessionExpired: async (_reason, _message) => {
    // 清理 Pinia 认证/动态路由状态并跳转 /login
  },
  onTenantInvalid: async _message => {
    // 刷新 /admin/auth/info 与 /admin/auth/routes 并回退 /dashboard
  },
});
```

3. **边界防御**：
   - `adminTenantManager` 本地为空时自动初始化写入 `'0'`；
   - `101005` 严格区分是否已认证请求（未认证态如登录表单提交直接透传业务异常，已认证态执行全端会话清理）；
   - `Blob` 下载遇 HTTP `4xx/5xx` 返回 JSON 错误体时，经 `checkBlobForJsonError` 二次兜底转译为强类型 `BusinessException`。

### 5.3 正交双轨 `DictManager` 与图标解析（`src/utils/dict.ts`、`src/utils/icon.ts`）

1. **装配调用（提取自 `src/main.ts` 与 `src/utils/icon.ts`）**：

```ts
setupDictManager();
const icon = resolveMenuIcon('UserFilled');
```

2. **真实请求协议**：
   - 静态枚举（`/[A-Z]/`，如 `dataScopeType`）：单查 `GET /admin/system/enums/{name}`，批查合并发送 `POST /admin/system/enums/batch`（请求体直传字符串数组 `string[]`）；
   - 动态字典（纯小写 `snake_case`，如 `sys_user_gender`）：走 `GET /admin/system/dict/data/type/{dictType}`；
   - `normalizeTagType` 统一过滤 `'default'`、空白与非法值返回 `undefined`，避免 Tag 渲染报错；
   - `withDictPreload` 在列表首次拉取前以 `DictManager.loadDict` 单飞并发预热表格列所需的枚举/字典，与 `AtengDictSelect` 共享并发去重并避免 `AtengDictTag` 等待网络导致的绘制帧原码闪烁；
   - `resolveMenuIcon` 支持 PascalCase、kebab-case 与 `el-icon-*` 前缀，基于 `Map` 查找绝不命中 `toString`/`constructor` 等原型链键。

### 5.4 认证、多租户状态与动态路由守卫（`src/stores/`、`src/router/`、`src/main.ts`）

1. **配置与启动装配（提取自 [`src/main.ts`](./src/main.ts)）**：
   - 严格遵循 8 步启动顺序：`initAppTheme()` ➔ `setupDictManager()` ➔ `app.use(pinia)` ➔ `app.use(ElementPlus, { locale: zhCn })` ➔ `app.use(createAtengVue({ httpClient: adminHttpClient, authManager: adminAuthManager, tenantManager: adminTenantManager, superAdminRoles: ['super_admin'], defaultSize: 10 }))` ➔ `app.use(AtengElementPlus)` ➔ 接线 `registerHttpErrorHandlers` + `setupRouterGuards(router, pinia)` + `app.use(router)` ➔ `app.mount('#app')`。
2. **核心调用示例（提取自 [`src/stores/auth.ts`](./src/stores/auth.ts) 与 [`src/stores/tenant.ts`](./src/stores/tenant.ts)）**：

```ts
const authStore = useAuthStore(pinia);
const tenantStore = useTenantStore(pinia);

await authStore.login(loginForm);
await Promise.all([authStore.fetchUserInfo(), permissionStore.buildRoutes(router)]);
await tenantStore.switchTenant('10002', router);
```

3. **边界防御**：
   - **单源权限零漂移**：`useAuthStore` 代理 `useAuth({ authManager: adminAuthManager, superAdminRoles: ['super_admin'] })` 底层 `WeakMap`，彻底隔离并禁用 `'admin'` 默认超管免检；
   - **超管 7 步切租户与 `100002` 回退**：普通租户用户在 `initForUser` 强制矫正回真实归属 `tenantId` 并阻断越权切换；超管切换按“写租户头 ➔ 清字典 ➔ 关非固定页签 ➔ 卸旧路由 ➔ 并行重拉 `info`+`routes` ➔ 不可见页面回退 `/dashboard` ➔ 更新名称”严格串行执行，遇 `100002` 回退 `'0'` 且不注销平台超管会话；
   - **安全守卫与 404 降级**：未登录仅放行 `/login` 与 `/403`（未知路径跳 `/login?redirect=...`）；`sanitizeRedirectTarget` 递归解码拦截协议外链（`https://`、`//`、`/\`）与 `/login`/`/403`/`/404`；动态 `component` 在 `import.meta.glob('../views/**/*.vue')` 未命中时自动降级 404，零菜单账户访问未授权动态路径重定向至 `/403`。

### 5.5 方案 A 轻量布局壳与全局协同组件（`src/layouts/`、`src/components/`、`src/views/error/`）

1. **核心配置与布局骨架（[`AdminLayout.vue`](./src/layouts/AdminLayout.vue)）**：
   - 采用 TailwindCSS v4 Flex 构筑 `228px`/`60px` 侧栏（[`AdminSidebar.vue`](./src/layouts/AdminSidebar.vue)）、`48px` 单行顶栏（[`AdminHeader.vue`](./src/layouts/AdminHeader.vue)）、`36px` 线型多页签栏（`AtengTabsNav`）与 `36px` 跨租户观察态琥珀金通栏（[`TenantObserveBanner.vue`](./src/layouts/TenantObserveBanner.vue)），完全基于 `--solid-*` 语义令牌，零负 `margin` 与零全局 `!important`。
2. **真实调用绑定（提取自 [`AdminLayout.vue`](./src/layouts/AdminLayout.vue)）**：

```vue
<AtengTabsNav
  v-if="appStore.showTabsBar"
  :model-value="tabsNav.activeKey.value"
  :tabs="tabsNav.tabs.value"
  style-type="line"
  height="36px"
  :emit-close-on-batch="false"
  :is-maximized="tabsNav.isMaximized.value"
  :icon-resolver="resolveTabIcon"
  :menu-icons="TAB_MENU_ICONS"
  @tab-click="handleTabClick"
  @tab-close="handleTabClose"
  @batch-close="handleBatchClose"
  @tab-refresh="handleTabRefresh"
  @tab-order-change="handleTabOrderChange"
  @update:is-maximized="handleUpdateMaximized"
/>
```

- 主骨架同时调用 `provide(ATENG_PRO_LAYOUT_KEY, layoutContext)` 与 `provide(SOLID_LAYOUT_TABS_KEY, ...)`，向子孙页面透传折叠态、侧栏宽度、最大化状态与关闭当前页签能力；[`BrandLogo.vue`](./src/components/BrandLogo.vue) 统一收口侧栏品牌区（默认读取 `BRAND_CONFIG.shortName`，支持 `default`/`monogram`/`custom` 三态，折叠态居中图形且支持点击返回工作台）与登录双态品牌标，并严格遵循实例品牌归属（不随超管切换租户而变标）。

3. **边界防御**：
   - **单源批关闭、已认证路由保护与局部刷新**：关闭 `emitCloseOnBatch` 后经 `@batch-close` 一次性调用 `useTabsNav` 的 `closeOthers`/`closeLeft`/`closeRight`/`closeAll`，消除多标签连续关闭跳变；`<router-view>` 挂载 `v-if="authStore.isAuthenticated"` 防止会话过期或切租户瞬间渲染未授权视图闪帧；结合 `KeepAlive :include="tabsNav.cachedViews.value"` 与 `refreshingKey` 实现页签级原地重挂载；最大化模式同步隐藏左侧栏、顶栏与 `TenantObserveBanner`；
   - **全局监听回收与按键隔离**：`AdminLayout` 的 `Esc`/`resize`/`matchMedia` 监听与 [`CommandPalette.vue`](./src/components/CommandPalette.vue) 的 `Ctrl+K` / `Cmd+K` 监听均在 `onBeforeUnmount` 精确卸载，`tabsResetHandler` 同步置空；`CommandPalette` 展开时独占 `Esc`（`stopImmediatePropagation`），避免误退出底层工作区最大化；
   - **零菜单防死锁与观察态显式退出**：[`403.vue`](./src/views/error/403.vue) 对已登录持菜单账户自动嵌入 `AdminLayout`（刷新直达 `/403` 与 `/404` 经路由守卫优先完成权限水合），对已登录零菜单账户显式渲染 `[退出登录]` 按钮避免死锁；[`TenantSwitcher.vue`](./src/components/TenantSwitcher.vue) 每次开启切换浮层时静默刷新可切换租户清单确保新建/改名同步，与 `TenantObserveBanner` 共同受 `tenantEnabled` 及 `isObservingTenant` 门控。

### 5.6 认证工作台、个人中心与在线会话视图（`src/views/{login,dashboard,profile,system/online}/`）

1. **客户端基线与令牌配置（[`src/styles/tokens.css`](./src/styles/tokens.css)、[`src/utils/password.ts`](./src/utils/password.ts)）**：
   - 左侧深岩品牌面板配色（`--solid-brand-panel-*`）、建筑网格/三阶基座线稿水印令牌（`--solid-brand-watermark-*`）与语义告警边框（`--solid-danger-border` 等）统一托管于 `tokens.css` 的 Light/Dark 双态变量；强口令策略常量对齐后端 `8~20` 位、禁止 ISO 控制与空白字符、至少包含 3 类 ASCII 字符。
2. **核心集成示例（提取自 [`src/views/login/useLoginAuth.ts`](./src/views/login/useLoginAuth.ts) 与 [`src/views/system/online/index.vue`](./src/views/system/online/index.vue)）**：

```ts
// 1. 登录认证前置安全配置拉取与成功跳转目标校验
await Promise.all([authStore.fetchUserInfo(), permissionStore.buildRoutes(router)]);
const targetPath = resolveAuthenticatedRedirectTarget(route.query.redirect, permissionStore);
await router.replace(targetPath);

// 2. 在线会话分页筛选与受控强退调用
const pagination = usePagination<OnlineSessionVO, OnlineSessionQuery>(getOnlineSessionPage, {
  defaultSize: 10,
});
await kickoutOnlineSession(sessionId);
```

3. **边界防御**：
   - **登录安全与防爆破闭环**：`<el-form>` 禁用 `:validate-on-rule-change` 防止动态规则首屏误标红，校验执行去首尾空格；`rememberAccount` 仅存勾选状态、租户编码与用户名（绝不写入密码）；`101004` 按 `ACCOUNT`（改账号或租户即时清零）与 `IP`（保留至倒计时归零）区分倒计时；若凭据签发后初始化身份或菜单失败立即调用 `clearLocalSession` 回滚半登录态；
   - **工作台与个人中心真明文隔离**：工作台初始口令提示条 `[本次不再提醒]` 绑定 `sessionStorage` 并在 `login`/`clearLocalSession` 自动清理以保障退出重登恢复；个人中心左栏通过 `AtengDescriptions`（`mask="phone"`/`mask="email"` + `:copyable="true"` + `.tabular-nums`）展示脱敏值并复制内存真明文，头像经 `AtengUpload :http-request` 校验 `<=2MB` 后直传并保留失败前旧头像，修改密码成功后调用 `logout({ remote: false, router })` 强制重登；
   - **在线会话自强退与权限防护**：`currentSession === true` 时禁用强退按钮并展示禁止原因提示；操作区域受 `v-permission="'auth:online:kickout'"` 统一控制，无权限时物理移除按钮及外层 Tooltip DOM；强退弹窗捕获 `101007` 等业务异常明示提示并保留弹窗，不因列表刷新异常阻断已成功强退后的弹窗关闭。

### 5.7 组织架构与基础 RBAC 视图（`src/views/system/{dept,post,menu}/`）

1. **树形表格与分页协同（提取自 [`src/composables/useTreeTableControls.ts`](./src/composables/useTreeTableControls.ts) 与 [`src/views/system/post/index.vue`](./src/views/system/post/index.vue)）**：

```ts
// 无分页树形表复用展开切换与查询重置防双发控制（SysDept / SysMenu）
const { tableRef, isAllExpanded, toggleExpandAll, handleQuerySearch, handleQueryReset } =
  useTreeTableControls<DeptTreeVO>({ treeData: deptTree, onLoad: loadDeptTree, onResetFields });

// 分页管理表仅向 AtengTable 传 :pagination，AtengQueryForm 绑定 pagination.query（SysPost）
const pagination = usePagination<PostVO, PostQuery>(getPostPage, { defaultSize: 10 });
```

2. **核心守卫与交互边界**：
   - **全局 HTTP 与域错误分层**：[`src/utils/http.ts`](./src/utils/http.ts) 收窄仅将 `500..599` 及网络异常码（`<= 0`）视作全局服务端故障弹窗，放行 `102002`（唯一性冲突）、`102005`（存在下级或用户关联）等 6 位域错误码；弹窗/抽屉内使用 `:confirm-loading="detailLoading ? true : undefined"` 保留 `beforeConfirm` 内联错误提示与现场保留能力；
   - **部门树（`SysDept`）防自环、三按钮列宽与脱敏隔离**：列表联系手机号经 `formatMaskPhone` 脱敏展示，操作列固定宽 `220px` 消除三按钮截断；编辑弹窗通过 `getDeptDetail` 加载内存真明文，非空 `deptTree` 透传复用免重复拉取；`buildDeptSelectorOptions` 基于 `collectTreeSubtreeIds` 自动禁用自身及全部子孙防自环，对非原上级的已停用部门与已停用节点 `[新增下级]` 均加禁用与 Tooltip 提示；负责人消费 `getUserOptions` 远程检索并带请求序号（`leaderSearchSeq`）防并发竞争错序；
   - **岗位（`SysPost`）分页与批量删除**：未选行时工具栏 `[批量删除]` 保持禁用；支持行内状态 Switch 二次确认后全表刷新同步，避免直接修改只读响应式列表项；
   - **菜单权限（`SysMenu`）动态字段、即时路由同步与拓扑安全**：`MenuFormDrawer`（`500px`）随 `M`/`C`/`F` 与外链开关实时裁剪表单字段并在提交前执行 `sanitizeMenuSavePayload` 清洗；`getAllowedMenuTypesForEdit` 禁止含子节点目录/菜单降级；`isMenuParentPlatformOnly` 检测父链平台专属并锁定子节点 `platformOnly`；新增、编辑、停启用或删除菜单后即时重建 `permissionStore.buildRoutes(router)` 同步侧栏与路由；`<AtengIconSelect>` 注入剔除内建重复项的 `EXTRA_ELEMENT_ICONS`，合并提供全量 Element Plus 图标与拼音检索。

### 5.8 动态字典双面板与系统参数视图（`src/views/system/{dict,config}/`）

1. **双面板协同与缓存失效（提取自 [`src/views/system/dict/index.vue`](./src/views/system/dict/index.vue) 与 [`src/views/system/dict/components/DictDataPanel.vue`](./src/views/system/dict/components/DictDataPanel.vue)）**：

```ts
// 左侧字典类型加载完成自动定位首条明细；右侧仅通过请求包裹注入 dictType 保持检索 query 洁净
watch(
  () => props.selectedType?.dictType,
  (nextDictType, prevDictType) => {
    if (nextDictType !== prevDictType) {
      dataPagination.query.dictLabel = '';
      dataPagination.query.status = undefined;
      void dataPagination.search({ dictLabel: undefined, status: undefined });
    }
  },
);
DictManager.clearCache(row.dictType);
```

2. **核心守卫与交互边界**：
   - **双面板布局与空态区分（`SysDict`）**：`<AtengSplitLayout>` 桌面端 42%/58% 分栏并记忆于 `solid:split:sys-dict`，视口小于 `1120px` 自动切换垂直堆叠（关闭横向持久化防宽高串写）；左栏编辑锁定 `dictType` 只读、删除遇下级明细抛出 `102005` 整批提示；右栏列表通过 `<AtengDictTag>` 实时呈色，弹窗内嵌 6 档 `tagType` 预览与 `isDefault` 同类型互斥开关；增删改/启停与 `[刷新字典缓存]` 均精确调用 `DictManager.clearCache(dictType)`；
   - **内置参数防护与强口令约束（`SysConfig`）**：表格多选列 `:selectable` 与 `[删除]` 按钮对 `configType === 'Y'` 系统内置参数均置灰禁用，编辑态锁定 `configKey` 只读且不允许与业务自建类型 `N` 互转；当维护 `sys.user.initPassword` 时复用 `evaluatePasswordPolicy` 对未裁剪原始文本实时执行 8~20 位无空白且至少 3 类字符校验；
   - **共用详情防串行与确认收敛**：`useDetailDialogState` 通过自增请求序号防止弹窗快速重开回写错乱，并在详情拉取失败时隐藏确认按钮防止误提交；`runConfirmedAction` 统一收口警告级二次确认与错误提示。

### 5.9 只读审计日志与追踪检索视图（`src/views/system/{oper-log,login-log,log}/`）

1. **只读时间区间绑定与载荷安全美化（提取自 [`src/utils/dateRange.ts`](./src/utils/dateRange.ts) 与 [`src/views/system/log/logHelper.ts`](./src/views/system/log/logHelper.ts)）**：

```ts
// src/views/system/log/logHelper.ts 直接复出口公共时间区间绑定工具
export const createTimeRangeBinding = createDateTimeRangeBinding;

// src/utils/dateRange.ts：beginTime / endTime 双向绑定与空白归一化
export function createDateTimeRangeBinding<T extends DateRangeQueryShape>(
  query: T,
): WritableComputedRef<[DateRangeValue, DateRangeValue] | null> {
  return computed<[DateRangeValue, DateRangeValue] | null>({
    get: (): [DateRangeValue, DateRangeValue] | null =>
      query.beginTime && query.endTime ? [query.beginTime, query.endTime] : null,
    set: value => {
      const start = value?.[0];
      const end = value?.[1];
      query.beginTime = typeof start === 'string' && start.trim() ? start : undefined;
      query.endTime = typeof end === 'string' && end.trim() ? end : undefined;
    },
  });
}
```

2. **核心守卫与交互边界**：
   - **严格只读与 1440px 默认隐藏列**：`SysOperLog` 与 `SysLoginLog` 均不提供任何新增、编辑、删除、批量清空或导出操作按钮，确保审计证据链不可篡改；两页均设置 `keepAlive: false`，搭配 `1440px` 默认隐藏列收敛低频字段（`sys-oper-log`：`['id', 'traceId', 'browser']`；`sys-login-log`：`['id', 'traceId', 'loginType']`），并配合各自表格持久化键 `solid:table:sys-oper-log` / `solid:table:sys-login-log`；
   - **查询栏响应折叠与时间绑定**：`<AtengQueryForm>` 在 `SysOperLog` 配置 `:cols="{ xs: 1, sm: 2, md: 3, lg: 5, xl: 5 }"`、在 `SysLoginLog` 配置 `:cols="{ xs: 1, sm: 2, md: 3, lg: 4, xl: 4 }"`，保障桌面端折叠首行分别稳定展示 `module`/`userName`/`operateType`/`status` 与 `username`/`clientIp`/`status`；`<AtengDateRange>` 结合 `createTimeRangeBinding` 在清空（emit `null`）与重置时同步把 `beginTime`/`endTime` 归一为 `undefined`；
   - **TraceId 复用与 720px 只读详查抽屉**：列表与详情共同复用 `AuditTraceCell` / `copyAuditText` 进行 `navigator.clipboard.writeText` 复制并兜底剪贴板异常；`OperLogDetailDrawer`（`size="720px"`）对 `userName`/`browser` 采用 `AtengDescriptions` 具名插槽避免主字段为空时跳过 `formatter`，并在限高可滚动面板（默认 `max-h-[240px]`、展开 `max-h-[480px]`）内对合法 JSON 执行 2 空格缩进美化、按需呈现 `extraJson` 扩展面板及 `max-h-[160px]` 限高失败异常摘要。

### 5.10 角色权限（5 级 `@DataScope`）与用户分栏/导入导出视图（`src/views/system/{role,user}/`）

1. **核心配置、超管保护与树勾选模型（[`roleHelper.ts`](./src/views/system/role/roleHelper.ts)、[`userHelper.ts`](./src/views/system/user/userHelper.ts)）**：
   - `SysRole`（表格存储键 `solid:table:sys-role`）与 `SysUser`（`AtengSplitLayout` 键 `solid:split:sys-user`、表格键 `solid:table:sys-user`，`< 960px` 自动切换上下堆叠）共同消费 [`FormErrorBanner.vue`](./src/components/FormErrorBanner.vue) 与 [`src/utils/dateRange.ts`](./src/utils/dateRange.ts)；[`UserFormDrawer.vue`](./src/views/system/user/components/UserFormDrawer.vue) 与 [`UserResetPwdDialog.vue`](./src/views/system/user/components/UserResetPwdDialog.vue) 统一集成 [`PasswordPolicyChecklist.vue`](./src/components/PasswordPolicyChecklist.vue) 对齐 8~20 位强口令规则。
2. **叶子回显防全选与 120s 批量导入流（提取自 [`roleHelper.ts`](./src/views/system/role/roleHelper.ts) 与 [`src/api/system/user.ts`](./src/api/system/user.ts)）**：

```ts
// 1. 联动态仅传入末端叶子主键 setCheckedKeys 防半选父目录误全选，提交合并半选父节点
const checkedKeys = resolveInitialCheckedMenuKeys(menuTree, detail.menuIds, strictly);
const menuIds = collectSubmittedMenuIds(checkedKeys, halfCheckedKeys, strictly);

// 2. 用户 Fesod 导入强制覆盖请求级 120_000ms 超时，批注下载经 adminHttpClient blob 取回
const result = await adminHttpClient.post<ImportResultVO, FormData>(
  '/admin/system/user/import', formData, { timeout: 120_000 },
);
```

3. **核心守卫与交互边界**：
   - **角色与 5 级 `@DataScope`（`SysRole`）**：平台内置 `super_admin` 禁用复选框、状态开关、编辑、数据权限与删除，操作列统一宽 `220px`，工具栏保留编码校验拦截 `super_admin`/`admin`；[`RoleFormDrawer.vue`](./src/views/system/role/components/RoleFormDrawer.vue)（`540px`）复用 [`TreeSelectionToolbar.vue`](./src/components/TreeSelectionToolbar.vue) 控制展开/全选/父子联动并在切换联动模式时重算树勾选；[`RoleDataScopeDialog.vue`](./src/views/system/role/components/RoleDataScopeDialog.vue)（`520px`）仅在选择 `CUSTOM (2)` 时展现自定部门树并强校验至少勾选 1 个部门。
   - **用户左右分栏、默认隐藏列与保护矩阵（`SysUser`）**：右侧表格遵循 `904px` 分栏列宽预算并默认隐藏 `['id', 'email', 'createTime']`；左侧 [`UserDeptSidebar.vue`](./src/views/system/user/components/UserDeptSidebar.vue) 支持关键字过滤并点击按子树筛选；手机号检索锁定完整 11 位精确密文匹配（占位提示 `请输入完整手机号（精确查询）`）；表格使用 `formatMaskPhone`/`formatMaskEmail` 脱敏而抽屉加载真明文，`buildUserDeptTreeOptions` 与 `buildAssignablePostOptions` 对已停用原部门/岗位自动补入禁用占位回显防止显示空白雪花 ID；[`UserRowActions.vue`](./src/views/system/user/components/UserRowActions.vue) 依据 `resolveUserRowProtection` 禁止当前登录用户与内置超管被停用/删除、禁止非平台超管视角编辑超管及越权重置超管密码，编辑自身时禁用自身绑定角色多选框防锁定。
   - **用户批量导入与流式导出（`UserImportDialog`）**：[`UserImportDialog.vue`](./src/views/system/user/components/UserImportDialog.vue) 强约束 `.xlsx` 与 `<= 2MB`（上限 `500` 行），抑制非预期的上传控制台错误噪音并收敛错误横幅展示与跨页清理，失败后唤起 `AtengExcelFeedback`（`720px`）消费 `feedbackToken` 并复用 `adminHttpClient` 下载标红批注工作簿；导出经 `buildUserExportPayload` 自动区分“仅勾选 ID”与“全量筛选条件”。

### 5.11 多租户与租户套餐管理视图（`src/views/system/{tenant,tenant-package}/`）

1. **存储键与双层菜单过滤契约（[`tenantHelper.ts`](./src/views/system/tenant/tenantHelper.ts)、[`tenantPackageHelper.ts`](./src/views/system/tenant-package/tenantPackageHelper.ts)）**：
   - `SysTenant`（`solid:table:sys-tenant`）与 `SysTenantPackage`（`solid:table:sys-tenant-package`）仅在开启多租户且平台默认租户 `"0"` 可见；新建租户成功后不直接关闭流程，而是拉起 [`TenantInitCredentialDialog.vue`](./src/views/system/tenant/components/TenantInitCredentialDialog.vue) 展示 `CreateTenantVO` 一次性登录指引与剪贴板复制。
2. **套餐缩减前置预览与菜单树安全裁剪（提取自 [`tenantPackageHelper.ts`](./src/views/system/tenant-package/tenantPackageHelper.ts)）**：

```ts
export function filterPackageAssignableMenus(nodes?: readonly MenuTreeVO[] | null): MenuTreeVO[] {
  // 加载时递归剔除 platformOnly === true 或 status === 1 的节点，形成前后端双重防线
}
const shrinkPreview = await previewPackageShrink({ id: packageId, menuIds });
```

3. **核心守卫与交互边界**：
   - **平台默认租户 `0` 保护、默认隐藏列与强退提示（`SysTenant`）**：[`tenant/index.vue`](./src/views/system/tenant/index.vue) 遵循 `1440px` 默认隐藏列 `['id', 'createTime']`，并对 `id === '0'` 禁用复选框、状态开关与删除按钮；[`TenantFormDrawer.vue`](./src/views/system/tenant/components/TenantFormDrawer.vue)（`560px`）支持 6 位随机租户编码生成、复传 `packageOptions` 免重复请求、按 `-1`（不限）展示配额用量胶囊及按过期阈值展示「正常 / 即将到期 / 已过期」标签；编辑态对 `0` 号租户仅允许维护 `tenantName`/`remark`，对既绑已停用套餐通过 `buildSelectablePackageOptions` 补充禁用占位回显；停用与删除均弹出含「即时强退该租户全部在线会话」警示文案的二次确认。
   - **套餐双重过滤与裁剪预览弹窗（`SysTenantPackage`）**：[`PackageFormDrawer.vue`](./src/views/system/tenant-package/components/PackageFormDrawer.vue)（`720px`）复用 `TreeSelectionToolbar` 并在编辑保存检测到 `hasRemovedMenuIds` 时阻塞直存，前置调用 `previewPackageShrink` 弹出 [`PackageShrinkConfirmDialog.vue`](./src/views/system/tenant-package/components/PackageShrinkConfirmDialog.vue) 列出被移除菜单标题（超 6 项折叠展开）与受影响绑定租户清单确认；停用套餐提示「不影响存量绑定租户继续运行」，被引用套餐删除由后端拦截 `102005` 明示提示。

---

## 6. 扩展点（`SolidFeatureModule`）与非功能边界

### 6.1 扩展机制与总线契约
- **装配期特性自发现 (`SolidFeatureModule`)**：可选扩展特性内聚于 `src/modules/<feature>/`（独立维护 `api/`、`views/`、`stores/` 与 `index.ts`，现已包含含 `ext-desktop` 桌面版本发布与终端治理双页在内的 21 个前端管理扩展模块；`ext-workspace` 无管理端页面，完整清单见 [`llms.txt`](./llms.txt)），由核心通过 `import.meta.glob('@/modules/*/index.ts', { eager: true })` 按开关发现装配，移除目录或关闭开关即可经 Vite Tree-shaking 自动剥离零残留。
- **核心布局与单例扩展总线**：
  - `AdminLayout.vue` 主动 `provide(ATENG_PRO_LAYOUT_KEY)` 与 `provide(SOLID_LAYOUT_TABS_KEY)` 复用底座栏件并开放最大化/页签控制；
  - 所有脱离开组件 `setup()` 的认证、租户或 HTTP 调用强制显式传入 `adminAuthManager`、`adminTenantManager` 与 `adminHttpClient` 三单例，并统一设置 `superAdminRoles: ['super_admin']`；
  - `DictManager` 对外通过 `setupDictManager` 同步装配 `setProvider` 与 `setBatchProvider` 双轨扩展点。

### 6.2 非功能底线与全量离线测试基线
- **类型安全与样式隔离**：Strict TS（零 `any`、雪花 ID 全量 `string`）、TailwindCSS v4 禁 Preflight、全站零硬编码 Hex 色值，受 [`tests/styles/themeTokens.spec.ts`](./tests/styles/themeTokens.spec.ts) 与 [`tests/styles/atengUiScopedHash.spec.ts`](./tests/styles/atengUiScopedHash.spec.ts) 自动化守卫。
- **1440px 列宽预算与隔离测试门禁**：所有列表页受 [`tests/components/TableColumnBudget.spec.ts`](./tests/components/TableColumnBudget.spec.ts) 守卫列宽预算与三按钮操作列；Vitest 26 个离线测试套件（[`tests/setup.ts`](./tests/setup.ts)）在每次用例前后重置 Storage、`DictManager`、`WeakMap` 与租户态，全量离线执行无需外部 Mock 服务。

### 6.3 规范与架构文档导航

- 独立开发行为准则：[`AGENTS.md`](./AGENTS.md)
- 跨端通信契约（同步副本）：[`docs/agents/contracts.md`](./docs/agents/contracts.md)
- 底层零补丁与跨仓联调门禁 SOP（同步副本）：[`docs/agents/foundation-first-gate.md`](./docs/agents/foundation-first-gate.md)
- 编码、架构拆解与注释规范（同步副本）：[`docs/agents/coding-standards.md`](./docs/agents/coding-standards.md)
- 文档 1:1 保真规范（同步副本）：[`docs/agents/documentation-specification.md`](./docs/agents/documentation-specification.md)
- 混合样式与 `ateng-ui` 接入守则：[`docs/agents/styling-and-ateng-ui.md`](./docs/agents/styling-and-ateng-ui.md)
- 前端 AI 全景索引：[`llms.txt`](./llms.txt)
- 前端领域词汇表：[`CONTEXT.md`](./CONTEXT.md)
- 前端架构决策记录：[`docs/adr/README.md`](./docs/adr/README.md)
- 工程结构与路由权限规范：[`docs/specs/frontend-architecture-and-conventions.md`](./docs/specs/frontend-architecture-and-conventions.md)
- 页面视图、动态路由与 Store 规格：[`docs/specs/views-and-routes-spec.md`](./docs/specs/views-and-routes-spec.md)

---

## 7. 环境变量、多环境矩阵、错误码附录与开源协议

### 7.1 环境变量与多环境矩阵

| 环境变量            | 默认值 / 生效环境                           | 用途与防呆规则                                      |
| :------------------ | :------------------------------------------ | :-------------------------------------------------- |
| `VITE_APP_TITLE`    | `Ateng Solid 管理后台`（全环境）            | 页面标题覆盖变量（构建插件 `createBrandHtmlPlugin` 优先读取 `VITE_APP_TITLE` 注入 `<title>`，未设置时回退 `BRAND_CONFIG.appTitle`；站内 Brand Lockup 统一由 [`src/config/brand.ts`](./src/config/brand.ts) 与 `BrandLogo` 呈现） |
| `VITE_PORT`         | `28000`（仅 `.env.development`/`.env.local`） | Vite 本地开发与预览（`preview`）服务监听端口       |
| `VITE_API_BASE_URL` | `""`（全环境留空走同域 `/admin/**`）        | 接口请求基地址（独立网关域名时在构建期注入）        |
| `VITE_API_TIMEOUT`  | `15000`（全环境，毫秒）                     | 全局请求超时；非法值由 `resolveApiTimeoutMs` 兜底 `15000` |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:28100`（仅开发与 `.local`） | Vite `/admin` 代理目标（已同步配 `timeout`/`proxyTimeout: 120_000ms`） |

### 7.2 全局 HTTP / 业务错误码分流速查

| 错误码 / 类型 | 拦截行为与页面协同处理 |
| :--- | :--- |
| **`isAbortError(err)`** | 切页或会话到期中止的残留请求，静默忽略不弹错 |
| **`401` / 已认证态 `101005`** | 经防重入锁与 2s 冷却期触发 `triggerSessionExpired`，取消在途请求、清空认证/路由/字典与置租户 `'0'` 后跳 `/login`（登录时重置冷却） |
| **`100002`** | 超管跨租户切换至失效租户时自动回退 `'0'`、2s 节流提示并刷新 `/info`+`/routes` 回 `/dashboard`，**不注销平台超管会话** |
| **`101004`** | 登录页防爆破锁定，透传 `LoginLockDetailVO { lockType, remainSeconds }` 驱动 `IP` / `ACCOUNT` 分型倒计时 |
| **`403`** | 提示无权限文案并保留当前壳；零菜单账户跳 `/403` 防死锁 |
| **`429` / `40003`** | 限流或 `@Idempotent` 防重拦截，2s 节流合并 Warning |
| **`500` / `502` / `503` / `504` / 断网超时** | 清洗英文报文并按 2s 节流合并提示（附 `traceId` 复制）；表单弹窗/抽屉横幅改由 `resolveContextualErrorMessage` 内联承载 |

- 多环境文件职责：`.env.development` 与 `.env.production` 已由 `.gitignore` 精准放行入库（严格禁止写入凭据），完整模板见 [`.env.example`](./.env.example)，本地个人覆盖仍放于被忽略的 `.env.local`；强类型定义位于 [`src/vite-env.d.ts`](./src/vite-env.d.ts)。
- 仓库采用 `main`（稳定只读）+ `dev`（活跃开发）双分支，提交流程详见 [贡献指南 (`CONTRIBUTING.md`)](./CONTRIBUTING.md)，安全漏洞披露详见 [安全策略 (`SECURITY.md`)](./SECURITY.md)。
- 基于 [Apache License 2.0](./LICENSE) 协议开源。
