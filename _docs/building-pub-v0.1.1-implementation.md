# building.pub V0.1.1 实施与验收

**2026-12-29 本地最终验收**　核心功能、迁移、520 项测试、类型检查、构建及桌面和移动视口浏览器验收通过。全仓 Lint 仍有可在基线复现的 1 个错误和 12 个警告，工程检查未全部通过。开发前状态见[仓库审计](./building-pub-v0.1.1-repository-review.md)。

## 最终验收记录

### 本地持久化 D1

- Wrangler 4.114.0，绑定 DB。迁移前以 SQLite 备份接口分别备份业务库及 Miniflare 的 metadata.sqlite，核对每张表和完整性。备份保留于本机 `.wrangler/backups/pre-v011.RwtgzI/`，目录权限 0700，已被 Git 忽略。业务库备份 SHA-256 为 `e3d70d05782d44570cb29177910a02e44d123922d373becaaae8c22c3e9c4e07`。
- 迁移表已有 0000–0003。通过 `pnpm exec wrangler d1 migrations list DB --local` 核实仅缺 0004、0005，再执行 `pnpm db:deploy-local`。0004_ads_attribution.sql、0005_builder_publication.sql 依次成功，迁移记录与仓库 6 个 SQL 文件一致。
- 迁移和浏览器验收结束后分别复核。所有原业务表按原列逐行比较，含重复次数，结果一致。原有 1 个 Project、1 条投稿、0 个 User、0 个 Builder 和 0 条关联均保留。多作者项目数为 0，历史多关联保留另由内存库回归覆盖。迁移历史新增两行，Miniflare 内部 _cf_METADATA 的键 2 从 324 变为 330。
- `PRAGMA integrity_check` 返回 ok，`PRAGMA foreign_key_check` 无异常。对比从头应用 0000–0005 的隔离库，builders、project_builders、ads_order_links、ads_deliveries 的列、索引及外键一致。没有自动发布资料、核实历史关系或创建认领。
- 未运行种子脚本。浏览器使用独立的临时 Wrangler 持久目录，不包含真实历史数据。开发服务已停止，临时 D1 已删除，清理后重新比对原库通过。未访问远端 D1、部署、推送或进入后续版本。

### 工程检查

以修复后的最终重跑为准。Node 24.19.0，三组独立测试共 520 项通过、0 跳过。下方开发阶段的专项结果不重复计数。

| 命令或范围 | 最终结果 |
| --- | --- |
| `pnpm test:unit` | 372/372 通过，含投稿、审核、署名、Clerk 与 Billing 离线回归 |
| `pnpm test:design-system`、`pnpm registry:check` | 18/18 通过，31 个组件登记有效 |
| 下方独立广告与构建后 Worker 测试 | 130/130 通过，包含 17 项广告及 113 项 Worker 用例 |
| `pnpm db:check`、`git diff --check` | 通过 |
| `pnpm typecheck`、`pnpm build` | 均退出 0。构建有 PLUGIN_TIMINGS 耗时提示 |
| `pnpm design-system:check-production` | 通过，扫描 200 个输出文件 |
| `pnpm lint` | 退出 1。1 个错误、12 个警告，详见剩余问题 |

构建后另行执行以下命令。首次直接运行时，构建已启用 Clerk，隔离 Worker 缺少运行时绑定，出现 110 项失败。复跑前仅为测试进程提供指向虚构测试域的 Clerk 测试型公钥占位值和本地假密钥，外发由测试拦截，未修改环境文件或鉴权逻辑。

```sh
node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/ads.test.mjs scripts/ads-capi.test.mjs server/api/write-body-limit.workers.test.ts
```

### 浏览器实测

通过 pnpm dev 在 127.0.0.1 启动 Nuxt，关闭广告和 Clerk，Playwright 驱动 Chromium 149。桌面 1440 × 960，移动触控模拟 390 × 844。隔离库含 4 个项目、2 个 Builder、4 条关联及 1 条待审投稿。公开集合初始为 3 个项目、1 个 Builder、2 个有署名的作品。以下两种视口均通过。

| 场景 | 观察结果 |
| --- | --- |
| 独立项目 | 详情可访问，显示未认领和无公开作者，未填充样例 |
| 已核实、未认领 | 署名与 Unclaimed Project 同时显示，作者链接可用 |
| Builder 目录及详情 | 仅展示 1 位可见 Builder，搜索无匹配和恢复正常，详情列出 2 个公开作品，排除未发布作品 |
| 双向导航 | 实际点击或轻触项目 A → 作者 → 项目 B → 作者 → 项目 A，核对 canonical |
| 解除关联 | 在临时库精准解除 A 的署名后重启本地服务复测。A 仍可浏览并呈现空态，作者目录与详情计数均变为 1，B 的作者链接有效。服务层解除操作另有自动化覆盖 |
| 访问控制 | 未发布的样例同名项目、待审投稿、缺失项目、私有 Builder、缺失 Builder 共 5 组路径的页面和 API 均为 404，页面有 noindex，无静态回填。对 Builder 列表、详情和项目署名路径的匿名 POST 均返回 404 |
| 兼容与布局 | /products 和 /tools 详情均返回指向 /product 的 301。检查页面横向溢出为 0，移动端目录表格在内部滚动，已实测 Builder 表横移。未出现客户端异常或水合错误 |

**本次修复**　当目录只有一条记录时，页脚原显示“Showing 1–1 of 1 builders”。已在 `app/pages/builders/index.vue` 修正单条范围及单复数，并在 `scripts/product-detail.test.mjs` 增加 SSR 断言。两种视口复测均显示“Showing 1 of 1 builder”。未新增功能。

### 剩余问题和边界

- 全仓 Lint 的错误为 `ads/client/providers/x-pixel.ts:67` 的 prefer-spread。另有 `app/components/directory/ProjectDirectory.vue` 4 条和 `app/pages/product/[slug].vue` 8 条 vue/attributes-order 警告。分别取提交 `86abffbfe24b5c0c95ca67dba9e4dd037f215535` 的原文件，通过同一 ESLint 配置和原路径 stdin 复现全部 13 项。本轮不改既有广告调用、属性顺序或规则。
- 访问项目目录时开发服务曾提示两个分类图标 lucide:panels-top-left、lucide:palette 加载失败。图标映射所在 app/data/project-presentation.ts 未改动，未调整图标配置。开发服务对未注册 POST 路径的路由警告与预期 404 一致。
- 浏览器结论仅覆盖本机 Chromium 和移动视口模拟。未验收真机、跨浏览器、真实 Clerk、支付或广告平台，也不代表远端数据库或生产环境状态。

## 数据关系

```mermaid
erDiagram
  USERS {
    text id PK
    text clerk_user_id UK
    text role
  }
  PROJECTS {
    text id PK
    text slug UK
    text normalized_url UK
    text stage
    integer published_at
  }
  BUILDERS {
    text id PK
    text slug UK
    text name
    text type
    integer published_at
  }
  PROJECT_BUILDERS {
    text project_id PK,FK
    text builder_id PK,FK
    integer verified_at
  }
  PROJECTS ||--o{ PROJECT_BUILDERS : "历史关系可多条，已核实最多一条"
  BUILDERS ||--o{ PROJECT_BUILDERS : "可署名多个项目"
```

- User 独立存在。Clerk 登录只同步账号。匿名投稿仍进入 submissions，批准后写入项目和审核结果。投稿、登录、署名和资料发布都不建立所有权或管理权。
- 0005 只加列和索引。Builder 沿用 name、slug 和 avatar_url，新增可空 type（Person、Team、Company、Organization）、headline、bio、website_url、github_url、x_url、linkedin_url、updated_at 和 published_at。旧记录没有可信更新时间，保留 NULL，新写入维护更新时间。项目字段无需改动。
- 复合主键、双外键、删除限制和 builder_id 反向索引保留。新增 verified_at，部分唯一索引仅限制 verified_at 非空的 project_id。未复核的历史关系原样保留。添加类型约束时将生成器的重建表草稿改为原表 ADD COLUMN，未关闭外键。没有生成 Claim 或默认作者。
- 项目发布时间已到即可公开，允许独立存在。署名还要求关联已核实、Builder 资料已批准公开，三个时间均需非空且不晚于数据库当前时间。该条件用于双向读取和统计。Builder 失去最后一个符合条件的作品后从公开结果消失，资料和原批准时间保留。重新满足条件时可见，显式撤下资料则需重新发布。两类 DTO 都保留独立的 unclaimed。

## 服务与 API

| 入口 | 行为 |
| --- | --- |
| GET /api/projects、/api/projects/:slug | 保留原分页筛选和 ProjectPublic。builders 数组只包含公开署名摘要，catalog.builders 按可见 Builder 去重。 |
| GET /api/builders | 返回 success、data。data 包含 builders、total 和有公开署名的 projectCount。单条资料的 projectCount 只计算可公开展示的作品。 |
| GET /api/builders/:slug | 返回公开资料和按发布时间倒序的 projects。无资格、无记录、非法 slug 均为同一 404。 |
| GET /api/directory/products | 保留旧 DirectoryCatalog 成功结构，改查真实项目。旧分类不覆盖的 Design 映射为 other，无精选标记。 |

接口使用 no-store。公开 DTO 按字段映射，不包含用户资料、规范化网址、审核备注或核实时间。Builder 目录本轮一次取回公开列表，沿用客户端检索、排序并按 12 条分页，类型筛选取代示例标签。大规模数据尚未压测。全站搜索使用 /api/projects 的关键词查询，最多 8 条，关闭或改词取消旧请求。Discover 保留原示例，详情、正式目录和搜索不回填静态记录。示例链接可能进入 404。

内部 getProjectById、findProjectByUrl、getBuilderById、findBuilderBySlug 能查未发布记录，供服务端核对。Project 网址复用 normalizeProjectUrl。Builder 按精确 slug 和唯一约束查重，不按名称合并，也未把共享网站当唯一身份。公开查询使用 getPublishedProjectBySlug、listPublishedProjects、getPublishedBuilderBySlug 和 listPublishedBuilders。

写入只在 server/services/builder-admin.ts，均调用 requireAdmin 核对会话和 D1 账号角色。没有开放写路由、管理页面或 Agent 接口。管理员在可信服务端上下文中的操作顺序如下。

1. 核对来源和同名候选，使用 createBuilder 新建未发布资料，或 updateBuilder 修改允许的资料字段。仅接受合法 slug 和 HTTP(S) 资料链接。已公开资料的管理员编辑即时生效。
2. 人工确认署名依据后调用 verifyProjectBuilder(event, projectId, builderId)。单条 UPSERT 可核实已有组合，重复调用保留原时间。缺任一实体返回 NOT_FOUND，另一条已核实关系冲突返回 BUILDER_CONFLICT，不隐式覆盖。
3. 复核公开资料后调用 setBuilderPublished(event, builderId, true)。条件更新要求至少一个已发布且署名已核实的项目，否则返回 NO_PUBLIC_PROJECT。传 false 撤下资料。
4. unlinkProjectBuilder 仅删除指定组合，重复解除无副作用。更换作者前须单独核实，服务不自动先删旧关系再试写。

## 文件清单

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| 数据库 | drizzle/0005_builder_publication.sql、drizzle/meta/0005_snapshot.json | drizzle/meta/_journal.json、server/database/schema/index.ts |
| 契约与服务 | shared/builders.ts、server/services/builders.ts、server/services/builder-admin.ts | server/services/projects.ts、server/services/directory-products.ts、server/utils/directory-error.ts |
| API | server/api/builders/index.get.ts、server/api/builders/[slug].get.ts | server/api/directory/products.get.ts |
| 前端 | 无 | app/pages/product/[slug].vue、app/pages/builder/[slug].vue、app/pages/builders/index.vue、app/data/builders.ts、app/components/site/SearchDialog.vue |
| 专项验证 | server/api/builders/integration.test.ts | server/api/projects/detail.test.ts、scripts/product-detail.test.mjs、scripts/submit-flow.workers.test.mjs、package.json（仅测试入口） |
| 说明 | _docs/building-pub-v0.1.1-repository-review.md、_docs/building-pub-v0.1.1-implementation.md | docs/design-system/components/discovery.md、registry/components.json |

## 开发阶段专项记录（最终验收前）

开发阶段 Node 24.19.0。数据仅写入内存 SQLite 和 d1Persist=false 的 Miniflare。Vue 测试加载实际 SFC，模拟 Nuxt 请求、UI 基元及浏览器宿主。各组有重叠，按命令分别计数。

| 已执行 | 最终结果 |
| --- | --- |
| pnpm db:check、git diff --check | 通过 |
| pnpm registry:check、pnpm test:design-system | 31 个组件登记有效，18 项通过 |
| pnpm test:products | 25 项通过，含 0000–0005、本地 workerd D1、投稿审核、公开接口、SSR 和搜索 |
| pnpm test:auth | 24 项通过，模拟 Clerk、隔离 D1 |
| 下方投稿、目录、权限及索引专项 | 72 项通过 |
| 下方 AdsManager、登录面板专项 | 26 项通过，外发拦截 |
| 下方 Billing 专项 | 134 项通过，离线用例 |

```sh
node --experimental-transform-types --import ./scripts/alias-register.mjs --test shared/projects.test.ts shared/submissions.test.ts shared/indexing.test.ts shared/admin-access.test.ts shared/directory-products.test.ts server/services/submissions.test.ts server/api/submissions/integration.test.ts scripts/submit-components.test.mjs app/utils/admin-review-session.test.ts app/utils/submit-session.test.ts
node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/ads.test.mjs scripts/ads-capi.test.mjs scripts/login-panel.test.mjs
node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/api/webhooks/creem.test.ts server/services/billing-checkout.test.ts server/utils/zBilling/domain/account-summary.test.ts server/utils/zBilling/domain/billing-history.test.ts server/utils/zBilling/domain/refund.test.ts server/utils/zBilling/test/create-checkout.test.ts server/utils/zBilling/test/creem.test.ts server/utils/zBilling/test/handle-webhook.test.ts
```

初次产品专项因沙箱禁止监听 127.0.0.1 报 EPERM，广告组沙箱内未完成并中止。允许本机回环端口后隔离重跑通过。新搜索测试起初缺少 DOM 模拟，修正测试输入同步后通过。最终已执行专项无遗留失败。

| 验收 | 已取得的证据 |
| --- | --- |
| 01 独立项目 | API 返回空署名，User 和 Builder 均为零，SSR 展示真实空态。 |
| 02 核实署名 | 公开前不可见，公开后双向读取，详情链接和 canonical 正确，认领不变。 |
| 03 一人多作 | 同一 Builder 两个公开项目，重复核实不重复计数。 |
| 04 公开过滤 | 待审、草稿、未来时间、撤下、未核实均不进入对应公开集合。旧样例 slug 在 404/500 不回填，过期搜索响应被忽略。 |
| 05 错误关联 | 缺失 ID、冲突作者和重名 slug 拒绝，已有署名保留，历史多关联迁移后两条都在，外键检查无异常。 |
| 06 解除 | 精确重复解除不删主体和其他关联，最后一个公开作品消失后同步隐藏 Builder。 |
| 07 权限隐私 | 模拟匿名与普通会话直接调用服务被拒绝，D1 角色未变，DTO 未包含私有字段。无新增 HTTP 写入口。 |
| 08 回归 | 开发专项结果见上表，最终浏览器和构建后 Worker 验证见文首。 |

## 后续环境迁移与回退注意事项

本地已迁移至 0005。其他环境版本未知，变更前须另获授权、核实目标绑定和备份，检查迁移记录、外键及多关联项目。不得自动清理历史关系。

```sql
SELECT name FROM d1_migrations ORDER BY id;
PRAGMA foreign_key_check;
SELECT project_id, COUNT(*) AS links FROM project_builders GROUP BY project_id HAVING COUNT(*) > 1;
```

如需回退，先保留变更后的数据，避免覆盖迁移后新增记录。使用仍保留公开过滤条件的修复版本，直接恢复旧查询会重新暴露未核实关系和静态样例。不要删列、删表或重放样例。

## 进入 V0.1.2 前

本轮停在 V0.1.1。待用户验收公开门槛、无认领署名和纠错规则，单独决定基线 Lint 问题的处理方式，再明确下一阶段范围。没有开始 V0.1.2 开发。
