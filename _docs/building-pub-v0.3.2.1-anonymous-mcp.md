# building.pub V0.3.2.1 · 匿名 MCP 投稿与审核过渡页

2026-12-29 UTC 本地验收。分支 `main`，HEAD `86abffbfe24b5c0c95ca67dba9e4dd037f215535` 加原有未提交工作。审计基线为 V0.1.3 的 stdio 与队列、V0.2 的 Web 申请及回执、V0.3 的公开资格与 SEO、V0.3.1 的 staging 外围保护。迁移从 0010 增至 0011。未部署、推送或操作远端 D1、Queue、Secrets 与域名，未重复提交 DeepUsername。

## 接入与回执

Node 24.19.0、pnpm 11.25.0、Wrangler 4.114.0。复用已有 MCP SDK 和依赖。在仓库根目录启动 stdio 服务，唯一业务配置是 API 基址。HTTPS 地址应以 `/api/v1` 结束，HTTP 仅允许本机回环地址。示例为本地隔离 Worker。

```sh
BUILDING_PUB_API_BASE_URL=http://127.0.0.1:34813/api/v1 node scripts/mcp/server.mjs
```

Codex 可用以下配置，由客户端启动进程。请将 cwd 替换为本机仓库根目录的绝对路径。直接运行上面的命令会等待标准输入。

```toml
[mcp_servers.building-pub-local]
command = "node"
args = ["scripts/mcp/server.mjs"]
cwd = "/path/to/building.pub"
env = { BUILDING_PUB_API_BASE_URL = "http://127.0.0.1:34813/api/v1" }
```

| 工具 | 相对 /api/v1 的路由 | 输入及语义 |
| --- | --- | --- |
| search_projects | GET /projects | url 精确查重，或 q 搜索 |
| get_project | GET /projects/:idOrSlug | `id:…` 或 `slug:…`，只读已公开项目 |
| search_builders | GET /builders | url、slug、q 三选一，姓名搜索只给候选 |
| get_builder | GET /builders/:idOrSlug | 只返回有核实公开作品的作者和分页作品 |
| get_submission_schema | GET /submission-schema | 返回七个真实工具的字段、枚举、限制和确认要求 |
| submit_project | POST /submissions/projects | 项目、联合申请或已有项目的独立署名申请 |
| submit_builder | POST /submissions/builders | 独立作者或带公开 projectId 的作者申请 |

[共享契约](../shared/agent-contract.ts)和[版本化路由](../server/api/v1/%5B...path%5D.ts)共用允许清单。列表 page 从 1 开始，pageSize 默认 10、上限 20。写入必须显式确认 `confirmed: true` 并给出公开 sourceUrl。每项用独立随机 idempotencyKey，HTTP 放在 `Idempotency-Key` 头，MCP 放在工具参数。POST 使用 JSON，最多 16 KiB，拒绝浏览器 Origin、Sec-Fetch-Site、额外查询参数和未知字段。浏览器仍通过原 Web 同源入口提交。

- 新项目需要 projectUrl、name、category、stage 和随机 batchId。无需署名。可选公开 builderId，或嵌入新 builder 的 name、slug、type、sourceUrl 和可选资料。每次建议署名均需 evidenceUrl 及 evidence。独立作者也使用这些作者字段。
- 已公开项目建议新作者时用 submit_builder 加 projectId。已有作者建议署名时用 submit_project 加 projectId、builderId、batchId 和证据，不携带项目草稿。只审核该关系，不能覆盖原项目。禁止引用待审编号。
- HTTP 202 代表已持久受理。按原键及原内容重放取回相同链接。已公开对象查重返回 HTTP 200、`already_exists` 和公开详情。第三方重复、同键异文或占用冲突返回 409，无他人申请信息。结果链接仅用于查看公开状态。

以下为 Codex 0.179.0 在隔离实例的实测回执，截短了随机编号。请求只发给本机，生产域名由本地 Worker 的 APP_URL 模拟，用于验证规范地址和索引。示例不能直接访问。

```json
{
  "success": true,
  "data": {
    "status": "accepted",
    "message": "Submitted for review.",
    "url": "https://building.pub/submission-result/b8436bfb…",
    "builderUrl": "https://building.pub/submission-result/eba2740b…"
  }
}
```

## 边界、数据和队列

移除 Admin 令牌面板、`/api/admin/agent-tokens`、签发、列出、验证、作用域、撤销逻辑及客户端读取和转发个人令牌的代码。删除 `BUILDING_PUB_AGENT_TOKEN`、`BUILDING_PUB_STAGING_AGENT_TOKEN` 配置要求、旧私有轮询参数，以及 get_submission_status、supplement_submission 和对应 GET /submissions/:id、POST /submissions/:id/supplements。历史凭证不再赋予权限。保留 Clerk 登录、Web 会话、访客随机私密码、私密补充及撤回、requireAdmin 和 D1 角色检查。没有新身份、认领、管理、匿名更新或邮件功能。

[0011](../drizzle/0011_anonymous_mcp.sql) 在外键开启时暂存并还原 submissions.builder_receipt_id。保留 agent_tokens、users.agent_disabled_at、旧任务所属用户和凭证外键、提交标记、所有既有申请以及历史迁移。新任务的 owner 和 token_id 同为 NULL，限 project / builder。部分唯一索引约束匿名操作及幂等键摘要。联合受理只有一行任务，项目编号是 agent_jobs.id，作者编号是 builder_result_id，消费时通过 builder_submissions.project_submission_id 配对。两项在后台显示同一批次，各自独立审核。独立作者使用任务本身的 id。结果 ID 均为服务端生成的 UUID v4。

[受理和消费](../server/services/agent/intake.ts)复用 prepareSubmission、prepareBuilderSubmission、prepareCredit、URL 规范化、公开资格、查重及原审核表。v2 消息仅包含版本和 id。消费者重新校验任务状态、字段和引用，以条件写入和一次性提交标识在同一 D1 batch 完成任务及待审行。重复投递不能重复消费。消费者不写正式项目或作者表。旧 v1 消息确认后停止，不会以匿名身份执行；旧行保留供人工复核。即使改成 v2 消息也不能消费有原始身份的历史任务。

- Web、HTTP、MCP 按相同来源桶每分钟 5 次写入、每小时 30 个项目，全局每小时 60 次受理。联合投稿占一次受理。计数和写入同批回滚。Worker 取原生请求的边缘地址，Node 回退到连接地址，不读取 X-Forwarded-For。只在限流表存放来源摘要，成功受理时分批清理过期桶。任务不保存 IP 或用户指纹。
- 版本化 API 入口默认每分钟 60 次请求。批次每小时最多 10 个项目。在途任务默认上限 200，超限返回 429 和 Retry-After。Queue 配置并发 1、每批 1，短暂错误至第 5 次尝试终止，永久错误直接关闭。缺绑定和发送失败返回 503。发送失败保留 unsent，使用相同键及正文重试。已 queued 的重放不再重发消息。
- 站点由可信 APP_URL 生成，结果跳转仅取当前数据库中的规范站内路径。客户端 Host、转发头及 returnUrl 不控制目标。为避免 Clerk 测试实例将初访浏览器送往开发握手页，原 Clerk 中间件只跳过公开 /api/v1 和 /submission-result。其余路径仍执行原 SDK 会话处理，staging 外围保护继续在应用之前执行。

## 同一实例的生命周期实测

[scripts/agent-worker.test.mjs](../scripts/agent-worker.test.mjs) 将构建产物载入 Miniflare，使用隔离 D1 和本地 Queue。真实 [Codex app-server](../scripts/codex-mcp-check.mjs) 在临时 HOME、CODEX_HOME、空工作目录和短期线程中加载 stdio，状态 connected。通过 mcpServerStatus/list 和 mcpServer/tool/call 发现并使用七个工具。另跑 SDK 客户端。无模型对话、真实账号或个人令牌。每轮客户端验收都只用一个 Worker 和同一份 D1，审批前后没有重建或重新部署。

[审核脚本](../scripts/publication-check.mjs) 在进程内给原 Admin handler 注入隔离的 Clerk 测试身份，保留 D1 管理员校验、审核服务和批次写入，未向应用添加测试登录入口。未授权的审批、署名和统计请求返回 401。审核决策由测试脚本显式触发，不是站长真人点击。三条队列任务生成两个待审项目和两个待审作者，关联和外键检查均通过。

| 场景 | 实际结果 |
| --- | --- |
| 受理、等待消费、待审 | 结果链接 200，显示 Waiting for review。目标详情 404，公开查询、目录、Discover 和 Sitemap 无待审项目。用同键从 HTTP 重放 MCP 投稿，两个链接均一致 |
| 作者先获批 | 作者结果仍为 200，详情 404。随后两个项目获批，作者未核实作品时仍等待 |
| 项目获批 | 原链接 302 到 /product/first、/product/second，目标 200。已公开的同网址再投稿返回 already_exists，无重复申请 |
| 署名核实 | 作者原链接 302 到 /builder/fixture，目标 200。核实第二个项目后作品数为 2，解绑后为 1。独立署名专项验证了仅批准申请时不提前跳转、核实正确配对后跳转、解绑后关闭 |
| 拒绝与失败 | 被拒作者返回 200 Not published。失败任务和联合双链接返回 closed，不暴露原因。原 Web 私密撤回回归通过。匿名结果页无撤回、补充或查看草稿的能力 |
| 下架与恢复 | 解绑第二项后下架第一项，项目及作者结果均为 200 Not published，无 Location。详情 404，目录、检索、Discover 和 Sitemap 移除目标。恢复后原链接重新 302 到两个 200 详情 |
| SEO | 结果页含 404 及跳转均有 no-store、noindex、no-referrer。非法和不存在的编号返回友好 404。真实详情在模拟正式域名下为 index, follow，标题、description、canonical、OG、Twitter 与唯一 Sitemap 项通过。批准修改后标题和 lastmod 同步更新，未批准前未变 |
| 路由保护 | 旧私有路由与旧签发接口 404。篡改身份或跨申请引用 400，带浏览器 Origin 写入 403，非 JSON 415，超长正文 413，重复 409，限流 429 并附 Retry-After。返回地址不受转发头和外部跳转参数影响 |
| 本机 staging 外围模拟 | 缺外围凭证为 401。仅有服务凭证可匿名 POST 得到 202，结果域名是配置的 staging 地址。该凭证打不开浏览器结果页或 Admin。浏览器经外围验证后结果页 200，保持 noindex，普通 Sitemap 为空 |

Chromium 实测 1440 × 920 和 390 × 844 两种视口。对同一链接分别检查待审、刷新、批准跳转、下架，另查非法 ID 和返回首页链接。页面无横向溢出、无测试曝光或广告请求。首次使用 Clerk 开发占位配置时，浏览器曾跟随开发握手重定向，Clerk 测试域名返回 400。请求仅含隔离测试回跳地址，没有真实凭证。已修正公开入口，使用阻断外部访问的浏览器和本地静态产物复测，同时以开发占位配置验证 staging 的浏览器导航请求。未使用真实 Clerk 登录、真实云队列或手机硬件。

## 回归与复测

| 检查 | 结果 |
| --- | --- |
| pnpm db:check、隔离 Wrangler D1 | 通过。临时目录应用 0000–0011，外键异常 0。另以 0010 历史夹具升级，凭证、关联、任务和已存在申请保留，旧消息不执行。默认本地持久库只读核对为 0006，无 agent_jobs，未改动 |
| pnpm test:unit、test:web、test:discover | 413/413、25/25、10/10 |
| pnpm test:agent、实际 Codex、staging 外围模拟 | 16/16、1/1、1/1。含重放、并发、拒绝重投、失效引用、队列失败、共享容量、署名互斥、历史隔离及真实 Worker 读写 |
| AdsManager、CAPI、登录面板、Worker 写入保护 | 139/139，使用占位配置及隔离请求，未发送正式转化。过渡页跳过页面上报和广告归因采集 |
| Registry、设计系统、生产隔离 | 33 个组件、18/18、244 个输出文件通过 |
| Lint、Typecheck、Build、git diff --check | 通过。无密钥构建及启用 Clerk 模块的占位构建均通过。构建工具提示插件耗时。无新增依赖 |

各套件覆盖有交集，不合计。下面的命令只在本地建立临时数据。测试脚本自行加载迁移和释放实例，运行 MCP 时不依赖已登录的 Codex 账号。手动使用前文的固定端口时另运行最后一组命令。

```sh
ADS_ENABLED=false NUXT_CREEM_PAYMENT_ENABLED=false NUXT_PUBLIC_CREEM_PAYMENT_ENABLED=false \
NUXT_CLERK_SECRET_KEY=sk_test_build_placeholder NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_build_placeholder \
node node_modules/nuxt/bin/nuxt.mjs build --dotenv /dev/null
pnpm design-system:check-production
pnpm test:agent
BUILDING_PUB_TEST_CODEX=1 node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/agent-worker.test.mjs
node --test scripts/staging/worker.test.mjs
```

```sh
state=$(mktemp -d)
pnpm exec wrangler d1 migrations apply DB --config wrangler.agent.local.jsonc --local --persist-to "$state"
pnpm exec wrangler dev --config wrangler.agent.local.jsonc --local --ip 127.0.0.1 --port 34813 --persist-to "$state"
```

## 切换与后续复用

当前 staging 仍为 V0.3.1。本地新客户端与旧版写入契约不同。以后取得单独授权和备份后，先暂停旧版入口，核对远端迁移、历史任务各状态及 Queue 积压。未完成的旧任务应按原授权核实或留存人工处理，禁止改写所属身份、批量重投或清库。再按序补齐迁移、检查外键、关联与历史发布记录，同步切换 Worker、生产者和消费者。保留外层浏览器保护、限定域名的服务访问头、无索引设置及低并发。不要将生产域名用作 staging 回执地址。本轮未检查实时云端积压、迁移或修改远端资源。

后续直接复用 [页面](../app/pages/submission-result/%5B...id%5D.vue)、[服务端中间件](../server/middleware/submission-result.ts)和 [getSubmissionResult(db, id)](../server/services/submission-result.ts)。公开入口为 `/submission-result/{id}`。按当前审核记录、publishedProject 和 publicAttribution 动态判定，只有返回 `{ path }` 才表示目标当前可公开访问。队列 succeeded 和单独的 approved 均无法替代该判定。ID 仅可用于查公开结果。本轮未加入邮箱提取、表单、邮件发送、占位交互或相关表。
