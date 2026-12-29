# building.pub V0.3.1 · Staging 验收

> 云端历史验收记录。本文描述当时已部署的版本。[V0.3.2.1 匿名 MCP 与审核过渡页](building-pub-v0.3.2.1-anonymous-mcp.md)尚未部署。下面的令牌及九工具结果仅作历史证据，客户端已更新。

2026-12-29，时间为 UTC。站长指定只提交 DeepUsername 项目，本轮不提交 Builder、不核实署名、不进入 V0.4。

## 部署基线

| 项目 | 实测结果 |
| --- | --- |
| 【通过】测试入口 | [building-pub-staging](https://building-pub-staging.cycceme.workers.dev) 使用独立 workers.dev 地址，关闭 Preview URLs，无 routes 或自定义域名 |
| 【通过】部署 | 首次 15:35:16，Deployment `1372b46d-0ec0-4321-a13e-fad09569e5da`，Version `2c5df5e9-91e9-48aa-8933-9d1e49ade310`。因登录回跳配置缺失，15:44:29 更新 staging 变量，当前 Deployment `705a4518-5ed8-4e45-95f0-d2d910e7ac41`，Version `3dbe4bb2-a660-418d-b43b-9d713c9ec239`，100% 流量。投稿前基线已在当前版本完整复测 |
| 【通过】代码来源 | main，HEAD `86abffbfe24b5c0c95ca67dba9e4dd037f215535` 加未提交工作树。保留 V0.1.1–V0.3、锁文件和其他已有改动。Node 24.19.0、pnpm 11.25.0（仓库声明 11.24.0）、Wrangler 4.114.0，直接依赖版本核对一致，未安装或升级 |
| 【通过】构建指纹 | 源文件 351 个，当前 SHA-256 `88d7a0a8588f5cbde9d82c3ea230608f68dc14230063b822bbfaa5f69052ad2b`，首次 `b171d1024eefdee00cdb8f648afd9962af5e8c99ded3c94d75fef720497ef710`。两次使用相同的 `.output` 306 个文件，`a54962085ae5f28e0cbf6ff2cd98e67fc5762f53c379c30996c5d56cbc1abbe9`。按排序后的相对路径、NUL 和每个文件的 SHA-256 二进制摘要串联后计算。源文件范围为 app、ads、server、shared、modules、public、scripts、drizzle、database、registry、Nuxt/TS/项目 MCP/staging 配置和 package.json、锁文件 |
| 【通过】独立 D1 | 新建 `building-pub-staging-db`，`05254927-2ef5-405c-bdb4-615f8ac5ba07`，WNAM，DB 绑定核对一致。迁移前业务表 0。按序执行 0000–0010 共 11 条，与 journal 完全一致。quick_check 为 ok，foreign_key_check 空，5 个触发器，核对了关联两端的外键和 publication_pending 唯一约束。未导入种子或复制其他库 |
| 【通过】Queue 绑定 | 新建 `building-pub-staging-submissions`，`aa97a355afe5420ea804c4b886120ad7`。单一 Worker 同时生产、消费，INTAKE_QUEUE，批大小和并发均为 1，等待 1 秒，最多重试 5 次。投稿前服务端积压 0 条、0 字节。未创建 R2 |
| 【通过】正式环境隔离 | 前后复查 `building.pub` 均绑定 `building_pub`，最近部署均为 `2409eb1d-7a74-4662-b01e-4d695c316685`，部署数均为 7。未写默认库 `building_pub_test`，未操作正式域名、Secrets、路由、搜索平台、广告或支付。未逐行核对正式库或请求线上索引，未推送 Git |

本轮仅增加一个 Worker、一个 D1 和一个 Queue。账号使用 standard，数据库数量从 13 增至 14，队列从 8 增至 9。按 [Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[D1](https://developers.cloudflare.com/d1/platform/pricing/) 和 [Queue](https://developers.cloudflare.com/queues/platform/pricing/) 数量与低量测试估算，无新增固定费用。请求、CPU、存储及读写计入现有计划，未核验最终账单，未升级套餐或添加定时任务。

## 访问和索引边界

- 【通过】`scripts/staging/worker.mjs` 在 Nitro 和静态资源之前校验环境、固定 HTTPS 地址及独立的外围凭据。浏览器 Basic 用户名为 `staging`。MCP 的专用访问头只适用于 `/api/v1/`，仍须单独提供应用级 Agent Token 才能写。入口清除外围凭据后转发。访问密钥只在 Worker Secrets 和本地忽略目录 `.wrangler/staging/` 内，目录 0700、文件 0600。限站长本机使用。未启用新的 Cloudflare Access 服务。
- 【通过】刚部署时部分边缘请求返回 Cloudflare 默认 404，未返回测试内容。同一版本稍后重测，匿名首页、图标、Admin、私有回执、API、预览 XML、Web 投稿均返回 401，正文为空。仅有 MCP 外围凭据访问 Admin 也为 401，投稿写入返回 401 TOKEN_REQUIRED。浏览器外围授权后尚未登录的 Agent tokens 接口为 401 UNAUTHORIZED。
- 【通过】所有受测应用响应带 noindex、nofollow、noarchive。授权后 robots 禁止全部抓取。默认 `/sitemap.xml` 为空，受保护的 `/sitemap.xml?preview=1` 复用 sitemapEntries 和 renderSitemapXml。投稿前解析预览 XML 得到唯一地址 5 条。正式索引开关未打开。规范地址、分享链接和默认图使用来自受信任 APP_URL 的 staging origin。
- 【通过】Clerk 测试密钥与开发实例域名匹配。真实 Chromium 在 `/login` 加载测试 Clerk 登录表单，无脚本错误。构建关闭广告、支付，额外在入口拒绝广告、支付、Webhook、曝光与活动上报。实测活动和账单请求 403。未发送正式平台事件。
- 【通过】本轮重新运行 lint、typecheck、db:check、build、部署 dry-run、Ads 客户端隔离、生产隔离 243 个文件、Registry 33 个组件、设计系统 18/18、Unit 409/409、Web 25/25、Agent 12/12、Discover 10/10、广告/CAPI/登录面板及 Worker 写入专项 139/139、staging 入口专项 1/1。各套件可能重叠。构建延续 ES2019 BigInt 提示，未改支付。V0.3 的同实例更新、解除署名、下架恢复在本地隔离 Worker 复测通过。

### 登录联调

【通过】站长初次反馈 Clerk 登录或回跳未完成，当时 D1 主库尚无已登录用户。全新 Chromium 实测外围密码验证后，同一会话可访问登录页和 `/api/auth/access`，未登录时 `/api/auth/redirect-target` 返回业务层 401，无第二轮外围密码质询。

首次部署的 SSR 中 signInUrl 和两个 fallback 为空。对照本项目开发配置，补充 NUXT_PUBLIC_CLERK_SIGN_IN_URL 为 `/login`、登录和注册 fallback 为 `/`。新增运行时断言并复测通过，更新独立 staging 配置。边缘切换后已验证真实登录页包含三项设置。站长重试后确认 signedIn 为 true。15:47:53 主库有唯一用户，登录时间与本轮匹配。按站长明确授权，在独立库用账号总数、建号和登录时间、原角色和有效性保护条件设置管理员。仅变更 1 行，复查 1 位用户、1 位管理员。未更改 Clerk 实例或鉴权逻辑。未单独证明初次失败的根因。

## Codex 与 DeepUsername

【通过】项目配置 `.codex/config.toml`，名称 `building-pub-staging`，入口 `scripts/mcp/staging.mjs`，只连接 `https://building-pub-staging.cycceme.workers.dev/api/v1`，忽略通用 Agent Token。用已安装 Codex CLI 0.179.0 的 app-server 在隔离的临时 CODEX_HOME 中加载同一份项目配置。建立 ephemeral 线程，实际调用 mcpServerStatus/list 和 mcpServer/tool/call，状态 connected。未改全局配置。独立 SDK 仅用于前述本地 Agent 回归。

| 工具 | 云端执行情况 |
| --- | --- |
| get_submission_schema | 【通过】返回 0.1.3 契约，轮询最少 30 秒，写入 5 次/分钟 |
| search_projects | 【通过】投稿前和待审时官网 URL 无结果，批准后 URL 和名称检索均只命中一个相同 Project ID |
| get_project | 【通过】投稿前与待审时 slug:deepusername 返回 NOT_FOUND，获准后返回相同 ID、网址、审核后的资料、unclaimed 和空作者列表 |
| search_builders、get_builder、submit_builder | 【未执行】仅发现，站长指定不提交作者 |
| supplement_submission | 【未执行】无待补材料 |
| submit_project、get_submission_status | 【通过】真实读写令牌提交，状态查询得到 succeeded / pending，按返回指示已停止轮询 |

九个工具均可发现，没有批准、拒绝、认领或直接发布工具。候选参数在本地通过 invalidFields 与 parseSubmissionBody。规范化网址为 `https://deepusername.ai/`，实际批次 `v031-deepusername`、幂等键 `v031-deepusername-project-1`。15:37 读取 [DeepUsername 官网](https://deepusername.ai/) 返回 HTTPS 200，canonical 同址。依据公开搜索入口、报告说明和定价，候选分类 Web Apps，类型 Web App，阶段 Launched。使用官方 [图标](https://deepusername.ai/favicon-48x48.png) 和 [分享图](https://deepusername.ai/og-share.png)。没有查询任何个人或私人账号。未推断开源、收入、技术栈或作者。

获准标题下短句为 “Find public profiles and web mentions by username.” 描述为 “DeepUsername groups possible profile matches, work history, education and web mentions into a report. Readers can compare the linked sources to check whether accounts using the same handle belong to the same person.”

【通过】15:51:40 管理员通过真实后台创建一天期 submissions:read 和 submissions:write 令牌，2026-12-30 15:51:40 UTC 到期。获准后一次性读取该令牌并清空剪贴板，仅在运行中传给隔离的 Codex MCP，进程已退出。另检测到 15:51:27 创建的只读令牌，未用于本轮请求。按站长最终决定两枚均保留至自动到期，只读和读写分别于 2026-12-30 15:51:27、15:51:40 UTC 过期，均可在 Agent tokens 中提前撤销。未新增匿名 Web 申请。

【通过】由真实 Codex 发起，受理任务与申请编号同为 `46c986a6…3b7d`。站长可在 [Admin → Projects](https://building-pub-staging.cycceme.workers.dev/admin/projects) 按 DeepUsername 查看，完整直达链接已单独交付。首次与同键重放均返回 queued 和同一个 ID。按要求至少间隔 30 秒后查询，任务 succeeded，审核 pending，revision 0，publicUrl 为空。D1 核实已入队、有消费提交标记、申请的来源网址正确，队列积压 0。换幂等键经 submit_project 得到 ALREADY_PENDING，未新增项目。公开检索无结果，非公开申请没有变成公开详情。

| 同一云端版本 | 投稿前 | 待审 | 人工获准后 |
| --- | --- | --- | --- |
| D1 申请、任务、作品、作者、署名 | 均为 0，统计两表也为 0 | 1、1、0、0、0，统计两表仍 0 | 1、1、1、0、0，统计两表仍 0 |
| Directory、Discover、Builders、业务 API | 200，均无该项目 | 200，仍无该项目 | 目录、Discover、项目列表和详情 API 200，均含同一 ID。无署名 |
| `/product/deepusername`、`/tools/deepusername` | 404，通用 unavailable，noindex，无实体 canonical | 详情、两个旧路径和详情 API 均 404 | 详情及 API 200，两个旧路径均 301 到该详情 |
| 默认 XML、候选 XML | 0、5，无该项目 | 0、5，无该项目 | 0、6，唯一增量为该项目 |
| 队列真实消费、同键重放、异键业务查重、审核编号 | 尚未提交 | 成功消费、同号、ALREADY_PENDING | approved，仍然只有一条申请和一个任务 |

### 人工批准后实测

【通过】站长确认本人在 Admin 点击批准，D1 状态 approved，作品 ID `7d1df80e…f120`，记录发布时间为 15:54:10。没有 Builder 或 Credits，未认领。实际地址为 [DeepUsername 测试详情](https://building-pub-staging.cycceme.workers.dev/product/deepusername)，仅外围授权后可访问。正式站未发布该测试数据。部署 ID、Version、代码和资产从修正登录配置后的重新查重到人工批准后核验均未发生变化。

- 原始 HTTP 200，Cloudflare Ray `a719fbdd0d2ec52c-SJC`。SSR 正文含站名与官网链接。title、description、robots、canonical、OG title/description/url/image 和 Twitter title/description/image 均唯一。标题为 `DeepUsername — Find public profiles and web mentions by username. · building.pub`。说明使用获准正文摘录，尾部省略。OG、Twitter 使用官方分享图。UTM 未进入规范地址。
- 详情响应 noindex，匿名外部请求 401。未发现外围密钥、Clerk 私钥、Agent Token、回执摘要或审核备注。站内统计两表仍为 0。未验证 Google 收录或 AI 引用。
- [候选 XML](https://building-pub-staging.cycceme.workers.dev/sitemap.xml?preview=1) 解析得到原有五个唯一地址外加下面一项。lastmod 与 D1 的 published_at、updated_at 秒值一致。常规 Sitemap 和 robots 继续禁止测试收录。

```xml
<url><loc>https://building-pub-staging.cycceme.workers.dev/product/deepusername</loc><lastmod>2026-12-29T15:54:10.000Z</lastmod></url>
```

【未执行】按站长最终选择，在 staging 保持 DeepUsername 已发布，未做资料调整、下架或恢复。没有合适的新增事实，未提交补充申请。上述生命周期场景采用本次 `pnpm test:agent` 运行的隔离回归，涵盖同一 Worker 修改待审、获准更新、解除署名、下架后列表和索引移除、恢复。它们没有改动云端记录。

## 复测入口与停止条件

1. 在仓库根目录执行 `pbcopy < .wrangler/staging/browser`，访问 [登录页](https://building-pub-staging.cycceme.workers.dev/login)，输入外围用户名 staging，粘贴密码并清空剪贴板。站长用真实测试账号登录。确认本人身份后才能按单用户授权规则初始化独立库管理员。默认 `admin:set-role --remote` 指向其他库，禁止使用。
2. 当时使用个人令牌的操作说明已退役。后续切换须分别核对外围访问保护、旧消息、迁移和 Worker 版本。
3. 复核用 `pnpm exec wrangler d1 migrations list building-pub-staging-db --config wrangler.staging.jsonc --remote`。首次空库执行过 `pnpm exec wrangler d1 migrations apply building-pub-staging-db --config wrangler.staging.jsonc --remote`。复用库须先确认身份、备份并检查缺失迁移，不能重置。
4. 本轮使用下列独立构建流程。占位字符串只用于启用构建模块，运行时只传开发实例密钥。`scripts/staging/deploy.mjs` 默认 dry-run，部署使用 `node scripts/staging/deploy.mjs --deploy`。保留本次版本做动态验收，禁止在人工审批前后运行重建、重新部署或生成 SEO 命令。

```sh
ADS_ENABLED=false NUXT_CREEM_PAYMENT_ENABLED=false NUXT_PUBLIC_CREEM_PAYMENT_ENABLED=false \
NUXT_CLERK_SECRET_KEY=sk_test_build_placeholder NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_build_placeholder \
node node_modules/nuxt/bin/nuxt.mjs build --dotenv /dev/null
pnpm design-system:check-production
node --test scripts/staging/worker.test.mjs
node scripts/staging/deploy.mjs
```

【通过】真实 Codex 可收录到远端 staging。DeepUsername 已由站长批准并在同一版本自动获得 SSR 和索引候选。正式 Worker 与域名绑定保持原状。没有已知阻碍进入 V0.4 开发的工程问题。本轮止于 V0.3.1。
