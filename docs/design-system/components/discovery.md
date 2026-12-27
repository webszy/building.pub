# 项目与工具目录组件

`app/app.vue` 和错误页明确使用 `app/layouts/default.vue`。布局统一提供 `SiteSidebar`、`SiteHeader`、`SiteFooter` 和 `SiteSearchDialog`，页面只渲染内容。所有路由沿用首页的响应式留白，左侧为 `--page-inset`，右侧为其两倍。桌面端以 1320px 为计算基准，表单和长文在主内容区内保留阅读宽度。页面使用 `catalog-*` 主题、Inter 字体和 Lucide 图标。

首页、全站搜索、项目目录和开发者主页统一链接到 `/product/:slug`。旧地址 `/tools/:slug` 和 `/products/:slug` 重定向到同一个详情页。详情优先使用已发布数据。没有可用的 API 记录时，只对精选目录中 slug 完全匹配的条目展示静态资料，隐藏缺失的官网、预览、阶段和认领信息。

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

首页默认展示三位开发者、六个项目和四条最近收录。快捷入口和分类按钮只筛选 Projects，空结果时保留其他区域。首页示例人物、项目关联和相对时间来自 `app/data/discover-home.ts`，不代表真实认领或收录记录。无 Props 或插槽。

开发者卡片右侧从上到下展示 GitHub、X（@）和个人网站图标。地址由每位开发者的 `links` 提供。地址为空时不渲染 `href`，底部项目入口独立跳转。

```vue
<HomeDirectory />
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

仅在首页展示。默认选择 Project，点击 Continue 或按回车进入 `/submit`。有输入时通过 `projectUrl` 查询参数预填项目地址，留空则直接打开提交页。Project 和 Builder 分别保留本地输入。Builder 的 Continue 以及 Prompt、MCP、CLI 仍为预留入口。无 Props 或插槽。

```vue
<HomeSubmissionCard />
```

## HomeToolCard

Discover 首页项目卡片。链接到 `/product/:slug`，仅精选项目展示 Sparkles，无插槽。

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

返回首页的品牌链接


```vue
<SiteBrand />
```

## SiteFooter

全站品牌页脚由默认布局渲染一次。底部版权行右侧依次放置 Privacy policy、Terms of service 和 Refund policy。窄屏时链接换行，保持右对齐。

启用 AdsManager 且配置平台 ID 后，客户端在页脚显示 Privacy choices。展开后可分别授权或撤回已配置的 Google Analytics 和 X，默认关闭。浏览器拒绝保存偏好时显示提示。本地可按 [模块指南](../../../ads/README.md) 使用开发环境调试。


```vue
<SiteFooter />
```

## SiteHeader

全站搜索、主题、侧栏开关和账户入口。侧栏开关位于搜索框左侧。桌面端展开侧栏时，开关位于侧栏品牌旁，搜索框与正文共用 `--page-inset`。登录页直接展示登录面板，其他页面复用 AuthActions。项目目录的 ⌘K / Ctrl+K 保留给项目筛选，全站搜索可从页头打开。


```vue
<SiteHeader />
```

## SiteSearchDialog

按关键词查找精选目录项目，选中后进入统一的项目详情页。


```vue
<SiteSearchDialog />
```

## SiteSidebar

Discover 分组按顺序提供 Home、Discover、Directory 和 Builders 四个导航入口。下方的 Topics & Stacks 分组展示六个主题及对应的 Lucide 图标。主题在桌面和移动端均为静态列表，不参与路由跳转或选中状态。

全站路由导航与移动端菜单。公开入口使用 Lucide 图标，项目和工具详情选中 Directory，开发者详情选中 Builders。后台路由由原有中间件保护，不提供公共入口。桌面端共用展开状态，移动端点击遮罩、按 Esc 或切换页面可关闭菜单。无 Props 或插槽。

```vue
<SiteSidebar />
```

## DiscoverFeed

`/discover` 的项目网格。必填的 `projects` 是按展示顺序排列的 DiscoverProject 数组，`liked` 是已点赞 ID 的只读集合，`loading` 和 `hasMore` 分别表示正在追加和仍有下一页。无插槽。网格根据自身宽度在 700px、1080px 切换为两列、三列。

组件将卡片操作转成带项目 ID 的 `like`、`hide` 事件。接近布局内滚动区底部或手动加载时发出 `load-more`，追加期间保留已有卡片并展示骨架。空列表显示 Reset filters，点击发出 `reset`。开发模式下可在 `/__dev/design-system` 查看卡片、筛选及 loading、empty 状态。

```vue
<script setup lang="ts">
const { projects, liked, loading, hasMore, toggleLike, hide, loadMore, resetFilters } = useDiscoverFeed()
</script>

<template>
  <DiscoverFeed
    :projects="projects" :liked="liked" :loading="loading" :has-more="hasMore"
    @like="toggleLike" @hide="hide" @load-more="loadMore" @reset="resetFilters"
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

整卡采用 5:4，最小高度 230px。必填的 `project` 是 DiscoverProject，`liked` 是当前用户的点赞状态，可选的 `eager` 仅用于首屏封面。无插槽。按钮分别发出无参数的 `like` 和 `hide`。仅当 claimStatus 为 claimed 且资料有效时展示 Builder，未认领时显示 Unclaimed Builder。仅有已知详情地址时提供链接，其他演示项通过 Toast 提示。

```vue
<script setup lang="ts">
const { projects, liked, toggleLike, hide } = useDiscoverFeed()
const first = computed(() => projects.value[0])
</script>

<template>
  <DiscoverProjectCard v-if="first" :project="first" :liked="liked.has(first.id)" eager @like="toggleLike(first.id)" @hide="hide(first.id)" />
</template>
```

`app/data/discover-feed.ts` 隔离演示数据。前六个 Logo 和各项目界面为本地绘制，其余 Logo 取自静态目录或使用缺图图标。Harbor Desk 与 Trailbook 界面采用 Unsplash 的[森林](https://images.unsplash.com/photo-1511884642898-4c92249e20b6)与[山谷](https://unsplash.com/photos/snow-capped-mountains-with-valley-and-forest-Bkci_8qcdvQ)背景。头像缩略图来自 `app/data/discover.ts` 和 `app/data/builder-profiles.ts` 的示例肖像。演示中的署名、认领与排序只用于本页面。未来在 `useDiscoverFeed` 中替换本地列表、分页和反馈处理，并把接口数据映射成卡片需要的字段。
