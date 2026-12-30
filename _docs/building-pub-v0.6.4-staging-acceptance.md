# building.pub V0.6.4 · Staging 验收报告

2026-12-30，时间均为 UTC。**Staging 部署 PASS，真实验收 PARTIAL，V0.7.0 暂不准入（NO-GO）。**

## 一页摘要

| 项目 | 本轮实际结果 |
|---|---|
| 候选 | main 基线 `bc025f0d4fb73e18dd4b34813f4887f159e90246` 加已锁定 33 项变更。无新 commit。候选 SHA-256 `cabee15b83f873452ead79d3d8945b76b9adf03a5a4c6c7557b1e2ea30e9dbc5` |
| 部署 | [受保护 Staging](https://building-pub-staging.cycceme.workers.dev/) · Worker `building-pub-staging`。Version `e674144b-8922-47c9-8815-4a2985dea9b3`，Deployment `47b9de72-c18c-47e8-9293-ec13abedbda5`，14:21:41.463752 上线，100% 流量。14:53 复读一致 |
| D1 | `building-pub-staging-db`，`05254927-2ef5-405c-bdb4-615f8ac5ba07`。真实账本由 0010 升至 0016，共 17 条，137 个定义一致，外键异常 0 |
| 一致性与恢复 | 维护期间已私有导出，前后书签相同。独立 SQLite 内存库恢复真实导出并演练全部 6 号增量。原业务列逐行一致。未覆盖线上库 |
| 本地与构建 | 上阶段 Unit 497/497、Claims 39/39，专项全通过。本阶段重新核对 502 文件并于 14:17:23.240 新构建，包装器、隔离、真实配置预检和 dry-run 通过 |
| 真实身份 | 专用 A/B/C/D 登录、A 托管注销、D 封禁、签名回调、单条重投、撤权、B 再认领及独立移除申请处理通过。按站长指示跳过 GitHub OAuth |
| 业务 | Web、REST、Codex stdio、Remote MCP、Queue、Cron、公开目录、九阶段、图谱与双视口实测。站长原账号未改，[DeepUsername](https://building-pub-staging.cycceme.workers.dev/product/deepusername) 保持公开 |
| 邮件 | 发件域已启用且仅绑定一个测试地址。两条通知均已确认。one 先审批后确认，站长实收 1 封发布通知，内容和链接正确。two 在确认后、审批前撤销成功，通知已关闭 |
| 准入阻塞 | 邮件确认已落库。先确认后审批的最终投递和必要的交互补验仍待完成。C 的临时管理员身份尚待处置。生产运营主体、联系渠道、隐私与保留规则仍待确认 |
| 边界 | 只操作独立 Staging 和 Clerk Development。无生产操作、收费扩容、DNS 修改、真实库恢复覆盖、Git 提交或推送。未新增业务功能 |

## 真实部署与恢复记录

`wrangler` 均使用项目内 4.114.0、明确的 Staging 配置或经核验的临时 Staging 配置。操作前确认部署账户匹配、旧版全部流量、历史数据、无异常任务、队列无积压、Cron 数 0。部署前真实回读取代旧配置任务的过期结论。

1. **环境就绪。** `email sending list/settings/dns get building.pub`、`email routing addresses list` 退出 0。Cloudflare 报 Enabled=true，公共 DNS 可解析三条 MX 以及 SPF、DKIM、DMARC，指定收件人已验证。未执行域名开通或 DNS 操作。Clerk GET /v1/instance 返回 200 且匹配已配置的 Development 实例和公钥。独立任务确认两项订阅，后续实际事件也已验证。
2. **暂停写入。** `queues pause-delivery building-pub-staging-submissions` 退出 0，回读 delivery_paused=true。14:18:57.492294 维护 Deployment `67b0c437-1b2e-40c9-95ca-096e1b581ca8`、Version `b73ed903-48d8-472d-a17a-b3ec5a101445` 占 100%。该版本没有 D1 绑定，无 Cron，Queue 仅延迟重试，所有入口返回空 503、Retry-After 120 和禁止缓存与索引头。首页及 API 实测 503。原版 ID 见迁移前基线。
3. **一致备份。** 14:19:36.247–14:19:41.345，`d1 time-travel info` → `d1 export building-pub-staging-db --remote --output <私有目标>` → `d1 time-travel info` 均退出 0。书签一致，39,644 字节，SHA-256 前缀 `9c521766985f`。SQL 和含完整校验值、书签及版本的私有元数据在原机 Git 忽略目录保留，目录 0700，文件 0600。未将备份或书签复制到报告或证据目录。
4. **独立恢复。** 首次直读遇到 `no such table: main.agent_jobs`，原因是导出中行引用了稍后才声明的表。原 SQL 保持只读。重试按 sqlite3.complete_statement 分句，把 28 条 CREATE TABLE 提前，其他语句保持原顺序。在新内存库启用外键，单事务延迟到提交时检查。恢复后 integrity_check=ok，foreign_key_check 为空，108 个定义与 0010 匹配。验证 11 项账本、用户角色、任务及令牌、历史项目及来源和空表基线。此恢复方式只验证了独立 SQLite 目标，未执行远端灾备切换。
5. **真实副本演练。** 将恢复库复制到另一内存库，顺序执行 0011、0012、0013、0014、0015、0016，每步提交、核对账本、完整性、外键和空库同版本定义。对象数依次为 110、113、120、124、133、137。27 张业务表原有列逐行保持不变。历史 Agent 来源 institutional=0、首次发布时间正确。原库没有认领或移除申请，用后续真实流程验证这些状态。
6. **迁移与发布。** 复核暂停状态、备份摘要及相同书签，核对 17 个 SQL 文件及前 11 条账本。`d1 migrations apply building-pub-staging-db --remote` 退出 0，新增 ID 12–17，各一次。迁移后复核 137 个定义、外键、用户、财务、历史 URL 与来源、审批和任务，无异常。隔离构建执行 `node scripts/staging/deploy.mjs --deploy` 退出 0，包 3482.08 KiB、gzip 760.72 KiB。实际绑定通过后 `queues resume-delivery building-pub-staging-submissions` 退出 0，14:22:48.620 回读未暂停、积压 0。
7. **运行与隔离。** 首次上线探测未通过保护断言，未恢复消费。随后五个未认证入口均 401、noindex、no-store，受保护历史页 200 且含 JSON-LD，全部复核后才恢复消费。workers.dev 开、preview 关，实际 DB、ASSETS、限流 30/60s、INTAKE_QUEUE、Cron `*/10 * * * *`、全部配置变量、7 个预期 Secret 名称及单一收件人均匹配。14:23–14:53 指定脚本 GraphQL 聚合记录 fetch 成功 4273、客户端断开 7、queue 成功 6、cron 成功 3，所列 errors 均 0。计数包含该窗口全部请求，不推断为测试独占流量。

## 候选清单与变更

已核对仓库 AGENTS.md、V0.6 两份审查、V0.6.1、V0.6.2、账号注销审计、V0.6.3 和两个独立配置任务。历史测试数不计入本轮。

- 基线为 24 个已跟踪改动加 5 个新增文件。业务包括账号清理、Webhook、权限、投稿来源、独立移除、管理及隐私页等。数据库包括 schema、journal、0016 SQL 和 snapshot。测试包括回归、夹具和 package 脚本。原有四份未跟踪报告及本机工具目录 `.codex/`、`.openidea/` 不属于包内容。
- 原始工作树摘要 `bdbe710ce73e9f5743a6b0ca4c2bd35b0bae2dca51e0fe4a9d19c7abe2245eca`。只读与本地验收阶段改了 2 个图谱文件和 2 个测试文件。真实部署阶段未改动候选源码。最终 28 个已跟踪改动、5 个新增文件，见[完整变更清单及 SHA-256](v0.6.4-evidence/candidate-delta.sha256)。可在根目录运行 `shasum -a 256 -c _docs/v0.6.4-evidence/candidate-delta.sha256`。
- 整体摘要对 `git ls-files` 加清单内新增的 0016 SQL、snapshot、account-fixture、account-lifecycle.test、account-cleanup 共 502 个文件排序，依次拼接 UTF-8 路径、NUL、文件 SHA-256 原始 32 字节，再取 SHA-256。工作树与隔离副本构建前后相同。排除生成物、秘密及未跟踪报告。换候选需重新核算并重跑受影响验收。

## 迁移前只读基线（历史状态，已由上述部署更新）

### A1、A4 与 H

仅使用指定 Staging 配置和现有 Wrangler 登录。13:43–13:49 的分次查询未锁库，不能当作恢复点。以下命令均退出 0。Wrangler 命令显式使用 `--config wrangler.staging.jsonc`，单独解析 JSON，仅保留必要字段。

| 方法 | 结果 |
|---|---|
| `whoami --json`、`deployments status --name building-pub-staging --json`、`versions view <上列 Version> --name building-pub-staging --json` | 已登录账户包含目标账户（尾号 dcffe6），版本及流量见摘要。与生产隔离的比对只读了仓库配置 |
| Cloudflare 官方 API GET，目标 Worker 的 `settings`、`subdomain`、`schedules` | 均 200。workers.dev 开启，版本预览关闭。ASSETS、DB、INTAKE_QUEUE、METADATA_RATE_LIMITER 均在。限流命名空间 1847293631，30 次/60 秒。真实 Cron 数 0，候选为 `*/10 * * * *` |
| `queues info building-pub-staging-submissions`、指定 Queue 与 metrics GET | ID `aa97a355afe5420ea804c4b886120ad7`。两个 GET 均 200。唯一生产者、消费者均为目标 Worker。批大小 1，等待 1000ms，并发 1，重试 5。积压 0 条、0 字节，未投递或重放 |
| 版本绑定比对 | APP_ENVIRONMENT、APP_URL、NUXT_PUBLIC_SITE_URL、NUXT_PUBLIC_CLERK_SIGN_IN_URL 及 SIGN_IN/SIGN_UP_FALLBACK_REDIRECT_URL 均匹配。ADS_ENABLED、NUXT_PUBLIC_ADS_ENABLED、NUXT_CREEM_PAYMENT_ENABLED、NUXT_PUBLIC_CREEM_PAYMENT_ENABLED 均为 false。无正式归因调用测试 |
| 线上 Secret 名称 | 仅 NUXT_CLERK_SECRET_KEY、NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY、STAGING_BROWSER_PASSWORD、STAGING_MCP_KEY。缺 CLERK_WEBHOOK_SIGNING_SECRET、PUBLICATION_EMAIL_ENABLED、PUBLICATION_EMAIL_FROM 和 PUBLICATION_EMAIL 绑定。未读取云端密钥值 |
| 外围 GET | 未带凭据的首页、favicon.svg、/api/v1/submission-schema 均 401。下列受保护请求使用独立外围凭据，无 Clerk 会话，不跟随跳转。所有抽查响应均有 noindex、no-store |

读取方法参照 [Wrangler 官方命令](https://developers.cloudflare.com/workers/wrangler/commands/general/) 和 [D1 命令](https://developers.cloudflare.com/d1/wrangler-commands/)。原始账户详情、头部、配置文件和私有日志未归档。

### B1 与 G1

`d1 info building-pub-staging-db --json` 和 `d1 execute building-pub-staging-db --remote --command <只读 SELECT> --json` 成功。按 sqlite_schema、pragma_table_info、pragma_foreign_key_check、状态分组和必要的公开字段核对。

- D1 info 报 28 表。过滤内部对象及迁移账本后，108 个具有 SQL 的对象与本地 0000–0010 对照，忽略空白和大小写后差异 0。外键异常 0，`database/check-project-url-conflicts.sql` 聚合冲突 0。
- 账本 ID 1–11 依次对应 `0000_fast_magdalene`、`0001_project_directory`、`0002_user_role_submission_limits`、`0003_submission_details`、`0004_ads_attribution`、`0005_builder_publication`、`0006_content_review`、`0007_agent_intake`、`0008_discover_impressions`、`0009_web_receipts`、`0010_publication_analytics`，扩展名均为 .sql。
- [DeepUsername](https://building-pub-staging.cycceme.workers.dev/product/deepusername) ID `7d1df80e-4e7b-42bf-87cf-1e7b7c5cf120`，slug `deepusername`，官网和规范化值均为 `https://deepusername.ai/`，公开条件满足。唯一批准记录有审核人，创建、审核与发布均为 2026-12-29 15:54:10。Builder、Builder 投稿、署名及发布变更各 0。详情显示未认领，0010 尚无 claim_requests。
- 用户 1、管理员 1。Token 共 2，按查询时未撤销且未到期的条件为 2，未调用。投稿 1 approved，对应 Agent project 任务 1 succeeded，sent 和 commit 标记存在，任务 owner 与投稿人一致，Web 回执 0。没有未发、排队、异常或缺成功提交标记的任务。这条记录能按任务 ID 识别为 Agent 来源，0016 应保持 institutional=0，迁移后仍须复核。
- 旧库无 submission_notifications、notice_confirmations、account_cleanup、builder_privacy_reviews 表，无法从旧库证明新版通知、外部交接和清理状态。支付客户、订单、订阅、退款、争议、账单回调、权益授予、广告投递均为 0。没有发现需猜测归属的数据。迁移前需用停写后的副本重查。
- 云端只读阶段迁移数 **0**。待按顺序执行 `0011_anonymous_mcp`、`0012_submission_notifications`、`0013_creator_claims`、`0014_first_publication`、`0015_notice_confirmation`、`0016_account_lifecycle`。不修改已入账迁移。

### A2、A3 独立任务交接

Clerk Development 独立任务确认公私钥属于同一测试实例，GitHub 使用共享 OAuth，开发登录页实际显示按钮。已为准确路径 `/api/webhooks/clerk` 订阅 `user.updated` 与 `user.deleted`。旧环境外围 401 取自独立任务，未推断为签名投递结果。候选 `scripts/staging/worker.mjs:29–43` 仅给无查询的精确 POST Webhook 独立入口，由 `server/api/webhooks/clerk.post.ts:9` 验签。服务密钥仅允许约定的 v1 与精确 MCP POST。保留普通页面的 Basic。部署后需核对服务商投递记录、重试与接收时差。

邮件独立任务用 cf 1.2.0 确认权益与指定收件人。账户收件范围较宽，必须依赖受限 Worker 的单一 destination_address。当时独立任务记录发件域未开通，地址授权未证实。独立任务预览需 6 条 DNS，其中根域 DMARC 的 p=reject 会影响其他发信来源。本轮以实时回读为准，未改 DNS 或套餐。真实配置预检只证明防护和本地配置满足脚本要求。

## 本地验证与缺陷（上阶段已完成）

使用全新临时副本、已安装依赖和独立 HOME，关闭离线依赖自动重装，不复制真实环境文件。Node 24.19.0、pnpm 11.24.0、Wrangler 4.114.0。编译时注入合成 Clerk 测试配置。下表中 pnpm 采用 `node <pnpm.cjs> --config.verify-deps-before-run=false --config.offline=true run <脚本>`。各套件交叉覆盖，不能累加。[脱敏运行摘录](v0.6.4-evidence/local-checks.txt)

| 实际命令或脚本 | 退出 | 结果 |
|---|---:|---|
| `node node_modules/nuxt/bin/nuxt.mjs prepare`、`lint`、`typecheck`、`db:check` | 各 0 | 类型、Lint、Drizzle 检查通过 |
| `registry:check`、`test:design-system` | 各 0 | 33 组件，18/18 |
| `test:unit`、`test:claims`、`test:auth`、`test:web` | 各 0 | 497/497、39/39、24/24、28/28 |
| `test:agent`、`test:remote`、`test:geo`、`test:discover`、`test:products` | 各 0 | 49/49、7/7、22/22、13/13、25/25 |
| `build`、`design-system:check-production` | 各 0 | 新产物 289 个检查文件无示例路由和夹具标记。构建有 PLUGIN_TIMINGS 性能提示 |
| `node --test scripts/staging/worker.test.mjs` | 0 | 1/1。Miniflare 本地 D1、受保护 SSR、合成签名、MCP 初始化、Queue、邮件 Mock 与索引边界 |
| `node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/agent-worker.test.mjs` | 各 0 | 默认 SDK stdio 已含于 Agent。另跑 BUILDING_PUB_TEST_REMOTE=1、BUILDING_PUB_TEST_CODEX=1、两者同时置 1，各 1/1。Codex 0.179.0 只连接回环地址 |
| `python3` 内存 SQLite、`node --test browser.mjs` 临时验收脚本 | 各 0 | 合成恢复与升级、两种视口及双向导航，详见下文 |
| `collectDeploymentIssues`、本地精确值扫描、`git diff --check` | 各 0 | 按部署脚本组装真实测试配置，仅在内存核对，问题 0。开发文件 0600，外围目录 0700，独立文件 0600，均由 Git 忽略。新 .output 全部 352 个文件中已知实际凭据及收发地址命中 0 |
| `node scripts/staging/deploy.mjs` 默认 --dry-run | 首次 1，重试 0 | 只用合成配置。新副本缺 .wrangler 父目录，脚本第 44 行 mkdir 报 ENOENT。仅在临时副本执行 `mkdir -m 700 .wrangler` 后通过。135 个静态文件，包 3481.46 KiB，gzip 760.83 KiB，含单一收件地址、DB、Queue、限流、Assets。未传 --deploy |

### 修复与可复现性

- **P1 · G3 本地已修复，本轮已通过线上复验。** 原先 `app/composables/usePublicGraph.ts` 只允许 allow-index 生成图谱。现在第 7–17 行对可信 preview-origin 开放同样的公开路径，保留过滤查询、无数据和非公开页面限制。`server/middleware/indexing.ts` 仍要求准确的测试域与环境相符。`shared/geo.ts:110` 只转换站内 @id、url、面包屑 item，alternate 同步到预览域，不改外链和正文，不更改 robots 或 Sitemap 权限。
- `scripts/geo.test.mjs:18` 检查源链接、正文及后续生产序列化不变。`scripts/staging/worker.test.mjs:65,143–175` 检查 no-store、外围 401、标题、描述、H1、canonical、OG URL、alternate、Project/Person 双向引用、官网、过滤参数、登录页、robots、llms 和默认空 Sitemap。真实旧版页面不能证明候选通过。
- **P2 · 模拟部署目录初始化。** 在全新副本中先确保外围父目录存在。后续可完善初始化，禁止用新随机值替换现有外围凭据。本次未改部署脚本。
- 本地 Codex 及 SDK 对照 8 个工具与 Schema，分别为 get_submission_schema、search_projects、search_builders、get_project、get_builder、submit_project、submit_builder、subscribe_submission_email。`scripts/publication-check.mjs:334` 起实际验证 pending → published → credited → claimed → edit-pending → edited → unlinked → withdrawn → restored。邮件捕获器验证发布、署名与恢复不重发。补件、同意和通知另由专项覆盖。
- 本地 SQLite 先按 0000–0010 建库，加入合成管理员、已审项目、Person 署名、Agent 成功任务、Token、管理员直录、Removal 和财务关联。通过 SQLite backup 复制到第二个内存库，核对恢复前后完整 dump 一致。逐个应用 0011–0016，每步 integrity_check 为 ok、foreign_key_check 空。9 张表原列逐行相同，首发时间和独立申请保留，Agent 与直录分别为 0/1。重复清理主体、重复开放复核和非法脱离均按约束拒绝。此处为自建演练账本。本轮另用真实 D1 导出完成独立恢复，见上文。
- 浏览器使用 Chromium 149.0.7827.55。临时脚本复用包装器测试的 Miniflare 初始化，Playwright 同源请求在本地分发，加载新构建静态资源，阻断外部请求。首次第二作品使用未来发布时间，按公开规则被过滤，改用过去的合成时间后两端均成功点击 Fixture Work → Fixture Maker → More Work，切页后 canonical 和唯一 JSON-LD 对应新实体。未修改业务日期逻辑。

## 只读阶段的旧版和本地截图

**历史云端**通过外围后 GET 首页、directory、discover、builders、DeepUsername、submit、submissions、login、privacy、terms 均 200，未登录 admin/projects 返回 302，mcp、llms.txt 和不存在路径 404。DeepUsername 的标题、描述、H1、canonical、OG URL、官网均在，详情无 JSON-LD。robots 全禁抓，默认 Sitemap 0 个 loc，受保护 preview=1 有 6 个且包含历史项目。未向外部索引工具提交。浏览器仅渲染经授权 GET 的原始 SSR 与同源样式，禁用 JS 和站外图片，截图中的外图留空无法判定源站是否可用。

**本地候选**在 1440×960 和 390×844 各检查 14 个路径，含首页、Discover、Directory、Builders、Project、Builder、两种投稿入口、进度页、登录入口、MCP、Terms、Privacy 和 404。13 个正常页面各有 1 个 H1，Vue 已挂载，错误页为 404。两端文档横向溢出均 0，未捕获 pageerror。控制台有隔离拦截的模拟 Clerk 资源失败及预期 404。不能据此确认登录、加载中状态、账号后台或邮件交互没有问题。

| 截图来源 | 桌面 | 移动 |
|---|---|---|
| 旧版云端 DeepUsername SSR | [1440](v0.6.4-evidence/legacy-1440.png) | [390](v0.6.4-evidence/legacy-390.png) |
| 本地候选 Project | [1440](v0.6.4-evidence/local-1440-product.png) | [390](v0.6.4-evidence/local-390-product.png) |
| 本地候选 Builder 及两件作品 | [1440](v0.6.4-evidence/local-1440-builder.png) | [390](v0.6.4-evidence/local-390-builder.png) |
| 本地候选投稿 | [1440](v0.6.4-evidence/local-1440-submit.png) | [390](v0.6.4-evidence/local-390-submit.png) |
| 本地候选 MCP | [1440](v0.6.4-evidence/local-1440-mcp.png) | [390](v0.6.4-evidence/local-390-mcp.png) |

## 真实环境验收矩阵

判定严格限定于本次实际动作。PASS 表示列明的验收范围完成，PARTIAL 表示证据不完整，FAIL 表示观察到预期不符，UNVERIFIED 表示未验证，BLOCKED 表示前置条件未满足。上阶段的本地证据独立列于前文。

| 验收项 | 方法 | 实际证据 | 判定 | 剩余事项 |
|---|---|---|---|---|
| A1 资源 | Wrangler 与官方 API GET | Worker、D1、Queue、Cron、限流、Assets 和 Email 匹配 | PASS | 切版后重新核对 |
| A2 Clerk | Development API 与 Dashboard | 实例配对，GitHub 按钮、两项订阅和真实签名均生效 | PASS | GitHub 授权流程按指示跳过 |
| A3 邮件准备 | 账户、公开解析及实际绑定 | 域启用，唯一目的地址匹配，收件人反馈首封实收 | PASS | F 项另判 |
| A4 保护 | 未认证与受保护 GET | 外围 401，noindex、no-store，默认空 Sitemap，支付广告关 | PASS | 保持边界 |
| A5 夹具 | 专用身份和统一标记 | 仅新建合成身份及 .example 内容 | PASS | 见台账 |
| B1–B2 | 账本及停写前后书签 | 0010，私有备份校验成功 | PASS | 保持私有 |
| B3–B4 | 真实备份独立恢复和第二副本升级 | 外键、约束、27 表原列、逐号账本通过 | PASS | 远端覆盖未执行 |
| B5 | 实际 D1 增量 | 0011–0016 全部成功，历史及外键正确 | PASS | 不重放 |
| C1–C2 | 候选摘要、新构建与版本回读 | 指定版本 100%，已恢复受限流量 | PASS | 无生产授权 |
| D1 | 4 个独立浏览器正常登录 | A/B 初始普通用户，C 受限授权后访问后台，B 和 C 正常退出并回读 signedIn=false | PASS | GitHub OAuth 为本轮豁免项 |
| D2 项目 | 浏览器同源业务请求 | A 认领、要求补充、补件、批准、修改、审批。B 修改 A 项目 403，查看 A 回执 404。B 后续主动解除 | PASS | 无 |
| D3 Builder | 独立申请及编辑 | A 批准、编辑、主动 release 后重新申请，B 后续再认领。C 撤销 B 的管理权，2 条来源复核经后台处理 | PASS | 无 |
| D4 注销 | Clerk 托管 Security → Delete account | A 14:46:34.728 提交，14:46:35 收到并完成，秒级精度。signedIn=false、邮箱清空、3 条历史认领已撤销且证据清空。申请脱离账号后仍 pending，C 可独立处理。B 再认领两项 | PASS | 当前账号流程通过，历史通知见 F3 |
| D5 封禁 | 仅新建专用 D | 14:43:27.914 发起，14:43:29 回调及完成，旧浏览器 signedIn=false。禁用保留邮箱，与删除不同 | PASS | 未解封或删除 D |
| D6 投递重试 | Clerk Development 的 Svix 单条 Replay | 首次 user.updated 与 user.deleted 成功。14:49 只重投 A 原始删除事件，HTTP 200。两条清理记录仍各尝试 1 次，完成时间不变，B 两项授权仍有效。Cron 运行成功 | PASS | 未主动破坏服务制造故障，自动失败补偿沿用本地证据 |
| E1 Web | 独立测试会话调用现有 Web 接口 | Project、Builder、联合提交 201，进度查询、needs information → supplement → pending、批准及拒绝实测。缺 headline 返回 400，已占署名返回 409 | PASS | 浏览器视觉覆盖单列 G4 |
| E2 REST | 合成请求与同键回读 | 未确认 400 INVALID_FIELDS。独立投稿及重复均 202 且 URL 相同。跨 MCP 重放亦相同 | PASS | 未新增独立草稿状态 |
| E3 stdio | 临时 Codex 0.179.0 与仓库适配器 | 真实 Staging，8 工具 Schema 匹配，联合投稿、查重及双向关联回读 | PASS | 无生产 Token |
| E4 Remote | 独立 Codex Streamable HTTP | 初始化、8 工具契约、重复联合投稿、独立项目、人物和联系候选，关联回读与 stdio 一致 | PASS | 无 |
| E5 Queue/Cron | D1、Queue metrics 与聚合 | 4 条本批任务 succeeded，有派发和提交标记，队列积压 0，定时触发有成功记录 | PASS | 无人为故障 |
| F1 首封确认 | 仅限定收件人、收件端反馈 | 用户反馈已实收且内容正常。应用未保存供应商消息 ID，未采集原始邮件 | PASS | 不据此推断业务确认或最终邮件 |
| F2 申请与确认 | 两个结果各两次相同申请 | HTTP 200，各生成一项确认。14:55 两项尚未点击，14:57:34 已确认 two，14:58:50 两项均有 verified_id。14:59:18 通过 Wrangler D1 只读复核（退出 0），两项均无可用确认凭证，error 均空 | PASS | 早期 waiting 对应尚未点击的状态，未发现确认写入异常 |
| F2 先审批后确认 | one 已发布，收件人随后确认 | 14:57:59 记录 sent。站长核对仅收到 1 封 “Your project is now live on building.pub”，内容和项目链接正确。通知行邮箱、项目联系邮箱、来源 URL 均已清空，关联确认行数 0 | PASS | 真实收件及本例重复申请未造成重复发布邮件均已验证 |
| F2 先确认后审批 | two 已确认后撤销 | 15:08:32 项目 pending、通知 waiting，15:13:24 通知关闭，项目仍待审 | PARTIAL | 此通知不能再验证最终投递，需另用有效授权的新样本 |
| F2 拒收或撤销 | 收件人撤销 two | 15:13:47 和 15:14:01 用 Wrangler 只读查询 D1（退出 0）。状态 closed，关闭同秒有拒收记录。通知行邮箱、项目联系邮箱和来源 URL 均已清空，关联确认行数 0，无发送错误 | PASS | 已验证审批前撤销。审批后不再入队依据 server/services/publication-email.ts:38–40 的 waiting 条件，未实际审批 two |
| F3 身份与邮件 | 注销前后通知对照 | 匿名通知不因 A 注销消失。当前公开接口不创建旧版绑定账号通知，未在云端伪造同邮箱历史记录 | PARTIAL | 同邮箱隔离和历史交接只有本地证据 |
| G1 历史连续性 | SQL、SSR、JSON-LD | 原 ID、slug、官网、审核时间及首发不变，仍无署名及认领 | PASS | 无 |
| G2 页面 | 在线 GET 和 Chromium | 首页、Discover、目录、详情、投稿、进度、登录、管理、MCP、Privacy、Terms、404 按状态响应。旧版缺失的 MCP 与 llms 已恢复 | PASS | 无 |
| G3 SEO/GEO | 5 个在线详情及实际导航 | Title、Description、H1、canonical、OG URL、JSON-LD、官网、双向作者引用通过，默认 sitemap 0，受保护预览含全部抽查页，robots 禁抓、llms 禁索引 | PASS | 未提交搜索引擎 |
| G4 浏览器 | Chromium 1440×960、390×844 | 各 14 个路径，文档水平溢出 0，正常页控制台错误 0，404 有预期资源错误。实测手动投稿入口、两项目经同作者跳转、登录与管理。审核和认领主要由已登录页面同源 API 执行 | PARTIAL | 未逐按钮覆盖移动后台、所有加载态和邮件交互 |
| G5 生命周期 | 同版本、同库、真实业务接口 | one 验证 pending → published → credited → claimed → edit-pending → edited。web 已署名及认领后验证 unlinked → withdrawn（404）→ restored（200），再署名和释放。分两件作品以免中断待确认通知 | PASS | 未用 SQL 修改生命周期 |
| H 运行隔离 | 版本、页面、数据库与日志 | 未变更生产。受检公开页未见私人邮箱、凭据及审核内容。未触发正式广告和计费，未完成清理 0、业务授权 0。C 已退出，临时角色待处理 | PARTIAL | 确认角色处置 |

## 证据与台账

专用前缀 `bp064-cabee15b-1438`。所有云端链接受外围保护。隔离 Chromium 测试使用 [Clerk 官方测试身份流程](https://clerk.com/docs/guides/development/testing/test-emails-and-phones)。除状态变更所需的 C 临时授权外，验收只使用正常业务流程。专用身份均与原站长分离。

- [项目 one](https://building-pub-staging.cycceme.workers.dev/product/bp064-cabee15b-1438-one) 经联合投稿发布，首发 14:42:12，已审核修改为 Revised。与 [REST 项目](https://building-pub-staging.cycceme.workers.dev/product/bp064-cabee15b-1438-rest) 同属 [Maker](https://building-pub-staging.cycceme.workers.dev/builder/bp064-cabee15b-1438-maker) 公开作品。浏览器双向跳转后 canonical 与 JSON-LD 均切到目标。
- [Web 项目](https://building-pub-staging.cycceme.workers.dev/product/bp064-cabee15b-1438-web) 与 [Extra](https://building-pub-staging.cycceme.workers.dev/builder/bp064-cabee15b-1438-extra) 已恢复关联。共 3 件新公开作品、2 位新 Person、3 条有效署名。two 的一次性通知已由收件人撤销，项目仍待审批。另一人物申请已拒绝，A 未审 Web 联合稿按注销规则清理。无历史任务重放。
- A 已注销，D 保持封禁。B 已退出并放弃或被撤销全部本轮管理权。C 已退出。自动审批拒绝将 C 从 admin 调回 user，理由是临时角色回收缺少单独明确授权。当前管理员为站长和测试 C，共 2 人，未通过其他方式执行变更。站长原账号未变更。独立 Removal Request 脱离后由管理员拒绝，私人反馈未再写入。两条资料复核完成。无不可逆清理其他账号或历史数据。
- [线上项目桌面](v0.6.4-evidence/live-1440-product.png) / [移动](v0.6.4-evidence/live-390-product.png)，[作者桌面](v0.6.4-evidence/live-1440-builder.png) / [移动](v0.6.4-evidence/live-390-builder.png)，[投稿桌面](v0.6.4-evidence/live-1440-submit.png) / [移动](v0.6.4-evidence/live-390-submit.png)，[MCP 桌面](v0.6.4-evidence/live-1440-mcp.png) / [移动](v0.6.4-evidence/live-390-mcp.png)，[B 再认领](v0.6.4-evidence/live-reclaimed.png)，[同作者两件作品](v0.6.4-evidence/live-two-works.png)。截图为各阶段实时状态，后续释放管理权不会修改截图。

最终核对 33 项差异摘要全部匹配。报告引用的 22 项证据均存在。对报告、证据、候选差异和构建产物共 408 个文件进行已知凭据及测试登录字段的精确值扫描，命中 0。仅保留脱敏结果。

## 发布决策与回退

**V0.7.0 NO-GO。** 真实部署、D1 迁移、身份撤权、公开目录与核心业务成立。已撤销邮件确认未落库的初步判断。one 先审批后确认及最终实收通过。two 确认后撤销通过。仍缺先确认后审批的最终投递与实收。按 drizzle/0015_notice_confirmation.sql:36–54 和 server/services/submission-email.ts:52–65，拒收后 30 天内同一地址的新发布通知确认请求受限。原通知不会恢复。仅用已获授权的地址，在限制到期后用新样本补验。禁止代填确认凭据或修改库值。未向其他邮箱发送，未保存完整确认链接。

发布前仍须完成必要的交互补验、测试管理员处置、运营主体、公开联系渠道、隐私及数据保留规则确认。支付、广告和最终生产授权独立处理。若发现异常先停写并暂停消费和 Cron，保留 Webhook 重试，核对 V0.6.4 后的新增审批、注销、封禁、撤权、拒收及邮件交接。0010 备份早于这些事件，必须在独立目标恢复并对账，不能直接覆盖 0016 或混跑旧 Worker。覆盖恢复、DNS、收费资源和生产发布都需另行授权。
