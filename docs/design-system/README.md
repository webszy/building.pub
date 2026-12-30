# building.pub AI-Ready Design System v1

这是现有应用的主题、组合组件和发现协议，不是另一套 UI 框架。实际版本：Nuxt **4.6.4**、Nuxt UI **4.10.0**、Tailwind CSS **4.3.3**、Vue **3.5.45**。需求中的 Nuxt 4.5.2 已在前一轮升级，本阶段不降级或新增依赖。

## AI 的检索顺序

1. 阅读根目录 `AGENTS.md` 和 `registry/components.json`，按 name、purpose、keywords 检索。
2. 阅读对应 docs、源码、Props/Slots 和状态约定；存在 `.codegraph/` 时优先使用 CodeGraph。
3. 优先复用已有领域入口：AuthActions、AuthLoginPanel、BillingPlans、BillingCheckoutButton、BillingPaymentStatus。不要直接调用标记为 internal 的 Clerk 实现来重建流程。
4. 基础交互直接使用 Nuxt UI，例如 UButton、UInput、UForm、UModal、UTable、UPageHero、UPageCTA。不要为改类名创建 BaseButton、BaseCard 之类的转发组件。
5. 只有存在可重复的组合、语义结构或状态规则，才新增项目组件，同时补全 Registry、文档、展示和验证。

Registry 是开发工具读取的本地 JSON，不放在 public/，不从远端下载组件，不创建新 API。全部项目组件都要登记；注册表校验会检查漏登、错误的自动导入名称、Props/Slots 漂移、缺失文档和依赖版本漂移。

## 组件目录

| 名称 | 用途 | 文档 |
| --- | --- | --- |
| UiAsyncState | 请求之外的状态呈现、加载读屏提示、显式 retry 事件 | [AsyncState](components/async-state.md) |
| UiMetricGrid | dl 指标网格、0 值、响应式布局 | [MetricGrid](components/metric-grid.md) |
| UiPolicyDocument | 协议导航、标题、生效说明和分节正文 | [PolicyDocument](components/discovery.md#uipolicydocument) |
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

主题 ID 依次为 `bloom`（樱花晴空）、`breeze`（晴空微风）、`dew`（薄荷晨露）、`iris`（淡藤花海）和 `dark`（黑白夜幕）。四个浅色主题与一个中性深色主题共用组件和页面结构。

### 状态和首屏

- `shared/site-theme.ts` 维护主题列表、默认值和存储键。`nuxt.config.ts` 在 head 内同步执行初始化脚本，在绘制前写入 `html[data-theme]`。不读取系统明暗偏好。缺少偏好时使用 Bloom，旧 light 与无效值会尝试写回 bloom，dark 保留。
- `app/layouts/default.vue` 挂载时通过 `useSiteChrome().bindTheme()` 将根节点的值同步到 Nuxt 状态，监听跨标签页的 storage 事件。手动选择调用 `setTheme`，只更新状态、根节点和 localStorage 的 `site-theme`。禁用存储时，当前文档内的页面跳转仍保留选择。整页重载后无法持久化。
- 选择器使用 Nuxt UI 的 UDropdownMenu。颜色从根节点继承，Teleport 的登录弹窗、菜单、Toast 和错误页都可使用。切换时仅对颜色类属性做 200ms 过渡，减少动态效果时为 0ms。无须重建页面组件。

### 调色板

`app/assets/css/themes.css` 定义下表和派生语义变量。`main.css` 导入它并保留 `--ui-radius` 和容器宽度。`discovery.css` 映射 catalog 工具类，`app/app.config.ts` 设置 Nuxt UI 默认样式。主按钮底色由 Tailwind 的 `--background-color-catalog-primary` 指向 `--button`，`text-catalog-primary` 和 `--ui-primary` 仍读取深色强调文字。成功、错误、警告、信息使用独立语义色。

| 用途 | CSS 变量 | Bloom | Breeze | Dew | Iris | Dark |
|---|---|---|---|---|---|---|
| 页面 | `--background` | #FFFAFC | #F7FBFE | #F8FCFB | #FBF9FF | #101010 |
| 卡片与弹层 | `--card` | #FFFFFF | #FFFFFF | #FFFFFF | #FFFFFF | #1A1A1A |
| Hero | `--hero` | #FFF5F8 | #EDF8FF | #EBF9F5 | #F4F1FF | #272727 |
| 品牌 | `--brand` | #C57F9C | #659EC6 | #58A692 | #9483C4 | #EDEDED |
| 主按钮 | `--button` | #F5CFDA | #CBE8F8 | #C6EEE5 | #E1DAFA | #F1F1F1 |
| 按钮文字 | `--primary-foreground` | #60394A | #254D64 | #24574E | #503F78 | #171717 |
| 正文 | `--foreground` | #374052 | #324457 | #354A4E | #404159 | #F5F5F5 |
| 次要文字 | `--muted-foreground` | #636B7B | #5C6C7B | #586E70 | #686B80 | #B5B5B5 |
| 链接与强调 | `--primary` | #9C516E | #376F97 | #287864 | #715CA3 | #F5F5F5 |
| 高光 | `--highlight` | #B6DAF5 | #FFE1BD | #F9EAA8 | #BBECE4 | #EAEAEA |
| 标签 | `--accent` | #EAF5FF | #FFF2E3 | #E5F8F1 | #E2F7F4 | #303030 |
| 标签文字 | `--accent-foreground` | #40617C | #815B39 | #286855 | #366861 | #DCDCDC |
| 边框 | `--border` | #ECE6ED | #E0EDF5 | #DFEEE9 | #EBE7F4 | #373737 |

站点 Logo 采用 `_docs/logo_assets` 的模块化 b 和无标语字标。SiteBrand 复用 `public/media/brand-mark.svg` 图形，保留原始坐标、比例和字距。浅色下深色部分使用正文色，原绿色部分使用品牌色。Dark 的图形和字标均为白色。独立 SVG、favicon、Apple 触屏图标、分享图与 manifest 使用静态 Bloom 配色。第三方图片保留原色。

### 新增一个浅色主题

1. 在 `shared/site-theme.ts` 的 `siteThemes` 中加入小写 ID，保留 bloom 首位。菜单按数组顺序渲染英文名，并自动参与恢复、持久化和同步。
2. 在 `themes.css` 添加对应的 `[data-theme="…"]`，提供上表 13 个值。双色预览自动取品牌和高光色。
3. 更新表格，运行 `node --experimental-transform-types --test scripts/site-theme.test.mjs`、注册表和设计系统测试，在桌面和手机浏览器检查菜单、对比度与刷新。

不要引入全局 `.container`、`.card`、`.error` 或无作用域的排版规则。已有业务组件保持原有事件绑定、请求和付款逻辑。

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

最后一条仅在本地打包，不部署或迁移数据库。`pnpm preview:worker` 会先构建再启动本地 Worker；按需使用它检查首页、`/pricing` 跳回首页、法律页和开发展示页 404。`pnpm deploy` 不属于此验证流程。

组件测试编译真实 SFC 并在 Vue SSR 中隔离 Nuxt UI primitives，检查自己的状态和 slots；不会把 mock 测试当作 Nuxt UI 的真实浏览器兼容性证据。Registry 测试包含缺失文件、路径越界／符号链接、重复名称、Props/Slots 漂移和漏登。完整应用集成以 typecheck、实际构建和本地运行检查为准。

审查记录见 [audit.md](audit.md)，本轮实际验证结果见 [validation.md](validation.md)。
