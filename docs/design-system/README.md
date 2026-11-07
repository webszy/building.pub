# building.pub AI-Ready Design System v1

这是现有应用的主题、组合组件和发现协议，不是另一套 UI 框架。实际版本：Nuxt **4.6.4**、Nuxt UI **4.10.0**、Tailwind CSS **4.3.3**、Vue **3.5.45**。需求中的 Nuxt 4.5.2 已在前一轮升级，本阶段不降级或新增依赖。

## AI 的检索顺序

1. 阅读根目录 `AGENTS.md` 和 `registry/components.json`，按 name、purpose、keywords 检索。
2. 阅读对应 docs、源码、Props/Slots 和状态约定；存在 `.codegraph/` 时优先使用 CodeGraph。
3. 优先复用已有领域入口：AuthActions、AuthLoginPanel、BillingPlans、BillingCheckoutButton、BillingPaymentStatus、BillingAccount。不要直接调用标记为 internal 的 Clerk 实现来重建流程。
4. 基础交互直接使用 Nuxt UI，例如 UButton、UInput、UForm、UModal、UTable、UPageHero、UPageCTA。不要为改类名创建 BaseButton、BaseCard 之类的转发组件。
5. 只有存在可重复的组合、语义结构或状态规则，才新增项目组件，同时补全 Registry、文档、展示和验证。

Registry 是开发工具读取的本地 JSON，不放在 public/，不从远端下载组件，不创建新 API。全部项目组件都要登记；注册表校验会检查漏登、错误的自动导入名称、Props/Slots 漂移、缺失文档和依赖版本漂移。

## 组件目录

| 名称 | 用途 | 文档 |
| --- | --- | --- |
| UiAsyncState | 请求之外的状态呈现、加载读屏提示、显式 retry 事件 | [AsyncState](components/async-state.md) |
| UiMetricGrid | dl 指标网格、0 值、响应式布局 | [MetricGrid](components/metric-grid.md) |
| UiDetailList | 键值详情、缺失值、长文本、自定义值 | [DetailList](components/detail-list.md) |
| MarketingFeatureGrid | 首页提取的功能卡片网格、卡片操作和状态 | [FeatureGrid](components/feature-grid.md) |
| MarketingFaqSection | 带标题的 FAQ、原生 Accordion、状态和支持信息 | [FaqSection](components/faq-section.md) |

名称遵循 Nuxt 目录前缀：`app/components/ui/AsyncState.vue` 自动导入为 `UiAsyncState`，marketing 同理。类型定义在 `app/types/design-system.ts`；不用为每个组件手动导入。

```vue
<script setup lang="ts">
import type { ContentStatus, FeatureItem } from '~/types/design-system'

const status = ref<ContentStatus>('ready')
const features: FeatureItem[] = [
  { id: 'workspace', title: 'Your workspace', description: 'Keep your work in one place.' },
]
</script>

<template>
  <MarketingFeatureGrid label="Product features" :items="features" :status="status" />
</template>
```

## 状态约定

- `ready`：显示当前内容；列表为空时自动进入 empty。非 ready 状态不会显示旧的数据 slot。
- `loading`：骨架默认遵守 reduced motion，并有 role=status / aria-busy 提示。
- `empty`：原生 UEmpty，说明暂无内容。
- `error`：原生 UAlert 和安全文案。错误对象、堆栈、上游 URL 或密钥不能直接传给组件。
- 组件不 fetch、不修改登录状态、不判断支付权益。只有 UiAsyncState 提供可选重试事件；业务请求和数据恢复由调用方管理。

## 主题与样式

`app/app.config.ts` 是语义颜色和组件默认样式入口：primary=blue、secondary=slate、success=emerald、info=sky、warning=amber、error=red、neutral=slate。Button 默认 primary/solid/md，Card 默认 outline，Alert 默认 info/soft。这些字段已对照安装包类型和生成的主题核实。

圆角通过 Nuxt UI 官方 CSS 变量 `--ui-radius: 0.5rem` 定义在 `app/assets/css/main.css`，app.config 中组件的 rounded-md/rounded-lg 消费它；不虚构 Nuxt UI 未支持的 ui.radius 配置。容器宽度沿用 1080px。原站布局使用 `bp-*` 类名，色彩引用 `--ui-*` 语义变量；新组合组件使用 Tailwind 语义 utilities，例如 text-muted、text-highlighted、border-default。

不要重新引入全局 `.container`、`.card`、`.error`、h1、p、table 样式。已有业务组件仅迁移展示类名，原有事件绑定、ClientOnly、请求和付款逻辑保持原样。本阶段仍沿用项目关闭 color-mode 的设置，不承诺完整暗色模式。

## 本地展示与生产边界

```sh
pnpm dev
# http://localhost:3000/__dev/design-system
```

展示页有 ready/loading/empty/error 切换、重试交互、可选 slots、原生按钮状态和主题颜色，全部是本地 fixture 数据，不调用 API。可在 375px 和桌面宽度检查布局，用 Tab/Enter/Space 检查状态按钮和 FAQ。

`dev/design-system.vue` 位于 app/pages、public 和 server 之外。`modules/design-system.ts` 是本地 Nuxt 模块，只有 `nuxt.options.dev === true` 时才注册路由；不依赖可被运行环境误开的 public flag，也不在生产隐藏一个仍可访问的页面。生产构建后必须通过输出扫描，另用 Worker 预览确认该 URL 返回 404。

## 校验命令

```sh
pnpm registry:check
pnpm test:design-system
pnpm test:unit
pnpm lint
pnpm typecheck
pnpm build
pnpm design-system:check-production
pnpm exec wrangler deploy --dry-run --outdir /tmp/building-pub-worker-check
```

最后一条仅在本地打包，不部署或迁移数据库。`pnpm preview:worker` 会先构建再启动本地 Worker；按需使用它检查首页、定价、法律页和开发展示页 404。`pnpm deploy` 不属于此验证流程。

组件测试编译真实 SFC 并在 Vue SSR 中隔离 Nuxt UI primitives，检查自己的状态和 slots；不会把 mock 测试当作 Nuxt UI 的真实浏览器兼容性证据。Registry 测试包含缺失文件、路径越界／符号链接、重复名称、Props/Slots 漂移和漏登。完整应用集成以 typecheck、实际构建和本地运行检查为准。

审查记录见 [audit.md](audit.md)，本轮实际验证结果见 [validation.md](validation.md)。
