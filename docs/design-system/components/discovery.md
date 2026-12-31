# 项目与工具目录组件

`app/app.vue` 和错误页明确使用 `app/layouts/default.vue`。布局统一提供 `SiteSidebar`、`SiteHeader`、`SiteFooter` 和 `SiteSearchDialog`，页面只渲染内容。正文默认沿用首页的响应式留白，左侧为 `--page-inset`，右侧为其两倍。`/login` 使用对称留白，在滚动条占用宽度时为两侧预留相同空间。桌面端以 1320px 为计算基准，表单和长文在主内容区内保留阅读宽度。页面使用 `catalog-*` 主题、Inter 字体和 Lucide 图标。

首页、全站搜索、项目目录和开发者主页统一链接到 `/product/:slug`。旧地址 `/tools/:slug` 和 `/products/:slug` 重定向到同一个详情页。详情只显示已发布的 API 数据。查不到时返回 404，失败时显示重试。公开署名链接到 /builder/:slug，认领状态单独展示。

## BillingAccount

查看余额、支付记录与额度变动


```vue
<BillingAccount />
```

## DirectoryProjectDirectory

浏览和筛选已发布项目


```vue
<DirectoryProjectDirectory />
```

## HomeDirectory

首页通过 `useDiscoverFeed(true)` 从 Discover 加载公开署名和最多九个新项目。Builder Spotlight 按 UTC 日期轮转，在候选集合稳定时每位作者每轮展示一次，只有一件作品也有机会出现在首位。其余候选优先展示近七天作品曝光较少的作者。Meet another 在当日候选中切换，只有一位时显示 All builders。优先展示最近有截图的作品，最多附两件其他作品。下方 Builders to discover 排除当前展示的作者，最多显示三位。

分类只影响 New Projects。作者署名链接到个人主页，未署名的项目改为显示分类。View all 携带所选分类进入 Discover 的 New 标签。沿用隐藏、撤销和回到前台重验。无 Props 或插槽。

```vue
<HomeDirectory />
```

## HomeBuilderIllustration

`HomeDirectory` 在首页主标题与副标题之间使用这张内联 SVG，展示创作者、手机 App 和 Web SaaS。插画随根元素主题换色，宽度由所在栏控制。图片仅作装饰，读屏用户通过独立的标题和副标题了解内容。无 Props 或插槽。

```vue
<HomeBuilderIllustration />
```

## HomeProjectCover

必填的 `project` 提供公开作品的 id、slug 和 coverUrl。可选 `spotlight` 提升代表作品的图片优先级，`eager` 用于新项目首行。其它封面延迟加载。缺图或加载失败时按 slug 分配站内插画。父元素负责尺寸、链接与可访问名称，切换作品时按 id 重建，沿用已有的可见曝光和同意机制。无插槽。

```vue
<HomeProjectCover :key="project.id" :project="project" spotlight />
```

## HomeBuilderAvatar

在开发者和项目卡片中复用同一张头像与裁切方式。服务端先展示姓名首字母，挂载后加载图片，加载失败时回退到首字母。头像旁需展示作者姓名。无插槽。

- `builder` (HomeProjectBuilder) 必填，作者名称和头像信息。

```vue
<script setup lang="ts">
import { homeBuilders } from '~/data/discover-home'
</script>

<template>
  <div v-for="builder in homeBuilders" :key="builder.name">
    <HomeBuilderAvatar :builder="builder" class="size-16" />
    {{ builder.name }}
  </div>
</template>
```

## HomeSubmissionCard

首页只展示一张投稿卡片。展开标题可在 Project 和 Builder 间切换，并查看 `/terms` 和 `/privacy`。下方的分段控件切换投稿方式，支持方向键。切换方式不跳转或提交，两个投稿对象的网址分别保存在当前组件内，刷新后回到 Project URL。无 Props 或插槽。

选中 Project URL 或 Builder URL 时，点击按钮或按回车进入 `/submit`。Project 通过 `projectUrl` 预填项目地址，Builder 通过 `type=builder` 和 `profileUrl` 预填公开来源。留空可直接进入对应的投稿流程。校验、资料提取和最终确认均在投稿页处理。

选中 AI Agent 时显示 Copy prompt、MCP 和 API。Copy prompt 复制与 `/mcp` 相同的通用提示词，不带入表单信息。AI 用用户的语言逐项询问投稿类型、网址和 Builder 公开信息，提交前分别确认草稿和参与声明。复制成功显示 Copied! 约两秒，失败时展示可手动复制的完整提示词及 `/mcp#prompt` 链接。切换方式或对象会清除反馈。MCP 和 API 分别在新标签页打开 `/mcp` 和 `/mcp#api`。

```vue
<HomeSubmissionCard />
```

## HomeToolCard

紧凑项目卡片设计示例。链接到 `/product/:slug`，仅精选项目展示 Sparkles，无插槽。

- `tool` (DirectoryTool) 必填，目录项目。无 Logo 时显示占位图标。
- `builder` (HomeProjectBuilder) 可选，提供作者名和头像。头像加载失败时显示首字母，未关联作者时只展示分类。

```vue
<script setup lang="ts">
import { homeBuilders } from '~/data/discover-home'
import { directoryTool } from '~/data/directory'
</script>

<template>
  <HomeToolCard :tool="directoryTool('Harbor Desk')" :builder="homeBuilders[0]" />
  <HomeToolCard :tool="directoryTool('Bench Local')" />
</template>
```

## SiteBrand

返回首页的品牌链接。通栏页头与页脚复用 A 款 144 × 34 px 内联 SVG，取自 `public/Building-Brand-Kit/web/inline-logo.svg`。手机页头按可用空间等比缩小。链接提供唯一的可访问名称 building.pub，图形与小写 building 字标随根主题换色。无 Props 或插槽。

右上方块每 3.6 秒轻浮一次。鼠标悬停整个链接、键盘聚焦或触屏按下时，方块用 280 ms 贴合主体，离开后用 360 ms 回升。系统启用减少动效时保持静止。可在本地切换侧栏和主题，用 Tab 检查焦点环，再从图标滑到字标确认方块保持贴合。


```vue
<SiteBrand />
```

## UiPolicyDocument

协议页共用导航和生效说明。必填属性 `page` 取自 `shared/policies.ts`，可选路径为 `/privacy` 和 `/terms`。无参数插槽 `default` 放正文和带唯一 id 的二级标题。组件提供一级标题，只有 ready 状态，支持直接打开某一节。

```vue
<UiPolicyDocument page="/privacy">
  <h2 id="requests">Your privacy requests</h2>
  <p>Contact the site operator.</p>
</UiPolicyDocument>
```

## SiteFooter

全站品牌页脚由默认布局渲染一次。Privacy choices 提供默认关闭的站内统计选项，已配置的 GA4 使用同一统计授权，X 广告独立授权。底部版权行右侧依次放置 Privacy Policy、Terms of Service 和指向 `/privacy#requests` 的 Privacy requests。窄屏时链接换行，保持右对齐。

首访或同意记录失效时，客户端立即恢复现有授权状态，约 3 秒后显示 Cookie choices 卡片。卡片不遮罩页面、不锁定滚动、不自动抢焦点。桌面端宽 320px，距右侧和底部各 24px。窄屏两侧留 16px，底部避开安全区。页脚留出滚动空间，让链接可滚到卡片上方。

Accept all 和 Reject optional 立即应用。Manage preferences 在卡片内展开分类开关，修改仅在 Save choices 后生效。关闭或在卡片内按 Esc 不写入记录。页脚 Privacy choices 随时可直接进入分类设置，查看保存时间、修改或撤回，首次访问也无需等待。浏览器拒绝保存时显示本次访问有效的提示。无公开 Props 或插槽。

本地复测可用新浏览器会话打开首页，选择 Manage preferences → Site analytics → Save choices，刷新后从页脚打开设置，再选 Reject optional。即使没有外部广告配置也有站内统计选项。X 仅在配置后出现。按 [模块指南](../../../ads/README.md) 使用开发环境调试。

```vue
<SiteFooter />
```

## SiteHeader

全站搜索、主题、侧栏开关和账户入口。无 Props 或插槽。主题菜单固定在账户入口旁，窄屏只显示双色圆点。桌面和手机共用 Bloom、Breeze、Dew、Iris、Classic、Dark 六个选项，默认 Bloom。点击或用方向键和回车选择，Esc 或点击外部收起。菜单状态和主题切换均不更改页面路由。开发模式下可在 `/__dev/design-system` 页头切换并观察原生组件、弹层和各种状态。

页头横跨整个视口，独立于下方的侧栏和正文滚动区。左侧依次是 SiteBrand 和侧栏开关，桌面端这一组与侧栏共用 `--site-sidebar-width`。开关侧栏时，页头内所有控件都留在原位。小于 640px 时搜索框简化为搜索图标按钮。登录页直接展示登录面板，其他页面复用 AuthActions。项目目录的 ⌘K / Ctrl+K 保留给项目筛选，全站搜索可从页头打开。


```vue
<SiteHeader />
```

## SiteSearchDialog

按关键词查找已发布项目，选中后进入统一的项目详情页。打开后从 /api/projects 请求最多 8 项，区分加载、无匹配和查询失败，关闭或改词时取消旧请求。


```vue
<SiteSearchDialog />
```

## SiteSidebar

Discover 分组按顺序提供 Home、Discover、Directory 和 Builders。紧随其后的 Submissions 分组始终可见，首项 MCP & API 直接打开 `/mcp`。下方的 Topics & Stacks 分组展示六个主题及对应的 Lucide 图标。主题在桌面和移动端均为静态列表，不参与路由跳转或选中状态。

登录状态确认前及访客访问时，Submissions 还显示 Track submission。登录后隐藏此项，在 Submissions 下方单独显示 Workspace，包含 My listings 和 My submissions。退出后恢复访客入口。两种投稿查询入口均指向 `/submissions`，访客凭提交编号和私密查询码查看进度，登录用户还可浏览账号关联的提交。

全站路由导航与移动端菜单。公开入口使用 Lucide 图标，项目和工具详情选中 Directory，开发者详情选中 Builders。后台路由由原有中间件保护，不提供公共入口。无 Props 或插槽。

侧栏位于页头下方，宽度为 240px。桌面端从左侧滑入或滑出，正文同步伸缩。小于 1024px 时抽屉和遮罩仅覆盖页头下方，正文宽度不变。点击遮罩或按 Esc 会关闭抽屉并将焦点送回页头开关。点击开关或切换页面也会关闭抽屉。收起后侧栏退出键盘焦点顺序。滑动耗时 220ms，系统开启减少动态效果时直接切换。

```vue
<SiteSidebar />
```

## DiscoverFeed

`/` 和 `/discover` 的项目网格。必填的 `projects` 是按展示顺序排列的 DiscoverProject 数组，`error` 指示读取失败并提供重试，`loading` 和 `hasMore` 分别表示正在追加和仍有下一页。无插槽。网格根据自身宽度在 700px、1080px 切换为两列、三列。

组件将卡片操作转成带项目 ID 的 `hide` 事件。重试、接近布局内滚动区底部或手动加载时发出 `load-more`，追加期间保留已有卡片并展示骨架。空列表显示 Reset filters，点击发出 `reset`。开发模式下可在 `/__dev/design-system` 查看卡片、筛选及 loading、empty 状态。

```vue
<script setup lang="ts">
const { projects, error, loading, hasMore, hide, loadMore, resetFilters } = useDiscoverFeed()
</script>

<template>
  <DiscoverFeed
    :projects="projects" :error="error" :loading="loading" :has-more="hasMore"
    @hide="hide" @load-more="loadMore" @reset="resetFilters"
  />
</template>
```

## DiscoverFilters

必填的 `filters` 是已应用的 DiscoverFilters 对象。分类或阶段为空字符串时不限制该项。弹层打开时复制草稿，关闭时丢弃未应用的编辑。Apply 发出带新对象的 `apply`，Reset 发出 `reset`。无插槽。

```vue
<script setup lang="ts">
const { filters, resetFilters } = useDiscoverFeed()
</script>

<template>
  <DiscoverFilters :filters="filters" @apply="filters = $event" @reset="resetFilters" />
</template>
```

## DiscoverProjectCard

整卡采用 5:4，最小高度 230px。必填的 `project` 是 DiscoverProject，可选的 `eager` 仅用于首屏封面。可选的 `preview` 在投稿预览时禁用隐藏和曝光。无插槽。主区域进入项目，已核实的公开作者独立链接到主页，未认领也可署名。项目认领状态单独展示，未署名显示 No verified builder。投稿预览不显示认领状态。Not interested 发出 `hide`，由父级提供浏览器本地隐藏和撤销。没有点赞系统。开发示例允许缺少详情地址。

```vue
<script setup lang="ts">
const { projects, hide } = useDiscoverFeed()
const first = computed(() => projects.value[0])
</script>

<template>
  <DiscoverProjectCard v-if="first" :project="first" eager @hide="hide(first.id)" />
</template>
```

`app/data/discover-feed.ts` 隔离演示数据。前六个 Logo 和各项目界面为本地绘制，其余 Logo 取自静态目录或使用缺图图标。Harbor Desk 与 Trailbook 界面采用 Unsplash 的[森林](https://images.unsplash.com/photo-1511884642898-4c92249e20b6)与[山谷](https://unsplash.com/photos/snow-capped-mountains-with-valley-and-forest-Bkci_8qcdvQ)背景。头像缩略图来自 `app/data/discover.ts` 和 `app/data/builder-profiles.ts` 的示例肖像。演示中的署名、认领与排序仅用于开发模式设计系统，不上报曝光。
