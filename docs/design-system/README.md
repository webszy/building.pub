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

主题 ID 依次为 `bloom`（樱花晴空）、`breeze`（晴空微风）、`dew`（薄荷晨露）、`iris`（淡藤花海）、`classic`（原版浅色）和 `dark`（黑白夜幕）。六套主题共用组件和页面结构。

### 状态和首屏

- `shared/site-theme.ts` 维护主题列表、默认值和存储键。`nuxt.config.ts` 在 head 内同步执行初始化脚本，在绘制前写入 `html[data-theme]` 和浏览器的 `theme-color`。不读取系统明暗偏好。缺少偏好时使用 Bloom，旧 light 与无效值会尝试写回 bloom，dark 保留。
- `app/layouts/default.vue` 挂载时通过 `useSiteChrome().bindTheme()` 将根节点的值同步到 Nuxt 状态，监听跨标签页的 storage 事件。手动选择调用 `setTheme`，同步更新状态、根节点、浏览器主题色和 localStorage 的 `site-theme`。禁用存储时，当前文档内的页面跳转仍保留选择。整页重载后无法持久化。
- 选择器使用 Nuxt UI 的 UDropdownMenu。颜色从根节点继承，Teleport 的登录弹窗、菜单、Toast 和错误页都可使用。切换时仅对颜色类属性做 200ms 过渡，减少动态效果时为 0ms。无须重建页面组件。

### 调色板

`app/assets/css/themes.css` 定义下表和派生语义变量。`main.css` 导入它并保留 `--ui-radius` 和容器宽度。`discovery.css` 映射 catalog 工具类，`app/app.config.ts` 设置 Nuxt UI 默认样式。主按钮底色由 Tailwind 的 `--background-color-catalog-primary` 指向 `--button`，`text-catalog-primary` 和 `--ui-primary` 仍读取深色强调文字。成功、错误、警告、信息使用独立语义色。

全站页面底色由 `--bp-page-bg` 控制，`html`、`body` 和默认布局的 `.discovery-shell` 共用它。`themes.css` 从 `shared/page-background.css` 引入四套浅色的页面底色，Classic 和 Dark 回退到 `--background`。新页面的内容外层保持透明。目录筛选控件和表头继续通过 `bg-catalog-background` 使用原有的 `--background`。

独立的发布通知确认页使用同一份页面背景 CSS，在文档头部只读主题偏好。此页没有 Nuxt 布局，Classic 和 Dark 仍使用原有白底。

Bloom、Breeze、Dew 和 Iris 共用白色卡片与页头、#303A46 正文、#616B77 辅助文字、#E7E9ED 分隔线和 #E7EAF0 卡片边框。标签为 #F4F6F9 底配 #556478 字。项目卡、作者卡和重点搜索框使用双层阴影，主层不透明度 9%。主按钮底为已混入 56% 白色的最终色值。仅首页投稿入口用 107° 渐变，10% 处为 #FDFDFE，后两处色值见表。

| 主题 | 页面底色 | 主按钮底 | 按钮文字 | 按钮边框 | 深强调色 | 渐变 70% | 渐变 100% |
|---|---|---|---|---|---|---|---|
| Bloom | #FCFAFB | #FBD7E4 | #513646 | #EDC6D8 | #8F506B | #F8F5F8 | #F1F6FA |
| Breeze | #F9FBFD | #C4E0F0 | #23465B | #B0D1E6 | #376A8E | #F2F6FA | #F6F7F7 |
| Dew | #F8FBFA | #BDE2D8 | #234D4A | #A8D3CB | #2A7262 | #F1F6F7 | #F6F7F5 |
| Iris | #FBFAFD | #DAD2EF | #453B6A | #C8C1E4 | #6A5999 | #F4F4F9 | #F2F7F9 |

Classic 使用 #FAFAFA 背景、95% 白色页头和黑色双层阴影。首页投稿入口和提交页的投稿主按钮采用 #F97317 橙底白字，纸飞机使用同色描边和橙白折面。其他橙色按钮保持 #F97316 底和 #1B1B1E 深色字，文字链接用 #C2410C，蓝底白字只用于登录入口。Dark 保持 #101010 页面底色、#1A1A1A 卡片和原有中性按钮、阴影与动效。两者均不使用首页渐变。

站内首页链接使用 [SiteBrand](components/discovery.md#sitebrand) 的 A 款悬浮积木标志。字标显示小写 building，链接名称为 building.pub。`main.css` 从 `public/Building-Brand-Kit/` 引入 `web/brand.css` 和 `motion/brand-motion.css`，使用现有 `data-theme` 为主体、方块和字标分别提供 `--building-a`、`--building-b` 和 `--building-ink`。HTML 通知邮件使用同一资源包的静态 `email/logo-bloom@3x.png`，显示尺寸为 135 × 32 px。favicon、Apple 触屏图标、分享图和 manifest 保持原有静态资源。

### 新增一个浅色主题

1. 在 `shared/site-theme.ts` 的 `siteThemes` 中加入小写 ID，保留 bloom 首位。菜单按数组顺序渲染英文名，并自动参与恢复、持久化和同步。
2. 在 `themes.css` 添加对应的 `[data-theme="…"]`，明确选用共用或独立的表面色、阴影和按钮变量。双色预览取 Logo 主体与积木色。同步检查 `themeColor` 的返回值。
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
