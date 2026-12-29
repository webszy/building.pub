# building.pub V0.1.1 仓库审计

## 基线与边界

审计基于 building.pub 仓库的 `main`，提交 `86abffbfe24b5c0c95ca67dba9e4dd037f215535`。工作区 dirty，仅有未跟踪的 `.openidea/`，未改动。没有 CodeGraph 索引。以下是开发前的源码和本地只读检查结果。早期 `_docs/data-layer-audit.md` 的目录和投稿结论已过时，历史认领说明中的复数 Builder 地址也与现行路由不同。仓库未见独立完整原 PRD，差异按本次提供的 PRD 摘要核对。

| 模块 | 状态 | 证据和边界 |
| --- | --- | --- |
| 工程与 UI | 已完成，可直接复用 | package.json 固定 Nuxt 4.6.4、Vue 3.5.45、Nuxt UI 4.10.0、Clerk 2.6.21、Drizzle ORM 0.45.2、Kit 0.31.10。nuxt.config.ts 启用 cloudflare-module，wrangler.jsonc 指向 DB 和 drizzle，兼容日 2026-07-28。已检索 registry/components.json 和 docs/design-system，复用 UiAsyncState、现有卡片、Avatar 和页面元数据。 |
| 数据基础 | 已完成，可直接复用 | server/database/client.ts 包装 D1、Drizzle 和异常。0000 账号与账单，0001 目录，0002 角色及限流，0003 投稿字段，0004 广告。database/catalog.sql 为计费种子，database/local/project-read-fixture.sql 为本地样例，有删除语句，未运行。 |
| User 与 Admin | 已完成，可直接复用 | auth/redirect-target 和 services/users.ts 校验 Clerk 会话，取后端资料，按 clerk_user_id 同步，保留角色。require-admin.ts 校验 D1 users.role。登录不建 Builder。后台有 submissions 和 projects 页面，后者只列已发布项目。未验证线上配置。 |
| 投稿、审核、发布 | 已完成，可直接复用 | submit.vue 调 metadata/extract 和 submissions。shared/submissions.ts 校验，services/submissions.ts 限流、规范化、pending 去重，管理员 approve 通过 D1 batch 建项目并回写批准结果，reject 单独更新。无自动署名或认领。 |
| Project | 部分完成，需要扩展 | schema/index.ts 的 projects 已有 id、slug、name、tagline、description、websiteUrl、normalizedUrl、logoUrl、previewImageUrl、category、kind、stage、isOpenSource 及三个时间。slug 和规范网址唯一。services/projects.ts 有公开列表、Slug 详情、DTO 和统计，缺独立 ID、网址查询和受控关联。 |
| Builder | 部分完成，需要扩展 | builders 仅 id、slug、name、avatar_url、created_at 和唯一 slug。缺资料字段、发布门槛、独立服务和读 API。无与 users 的隐含关系。 |
| 作者关系与认领 | 存在技术问题 | project_builders 有双外键、复合主键和反向索引，可存真实多对多关系，但无核实证据。列表和详情读全部关联，统计计入所有 Builder。claimStatus 只有类型与 unclaimed 默认值，详情 UI 却要求 claimed 才显示署名。认领和资源授权未实现。 |
| 目录与详情 | 存在技术问题 | DirectoryProjectDirectory 已调 /api/projects。product/[slug].vue 在 404 和失败时回填 shared/directory-products.ts。旧 /api/directory/products 和 SiteSearchDialog 也是静态数据。builders/index.vue 和 builder/[slug].vue 只用 app/data/builders.ts、builder-profiles.ts，含固定人数、活跃状态与示例作品。 |
| Discover | 与本轮接入无关，暂不处理 | 首页 HomeDirectory 读 discover-home.ts，/discover 用 discover-feed.ts 和本地交互，依赖静态目录和头像。保留样例范围，点击后仍须通过正式详情公开查询。 |
| HTTP 与 Agent | 部分完成，需要扩展 | server/api 已有 projects、submissions、metadata、admin、auth、me、billing、webhooks 和 ads 等。Builder HTTP 读取缺失。MCP、Agent Token 和独立 Agent 提交尚未实现。 |
| SEO | 部分完成，需要扩展 | usePageMeta 生成 canonical，shared/indexing.ts 按路径及 query 控制索引，robots 和 sitemap 由 server/routes 输出，站点地图仅含 5 个固定路径。正式 /product/:slug、/builder/:slug，/tools 和 /products 详情 301 到单数。保留规则，确保错误页 noindex。动态 sitemap 延后。 |
| Billing 与 AdsManager | 与本轮开发无关，暂不处理 | 保留既有服务、回执、事件和配置。只做相关离线回归。 |

## PRD 差异及风险

- 保留单一必填 website_url、normalized_url、现有类别、kind 和阶段枚举。无外链、多外链、完整分类表仍需后续迁移。Building、Launched、Experiment 表达产品阶段。pending、approved、rejected 属于投稿审核。published_at 控制展示，现无独立软删列，撤下需清空发布时间，硬删由实体缺失和外键处理。
- 只读打开唯一已发现的本地 Miniflare 业务快照，迁移记录至 0003，关联 0，多关联项目 0，外键检查异常 0。远端数据、迁移历史和真实环境均未知。上线前按实施报告复核。不能将关系存在当作已核实。
- 影响前后台项目列表、作者统计、详情卡片、搜索、兼容目录及既有静态链接。旧样例链接可能变成真实 404。部分旧测试断言要求静态回退、未核实关系和认领门槛，需要替换。上线前须按顺序迁移再切换代码。

## 最小计划

1. 增量添加 Builder 可空资料、发布时间和关联核实时间，仅对已核实关系按项目建部分唯一索引。保留历史 ID、slug 和原关系，旧资料默认不公开。
2. 复用 Drizzle 与 requireAdmin。增加受控资料写入和署名操作、公开 Builder 列表与详情。双向读取统一要求资料已发布、关系已核实、作品已发布。认领独立。
3. 接入现有三张详情及目录页面，关闭旧目录和搜索的样例旁路。保留投稿、登录、支付、广告及 Discover 实现。
4. 用 scripts/test-database.ts 内存库、Worker 本地 D1、API 和 Vue SSR 专项验证八组案例，执行 registry:check、test:design-system 与 db:check。完整测试、lint、typecheck、build、运行应用及部署不在本轮授权范围。
