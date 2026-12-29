# building.pub V0.3 · 自动化 SEO、统计与工程收尾

2026-12-29 · `main` · `86abffbfe24b5c0c95ca67dba9e4dd037f215535` · 仅本地验收

## 结论与复现

一次启动的本地 Worker 在 D1 变更后即时提供公开正文、元数据、作者链接、Sitemap 和 API。无需生成页面、重启、重建或部署。批准与已核实署名分别生效。本次结果只覆盖站点输出，未验证搜索引擎收录。

- 使用已构建的 `.output/server/index.mjs`、Miniflare、临时 D1、真实本地 Queue 和 stdio MCP。`pnpm build` 后运行 `pnpm test:agent`。测试脚本在一个实例中依次验证待审、批准、变更、下架与恢复。生产 origin 由本机 Worker 的 dispatchFetch 输入模拟，外连被拦截。
- `/admin/projects` 复用 Projects、Builders、Credits 和 Requests。新增 Publication，选择对象，提交文字修正、下架或恢复，再确认批准或拒绝。每个对象最多一份待审变更。仅可恢复曾审核下架的记录。Builder 还须有已核实公开作品。独立的访客移除申请仍不会改变公开状态。
- 可修正名称、Tagline / Headline、描述 / Bio。ID、slug 和官网地址保持稳定。相同内容不写入。批准与更新使用 D1 原子批次及一次决策标识，保留发起人、审核人、操作和时间。当前允许同一管理员发起和确认，不是双人复核机制。
- `/admin/projects` → Analytics，或受 Admin 保护的 `GET /api/admin/analytics?days=7`，仅接受 7、30 天。无公开访客级报表。按用户要求跳过真实登录及账号联调。测试进程直接调用真实 Admin 处理器，注入隔离会话事实，执行原 D1 角色检查，未增加登录入口。未在浏览器登录后台点验新表单。

## 索引与公开资格

| 页面 | 数据与标记 |
| --- | --- |
| `/`、`/directory`、`/builders`、`/our-vision`、`/submit` | 正式环境基础页可索引，规范地址为固定路径。首页保留原站点级 JSON-LD |
| `/product/{slug}` | 已发布时间到达后可见。标题取项目名、可用 Tagline 及品牌，描述优先取正文，再回退到 Tagline 或名称 |
| `/builder/{slug}` | 公开 Builder 有至少一个已核实且已公开的项目才可见。标题取展示名及 Builder on building.pub，描述取 Headline、Bio 或简短回退 |
| `/products/{slug}`、`/tools/{slug}` | 仅在目标公开时 301，非公开和不存在返回 404。旧地址不进 Sitemap |
| 搜索、筛选、分页、Discover | noindex。UTM 不进入规范地址。现有分类仅是筛选，无独立词表页，不创建五项目门槛以外的聚合路由 |
| 登录、支付、申请跟进、Admin、法律说明、错误页 | noindex，私有接口另有鉴权。缺失实体不生成其 canonical 或旧图片。没有独立 Unlisted 状态 |

`shared/page-content.ts` 将公开 DTO 清洗为标题、描述与图片。HTTPS 且不含查询或片段的现有公开图优先，回退到 `/media/og-default.png`。`usePageMeta` 统一输出 Canonical、OG 和 Twitter。来源固定为 `shared/site.ts` 的 `https://building.pub`，不用客户端提供的 Host 拼接。仅正式 origin、生产绑定、非开发构建同时匹配时开放。其他环境返回 noindex、禁止抓取及空 Sitemap。非生产公开测试仍需另配访问限制。

`/sitemap.xml` 通过 `server/services/sitemap.ts` 批量选取合格记录，`shared/indexing.ts` 编码、去重。固定页无虚构时间。实体用公开更新时间，署名建立、解除与作品资料变化由迁移触发器同步关联时间，粒度为秒。无读时刷新，动态响应 no-store。`/robots.txt` 随环境变化。首页与 Discover 的 SSR 读取改用 useRequestFetch，避免丢失 Worker 的 D1 上下文。

### 同一实例证据

1. 两个独立项目回执引用同一份作者回执。审核前项目和两个旧路径 404，Sitemap 与 MCP 查不到。先批准作者不会出现空主页。
2. 发布 `/product/first` 和 `/product/second`，核实后 `/builder/fixture` 的原始 HTML 含两个作品链接，MCP 返回两件作品。项目原始 HTML 只有一套 title、description、robots、canonical、OG 与 Twitter 标签。内部备注与证据未出现。
3. `/product/first` 修改待审时标题及 XML 不变。获准后标题和描述立即变化。测试用脚本文本被转义，未进入 Meta。重复请求不改变 lastmod。示例见下。
4. 解除第二件作品的署名，独立作品仍返回 200，作者页与 MCP 剩一件。通过 Admin 申请并批准下架第一件后，新旧详情、公开 API 和作者页返回 404，首页、目录、推荐、MCP 及 Sitemap 同步移除。恢复审批后重新可见。
5. XML 解析检查得到 8 个唯一绝对 URL，含 5 个固定页、2 个项目、1 个 Builder。测试站点的 Sitemap 没有公开条目。

以下节选来自最终 Worker 回归。两次读取间隔超过一秒，时间为 UTC。浏览器截图与完整 XML 另取自独立浏览器复测，时间与这里不同。

```html
<!-- 首次发布，修改待审时仍相同 -->
<title>Unique fixture first — Useful tools · building.pub</title>
<link rel="canonical" href="https://building.pub/product/first">
<!-- 批准修改后，规范地址不变 -->
<title>Reviewed title — Updated summary · building.pub</title>
```

```xml
<!-- 修改前 -->
<url><loc>https://building.pub/product/first</loc><lastmod>2026-12-29T15:16:42.000Z</lastmod></url>
<!-- 获准后 -->
<url><loc>https://building.pub/product/first</loc><lastmod>2026-12-29T15:16:43.000Z</lastmod></url>
```

## 指标定义

- 页脚 Privacy choices 的站内统计和广告独立授权，初始关闭。站内统计可独立于广告 SDK 使用。前台、已挂载、真实点击才发相应事件。识别 webdriver、常见自动化 UA、预取、测试头、带 Authorization 的请求和站长会话，服务端检查同源、大小、频率及公开资格。无法完全排除伪装浏览器或伪造来源。
- `discover_impressions` 保留原有会话摘要和项目联合主键，卡片至少 50% 连续可见 1 秒，同一会话同项目一次。最近七天用于原有排序。`discovery_events` 记录事件 UUID、会话摘要、事件名、资源 ID、来源、经验证的关联 ID 和服务端 UTC 时间。单次一条，最大 2048 字节，每 IP 每分钟 120 次，重复 ID 不累加。两表共用 30 分钟标签页随机会话，撤销时清空本地会话，既有历史不回放。未保存搜索原文、完整站外网址、邮箱、私码或设备指纹。
- 统计查询最多覆盖 30 天。后续行为写入、报表查询及 Discover 读取触发过期清理。无流量时不能保证物理删除恰好发生在第 30 天。未引入定时任务或持久指纹。推荐接口没有独立推荐请求 ID，未将排序种子当作身份。
- 当前公开数量按实时资格去重。项目与署名队列、作者队列分别展示区间受理、按审核时间批准与拒绝、目前待审数量。撤回没有人工审核时间，排除在人工拒绝数之外。队列包含人工与 Agent 工作量，不计为真人访问。
- 覆盖量采用当前仍公开且本次发布后窗口内有曝光的项目数 / 当前公开项目数。缺少完整历史资格，不能推断全程合格率。首次曝光仅报告窗口内新发布且未恢复的项目，从公开至首次有效曝光按秒计算。未观测和样本为空分别显示 Not observed、No sample。

| 站内事实 | 触发与 GA4 映射 |
| --- | --- |
| project_impression | 沿用有效曝光表，站内计数 |
| project_card_click | Discover 卡片进入详情的点击，GA4 同名，仅 item_id |
| project_view | 成功显示的前台项目详情，复用 AdsManager view_product → GA4 view_item |
| builder_view | 成功显示的前台作者详情，GA4 同名，仅公开 item_id |
| outbound_click | 目录或详情的官网点击，GA4 同名，沿用项目 slug。不能推断站外到达、注册或交易 |
| submit_product | 新项目首次确认受理后使用原转化回执，GA4 同名。预览、重放、单独作者、审核及 Agent 操作不计。响应丢失仍可能少计客户端一次 |

隔离样本有 3 件作品、1 位作者和 2 个统计会话。相同事件各提交两次，结果为 2 次曝光、2 次卡片点击、4 次作品访问、2 次作者访问、2 次外跳。覆盖量 1/3，2 件没有观测到首次曝光。最近 7 天与 30 天窗口、过期删除、无样本和错序约束按测试数据核对。

- 从 Discover 进入有官网项目详情的会话中，之后从详情外跳到同一项目的会话为 1/2。另一会话点击别的项目，不计为该次导流。
- 从项目 A 进入当时有其他公开作品的署名作者主页，随后通过该主页进入不同项目 B 的会话为 1/2。回到 A 不计。两项都按会话去重，以服务器接收顺序判断。网络乱序、跨标签和缺少授权可能漏计。
- 以上为测试夹具计算结果。没有生产流量、真实 GA4 结果或搜索平台数据。

## 审计与改动清单

起点已包含未提交的 V0.1.1 至 V0.2 和其他本地改动，保留原状。已有公开 DTO、署名核实、回执、目录、静态 SEO、Discover 曝光、AdsManager 和审核入口。主要缺口为动态索引、受控修改与下架、行为归因和汇总。复用 Clerk 会话至本地 User 角色的权限检查。未新增 SDK、权限机制、云资源、依赖或 SEO 存储。

| 范围 | 本轮涉及文件 |
| --- | --- |
| SSR 与索引 | `shared/{indexing,page-content}.ts`、`app/app.vue`、`app/config/seo.ts`、`app/composables/{usePageMeta,usePageSeo,useDiscoverFeed}.ts`、`app/pages/{product/[slug],builder/[slug],submit,privacy,terms}.vue`、`server/middleware/indexing.ts`、`server/routes/{sitemap.xml,robots.txt}.ts`、`server/services/sitemap.ts` |
| 管理与统计 | `app/pages/admin/projects.vue`、`server/api/admin/{publication.post,analytics.get}.ts`、`server/api/discover/{activity,impressions}.post.ts`、`server/services/{publication,analytics,builder-admin,builder-submissions,discover}.ts`、`server/utils/analytics-request.ts` |
| 前台与广告 | `app/components/{directory/ProjectDirectory,discover/ProjectCard,site/Footer,site/SearchDialog}.vue`、`app/plugins/{activity,analytics,discover}.client.ts`、`app/utils/site-ads.ts`、`ads/client/providers/{ga4,x-pixel}.ts`、`ads/shared/{events,types}.ts` |
| 数据库 | `server/database/schema/index.ts`、`drizzle/0010_publication_analytics.sql`、`drizzle/meta/{0010_snapshot,_journal}.json`。新增 publication_changes、discovery_events、索引和 5 个关联时间触发器。未重跑持久库历史迁移 |
| 验证与说明 | `shared/indexing.test.ts`、`scripts/{ads,analytics,agent-worker,discover-worker,product-detail}.test.mjs`、`scripts/publication-check.mjs`、`package.json` 的单元测试入口、`README.md`、`ads/README.md`、`docs/design-system/components/discovery.md` 和本报告 |

## 实测结果

套件有重叠，各自列示。最终执行均无失败。

| 命令或检查 | 本轮结果 |
| --- | --- |
| `pnpm lint`、`pnpm typecheck`、`pnpm db:check` | 通过，Lint 0 错误、0 警告。修复属性顺序和 X Pixel 参数转发，保留调用对象及参数序列 |
| `pnpm build`、`pnpm design-system:check-production` | 通过，检查 243 个产物文件，未发现展示页和夹具标记。仍有编译目标与插件耗时提示 |
| `pnpm registry:check`、`pnpm test:design-system` | 33 个组件有效，18/18 |
| `pnpm test:unit`、`pnpm test:web` | 409/409、25/25。含隔离身份、私有回执、重试、撤回、支付、统计和受控变更。匿名查询码需在关闭前保存，换页丢失无法找回 |
| `pnpm test:agent` | 12/12。隔离令牌、HTTP、本地 Queue、重复投递、撤销和 SDK 通过 stdio 启动 `scripts/mcp/server.mjs`。两件作品共享作者回执。审核、发布、查询、下架验证使用同一个 Worker 和 D1，最终 `foreign_key_check` 为空 |
| `pnpm test:discover` | 10/10。18 + 18 + 4 共 40 件不重复，验证可见时长、前后台、重复曝光和活动接口 |
| Ads、CAPI 与 login-panel 脚本 | 26/26。使用隔离测试和 dry-run，验证权限、首次访问与 SPA 去重、重复转换回执、X 调用及参数。无真实账号操作 |
| Ads、CAPI 与 `server/api/write-body-limit.workers.test.ts` | 130/130。含本地构建产物的请求大小限制和限流检查 |
| Chromium 桌面 1366×940、移动 390×844 | 两个视口均通过。Discover → 第一件作品 → 作者 → 第二件作品，访问目录、开启站内统计、重访 Discover、检查私密回执 noindex。未发现横向溢出或 hydration 错误。自动化浏览器在两张统计表均留下 0 行 |

初测发现 Worker 中 Discover SSR 内部请求丢失 D1 上下文，以及旧路径未返回 301，修正后复测通过。占位 Clerk 配置产生 400，公开浏览器复测采用关闭 Clerk 和广告的隔离构建，拦截外部请求。最终标准构建另在 Miniflare 做服务回归。登录态 Admin 浏览器、真实 Clerk、真实 Codex 客户端及外部平台均未验证。当前客户端未挂载本项目 MCP，SDK 所验范围为本地协议及链路。

`server/api/billing/history.get.ts:48` 的 BigInt 字面量触发 ES2019 提示。产物使用 `BigInt("0")`。提取构建产物中的 readCount，在兼容日期 2026-07-28 的本地 workerd 输入 `[0n,17n,-1n,9007199254740992n,42]`，返回 `[0,17,null,null,42]`。未复现计数错误，未改支付、target 或依赖。另有 PLUGIN_TIMINGS 耗时提示。这些检查不代表真实支付联调。

## 后续与上线前风险

1. **V0.4 开发** 暂无已知工程阻塞。先明确 Clerk 用户与本地 User 的映射、认领证明、撤权及注销后的内容处置。署名、账号管理权和内容批准各自独立。按用户要求暂缓登录和账号测试。启用前需以两个隔离账号实测登录、切换、本人回执、管理员变更及撤销，并在浏览器复核后台操作。
2. **发布前必须落实** 经营主体、联系方式、隐私与条款、退款规则、保留期、账号注销和清理流程，以及 Clerk 生命周期通知与本地权限失效。若要求 30 天到期即物理清除，需要定时清理保障。测试页面不能作为最终政策。匿名响应丢失、查询码无法找回需明示。无外链入口保持禁用并说明原因，服务端仍要求网址。截图存储及无链接模型可延后。真实 Codex 接入需另验。
3. **环境与回退** 仅在临时 D1 按 0000–0009 → 0010 建库验证，未核对或改动本地持久库及远端。`wrangler.jsonc` 的 DB 名为 `building_pub_test`，需核对实际环境、库 ID、ASSETS、METADATA_RATE_LIMITER 与 Secrets。`wrangler.agent.local.jsonc` 中的 INTAKE_QUEUE 仅证明本地链路。将来获得授权后先核对迁移账本、备份并演练恢复，在副本按编号只应用缺失版本，对照行数、ID、关联、完整性与外键，再回归核心路径。失败时暂停写入，恢复匹配的代码和数据库快照并核对差异。
4. **V0.6 可复用** `server/services/projects.ts` 的 publishedProject、publicAttribution、getPublishedProjectBySlug 及 `server/services/builders.ts` 的 getPublishedBuilderBySlug。通过 `shared/page-content.ts` 的 productMeta / builderMeta 与 `shared/site.ts` 的可信地址复用公开事实。未实现实体 GEO 或新 JSON-LD。
5. **V0.6 完成并获上线授权后** 核对正式域名、APP_ENVIRONMENT、预览访问限制、SSR、robots、规范地址、404 和 XML。验证 GSC 域名所有权后再提交 `https://building.pub/sitemap.xml`，抽验 URL 并跟踪收录。检查 GA4 自动历史、搜索、表单及外跳采集，关闭可能重复或携带隐私的自动事件。按同意组合核验首屏、SPA、拒绝与撤销。优先验证 outbound_click、submit_product 两项关键事件，核对 X Pixel 与 CAPI 共用事件 ID 去重和 paid 回执。未向生产平台发送数据，未部署、推送或操作远端资源。
