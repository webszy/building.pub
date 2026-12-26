# 项目与工具目录组件

新版项目入口为 `/` 和 `/directory`，详情为 `/product/:slug`。精选工具入口为 `/discover`，列表为 `/products`，详情为 `/tools/:slug`。工具页面使用 discovery 布局。

## BillingAccount

查看余额、支付记录与额度变动


```vue
<BillingAccount />
```

## CategoryCard

分类产品数与筛选入口

- `category` (DirectoryCategoryCard) 分类与产品数

```vue
<CategoryCard :category="category" />
```

## DirectoryProjectDirectory

浏览和筛选已发布项目


```vue
<DirectoryProjectDirectory />
```

## HomeDirectory

精选工具、分类与常见问题


```vue
<HomeDirectory />
```

## HomeFeaturedBuilders

推荐开发者


```vue
<HomeFeaturedBuilders />
```

## HomeHero

首页介绍与提交入口


```vue
<HomeHero />
```

## HomeScrollIndicator

向下滚动提示


```vue
<HomeScrollIndicator />
```

## HomeStats

项目目录统计


```vue
<HomeStats />
```

## HomeProjectCard

已发布项目摘要与链接

- `project` (ProjectPublic) 已发布项目

```vue
<HomeProjectCard :project="project" />
```

## HomeProjectGrid

首页最新项目列表


```vue
<HomeProjectGrid />
```

## HomeToolCard

精选工具摘要

- `tool` (DirectoryTool) 精选工具

```vue
<HomeToolCard :tool="tool" />
```

## LayoutAppFooter

站点页脚与协议链接


```vue
<LayoutAppFooter />
```

## LayoutAppHeader

站点导航与侧栏开关

- `open` (boolean) 侧栏是否展开

```vue
<LayoutAppHeader :open="open" />
```

## LayoutAppSidebar

项目与工具目录导航

- `open` (boolean) 侧栏是否展开

```vue
<LayoutAppSidebar :open="open" />
```

## ProductCard

工具介绍与分类

- `product` (DirectoryProduct) 目录工具
- `categoryLabel` (string) 分类名称

```vue
<ProductCard :product="product" :categoryLabel="categoryLabel" />
```

## ProductCategoryFilter

按分类筛选工具

- `categories` (DirectoryCategory[]) 可用分类
- `active` (string) 当前分类标识

```vue
<ProductCategoryFilter :categories="categories" :active="active" />
```

## ProductGrid

工具卡片网格

- `products` (DirectoryProduct[]) 筛选后的工具
- `categories` (DirectoryCategory[]) 可用分类

```vue
<ProductGrid :products="products" :categories="categories" />
```

## ProductSortSelect

选择工具排序方式

- `sort` (ProductSort) 当前排序方式
- `featuredAvailable` (boolean) 是否允许精选排序

```vue
<ProductSortSelect :sort="sort" :featuredAvailable="featuredAvailable" />
```

## SiteBrand

返回首页的品牌链接


```vue
<SiteBrand />
```

## SiteFooter

工具目录页脚


```vue
<SiteFooter />
```

## SiteHeader

工具搜索与主题开关


```vue
<SiteHeader />
```

## SiteSearchDialog

按关键词查找工具


```vue
<SiteSearchDialog />
```

## SiteSidebar

工具目录与使命页导航


```vue
<SiteSidebar />
```
