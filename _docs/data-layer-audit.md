# building.pub 数据层只读审计

审计日期：2026-11-07。范围是当前工作区源码，只读。没有改代码、没有建表、没有跑 Migration、没有装依赖。

结论先说清楚：Directory、Builders、首页项目卡和 Submit 都还没有数据库。它们读的是 `app/data/*.ts` 里的常量，或页面里的写死文案。已有的 D1 + Drizzle 只服务 Clerk 用户同步和 Creem 账单，表名 `billing_products` 是积分包商品，不是目录里的 Project。

三份 Mock 用了同一批项目名，但作者、描述、分类和状态对不上。它们不能直接当种子数据。

## A. 当前架构概览

### 技术栈

| 项 | 证据 | 实际值 |
|---|---|---|
| 应用 | `package.json` | Nuxt `4.6.4`，Vue `3.5.45`，Vue Router `5.4.0` |
| UI | `package.json`、`nuxt.config.ts` | `@nuxt/ui` `4.10.0`，Tailwind `4.3.3`，`ui.fonts` 与 `ui.colorMode` 关闭 |
| 鉴权 | `package.json`、`nuxt.config.ts` | `@clerk/nuxt` `2.6.21`。只有 publishable key 和 secret 都非空时才加载模块 |
| 支付 | `server/utils/zBilling/`、`shared/billing-catalog.ts` | Creem 一次性积分包。`NUXT_CREEM_PAYMENT_ENABLED` 默认不是 `true` |
| ORM | `package.json`、`drizzle.config.ts` | `drizzle-orm` `0.45.2`，`drizzle-kit` `0.31.10`，dialect `sqlite` |
| Worker | `nuxt.config.ts`、`wrangler.jsonc` | Nitro preset `cloudflare-module`，Wrangler `4.114.0`，`compatibility_date` `2026-07-28`，`nodejs_compat` |
| 包管理 | `package.json` | pnpm `11.24.0`，Node `^22.22.3 \|\| ^24.15.0 \|\| >=26` |

`nuxt.config.ts` 的公开站点名默认仍是 `SaaS Starter`，`siteUrl` 默认 `http://localhost:3000`。`wrangler.jsonc` 的 Worker 名是 `nuxt-saas-starter`，`APP_ENVIRONMENT` 是 `development`。README 写明这是模板占位，不能当成 building.pub 已上线。

### 目录

- `app/pages/`：文件路由。与本审计相关的是 `/`、`/directory`、`/builders`、`/submit`。
- `app/data/`：首页、目录、Builders 的全部 Mock。
- `app/components/home/`、`app/components/directory/`：这四个页面的展示组件。
- `app/layouts/default.vue` + `app/components/layout/`：Header、Sidebar、Footer。Topics 在 Sidebar 里是静态文案，没有链接。
- `server/api/`：只有 `/api/me`、账单和 Creem webhook。
- `server/database/schema/index.ts`：唯一 Drizzle schema。
- `server/database/client.ts`：唯一 D1 访问入口。
- `drizzle/0000_fast_magdalene.sql`：唯一 Migration。
- `database/catalog.sql`：账单商品种子，不是目录数据。
- `shared/billing-catalog.ts`：积分包价格契约。
- `app/pages/products/`：空目录，没有页面文件。

没有 `.codegraph/` 索引。本轮用源码阅读，没有建索引。

### Cloudflare 与 D1

`wrangler.jsonc` 已绑定 D1：

- binding：`DB`
- database_name：`nuxt-saas-starter-db`
- database_id：`00000000-0000-0000-0000-000000000000`（占位）
- migrations_dir：`drizzle`

`getDatabase()` 从 `event.context.cloudflare.env.DB` 取 binding，用 `drizzle-orm/d1` 包上 schema。binding 缺失时抛 `SERVICE_UNAVAILABLE`。调用方包在 `runDatabaseOperation()` 里。

现有调用只有用户同步和账单。`rg` 确认 `app/` 里没有 `useFetch` / `useAsyncData` 去拉 Project 或 Builder。前端 `$fetch` 只出现在账单组件。

### 已有表

`drizzle/0000_fast_magdalene.sql` 与 `server/database/schema/index.ts` 一致，共 13 张表：

- `users`
- `billing_customers`
- `billing_products`
- `billing_prices`
- `billing_orders`
- `billing_subscriptions`
- `billing_refunds`
- `billing_refund_credit_adjustments`
- `billing_disputes`
- `billing_webhook_events`
- `product_entitlements`
- `entitlement_grants`
- `entitlement_transactions`

主键是 `text`。时间是 SQLite `integer`，Drizzle `mode: 'timestamp'`。布尔是 `integer` boolean mode。枚举是 `text` 加 `CHECK`。没有 Project、Builder、Tag、Submission 表。

### Server API

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/me` | Clerk 会话同步本地 `users`，并汇总有效 credits |
| POST | `/api/billing/checkout` | 创建 Creem checkout |
| GET | `/api/billing/summary` | 账户账单摘要 |
| GET | `/api/billing/history` | 支付与额度流水 |
| GET | `/api/billing/orders/:id` | 订单状态 |
| POST | `/api/webhooks/creem` | 验签后的支付、退款、争议 |

没有 `/api/projects`、`/api/builders`、`/api/submissions`。没有统一的目录 Repository。

### 页面路由

| 路径 | 文件 | 数据 |
|---|---|---|
| `/` | `app/pages/index.vue` | `app/data/discover.ts` |
| `/directory` | `app/pages/directory.vue` → `ProjectDirectory.vue` | `app/data/directory.ts` |
| `/builders` | `app/pages/builders/index.vue` | `app/data/builders.ts` |
| `/submit` | `app/pages/submit.vue` | 组件内状态，无数据文件 |

Sidebar（`app/components/layout/AppSidebar.vue`）的 Directory 指向 `/directory`，不是 `/products`。`/products/:slug`、`/builders/:slug`、`/claim` 都没有页面。目录行和 Builders 行用的是原生 `<a href>`，点进去会落到不存在的路由。

`README.md` 仍写“当前项目提供首页、登录、定价和支付基础能力；尚未实现 building.pub 的其他业务功能”。Directory、Builders、Submit 的 UI 已经在，但这句话对数据层仍然成立：这些页面没有业务持久化。

## B. 页面数据需求

来源用这四个词，和后文实体表一致：

- **已在代码中使用**：模板或脚本真的读了这个值。当前全部来自 Mock 或写死文案，没有数据库。
- **仅存在于 Mock Data**：常量里有，但本页逻辑没有把它当查询条件。
- **产品文案中明确出现**：页面或对应 stitch `code.html` 写了这句话，但没有字段、没有请求、没有第二步页面。
- **尚未实现、需要讨论**：代码里不存在，不能当成已定规则。

### B1. 首页 `/`

页面本身无数据，只拼四个区块。文件：`app/pages/index.vue`。

#### Project Cards

组件：`app/components/home/ProjectGrid.vue`、`ProjectCard.vue`。数据：`discoverProjects`，12 条。类型：`DiscoverProject`。

卡片没有链接。右下角箭头是 `<span>`，不是 `<a>`。“View full Directory”指向 `/directory`。

| 字段 | 类型 | 来源 | 是否必需 | 说明 |
|---|---|---|---|---|
| `name` | `string` | 已在代码中使用 | 渲染必需 | 卡片标题，也作 `v-for` key |
| `category` | `string` | 已在代码中使用 | 渲染必需 | 自由文本。出现过 `Design Tools`、`Developer Tools`、`AI & Agents`、`Web Apps`、`Design` |
| `description` | `string` | 已在代码中使用 | 渲染必需 | 最多两行 |
| `badge` | `string` | 已在代码中使用 | 渲染必需 | 自由文本，不是枚举。例：`Building v0.8`、`Launched`、`Open Source`、`OSS • 2.4k ★`、`Experiment` |
| `badgeTone` | `DiscoverTone` | 已在代码中使用 | 渲染必需 | `primary \| warm \| secondary \| tertiary \| muted \| success`。只决定 CSS |
| `preview` | `DiscoverPreview` | 已在代码中使用 | 渲染必需 | 见下表 |
| `builderName` | `string` | 已在代码中使用 | 渲染必需 | 显示名。没有 id，没有 slug，没有主页链接 |
| `builderAvatar` | `string` | 已在代码中使用 | 渲染必需 | 图片 URL |

`preview`：

| `kind` | 额外字段 | 说明 |
|---|---|---|
| `image` | `src: string`，`alt: string` | 唯一带真实图片地址的预览 |
| `terminal` | 无 | 终端文案写死在 `ProjectCard.vue`，不在数据里 |
| `env` | 无 | `.env.production` 示意写死在组件里 |
| `feed` | 无 | FeedCraft 示意写死在组件里 |
| `palette` | 无 | 五个色块写死在组件里 |

首页项目没有：`id`、`slug`、`href`、`status` 枚举、`kind`、`added`、技术栈、许可证、标签数组、多个 Builder。

同一 Builder 名字在这 12 张卡里出现多次，只是字符串重复，没有关联表：

- Julian Vance：HyperGrep、EnvKeeper
- Maya Lin：LuminaNotes、FeedCraft RSS
- Chloe Bernard：FontForge Previewer、ColorPalette Studio

其余人各一张卡。David K. 出现在项目卡上，但不在首页 Builder 轮播里。

#### Featured Builders

组件：`app/components/home/FeaturedBuilders.vue`。数据：`discoverBuilders`，8 人。类型：`DiscoverBuilder`。

| 字段 | 类型 | 来源 | 是否必需 | 说明 |
|---|---|---|---|---|
| `name` | `string` | 已在代码中使用 | 渲染必需 | 无 slug，卡片不可进主页 |
| `role` | `string` | 已在代码中使用 | 渲染必需 | 单值。例：`Indie Maker`、`Open Source`、`Design Builder` |
| `tone` | `DiscoverTone` | 已在代码中使用 | 渲染必需 | 只决定 role 颜色 |
| `avatar` | `string` | 已在代码中使用 | 渲染必需 | 图片 URL |

社交链接不是这条数据的字段。组件内写死了三条，每个人相同：

- Website → `https://example.com`
- GitHub → `https://github.com`
- X → `https://x.com`（图标名是 `tag`）

轮播只有左右滚动，没有搜索、筛选、排序。区块标题旁有写死的 `mock` 标记。

没有 `bio`、`slug`、`active`、项目数、加入日期。

#### 站点统计

组件：`app/components/home/HomeStats.vue`。数据：`discoverStats`，4 条。类型：`DiscoverStat`。

| 字段 | 类型 | 当前值 | 来源 | 是否必需 |
|---|---|---|---|---|
| `icon` | `string` | `layers` / `group` / `code_blocks` / `rocket_launch` | 已在代码中使用 | 渲染必需，展示用 |
| `value` | `string` | `842`、`618`、`310`、`29` | 已在代码中使用 | 渲染必需。是文案，不是计数结果 |
| `label` | `string` | Total Projects、Active Builders、Open Source Projects、Launches This Week | 已在代码中使用 | 渲染必需 |
| `tone` | `DiscoverTone` | 各一条 | 已在代码中使用 | 只决定图标色 |

这四个数没有对应查询。首页实际只渲染 12 个项目、8 个轮播 Builder。

#### Hero 搜索

`HomeHero.vue` 的搜索框没有 `v-model`，没有提交。占位文案是 “Search projects, builders, and ideas...”。⌘K 是装饰。主按钮链到 `/submit`。其下写死 “No account required · Human reviewed”。

### B2. Directory `/directory`

组件：`app/components/directory/ProjectDirectory.vue`。数据：`app/data/directory.ts` 的 `directoryProjects`，12 条。类型：`DirectoryProject`。

表格按数组原顺序渲染全部 12 行。搜索框、分类按钮、状态下拉、许可证下拉、技术栈下拉、排序下拉、筛选芯片的删除、Clear All，都没有绑定数据，也不会改变这 12 行。分页链接是写死的 `/directory?page=`，页面不读 `route.query`。⌘K 只会聚焦搜索框。

“Showing 24 matching projects” 和页脚 “1–12 of 842” 都是写死文案，和 12 行数据无关。

#### 列表行实际读取的字段

| 字段 | 类型 | 来源 | 是否必需 | 使用位置 |
|---|---|---|---|---|
| `name` | `string` | 已在代码中使用 | 渲染必需 | 项目名链接 |
| `href` | `string` | 已在代码中使用 | 渲染必需 | `/products/{kebab}`，同时作行 key。目标页不存在 |
| `kind` | `string` | 已在代码中使用 | 渲染必需 | 名字旁的小标签。观测值：`SaaS`、`CLI`、`Web App`、`Desktop`、`Extension` |
| `description` | `string` | 已在代码中使用 | 渲染必需 | 单行截断 |
| `icon` | `string` | 已在代码中使用 | 渲染必需 | Material Symbols 名。展示用 |
| `iconClass` | `string` | 已在代码中使用 | 渲染必需 | Tailwind class。展示用，不应进业务表 |
| `builder` | `DirectoryBuilder \| undefined` | 已在代码中使用 | 可选 | 缺省时显示 Unclaimed |
| `builder.name` | `string` | 已在代码中使用 | 有 builder 时必需 | 显示名 |
| `builder.href` | `string` | 已在代码中使用 | 有 builder 时必需 | `/builders/{kebab}`。目标页不存在 |
| `builder.avatar` | `string` | 已在代码中使用 | 有 builder 时必需 | 图片 URL |
| `claimHref` | `string \| undefined` | 已在代码中使用 | 仅无 builder 的两行有值 | `/claim?repo=hypergrep`、`/claim?repo=fontforge-previewer`。`/claim` 页面不存在 |
| `category` | `string` | 已在代码中使用 | 渲染必需 | 单值。观测值：`Developer Tools`、`AI & Agents`、`Design`、`Web Apps` |
| `categoryClass` | `string` | 已在代码中使用 | 渲染必需 | Tailwind class。展示用 |
| `status` | `DirectoryStatus` | 已在代码中使用 | 渲染必需 | `'Launched' \| 'Building' \| 'Experiment'` |
| `added` | `string` | 已在代码中使用 | 渲染必需 | 展示文案，不是日期。多数是 `Oct 24, 2024` 这种写法，PromptRig 是 `2 days ago` |

没有第二 Builder。没有 `tags[]`。没有技术栈字段。没有许可证字段。没有 `slug` 字段；slug 只出现在 `href` 字符串里。没有 `updated` 字段，但排序下拉里有 “Recently Updated”。

`directoryStatusClass` 把三种 status 映射到 badge/dot 的 class，是展示表。

#### 分类条

`directoryCategories` 是单独常量，不是从 12 行聚合出来的。

| 字段 | 类型 | 来源 | 说明 |
|---|---|---|---|
| `label` | `string` | 已在代码中使用 | `All`、`Developer Tools`、`AI & Agents`、`Web Apps`、`Mobile Apps`、`Design`、`Open Source` |
| `icon` | `string` | 已在代码中使用 | 图标名 |
| `count` | `string \| undefined` | 已在代码中使用 | 只有 All=`842`、Developer Tools=`24`。其余没有 count |
| `active` | `boolean \| undefined` | 已在代码中使用 | 只有 Developer Tools 为 `true`，用来上色。点击不切换 |

Sidebar 的 Topics（`AppSidebar.vue`）是另一份写死列表，文案与这里除 `All` 外相同，但是 `<div>`，没有路由，也没有和目录筛选相连。

#### 筛选、搜索、排序、分页

这些控件在 UI 上存在，行为尚未实现。选项本身是产品界面已经画出来的值，不是项目记录上的字段。

| 控件 | 界面上的值 | 代码行为 |
|---|---|---|
| 搜索 | 占位 “projects, builders, or technologies” | 无 `v-model`，不筛选 |
| Status | All、Building（HTML `selected`）、Launched、Experiment | 不绑定，不筛选。12 行里三种状态都在 |
| License | All、MIT、Apache 2.0、Commercial、GPL、Proprietary | 项目类型里没有 license |
| Tech Stack | All、Rust（HTML `selected`）、React、Next.js、Python、Go、Vue、Nuxt | 项目类型里没有 stack |
| 已选芯片 | `directoryFilters = ['Developer Tools', 'Building', 'Rust']` | 只渲染。删除按钮无处理 |
| Sort | Recently Added（HTML `selected`）、Recently Updated、Name A–Z、Name Z–A | 不绑定。行顺序等于数组顺序 |
| 分页 | `?page=1\|2\|3\|71`，文案 1–12 of 842 | 不读 query。Previous 是禁用的 `<span>` |

`Mobile Apps`、`Open Source` 出现在分类条和 Sidebar，不出现在这 12 条项目的 `category` 里。首页把 Open Source 放在 badge 文案里，不放在 category 里。

#### 项目详情链接

每行项目名和行尾箭头都指向 `project.href`，形状是 `/products/{slug}`：

`cronpulse`、`promptrig`、`atlascanvas`、`hypergrep`、`luminanotes`、`formcraft-studio`、`microdock`、`fontforge-previewer`、`minimalistbudget`、`envkeeper`、`feedcraft-rss`、`colorpalette-studio`。

`app/pages/products/` 下没有 `index.vue` 或 `[slug].vue`。详情页尚未实现。

#### 展示规则（代码里实际有的）

- 有 `builder`：显示头像和名字，链到 `builder.href`。
- 无 `builder`：显示 “Unclaimed” 和 “Claim?”，链到 `claimHref`。当前只有 HyperGrep、FontForge Previewer 两行。
- `status` 只影响徽章颜色，不过滤行。
- 没有 Draft、Pending、Published、Rejected。目录里的 status 是作品成熟度（Launched / Building / Experiment），不是审核状态。

### B3. Builders `/builders`

文件：`app/pages/builders/index.vue`。数据：`app/data/builders.ts` 的 `builders`，12 人。类型：`BuilderRecord`。

这一页的搜索、标签筛选、排序会立刻作用在这 12 行上。分页不会。

| 字段 | 类型 | 来源 | 是否必需 | 使用位置 |
|---|---|---|---|---|
| `name` | `string` | 已在代码中使用 | 渲染必需；搜索会匹配 | 行标题 |
| `avatar` | `string` | 已在代码中使用 | 渲染必需 | 圆形头像 URL |
| `active` | `boolean` | 已在代码中使用 | 渲染必需 | `true` 时显示绿点，`title="Active today"`。不参与筛选 |
| `tags` | `string[]` | 已在代码中使用 | 渲染必需 | 展示，并参与筛选和搜索。观测值：`AI Builder`、`Open Source`、`Indie Maker`、`Web Builder`、`Design Builder`、`App Builder` |
| `projects` | `number` | 已在代码中使用 | 渲染必需 | 只是数字。按它做 “Most Projects” 排序。没有项目 id 列表 |
| `projectsHref` | `string` | 已在代码中使用 | 渲染必需 | 全是页内锚点，如 `#maya-projects`。没有项目列表页 |
| `profiles` | `BuilderProfileLink[]` | 已在代码中使用 | 渲染必需，数组可短 | 见下表。每人 1 到 3 条，不是固定三连 |
| `joined` | `string` | 已在代码中使用 | 渲染必需 | 展示文案，如 `Sep 2024`。排序 “Recently Joined” 不解析这个字符串 |
| `profileHref` | `string` | 已在代码中使用 | 渲染必需 | 全是锚点，如 `#profile-maya-lin`。也作行 key。没有 `/builders/:slug` 页面 |

`BuilderProfileLink`：

| 字段 | 类型 | 来源 | 说明 |
|---|---|---|---|
| `href` | `string` | 已在代码中使用 | 锚点，如 `#maya-github`。不是站外 URL |
| `title` | `string` | 已在代码中使用 | 观测值：`Personal Website`、`GitHub`、`X Profile` |
| `icon` | `'language' \| 'code' \| 'alternate_email'` | 已在代码中使用 | 三个图标对应上面三种 title |

没有单独的 `slug` 字段。没有 `bio`。没有 `role` 字段。筛选按钮上的 “Web Builder” 等和 `tags` 是同一套词，搜索占位写了 role，脚本只匹配 `name` 和 `tags.join(',')`。

`builderFilters`：

| label | value |
|---|---|
| All Builders | `all` |
| Web Builder | `Web Builder` |
| AI Builder | `AI Builder` |
| App Builder | `App Builder` |
| Open Source | `Open Source` |
| Indie Maker | `Indie Maker` |
| Design Builder | `Design Builder` |

筛选是 `tags` 的小写字符串包含 `value` 的小写形式。一个人可以同时命中多个标签，因为 `tags` 是数组。这是列表过滤，不是 Topic 多对多表。

排序 `BuilderSort = 'recent' \| 'name-asc' \| 'name-desc' \| 'projects'`：

- `recent`：保持 `builders` 数组原顺序。数组碰巧按 joined 文案从新到旧排，代码没有按日期排。
- `name-asc` / `name-desc`：`localeCompare` 名字。
- `projects`：`projects` 数字降序。

空结果有 “No builders found”。Reset 清空搜索并把筛选设回 `all`，不改排序。

页头两句是写死的，不来自数据，也不是 12 行的合计：

- “618 active creators”
- “1,842 total projects shipped”

页脚 “Showing 1–N of 618 builders”。N 是当前筛完的行数，最大 12。Previous 禁用。2、3、52、Next 没有点击逻辑。

#### 和 Project 的前端关联

尚未实现成关联。

- `projects` 只是个数。
- `projectsHref` 不指向目录，也不带项目名。
- 目录里的 Builder 链接是 `/builders/elena-rostova` 这种路径；本页链接是 `#profile-elena-rostova`。两边对不上，也没有 slug 字段把它们接起来。
- 没有 Builder 详情页。`app/pages/builders/` 只有 `index.vue`。

#### 三份名单不是同一批人

首页轮播和 Builders 表有 8 个同名的人：Maya Lin、Julian Vance、Elena Rostova、Sara Ortiz、Liam Chen、Marcus Wei、Kenji Sato、Chloe Bernard。头像 URL 不是同一批。首页 role 是单值，Builders 页是 `tags[]`，词表接近但不是同一个字段。

Builders 表另有 Alex Rivera、Sophia Thorne、David K.、Tariq Mansoor。

目录里的作者大多不在 Builders 表里：Marcus Vance、Sora Takahashi、Kai Lindqvist、Amara Okafor、Felix Bauer、Claire Fontaine、Nadia Petrov、Liam O'Toole。Elena Rostova、Tariq Mansoor 两个名字同时出现，但目录把他们安在另一批项目上，链接也不是 Builders 页的锚点。

同名项目的作者在首页和目录之间全部不一致。见 D 节对照。

### B4. Submit `/submit`

文件：`app/pages/submit.vue`。没有别的提交路由。Our Vision 和首页按钮都指向 `/submit`。

这是 Step 1 的客户端演示。没有 Step 2、没有 Step 3 页面。按钮文案会变成 “Next: Review Data →”，但按钮仍是这个 form 的 submit，再点会把演示状态重新跑一遍，不会导航。

#### 表单字段

| 字段 | 类型 | 校验 | 来源 | 是否必需 |
|---|---|---|---|---|
| `projectUrl` | `string`（`ref('')`） | `<input type="url" required>`。`startScan` 里还判断空字符串，以及 `state === 'fetching'` 时直接 return | 已在代码中使用 | 浏览器必填。没有 zod、没有长度上限、没有允许域名列表 |
| `state` | `'idle' \| 'fetching' \| 'extracted' \| 'ready'` | 无 | 已在代码中使用 | 仅本地 UI 状态 |
| `ticker` | `string` | 无 | 已在代码中使用 | 演示文案 |
| `sources` | `{ label, icon, soon }[]` | 无 | 已在代码中使用 | 只展示，用户不能选择。Website、App Store、GitHub 的 `soon: false`；Google Play 的 `soon: true` |

没有姓名、邮箱、Builder、分类、标签、技术栈、许可证、描述、截图上传、草稿 id。

#### 提交后做什么

`startScan()`：

1. 清空并重启两个 timer。
2. 约每 700ms 轮换三句文案：Resolving domain headers、Scraping OpenGraph metadata、Formatting project card candidate。
3. 然后显示 “Metadata fetched successfully! Ready to preview.”
4. 600ms 后 `state = 'ready'`。

不发请求。不读 URL 内容。不写 localStorage。不调用 Clerk。`onBeforeUnmount` 只清 timer。

#### 页面文案里点名、但没有实现的数据

这些句子在 `app/pages/submit.vue`，同样的句子在 `_docs/stitch_design/submit/code.html`。它们是界面文案，不是已有字段：

| 文案 | 含义（只复述文案，不追加规则） | 来源 |
|---|---|---|
| Step 1 of 3 / Link Extraction | 流程被说成 3 步。代码只有第 1 步 | 产品文案中明确出现 |
| No account required | 本页没有登录判断 | 产品文案中明确出现 |
| Human reviewed | 没有审核记录 | 产品文案中明确出现 |
| Free to submit | 没有价格字段 | 产品文案中明确出现 |
| Title, tagline, favicons, meta description, primary preview image | 文案说 Step 2 会抽出并允许修改这些 | 产品文案中明确出现 |
| manually reviewed before appearing in the public directory | 公开目录与提交被说成两段。没有状态字段 | 产品文案中明确出现 |
| Unclaimed projects can be claimed by their makers later | 和目录里的 Claim 文案同一方向。没有认领 API | 产品文案中明确出现 |
| curate and share community discoveries without claiming ownership | 文案允许“不是你的项目”也可分享。没有提交人、所有人两个角色 | 产品文案中明确出现 |
| Google Play submissions are coming soon | 来源卡片禁用。没有按来源分叉的解析器 | 产品文案中明确出现 |

匿名提交：页面不要求登录，文案写了 No account required。因为没有保存，所以不存在一条“匿名提交记录”。是否在持久化时允许不登录，代码没有实现，需要讨论。

待审核与已发布：文案把“人工审核之后才出现在公开目录”说出来了。代码里没有 `draft`、`pending`、`published`、`rejected`，也没有把提交行和 `directoryProjects` 连起来。

## C. 现有数据结构

### 目录 / Builder / 首页类型与 Mock

| 路径 | 内容 |
|---|---|
| `app/data/discover.ts` | `DiscoverTone`、`DiscoverBuilder`、`DiscoverPreview`、`DiscoverProject`、`DiscoverStat`；`discoverBuilders`（8）、`discoverStats`（4）、`discoverProjects`（12）；`toneClass()` |
| `app/data/directory.ts` | `DirectoryStatus`、`DirectoryBuilder`、`DirectoryProject`；`directoryCategories`、`directoryFilters`、`directoryProjects`（12）、`directoryStatusClass` |
| `app/data/builders.ts` | `BuilderSort`、`BuilderProfileLink`、`BuilderRecord`；`builderFilters`、`builders`（12） |
| `app/components/home/ProjectCard.vue` | 消费 `DiscoverProject`。非 image 预览的正文写在组件里 |
| `app/components/home/FeaturedBuilders.vue` | 消费 `DiscoverBuilder`。社交链接是组件常量 |
| `app/components/home/HomeStats.vue` | 消费 `DiscoverStat` |
| `app/components/directory/ProjectDirectory.vue` | 消费 directory 常量。筛选控件是静态 HTML |
| `app/pages/builders/index.vue` | 消费 `builders`，并在本文件做筛选和排序 |
| `app/pages/submit.vue` | 无共享类型。`ScanState` 和 `sources` 定义在页面内 |

这三份 Mock 互不 import。

### 登录用户（不是 Builder）

| 路径 | 内容 |
|---|---|
| `server/database/schema/index.ts` 的 `users` | 本地用户表 |
| `server/services/user-profile.ts` | `LocalUser`、`NormalizedClerkProfile`、`PublicUserDto` 的映射 |
| `server/services/users.ts` | `ensureLocalUser()`：按 `clerk_user_id` upsert |
| `server/types/api.ts` | `PublicUserDto`、`MeResponse` |
| `server/api/me.get.ts` | 唯一会确保本地用户存在的公开读接口 |

`users` 列：`id`、`clerk_user_id`（唯一）、`primary_email`、`email_verified`、`first_name`、`last_name`、`display_name`、`username`、`avatar_url`、`clerk_created_at`、`clerk_updated_at`、`created_at`、`updated_at`、`last_seen_at`、`last_login_at`。

没有 bio，没有社交链接，没有与 Project 的外键。`username` 没有被任何 Builder 页面读取。

### 账单（名字容易和 Project 撞车）

| 路径 | 内容 |
|---|---|
| `server/database/schema/index.ts` | 全部账单表与额度表 |
| `server/types/billing.ts` | 账单枚举，含 `billingProductKinds = credit_pack \| subscription` |
| `shared/billing-catalog.ts` | 三个积分包的金额、货币、额度 |
| `database/catalog.sql` | 由 `scripts/generate-catalog.mjs` 生成的种子 |
| `database/configure-products.sql.example` | 把 Creem product id 填进账单商品 |
| `drizzle/0000_fast_magdalene.sql` | 已生成的 SQL |
| `drizzle/meta/0000_snapshot.json`、`drizzle/meta/_journal.json` | Drizzle Kit 快照。journal 只有 `0000_fast_magdalene` |
| `drizzle.config.ts` | `schema: ./server/database/schema/index.ts`，`out: ./drizzle`，`dialect: sqlite` |

`billing_products` 的业务种类只允许 `credit_pack` 和 `subscription`。它和目录 Project 不是一个概念。URL `/products/cronpulse` 里的 products 也不是这张表。

### 设计稿

`_docs/stitch_design/{homepage,directory,builders,submit}/code.html` 是上述页面的视觉来源。`DESIGN.md` 是视觉规范，没有实体字段表。数据字段以 Vue 和 `app/data` 为准；设计稿多出来的只有 Submit 文案里点名的抽取字段，以及 Directory 上已经原样搬进 Vue、但没有数据的筛选项。

## D. 数据关系分析

下面每条都标明代码里有没有。没有的标成尚未实现，不补规则。

### 已能从代码看到的关系

1. **登录 User 与账单是已实现的一对多。** `billing_customers`、`billing_orders`、`billing_subscriptions`、`entitlement_grants` 都有 `user_id → users.id`。这和目录无关。

2. **首页 Project 到 Builder 是一条显示名字符串。** `DiscoverProject.builderName` 不是外键。同名可以出现在多张卡上，所以“一个显示名对应多个首页项目”在 Mock 里发生了，但没有 id。

3. **目录 Project 到 Builder 是 0 或 1。** `builder?` 可选。没有 `builders: []`。两行没有 builder，改走 `claimHref`。

4. **Builders 页的一个人有一个项目计数，没有项目列表。** 不能从这页推出他做了哪些 Project。

5. **目录分类是每个项目一个字符串。** 不是数组。分类条、Sidebar Topics、项目上的 category 是三份分开的字面量。

6. **Builders 标签是字符串数组。** 只在 Builders 页使用。和目录 category、首页 category 没有共用类型。

7. **社交链接在两个组件里各写各的。** 首页轮播是三条公共占位 URL。Builders 表是每人一组锚点，类型是 website / GitHub / X 三种图标。目录 Builder 没有社交链接。

8. **User 与 Builder 没有关联。** 没有任何文件把 `users.id` 或 `clerk_user_id` 写进 Builder Mock。

### 同名项目对照

12 个名字两边都有。作者、分类、状态文案不一致。描述文本也不相同。下表只列会直接影响表设计的冲突。

| 项目名 | 首页作者 / category / badge | 目录作者 / category / status |
|---|---|---|
| AtlasCanvas | Liam Chen / Design Tools / Building v0.8 | Sora Takahashi / Design / Building |
| CronPulse | Marcus Wei / Developer Tools / Launched | Elena Rostova / Developer Tools / Launched |
| PromptRig | Sara Ortiz / AI & Agents / Open Source | Marcus Vance / AI & Agents / Launched |
| LuminaNotes | Maya Lin / Web Apps / Launched v1.2 | Kai Lindqvist / Web Apps / Experiment |
| HyperGrep | Julian Vance / Developer Tools / OSS • 2.4k ★ | 无作者，Claim / Developer Tools / Launched |
| FormCraft Studio | Elena Rostova / Design Tools / Building v0.9 | Amara Okafor / Web Apps / Launched |
| MicroDock | Kenji Sato / Developer Tools / Launched | Felix Bauer / Developer Tools / Building |
| FontForge Previewer | Chloe Bernard / Design / Experiment | 无作者，Claim / Design / Launched |
| MinimalistBudget | David K. / Web Apps / Launched | Claire Fontaine / Web Apps / Launched |
| EnvKeeper | Julian Vance / Developer Tools / Launched | Tariq Mansoor / Developer Tools / Launched |
| FeedCraft RSS | Maya Lin / Web Apps / Open Source | Nadia Petrov / AI & Agents / Building |
| ColorPalette Studio | Chloe Bernard / Design / Launched | Liam O'Toole / Design / Experiment |

首页 category 用了 `Design Tools`，目录用了 `Design`。FormCraft、FeedCraft 的分类两边不同。badge 和 `DirectoryStatus` 不是同一套枚举：首页还能写出 `Open Source` 和 `OSS • 2.4k ★`。

### 代码里没有的关系

| 问题 | 结论 |
|---|---|
| 一个 Builder 能否关联多个 Project | **尚未实现为关系。** 首页 Mock 用重复的 `builderName` 表达了“可以”。Builders 页只有一个 `projects` 数字。目录 12 行里每个作者名只出现一次。三处不能互相验证。 |
| 一个 Project 能否有多个 Builder | **尚未实现。** 首页和目录都是 0 或 1 个显示名。没有共创字段。 |
| Builder 是否独立于登录 User | **页面上的 Builder 目前独立存在，但是 Mock。** `users` 是另一套身份。代码没有说 Builder 必须绑定 User，也没有说可以不绑定。需要讨论。 |
| 匿名提交是否独立于已发布 Project | **尚未实现。** 文案把提交和公开目录分成两段，也写了可以不登录、可以分享自己不拥有的项目。没有 Submission 记录，所以没有“独立的一行”。 |
| Draft / Pending / Published / Rejected | **尚未实现。** 不要把目录的 Launched / Building / Experiment 当成审核状态。也不要把 `billing_orders.status` 的 `pending` 当成投稿状态。 |
| Topic 多对多 | **尚未实现。** 一个目录项目只有一个 `category`。Sidebar Topic 不可点。Builders 的 `tags[]` 是人的标签，不是项目 Topic。筛选芯片同时显示类别、状态、技术栈，但那是静态数组，不是多对多查询。 |
| 技术栈、许可证 | **尚未实现为数据。** 只出现在目录筛选控件和一条静态芯片 `Rust`。 |
| 展示顺序 | 首页和目录等于数组顺序。Builders 的默认 “Recently Joined” 也是数组顺序。目录排序控件尚未实现。没有 `sort_order` 列，也没有 `updated_at`。 |
| 搜索 | 首页和目录的搜索尚未实现。Builders 搜索只匹配 name 和 tags，作用域是本地 12 行。 |
| 分页 | 两页都画了页码，都尚未实现。没有 page size 常量。 |
| 详情页、认领页、Builder 主页 | **尚未实现。** 链接形状已经写在 Mock 里。 |

### 统计数字互相不一致

这些都是写死文案，不是查询结果。

| 说法 | 位置 | 数字 |
|---|---|---|
| Total Projects | 首页 `discoverStats` | 842 |
| Active Builders | 首页 `discoverStats` | 618 |
| Open Source Projects | 首页 `discoverStats` | 310 |
| Launches This Week | 首页 `discoverStats` | 29 |
| All 分类 count | 目录 | 842 |
| Developer Tools count | 目录 | 24 |
| matching projects | 目录筛选条 | 24 |
| of N projects | 目录页脚 | 842 |
| active creators | Builders 页头 | 618 |
| total projects shipped | Builders 页头 | 1,842 |
| of N builders | Builders 页脚 | 618 |

842 和 1,842 同时存在。24 不是 12 行里 Developer Tools 的条数（目录里 Developer Tools 实际是 CronPulse、HyperGrep、MicroDock、EnvKeeper，共 4 条）。

## E. 数据库设计风险

1. **`billing_products` 已经占用 “product” 这个词。** 若新表也叫 `products`，会和积分包、`/products/:slug`、`database/configure-products.sql.example` 混在一起。目录实体在 UI 文案里叫 Project。URL 前缀却是 `/products/`。表名要先定，避免 Migration 中途改名。

2. **三份 Mock 不能合并成一份种子。** 同一项目名对应不同作者、分类、状态和描述；同一人名对应不同头像 URL 和不同项目。直接插入会产生重复项目或错误的作者关系。

3. **没有稳定 id。** 首页靠名字当 key，目录靠 `href` 当 key，Builders 靠 `profileHref` 当 key。名字里有 `David K.`、`Liam O'Toole` 这类不适合当主键的显示名。slug 只嵌在部分 href 里，Builders 页用的是 hash，不是 slug。

4. **两种 status 会被收成一列。** 目录 `Launched \| Building \| Experiment` 是作品阶段。Submit 文案说的是审核后才公开。首页 `badge` 又是第三种自由文本，里面既有阶段也有 “Open Source” 和星数。合成一个 `status` 会丢信息。

5. **category 词表不统一。** `Design` 与 `Design Tools` 并存。`Open Source` 在目录是分类，在首页是 badge，在 Builders 是人的 tag。`Mobile Apps` 只有导航，没有项目。若做一张 topics 表，要先决定这些词是不是同一个维度。

6. **展示字段容易被收成业务列。** `icon`、`iconClass`、`categoryClass`、`badgeTone`、`tone`、非 image 预览里的终端文案，都是当前视觉实现。放进表里以后，改样式就要改数据。

7. **`added` 不是时间。** 有绝对日期，也有 `2 days ago`。不能直接进 `integer timestamp`。Builders 的 `joined` 同样只是 `Mon YYYY` 文案，而 “Recently Joined” 并没有按它排序。

8. **统计如果落成计数字段，会和列表分叉。** 现在 842、618、310、29、1,842、24 都不是行数。上线后如果继续手写计数，会重复出现今天的不一致。若改成 `COUNT(*)`，又要先决定数的是公开项目、全部项目，还是营销数字。

9. **User 和 Builder 若合成一张表，会把 Clerk 同步和公开主页绑死。** `users` 的列服务于登录和账单，upsert 以 `clerk_user_id` 为冲突键。目录里的 Unclaimed、Submit 文案里的“不是你的项目”，都允许一个公开展示对象在没有 Clerk 用户时存在。把 Builder 列塞进 `users`，匿名和未认领就没有地方放。反向地，如果每个 Builder 都强制 `user_id NOT NULL`，现有 Unclaimed 行也无法表达。

10. **0..1 外键会把以后的共创挡在 Schema 外；直接做多对多又超过现有 UI。** 当前模板只画得出一个作者或 Unclaimed。选哪种都是产品决定，不是代码里已经有的规则。

11. **Submission 若直接 INSERT 进公开项目表，就和“审核后才出现”的文案相反。** 代码还没有这条规则的实现，但文案已经把两段分开。合成一张表且默认公开，会让未审核数据出现在目录查询里。

12. **现有 Migration 链只有 `0000_fast_magdalene`。** 新表应作为后续 Drizzle migration 加在 `server/database/schema/index.ts` 所覆盖的 schema 上。不要改 `0000` 文件。`database_id` 仍是占位，远端库尚未按 README 创建。本地 `db:deploy-local` 若已经应用过 `0000`，新 migration 要能在那之上追加。本轮没有检查本机 `.wrangler` 里是否真的应用过。

13. **D1 是 SQLite。** 现有 schema 用 `text` 主键、`CHECK` 约束、部分唯一索引。新表若使用 Postgres 专有类型，和当前 Drizzle dialect 不一致。

14. **详情路由还没定死。** 数据层如果先把 slug 唯一约束建成 `/products/:slug`，后来改路由，要跟着迁数据。现在 slug 只是 href 里的一段。

## F. 数据库设计建议

只给候选表，不写 Migration，不表示这些表已经决定要做。命名避开 `billing_products`。

### 建议先分开的四块

| 候选 | 对应现在的什么 | 建议 |
|---|---|---|
| `users` | 已有表 | 继续只表示 Clerk 登录身份。不往里加 bio、代表作、目录 slug |
| `builders` | `DiscoverBuilder` + `BuilderRecord` 的并集，去重之前先由产品选一份名单 | 公开主页。可空 `user_id` 指向 `users.id`，这样未认领和未注册的展示名放得下。是否允许空，见 G |
| `projects` | 目录 `DirectoryProject` 与首页 `DiscoverProject` 的并集 | 公开项目。不要叫 `products` |
| `submissions` | `/submit` 现在只有一个 URL，文案还点了 Step 2 字段 | 与 `projects` 分开。公开目录只读已发布项目 |

### `projects` 候选列（来自当前 UI，不是新需求）

当前两页都在用、类型又不同的，分成列，不要挤一列：

- 身份：`id`、`slug`（目录 href 的那一段）、`name`
- 文案：`description`。首页和目录的描述现在不是同一句，种子只能留一份
- 单值分类：`category`，先按目录那 12 行的单值来。首页的 `Design Tools` 要先映射还是保留，见 G
- 作品阶段：`stage`，只接受目录的 `Launched \| Building \| Experiment`
- 首页徽章：若还要显示 `Building v0.8`、`OSS • 2.4k ★` 这种句子，单独 `badge_label`。它不是 `stage`
- 形态：`kind`（SaaS / CLI / Web App / Desktop / Extension）。首页没有这个字段
- 时间：`added_at` 用 timestamp。`2 days ago` 不能入库，种子时要有真实时间，或先空着
- 预览：`preview_image_url` 可空。`terminal` / `env` / `feed` / `palette` 是组件分支，不必各做一列，除非产品要把那些示意也当数据
- 展示图标：可以不入库，用 `kind` 或 `category` 在 UI 里选图标

一个作者的当前 UI 可以用可空 `builder_id`。这只覆盖目录的 0..1。若 G 的答案是多人共创，就不要加这列，改用下面的关联表。

### `builders` 候选列

- `id`、`slug`、`name`、`avatar_url`
- `tags`：Builders 页是多个词。可以先 `builder_tags(builder_id, tag)`，tag 用现有六个词。这和项目 Topic 分开
- `active`：现在是布尔，文案是 “Active today”。没有时间戳，见 G 是否还要
- `joined_at`：由 `Sep 2024` 这类文案换算会丢日期，见 G
- 社交：`builder_links(builder_id, kind, url)`，`kind` 先对应 Website / GitHub / X。首页轮播的 example.com 不要当种子
- `project_count` 不要存。Builders 页的数字和真实项目行对不上。有关联之后用计数

`bio` 没有出现在类型、Mock、模板或 stitch 列表里。候选表里先不要加，除非产品补需求。

### 关联

| 候选 | 什么时候用 |
|---|---|
| `projects.builder_id` 可空 | 只复刻当前目录：一人或 Unclaimed |
| `project_builders(project_id, builder_id)` | 只有在确认共创，或多人才需要排序署名时 |
| 认领 | 现在是未认领行上的 `claimHref`。可以是 `projects.builder_id IS NULL`，加上以后的认领动作。认领表本轮没有字段可依，先不要发明审核流 |

首页“一个名字出现在多个项目上”在 0..1 和外键两种方案里都能表达，只要多个 project 指向同一个 builder。

### Topic

当前 UI 是每个项目一个 category。候选是 `topics` 加 `projects.topic_id`，词表用目录分类条里除 `All` 以外的六项，并先处理 `Design` / `Design Tools`。

不要为了 Sidebar 预先做成多对多。Builders 的 tags 不要塞进这张 topics 表，维度不同。

`Open Source` 同时像分类、徽章和人的标签。在词表决定之前，不要让它既是 topic 又是布尔标记。

### 技术栈与许可证

目录下拉和芯片要求筛它们，但 12 行记录里没有值。候选 `project_stack`、`license` 可以等 G 确认后再加。在那之前建表，只能插入空关系，筛选没有数据。

### `submissions` 候选

只根据 Step 1 已有字段，加上文案点名、但尚未采集的 Step 2 字段。状态值不要在本报告里定死。

- 已有：`url`（必填字符串）
- 文案点名、尚未采集：title、tagline、favicon、meta description、primary preview image
- 尚未实现、需要讨论：提交人是否必须是 `users.id`、来源类型（Website / App Store / GitHub / Google Play）、是否认领所有权、审核状态、通过后生成哪一条 `projects`

公开目录查询不要读这张表。

### 搜索、排序、分页

现有页面提出了这些查询，实现时再加索引即可，不必先存排序权重：

- 目录文案要搜项目名、Builder 名、技术栈。技术栈列未定之前，搜索范围只有名字和 Builder。
- 目录排序文案：最近添加、最近更新、名字升降。最近更新需要单独的 `updated_at`。Mock 里没有“更新时间”，这列没有历史值。
- Builders 已实现的本地规则：name、tags、按名字、按项目数、默认数组顺序。
- 页码是 UI。没有确定的 page size。

### 统计

首页四项和两处 618 / 842 / 1,842 先不要做成计数器列。等公开范围定了，再用查询。营销数字如果要保留，应明确是配置文案，而不是表里的 count。

## G. 待确认问题

这些会改变表结构或约束，代码回答不了。

1. **哪一份 Mock 是种子？** 首页和目录的 12 个同名项目，作者、描述、分类、阶段全部不能自动合并。Builders 页的 12 个人和目录作者也大部分不是同一批。未选定之前不应导入 D1。

2. **Project 的公开 URL 用哪段？** 现在目录链接是 `/products/{slug}`，站点导航里的目录是 `/directory`。`app/pages/products/` 是空的。slug 唯一约束依赖于最终路径。

3. **一个 Project 的作者是 0..1，还是多人？** 当前 UI 只画了一个人或 Unclaimed。共创没有字段。

4. **Builder 与 `users` 的关系？** 是否每个公开 Builder 都必须有 Clerk 用户？未认领项目的作者位置是否允许一直为空？一个人能否对应多个 Builder 主页？

5. **匿名提交的落点？** 文案写了不需要账号。是否真的允许没有 `user_id` 的 `submissions` 行？提交人要不要至少留一个联系方式？代码里没有联系方式字段。

6. **“不是我的项目”和“认领”是否都要进第一版 Schema？** 文案两边都有。若要，提交记录上就有“提交人”和“是否声称拥有”两件不同的事。认领是否把 `builder_id` 填上，以及谁有权认领，代码没有规则。

7. **审核状态有哪些，和作品阶段是否同时存在？** 文案只说人工审核后才进入公开目录。没有 Draft、Rejected 或通过后的枚举。目录上的 Launched / Building / Experiment 是否对公开项目仍然必填？

8. **首页 badge 还要不要？** 它和目录 status 不是同一类信息。若两页合成一个 Project，徽章是另存一句文案，还是由 stage 生成，还是取消？

9. **分类词表以哪边为准？** `Design` 与 `Design Tools`。`Open Source` 是分类、属性，还是只做人的标签？`Mobile Apps` 没有项目，是否仍是可选 topic？一个项目会不会属于多个 topic？当前代码是单值。

10. **技术栈和许可证要不要进第一版？** 筛选器画了，数据没有。若要筛，就是多对多技术栈加单值许可证。选项是否就锁定为下拉里的 Rust、React、Next.js、Python、Go、Vue、Nuxt 和 MIT、Apache 2.0、Commercial、GPL、Proprietary？

11. **统计数字是查询还是运营文案？** 842、618、310、29、1,842 没有计算来源，而且项目总数有两个值。

12. **`active` 和 `joined` 的精确定义？** “Active today” 没有时间字段。`Sep 2024` 没有日。Builders 默认排序叫 Recently Joined，实际不看这串文字。

13. **Step 2、Step 3 的字段还有没有？** 现在只实现了 URL，文案只点名 title、tagline、favicon、meta description、preview image。第 3 步完全没有内容。在 Step 2/3 设计确定前，`submissions` 只能按已知项留列。

14. **详情页要额外字段吗？** 列表和卡片没有 README、仓库 URL、定价、截图集、更新日志。详情页不存在，所以这些都还不是需求。不要为了“一般产品站会有”先加列。
