# building.pub · V0.4–V0.6 统一验收清单

**可以准备统一 staging 验收。** 本地功能和回归已通过。切换前要解决 staging 外围访问、历史队列和迁移顺序，真实 Clerk、外部 MCP 客户端及邮件仍须另行联调。当前尚不能据此正式上线。

本轮从 main `86abffbfe24b5c0c95ca67dba9e4dd037f215535` 及当时 164 个工作区状态项开始。保留原有改动，未提交、推送、部署、操作远端 D1、修改域名或云端配置。未访问真实账号、发送真实邮件、支付、上报广告或提交搜索索引。V0.3.1 staging 与 DeepUsername 原样保留，今晚未重新查询其状态。

## 明天先看哪些改动

| 阶段 | 重点文件与结果 | 验证边界 |
| --- | --- | --- |
| V0.3.2 | 复用[匿名队列和结果页](building-pub-v0.3.2.1-anonymous-mcp.md)及[通知](building-pub-v0.3.2.2-email.md)。旧 Token 管理、私有查询及补充路由已关闭。无账号可提交、重放和访问各自的过渡页。 | 原产物基线 26/26。最终本地 Queue 与审核实跑，主动订阅优先于已核实官方候选，作者获首条公开署名后才通知，恢复不重发。邮件出口只在测试中捕获。 |
| [V0.4](building-pub-v0.4-claims-management.md) | [0013](../drizzle/0013_creator_claims.sql)、[认领服务](../server/services/claims.ts)、[变更审核](../server/services/publication.ts)、[账号清理](../server/services/account-lifecycle.ts)、[Clerk 回调](../server/api/webhooks/clerk.post.ts)、[本人管理](../app/pages/manage/%5B...claim%5D.vue)与[原后台](../app/pages/admin/projects.vue)。详情 → 登录回跳 → 申请 → Claims → Publication。Project 和 Builder 独立授权，未自动转移或生成署名。 | 两名普通用户和一名管理员均为隔离身份。测过竞争、补证、跨账号、放弃、撤权、禁用和删除。签名验证使用合成事件，未注销真实账号。 |
| [V0.5](building-pub-v0.5-agent-access.md) | [协议入口](../server/api/mcp.ts)、[共享执行](../server/services/agent/execute.ts)、[工具定义](../shared/agent-contract.ts)、[stdio](../scripts/mcp/server.mjs)、[接入页](../app/pages/mcp.vue)。POST /api/mcp 与 /api/v1 共用 8 个工具和配额，schemaVersion 0.5.0，无个人业务令牌。 | SDK 1.32.3、Codex app-server 0.179.0 均通过 stdio 与 Streamable HTTP 实测，均指向本机。新版协议另测原始请求。未连接外部 Agent 产品。 |
| [V0.6](building-pub-v0.6-geo.md) | [生成器](../shared/geo.ts)、[页面接入](../app/composables/usePublicGraph.ts)、[索引策略](../shared/indexing.ts)、[llms.txt](../server/routes/llms.txt.ts)、[同实例验证](../scripts/publication-check.mjs)。页面、普通 JSON、v1、MCP 与 Sitemap 基于同一公开资格和批准版本。 | 每轮以同一产物和同一隔离库完成未署名发布、独立认领、核实两件作品、修改送审与批准、解绑、下架、恢复和无引用样例删除。未测外部搜索收录或引用。 |

### 权限、通知与匿名请求

- 有效用户和 approved 申请共同决定管理权，一人可管理多个 Project、至多一个正式 Builder。证明只供后台核验。管理接口 GET/POST `/api/manage`、管理员接口 GET/POST `/api/admin/claims`。变更仅限名称、摘要、简介和申请下架，待审保留旧版，批准时再次核对同一授权。署名、结果页地址、联系人和外部姓名均不能授权。
- 经核验的封禁或删除事件会失效本地用户、撤销管理权、关闭申请并取消待处理变更。删除另清除身份展示资料、认领私密字段、个人 Web 回执及相关补充。保留防重建的外部主体标识、合法公开作品、署名、审核关系和账务。匿名通知不关联 Clerk 身份，无凭邮箱推断的删除或恢复。未做自动解禁。
- GET `/api/v1/projects`、`/api/v1/builders` 可搜索，详情路径附 `/slug:{slug}` 或 `/id:{id}`。GET `/api/v1/submission-schema` 查看规范。POST `/api/v1/submissions/projects`、`/api/v1/submissions/builders` 只入待审队列，HTTP 重试复用 Idempotency-Key。POST `/api/v1/submission-emails` 仅补待核实候选，不能读或替换邮箱。本人主动订阅在 `/submission-result/{id}`。没有 Agent 审核或管理工具。
- 默认每来源 60 次/分钟，投稿 5 次/分钟，项目 30 个/小时，全局 60 次受理/小时，在途容量 200。MCP 请求体 20 KiB、工具参数 16 KiB、候选 4 KiB。实际覆盖跨入口重放、越权和非公开查询、伪造来源、超限、错误协议及 429。预览域和过渡页保持禁止索引。

## 迁移与切换风险

1. 代码迁移最新为 **0013**。日常本地持久化库只读核对为 0006，未写入。本轮 Wrangler 仅在临时目录依次执行 0000–0012，注入测试历史，做 SQLite 一致性备份后执行 0013。复核 10 张表共 17 行全部旧列与 ID，包括用户、作品、作者、署名、两类申请、回执、任务、通知与审核记录。quick_check 为 ok，foreign_key_check 为 0。另测 0010 历史库升级至最新，旧任务、Token 历史外键及 builder_receipt_id 保留，旧任务不会被当成匿名申请消费。
2. 按 [V0.3.1 报告](building-pub-v0.3.1-staging-validation.md) 记录，staging 当时为 0010。实际版本必须待授权后重查。如仍为 0010，先备份并核对恢复路径、暂停写入并清点处理旧队列，再按顺序迁 [0011](../drizzle/0011_anonymous_mcp.sql) 重建 agent_jobs、[0012](../drizzle/0012_submission_notifications.sql) 增加通知表、[0013](../drizzle/0013_creator_claims.sql) 增加 claim_requests、约束、users.disabled_at 及 publication_changes.claim_id。不得跳过前两项或让新代码先读旧库。
3. 切换前后比对 DeepUsername 的原始 ID、slug、公开状态、历史审核及关联，核查外键、旧任务和新队列消费者。历史署名或投稿不得自动产生管理权。若不一致，暂缓恢复流量，使用配套备份与旧构建制定恢复。临时备份只含本地合成历史，验后已清理，不能用作云端恢复。

## 本地结果

测试集存在重叠，以下按实际命令分别记录。最终均无失败或跳过。

| 检查 | 结果 |
| --- | --- |
| 各阶段专项 | V0.4 组合 66/66，签名 3/3 另测。V0.5 组合 31/31，其中 test:remote 6/6。V0.6 test:geo 21/21。 |
| 静态和数据库 | pnpm lint、typecheck、db:check、registry:check、git diff --check 通过，Registry 33 项，test:design-system 18/18。 |
| 构建 | 关闭广告和支付，用占位 Clerk 配置、Nuxt build --dotenv /dev/null 生成 cloudflare-module，未加载生产密钥。最终 2.59 MB，gzip 681 kB。design-system:check-production 核查 282 个文件通过。 |
| pnpm test:unit | 450/450，含 Clerk 相关本地逻辑、Creem Webhook、订单、发放、退款、争议、统计与新用例。 |
| Web、Discover、认领、GEO | test:web 25/25，test:discover 10/10，test:claims 17/17，test:geo 21/21。 |
| Agent | test:agent 32/32，含 SDK stdio。另用 SDK HTTP、Codex stdio、Codex HTTP 各执行一次完整 Worker 验收，3/3。 |
| 隔离保护、广告和请求限制 | staging 外围本地测试 1/1。ads、ads-capi、login-panel、write-body-limit.workers 合并 139/139，使用假配置和本地传输。 |
| Chromium | 1440×920 和 390×844，匿名发布及认领管理两条路径通过，未发现横向溢出或未捕获脚本异常。 |

- 匿名路径使用真实 SDK HTTP 投稿、队列消费、等待页刷新与复制、本人勾选订阅、Admin 核实候选并批准、过渡页 302 到详情 200、页脚打开 /mcp、复制与可见提示词逐字核对，最后下架显示 Not published。
- 认领路径用模拟会话沿用真实登录回跳处理器。手机提交、管理员批准、另一账号只能发起争议。本人编辑前台保留旧版，经 Publication 批准后标题、API 和作者作品同步，作者仍未认领。撤权后旧页面提交 403，刷新失去编辑入口，公开内容保留。浏览器仅在隔离脚本中把受保护请求交给真实本地控制器，公开页面和 API 直接使用构建产物，应用未添加测试登录入口。
- 首次 lint 发现验收脚本变量重名，已修正。首轮 Worker 暴露缺少 Content-Length 的签名投递被拒，项目徽标也有歧义。修正后重新构建并重跑上述回归。最终验证投递带与不带长度均成功，篡改 400、超过 64 KiB 返回 413，重复事件不恢复已撤权限。原支付历史 BigInt 目标环境与构建插件耗时警告仍在，本轮未改支付逻辑。
- 临时身份、隔离 D1、备份、队列、浏览器和本地进程均已清理。可在同样的隔离构建后复跑 `pnpm test:agent`，并对 `scripts/agent-worker.test.mjs` 使用下方开关。Codex 组合要求本机有可用 CLI，脚本创建临时配置，不加载个人 MCP 服务器。

```sh
# 默认 SDK stdio。去掉其中一个开关可单独验证 Codex stdio 或 SDK HTTP。
BUILDING_PUB_TEST_CODEX=1 BUILDING_PUB_TEST_REMOTE=1 node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/agent-worker.test.mjs
```

## 明日最小手工验收与阻塞

1. **切换前必须处理**。核对迁移、备份、旧队列和回滚路径。检查 [staging 外围](../scripts/staging/worker.mjs)，现有服务头只覆盖 /api/v1，直接用于 /api/mcp 会被拒绝，/api/webhooks/* 在外围认证后仍为 403。先确定受控的测试入口及签名回调方案，保持全站保护和 noindex。此次未修改外围配置。
2. **开放管理前必须验证**。用两名独立 Clerk 测试用户与 Admin 实际登录、切换、补证、争议、授权、编辑审批和撤权。配置测试签名密钥 CLERK_WEBHOOK_SIGNING_SECRET，验证 user.updated 封禁、user.deleted 到达 /api/webhooks/clerk 后旧会话不能写、待审变更不能批准、回执和私密资料清理。缺失或迟到的通知会使本地撤权滞后，必须核对失败重试。
3. **开放投稿和通知前验证**。获准的第三方客户端通过真实外围连接 /api/mcp，查重、用独立测试项目投稿、复用键、检查队列与结果页。站长亲审并用受控邮件地址核对主动订阅、核实候选、一次送达和失败重试。未验证邮件服务前保持发送关闭。
4. **正式开放索引前确认**。staging 只验证 noindex、默认空 Sitemap 和受保护预览。确认可信域、APP_ENVIRONMENT、APP_URL、训练抓取策略，特别是 Google-Extended。仅在获准的正式域核查页面源代码、canonical、JSON-LD、llms.txt、Sitemap 和真实索引。
5. **可接受的首版限制**。手工认领核实、无自动解禁、不允许创作者自改 URL 或直接恢复、无 Agent 代管、无外部推荐效果数据。未做真实支付、广告、GSC、IndexNow 或 ChatGPT/Gemini 联调。未开始后续版本。
