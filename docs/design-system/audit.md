# 第一阶段 UI 审查

## 现有可复用实现

- `app/app.vue` 已有 UApp、NuxtRouteAnnouncer、共享 AuthLoginModal 和 layout，无需新增全局 provider。
- `app/components/auth/` 已封装 Clerk 配置、登录状态、UserButton、安全登录返回地址和全局弹窗，是可复用的领域入口。
- `app/components/billing/` 已封装商品、购买、支付轮询和账单显示；不将通用组件侵入其数据和状态管理。
- 首页的三个相同 article 卡片可以提取为 MarketingFeatureGrid，保留原内容和 CTA 点击／路由行为。
- Nuxt UI 已提供 Button、Card、Empty、Alert、Skeleton、Accordion、PageHero、PageCTA、Table 等，无需重复开发这些 primitives。

## 样式问题与处理

- 原 `.container` 与 Tailwind 容器类同名；`.card`、`.error`、`.nav` 等泛化类容易跨页面污染。改为 bp-*，所有既有静态模板引用同步迁移。
- 原 h1、h2、p、table、th、td 的全局规则会影响 Nuxt UI 内部语义元素。改为 bp-title、bp-heading、bp-copy、bp-table 下的局部规则。
- 原蓝、灰、红 hex 和 white 颜色分散；改用 Nuxt UI 语义变量，主色保持原页面蓝色意图，背景和布局保持原结构。
- 全局字体、body 背景和基础 focus 规则放在 Tailwind base layer，组件 utilities 可以正常覆盖。
- `nuxt.config.ts` 已启用 @nuxt/ui、CSS 导入、Cloudflare module preset 和条件 Clerk 模块；保留这些选项，追加本地 modules/design-system.ts 注册开发模式页面。Nuxt 4 的 srcDir 为 app，根目录 modules 不依赖自动扫描，显式登记确保开发页面实际可用。

## 第一版组件选择

1. UiAsyncState：多个现有区域已有 Loading/Error/Empty 展示，提取纯展示规则，保留业务现状。
2. UiMetricGrid：账户余额类汇总数据需要统一语义和 0 值处理，供后续多个指标展示复用。
3. UiDetailList：只读账户／商品／项目详情的键值展示，不替代原生 Table。
4. MarketingFeatureGrid：直接提取首页已有的功能卡片网格，已经接入生产首页。
5. MarketingFaqSection：组合标题、内容状态和原生可访问 Accordion；不自制折叠交互。

除首页网格以外，不为了制造使用次数而改造现有登录和账单组件。其余组合组件在本地展示和测试中提供完整示例。

## 受保护边界

没有新增远端运行依赖、框架、npm 包、monorepo、API 或数据迁移。Clerk、Creem、D1、商品定义、登录目的地、幂等键、付款和轮询行为保持原样。`_docs/stitch_design/` 现有设计资料不在本阶段修改范围内。
