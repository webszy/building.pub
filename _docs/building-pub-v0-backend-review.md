# building.pub v0 Backend & Integration Global Code Review

审查日期为 2026-11-07，时区为 Asia/Shanghai。审查对象是 `/Users/apple/Desktop/Project/building.pub` 的当前工作区。

本轮新增本报告，保留现有业务源码及历史报告。执行了现有检查、隔离 Mock 和本地 SQLite 只读查询。现有测试中的写入发生在测试自建的内存数据库或 Mock 中。本轮没有执行 Migration、种子导入、真实审批、Clerk 权限更新、远端数据库操作或部署。

## 1. 审查结论

当前已经存在真实的 URL 投稿、Submission 持久化、管理员审核、Project 发布和公开查询实现。首页项目卡与 Directory 共用 `GET /api/projects`、`listPublishedProjects()` 和 `ProjectPublic`。公开查询以 `projects.published_at IS NOT NULL` 为条件，Submission 独立保存。现有代码与历史数据层审计时的实现状态已经有明显变化。证据见 [Submission Service](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:65)、[Project Service](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:64)、[ProjectGrid](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectGrid.vue:5) 和 [ProjectDirectory](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:81)。

本轮确认了 3 项 P1 问题。

- Submit 三步流程和用户最终编辑内容的持久化尚未实现。当前入口直接提交 URL。
- 后台详情请求乱序会混合不同 Submission 的状态，可能对错误条目发出审批请求。
- Workers 原生 HTMLRewriter 分支没有解码 HTML 字符引用，会返回错误的文案和资源 URL。

其余确认问题为 10 项 P2、4 项 P3，详见第 4 节。DNS 重绑定、部分 IPv6 地址的实际可达性及生产网络边界列入待验证安全风险。当前证据没有建立可利用的 P0 SSRF 或管理员越权。

现有单元测试 181 项通过，TypeScript 检查、Nuxt Build 和 Drizzle 快照链检查通过。Lint 有 5 个错误。真实 Clerk 会话、浏览器 Hydration、线上 Workers 网络行为以及真实审批写入仍需后续验收。

## 2. 证据范围与方法

### 2.1 当前代码基线

- 当前分支为 `main`，仓库尚无 commit，无法通过 Git 历史判断历史 Migration 是否被修改。
- 工作区有大量原有未提交文件，本报告以实际文件内容为依据。
- 没有 `.codegraph/` 索引，工具发现也没有可用的 CodeGraph MCP。按项目文档中“没有索引则跳过，由用户决定”的规则进行了直接源码检索。
- 使用了 karpathy-guidelines、Nuxt、Workers 审查指引，并通过 agent-reach 网页读取方式查阅 Cloudflare 官方资料。
- 原目标报告不存在。历史对照材料为 `_docs/data-layer-audit.md`，其中的实现判断逐项结合当前源码重新核实。

### 2.2 实际覆盖文件与调用关系

| 模块 | 阅读范围 |
|---|---|
| 数据库 | `server/database/client.ts`、完整 `server/database/schema/index.ts`、`drizzle.config.ts`、三份 SQL Migration、三份 snapshot、journal |
| 运行配置 | `nuxt.config.ts`、`wrangler.jsonc.example`、本机忽略的 `wrangler.jsonc`、`package.json`、部署检查脚本、环境变量键的配置状态 |
| Project | `shared/projects.ts`、Project Service、公开和 Admin Project API、首页、Directory、Grid、Card、Stats、Hero |
| Clerk 与授权 | SDK 已安装的服务端 Middleware、项目 Clerk patch、Users/Profile Service、`/api/me`、auth API、admin Middleware、全部现有 Admin API、登录组件、返回地址工具、Layout、Sidebar |
| Metadata | API、完整 Metadata Service、Parser、URL Utils、错误契约、全部现有 Metadata 测试 |
| Submit 与审核 | Submit 路由、Begin/Process/Done 组件、Submission DTO/校验器、完整 Service、Admin 审核页面、全部 Submission 测试、请求保护工具 |
| Billing 边界 | 全部 Billing Schema、Migration、商品种子、Checkout 的目录读取与用户关联、账单 API 的用户范围、Webhook HTTP 验签入口及现有支付测试 |
| 历史对照 | 完整 `_docs/data-layer-audit.md`，只使用重新核实后的结论 |

Billing 的本轮重点是表结构、身份映射、目录实体隔离及回归检查。真实 Creem 交易、支付供应商配置和完整退款业务验收需要独立的支付测试。

### 2.3 执行结果

| 检查 | 实际结果 | 证据与限制 |
|---|---|---|
| `pnpm test:unit` | 通过，181 tests、36 suites、0 failed | 原有测试，包含内存 SQLite 和 Mock |
| `pnpm typecheck` | 通过，退出码 0 | 读取当前 `.env.development` |
| `pnpm lint` | 失败，5 errors | 具体位置见 P3-03 |
| `pnpm build` | 通过，退出码 0 | 读取当前 `.env.production`，Clerk 构建条件未满足 |
| `pnpm db:check` | 通过 | 检查 Drizzle 快照链，不连接或迁移 D1 |
| Schema 与最新 snapshot 对照 | 18 张表，比较项无差异 | 比较列名、SQL 类型、NOT NULL、主键、索引名、外键数量和 CHECK SQL |
| Billing snapshot 对照 | 0000、0001、0002 中既有 Billing 表定义一致 | 这是现有快照之间的比较，Git 修改历史无法核实 |
| 本机 D1 状态读取 | 三份 Migration 已记录，18 张业务表存在 | SQLite `mode=ro`、`query_only`，只读取结构、计数和查询计划 |
| Project API handler 检查 | 分页、搜索、Category/Stage、非法参数、空结果、缺少绑定符合预期 | 实际 handler + Drizzle D1 adapter + 只读 SQLite 桥接 |
| Admin GET handler 检查 | 匿名 401、user 403、admin 可读取列表，缺失详情 404 | Clerk Gateway 和会话为 Mock，本地用户行为用固定行模拟 |
| Metadata 原生解析检查 | 复现实体编码、`base` 和 charset 问题 | Miniflare `4.20260722.0`、workerd `1.20260722.1`，无 D1 绑定、无外部抓取 |
| Metadata 请求契约 Mock | 100,040 字节 JSON 在无 Content-Length、无 limiter 时返回 200 | 复现 P2-01、P2-02，不代表线上代理没有其他限制 |
| Admin 乱序 Mock | 复现对 A 的审批路径携带 B 的名称 | 直接提取当前函数执行，网络和审批均为 Mock |

本机 D1 只读结果为 `projects=14`，其中已发布 13、未发布 1。`users`、`builders`、`project_builders`、`submissions`、`submission_rate_limits` 均为 0。数据文件读取前后的 SHA-256 一致。这些数据属于本机开发状态。

临时检查脚本和日志保存在 `/tmp/building-pub-review-*`，报告中的复现条件同时给出了可独立重建的输入。

## 3. 当前架构与业务闭环

### 3.1 真实调用链

```mermaid
flowchart TD
    Visitor[匿名访客] --> Submit["/submit → submit_begin"]
    Submit --> Post["POST /api/submissions<br/>仅 projectUrl"]
    Post --> Pending["D1 submissions<br/>pending"]
    Pending --> Admin["/admin/projects<br/>D1 role=admin"]
    Admin --> Approve["approveSubmission<br/>条件写入 + D1 batch"]
    Admin --> Reject["rejectSubmission<br/>pending 条件更新"]
    Approve --> Published["D1 projects<br/>published_at 非空"]
    Published --> API["GET /api/projects"]
    API --> Home[首页项目卡与统计]
    API --> Directory[Directory]
    Metadata["POST /api/metadata/extract"] -. 尚无前端调用 .-> Submit
    Process[静态 SubmitProcess] -. 未接入 .-> Submit
    Done[静态 SubmitDone] -. 未接入 .-> Submit
```

### 3.2 分段状态

| 环节 | 状态 | 当前证据 |
|---|---|---|
| 匿名访客 → Submit URL | 已实现 | 路由没有认证要求，输入使用 URL 类型、required、maxlength |
| Submit URL → Metadata API | 尚未实现 | Begin 直接 POST Submission，前端没有 Metadata 调用 |
| Metadata API → 抽取结果 | 已实现但存在问题 | Fetch 和字段优先级已有实现，原生实体解码等问题已复现 |
| 抽取结果 → 可编辑 Submit Process | 尚未实现 | Process 只有静态模板，没有 Props、表单状态或请求处理 |
| 用户最终编辑内容 → Submission API | 尚未实现 | API 只解析 `projectUrl` |
| Submission API → D1 pending | 已实现，现有内存测试通过 | 服务端决定 status，数据库部分唯一索引保护 pending URL |
| 写入完成 → Submit Done | 尚未实现 | 当前显示 Begin 内联 pending 提示，没有接入 Done 或保存返回 ID |
| D1 pending → Admin Projects | 已实现，读取权限 Mock 通过 | 页面复用默认 Layout，现有 API 均调用 `requireAdmin()` |
| Admin → Approve/Reject | 已实现，存在前端乱序问题 | Service 条件更新与 batch 已有代码，真实审批未执行 |
| Approved → D1 published | 已实现，现有内存测试通过 | Project 插入与 Submission 关联在同一 batch |
| Published → 首页 / Directory | 已实现，只读 handler 验证通过 | 相同 Service 和 DTO，未发布测试记录被过滤 |
| 全链路浏览器与真实 Clerk 验收 | 无法验证 | 本轮没有真实会话、线上网络或真实审批写入 |

### 3.3 路由核实

| 路由 | 实际实现 |
|---|---|
| `/` | D1 Project 卡片和统计，Builder 轮播仍是标记为 mock 的静态数据 |
| `/directory` | D1 Project 列表，筛选、排序、分页与 URL Query 联动 |
| `/builders` | 本地 Mock 数组，统计和分页仍有占位内容 |
| `/submit` | 匿名 URL 投稿，内联展示结果 |
| `/login` | Auth Layout + 公开 AuthLoginPanel + Clerk 客户端面板 |
| `/admin/projects` | pending / published / rejected 列表及审核表单，默认 Layout |
| `/admin/submissions` | 经 admin Middleware 后重定向至 `/admin/projects` |
| `/admin/users`、`/admin/builders` | 当前页面和对应管理 API 尚未实现 |

Users 和 Builders 管理页的缺失作为功能状态记录。当前没有这些页面对应的权限绕过证据。路由证据见 [Submit](/Users/apple/Desktop/Project/building.pub/app/pages/submit.vue:1)、[Admin Projects](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:17)、[Admin Submissions](/Users/apple/Desktop/Project/building.pub/app/pages/admin/submissions.vue:1) 及 [Login](/Users/apple/Desktop/Project/building.pub/app/pages/login.vue:1)。

## 4. 确认的问题

### P1-01 Submit 三步流程缺失，用户最终编辑数据没有持久化契约

**性质为尚未实现的核心集成。**

`/submit` 只渲染 `submit_begin`。点击按钮会立即调用 `POST /api/submissions`，body 只有 `projectUrl`。成功后仅设置本地 pending 状态，返回的 Submission ID 和 submittedAt 被丢弃。Process 没有脚本或编辑表单，Done 使用固定 URL、固定项目和固定参考编号。证据见 [Submit 路由](/Users/apple/Desktop/Project/building.pub/app/pages/submit.vue:2)、[实际 POST](/Users/apple/Desktop/Project/building.pub/app/components/submit/submit_begin.vue:55)、[Process](/Users/apple/Desktop/Project/building.pub/app/components/submit/SubmitProcess.vue:1)、[Done](/Users/apple/Desktop/Project/building.pub/app/components/submit/SubmitDone.vue:1)。

后端 `parseSubmissionBody()` 只返回 URL，Submission 表只有 URL、审核和关联字段，没有名称、描述、图片等最终编辑字段。即使向现有 API 额外发送这些属性，也会被忽略。Metadata API 已存在，但没有前端调用关系。证据见 [请求校验](/Users/apple/Desktop/Project/building.pub/shared/submissions.ts:114)、[持久化](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:109)、[Schema](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:938)。

任意正常访客都会直接进入 URL 投稿结果，无法完成抽取、编辑、确认三步。后续实施需要先建立可编辑草稿及完整 Submission 契约，再把成功页绑定到服务端返回的 ID 和 pending 状态。Metadata 失败、重试、手工填写、返回上一步和 URL 变更后的结果失效都需要接入同一流程。

当前 Begin 会等待 `$fetch` 返回，数据库失败会进入错误分支。现有路由没有连接静态 Done，因此本轮没有复现“数据库失败却跳转 Done”的运行时路径。

### P1-02 后台详情请求乱序可将 B 的编辑内容用于审批 A

**性质为已复现的业务状态错误。**

`openReview(id)` 允许加载期间再次选择条目。请求返回时直接赋值 `detail` 和 `websiteUrl`，没有检查返回结果是否仍对应 `selectedId`。`approve()` 使用 `detail.id` 生成目标路径，同时读取共享表单 refs。证据见 [详情加载](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:141)、[审批请求](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:168) 和 [Review 按钮](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:266)。

复现顺序为打开 A、打开 B、B 先返回、编辑 B 名称、A 后返回。执行当前函数的隔离 Mock 得到以下状态与请求。

```text
selectedId = B
detail.id = A
name = Edited Project B
websiteUrl = https://a.example.com

POST /api/admin/submissions/A/approve
body.name = Edited Project B
```

这会混合两个审核对象。关闭表单或切换 tab 也没有使旧详情请求失效，Close 还会清空正在执行的 action 状态。后续修复应以请求序号或取消机制约束详情赋值，使表单和操作目标共享稳定的 Submission 身份，并在动作执行期间保持一致的交互状态。Mock 只捕获请求，没有发送真实审批。

### P1-03 原生 HTMLRewriter 分支未解码 HTML 实体，资源 URL 会被改写

**性质为已在本地 Workers Runtime 复现的解析错误。**

原生 collector 直接保存 `chunk.text` 和 `getAttribute()` 结果。后续 `cleanText()` 只折叠空白，URL 直接进入 `new URL()`。Node fallback 却先调用 `decodeHtmlEntities()`，造成两条路径行为不同。证据见 [collector](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:87)、[属性采集](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:95)、[URL 映射](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:148)、[fallback 解码](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:208)。

使用以下 HTML 调用当前解析器。

```html
<title>Tom &amp; Jerry &#x1f680;</title>
<meta name="description" content="Tools &amp; APIs">
<meta property="og:image" content="/og.png?a=1&amp;b=2">
<link rel="canonical" href="/?a=1&amp;b=2">
```

| 输出 | Node fallback | 原生 HTMLRewriter |
|---|---|---|
| title | `Tom & Jerry 🚀` | `Tom &amp; Jerry &#x1f680;` |
| description | `Tools & APIs` | `Tools &amp; APIs` |
| imageUrl 查询参数 | `?a=1&b=2` | `?a=1&amp;b=2` |
| canonicalUrl 查询参数 | `?a=1&b=2` | `?a=1&amp;b=2` |

带多参数的图片、签名链接和 Canonical 地址会因此改变含义。现有分段标题测试使用手写的 ChunkRewriter，只模拟字符串分段，没有覆盖原生字符引用行为。证据见 [现有测试](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:162)。

原生修复方向是在标题分段合并后、文案清理和资源 URL 解析前，统一执行一次符合 HTML 规则的字符引用解码，并确保 fallback 与原生路径不会重复解码。这个问题可以在保留 HTMLRewriter 的前提下解决。

### P2-01 Metadata 限流在绑定缺失时放行，分发模板没有绑定

**触发条件为按当前模板创建新环境，或绑定遗漏、名称错误。**

`readRateLimiter()` 找不到绑定时返回 null，`enforceMetadataRateLimit(null)` 直接返回。本机忽略的 `wrangler.jsonc` 配置了每个 key 每 60 秒 30 次，`wrangler.jsonc.example` 没有 ratelimits，部署检查也没有核对该绑定。证据见 [API 绑定读取](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:44)、[放行分支](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:23)、[本机配置](/Users/apple/Desktop/Project/building.pub/wrangler.jsonc:27)、[分发模板](/Users/apple/Desktop/Project/building.pub/wrangler.jsonc.example:27) 和 [部署检查](/Users/apple/Desktop/Project/building.pub/scripts/check-deployment.mjs:4)。

无绑定的 handler Mock 仍调用了 fetch 并返回 200，公开抓取接口可在该配置下持续消耗子请求和解析资源。后续应将绑定纳入分发及部署校验，明确绑定不可用时的服务行为。Cloudflare Rate Limiting Binding 本身属于按位置的近似限流，配置中的 30/60 不能解释为全球严格额度，官方依据见第 10 节。

### P2-02 请求体限制依赖 Content-Length，读取阶段没有真正的字节上限

Metadata API 只在声明长度大于 8 KiB 时拒绝请求，然后使用 `readBody()` 完整读取。额外字段不会限制或累计大小。使用无 Content-Length、`url` 合法、额外字段长 100,000 个 ASCII 字符的 Mock，实际 JSON 大小为 100,040 字节，返回 200 并调用 fetch。证据见 [Metadata API](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:18)、[Body parser](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:38)。

Submission 和 Admin 写接口虽然在读取后还有检查，但同样先完整读入，且 `JSON.stringify(body).length` 统计 UTF-16 code units，与声明的字节限制不一致。畸形 JSON 的 `readBody()` 异常还会被 Directory 通用处理映射为 500。证据见 [请求限制工具](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:17)、[Submission 入口](/Users/apple/Desktop/Project/building.pub/server/api/submissions/index.post.ts:16)、[异常处理](/Users/apple/Desktop/Project/building.pub/server/utils/directory-error.ts:84)。

需要在读取流阶段限制实际字节数，明确无 Content-Length 请求的处理，并将解析失败映射到稳定的客户端错误。线上平台可能还有更大的全局请求上限，本项确认的是应用声明的 8/16 KiB 限制没有被完整执行。

### P2-03 Submission 的全局限额与跨表查重存在先读后写窗口

`createSubmission()` 先 COUNT 最近一小时 Submission，再查 Project、查 pending，最后单独 INSERT。全局额度和 Project 查重没有包含在最终的原子写入条件内。证据见 [Service 检查顺序](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:83)、[最终 INSERT](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:109)。

存在两种可由代码确定的交错顺序。

1. 最近一小时已有 59 条，两个不同 IP bucket、不同 URL 的请求都读到 59，然后各自写入，结果超过声明的每小时 60 条。IP upsert 的原子性无法约束这个全局计数。
2. URL 的原 Submission 仍为 pending。新请求先查到没有 Project，管理员随后批准原 Submission，新请求接着查不到 pending，再插入同一 URL 的新 pending。此时该 URL 已经公开。

部分唯一索引能够保护“同一 normalized URL 同时最多一条 pending”，该保护在第二种顺序中仍然成立，但不能约束已经创建的 Project。影响包括超出全局配额和出现无法直接再批准的重复队列记录。应在 D1 支持的条件语句或 batch 中建立最终约束。当前结论来自静态交错分析，真实并发写入复测步骤见第 11 节。

### P2-04 Submission 查询缺少时间及状态排序索引

匿名提交的全局限流每次执行 `submitted_at >= cutoff` 的 COUNT，审核列表按 status 筛选后按 `submitted_at DESC, id ASC` 排序。Schema 只有 status、normalized_url、project_id 等索引。证据见 [全局 COUNT](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:83)、[审核列表](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:139)、[Schema 索引](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:961)。

本地现有结构上的只读 EXPLAIN QUERY PLAN 输出为以下结果。

```text
全局时间 COUNT
SCAN submissions

pending 列表
SEARCH submissions USING INDEX submissions_status_idx (status=?)
USE TEMP B-TREE FOR ORDER BY
```

这确定了扫描和额外排序，尚未测量生产延迟。应为时间窗口和实际列表排序建立对应索引，再在代表性数据量下确认查询计划。

### P2-05 Metadata 没有处理 HTML base，部分相对资源被解析到错误主机

Parser 只收集 title、meta、link，所有相对地址都使用 `finalUrl` 作为基准，忽略文档的 `<base href>`。证据见 [注册选择器](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:193)、[资源基准](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:138)。

在页面地址 `https://example.com/page` 上使用以下输入，Node 与原生路径都返回 `https://example.com/og.png`。

```html
<base href="https://cdn.example.org/assets/">
<meta property="og:image" content="og.png">
```

按文档 base 解析应得到 `https://cdn.example.org/assets/og.png`。该问题影响使用 base 的相对图片、图标和链接。原生修复方向是采集首个有效 base，进行相同的安全 URL 校验，再解析相对资源。

### P2-06 Metadata 将所有响应强制按 UTF-8 解码

Service 校验 Content-Type 后丢弃 charset，`readHtmlLimited()` 固定使用 UTF-8 TextDecoder。已经被错误解码的字符串随后进入 HTMLRewriter。证据见 [媒体类型检查](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:98)、[固定 UTF-8 解码](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:167)。

原生 Workerd Mock 返回 `Content-Type: text/html; charset=iso-8859-1`，正文 title 的字节为 `43 61 66 E9`，期望 `Café`，实际输出 `Caf�`。使用传统编码的网站会出现乱码，影响标题、描述和相对路径。后续应明确支持的编码范围，保留响应编码上下文并正确解码，或对不支持的编码给出可手工填写的结果状态。

### P2-07 首页搜索框没有任何搜索行为

HomeHero 的搜索 input 没有状态绑定、submit handler、路由更新或事件处理，⌘K 也只是展示文字。输入和按回车均不会调用 Project API 或进入带 Query 的 Directory。证据见 [HomeHero](/Users/apple/Desktop/Project/building.pub/app/components/home/HomeHero.vue:13)。

Project API 搜索本身已经实现，因此缺失的是首页入口集成。后续可将输入连接到现有 Directory 搜索路由，沿用当前 Query 契约，无需新增搜索事实源。

### P2-08 Directory 静默丢弃超过 80 字符的搜索条件

搜索 input 没有长度限制。route 中的 q 超过 80 字符时，页面仍显示搜索内容和 active filter，但 `requestQuery` 不发送 q，服务端会返回全部匹配其他条件的项目。证据见 [请求 Query](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:65)、[筛选芯片](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:110)、[搜索输入](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:243)。

可通过粘贴 81 个字符或直接访问带长 q 的 URL 触发。后端直接收到同样输入时会返回 INVALID_QUERY，前后端行为不同。证据见 [服务端校验](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:204)。应让输入限制、错误提示与发送条件采用同一契约。

### P2-09 全局 Sidebar 缺少要求的 Admin 导航分组

Sidebar 的数据和模板只有 Explore、Topics & Stacks，没有读取已验证的业务角色，也没有 Admin 分组或 `/admin/projects` 入口。Admin 页面本身使用默认 Layout，符合页面布局要求。证据见 [Sidebar 数据](/Users/apple/Desktop/Project/building.pub/app/components/layout/AppSidebar.vue:14)、[Sidebar 模板](/Users/apple/Desktop/Project/building.pub/app/components/layout/AppSidebar.vue:86)、[Admin 页面定义](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:17)。

管理员通过默认登录重定向可以进入审核页，之后从全局导航返回该页的入口缺失。需要将现有服务端验证的 access 结果用于菜单显示。该项属于导航集成缺失，现有 Admin API 仍有独立服务端授权。

### P2-10 Builder 展示仍有独立 Mock 和虚假统计

`/builders` 从静态数组读取 12 位人物，页头写死 `618 active creators`、`1,842 total projects shipped`，页脚总数也是 618，分页按钮没有数据加载行为。证据见 [数据入口](/Users/apple/Desktop/Project/building.pub/app/pages/builders/index.vue:2)、[页头统计](/Users/apple/Desktop/Project/building.pub/app/pages/builders/index.vue:55)、[分页](/Users/apple/Desktop/Project/building.pub/app/pages/builders/index.vue:226) 和 [Mock 定义](/Users/apple/Desktop/Project/building.pub/app/data/builders.ts:31)。

首页另有 8 位静态 Builder 及公共占位社交链接，区块明确标记了 mock。首页项目统计却读取真实 catalog。当前本机 D1 Builder 数量为 0，公开页面会同时呈现真实计数和静态人物。证据见 [首页 Builder](/Users/apple/Desktop/Project/building.pub/app/components/home/FeaturedBuilders.vue:2)、[mock 标记](/Users/apple/Desktop/Project/building.pub/app/components/home/FeaturedBuilders.vue:23)、[首页真实统计](/Users/apple/Desktop/Project/building.pub/app/components/home/HomeStats.vue:17)。

需要明确 Builder Directory 的未实现状态与数据展示策略。现有 Project 卡片和 Directory 中的 `builders[]` 已来自同一关联查询，缺少作者时都显示 Not listed。Project 模型已经统一。

### P3-01 首页重复请求 Project API，并重复计算全站统计

HomeStats 用 `home-catalog-stats` 获取第一页 1 条，ProjectGrid 用 `home-projects` 获取第一页 12 条。两个 key 和 Query 均不同，会分别请求。每次 Service 调用均查询列表、filtered total、4 个 catalog count，并在有项目时再查询 Builder 关联。证据见 [HomeStats](/Users/apple/Desktop/Project/building.pub/app/components/home/HomeStats.vue:5)、[ProjectGrid](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectGrid.vue:5)、[统计查询](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:48)。

只读适配器中，每个非空列表请求计数为 7 条 SELECT。按当前首页组合会执行两组相同的 catalog 聚合。可以复用 Grid 返回的 catalog 和首页数据状态，减少一次 API 调用。当前没有生产耗时测量，查询数量属于静态调用关系与适配器观察。

### P3-02 已配置但加载失败的图片没有回退

ProjectCard 的预览、Builder 头像以及 Directory 的 logo/头像都只按 URL 是否存在决定渲染 `<img>`，没有 error handler。只有 URL 为空时才显示替代图形。证据见 [预览图片](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectCard.vue:27)、[卡片头像](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectCard.vue:57)、[Directory 图片](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:335)。

远端 404、禁止热链或浏览器阻止 HTTP 图片时会显示坏图。应让加载失败进入现有占位状态。图片域名可达性和实际浏览器表现尚未逐一验证。

### P3-03 当前 Lint 有 5 个错误

| 文件位置 | 规则 | 实际错误 |
|---|---|---|
| [metadata.ts](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:29) | `no-useless-assignment` | `allowed` 的初始赋值未被使用 |
| [submissions.test.ts](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:16) | `import/no-duplicates` | 同一模块重复导入，报告在 16、17 两行 |
| [metadata/url.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:46) | `no-control-regex` | 控制字符正则，另一处位于 81 行 |

这是 `pnpm lint` 的实际失败结果。控制字符过滤本身有业务用途，后续应调整表达或准确配置规则，避免误删安全校验。

### P3-04 Parser 的边界输入会丢失有效标签或误读 fallback Script

collector 在检查清理后是否为空之前记录 `seenMeta`。先出现空白 OG title、后出现有效同名 title 时，后者被忽略，两条解析路径都会退回 HTML title。输入 `<meta property="og:title" content="   "><meta property="og:title" content="Usable title"><title>Fallback title</title>` 的实际结果为 `Fallback title`。证据见 [首条去重](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:96)、[文本清理](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:292)。

Node fallback 用正则移除带闭合标签的 Script。正文被 512 KiB 上限截断到未闭合 Script 中时，其中类似 `<meta>` 的字符串仍会被当成标签。Mock 输入 `<script>const example = \`<meta property="og:title" content="Script-only title">\``，fallback 返回 Script-only title，原生路径返回 null。证据见 [fallback scanner](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:201)、[响应截断](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:134)。

影响主要是空字段处理和开发、测试路径的解析一致性。原生路径在该 Script 用例中正确跳过了伪标签。可以在保留原生 HTMLRewriter 的前提下完善有效值选择，并为 fallback 明确支持边界。

## 5. Review A — Database、Migration 与数据一致性

### 5.1 Schema 核实

| 实体 | 已确认的结构与保护 | 边界 |
|---|---|---|
| users | text 主键，Clerk ID 唯一，role NOT NULL、默认 user、CHECK 限制 user/admin | email、username 可空且非唯一，身份映射使用 Clerk ID |
| projects | text 主键，slug 与 normalized_url 各有唯一索引，必要字段非空，分类/阶段/长度 CHECK | URL 协议校验在写入 Service 的 parser 中，数据库主要检查长度 |
| builders | 独立主键、唯一 slug、名称和头像长度 CHECK | 没有 Clerk User 外键，符合独立实体原则 |
| project_builders | 双列复合主键，两个外键均 restrict/cascade，builder_id 反向索引 | 可以表达 0..N Builder，目前审批没有维护此关系的入口 |
| submissions | 独立主键、项目外键、pending URL 部分唯一索引、状态和长度 CHECK | 缺少最终表单字段，见 P1-01 |
| submission_rate_limits | bucket 主键，窗口和计数非空，计数非负 CHECK | 没有已实现的过期 bucket 清理流程，长期容量策略待定 |
| Billing 相关表 | 商品、价格、客户、订单、订阅、退款、争议、事件和权益分别建表 | 继续以 users.id 和 Billing 实体关联 |

Schema 证据见 [users](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:39)、[projects](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:856)、[submissions](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:938)、[builders 与关联表](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:1008)。

`Project.stage` 为 Building/Launched/Experiment。`Submission.status` 为 pending/approved/rejected。公开性由 `Project.publishedAt` 控制，三种概念在当前代码中分开。`isOpenSource` 为独立属性，category 共用五项枚举。业务时间列大多使用 integer timestamp，rate-limit 的窗口列显式存 Unix 秒；审批 INSERT 的 SQL 也转换为秒，未发现本链路的毫秒/秒混用。证据见 [项目枚举](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:1)、[审批时间](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:207)、[限流时间](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:42)。

`billing_products` 仍只表达 credit_pack/subscription。Checkout 读取 billingPrices 并连接 billingProducts，目录查询只读取 projects。商品种子只写 Billing/Entitlement 表。现有 Migration 新增目录实体时没有重命名或重用 Billing 表。证据见 [Billing 表](/Users/apple/Desktop/Project/building.pub/server/database/schema/index.ts:84)、[Checkout 目录](/Users/apple/Desktop/Project/building.pub/server/utils/zBilling/application/create-checkout.ts:122)、[商品种子](/Users/apple/Desktop/Project/building.pub/database/catalog.sql:3)。

### 5.2 Migration 核实

| Migration | 当前作用 | 审查判断 |
|---|---|---|
| 0000_fast_magdalene | 13 张用户、Billing、Entitlement 表 | 当前结构与初始 snapshot 对照，无法证明 Git 历史未变 |
| 0001_project_directory | 新增 projects、builders、project_builders、submissions | 增量建表及索引，没有修改 Billing 记录的语句 |
| 0002_user_role_submission_limits | users 新增 role，新增 submission_rate_limits | 已有用户通过 DEFAULT 获得 user，CHECK 限制有效角色 |

证据见 [0000](/Users/apple/Desktop/Project/building.pub/drizzle/0000_fast_magdalene.sql:1)、[0001](/Users/apple/Desktop/Project/building.pub/drizzle/0001_project_directory.sql:1)、[0002](/Users/apple/Desktop/Project/building.pub/drizzle/0002_user_role_submission_limits.sql:1)。

0001 中关联表的 CREATE 先于 projects，但本机迁移记录显示该完整链已经应用，外键目标在同一迁移中建立。本轮未发现当前顺序导致的已发生错误。users.role Migration 不重建 users 表，既有 Billing 用户外键名称保持一致。带既有用户和 Billing 数据的升级、失败回滚没有在本轮重新执行。

本机 `wrangler.jsonc` 与 example 的 DB binding 都是 `DB`，migrations_dir 都是 `drizzle`，与 `getDatabase()`、Drizzle 配置和 npm scripts 一致。database_id 仍为全零占位，名称和 URL 仍带模板值。配置没有提供分别命名的 dev/production 远端 D1 环境。README 要求上线前独立配置，因此当前只能确认本地模拟配置，远端库及迁移状态待验证。证据见 [本机 DB 配置](/Users/apple/Desktop/Project/building.pub/wrangler.jsonc:37)、[Drizzle 配置](/Users/apple/Desktop/Project/building.pub/drizzle.config.ts:3)、[数据库入口](/Users/apple/Desktop/Project/building.pub/server/database/client.ts:6)、[README](/Users/apple/Desktop/Project/building.pub/README.md:107)。

### 5.3 查重、Slug 与审批原子性

- Submission 与管理员 Project Draft 共用 `normalizeProjectUrl()`。函数去掉 fragment、tracking 参数、默认端口和末尾斜线，排序查询参数，保留路径大小写、www 和协议。对这些明确规则，当前两处使用一致。证据见 [URL 规范化](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:116)。
- `crypto.randomUUID()` 用于业务主键。Slug 从名称生成或由管理员提供，parser 与数据库均限制格式，数据库唯一索引处理最终冲突。非拉丁名称需要显式提供有效 slug，当前 Admin 表单支持该输入。证据见 [Slug parser](/Users/apple/Desktop/Project/building.pub/shared/submissions.ts:80)、[唯一冲突映射](/Users/apple/Desktop/Project/building.pub/server/utils/directory-error.ts:73)。
- 同一个 pending URL 的并发插入有数据库部分唯一索引作为最终保护，服务会映射为 ALREADY_PENDING。跨 Project 的竞争窗口见 P2-03。
- Approve 的两条写语句在 `database.batch()` 内。第一条 INSERT SELECT 再次要求 Submission 为 pending，第二条 UPDATE 同样要求 pending，且 Project 必须存在。唯一索引、外键和 CHECK 失败会使 D1 batch 回滚。后续代码还检查 Project 和 Submission 的关联。证据见 [Approve batch](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:209)、[关联验证](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:252)，D1 官方事务语义见第 10 节。
- 两次批准同一 Submission 时，后执行的 batch 条件会阻止再次创建 Project。批准与拒绝竞争也受 pending 条件约束。现有测试覆盖重复批准和 slug 冲突，故障注入、真实 D1 并发以及提交后响应丢失的重试体验待验证。证据见 [现有审核测试](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:154)。

URL 身份策略仍有边界。`https://example.com/` 与 `https://example.com./` 返回不同 normalized URL，http/https、www、重定向别名和 canonical 也没有自动合并。末尾点差异已通过纯函数复现，哪些别名应被视为同一 Project 需要明确产品规则和迁移策略。

数据库本身没有强制 `reviewed_by → users.id` 外键，也没有将 approved 状态与非空 project_id、reviewed_at 组合成 CHECK。当前写接口从 `requireAdmin()` 取得本地用户 ID，并按条件设置这些值。后续添加导入或其他写入口时，需要继续保持同一状态约束，并评估数据库级强化，避免绕过现有 Service。

## 6. Review B — Project API 与展示

### 6.1 API 核实

| 检查项 | 结果 |
|---|---|
| 公开过滤 | `published_at IS NOT NULL`，没有读取 submissions |
| 分页 | page/pageSize 校验，pageSize 默认 12、最大 50，offset 分页 |
| total | 使用与列表相同的 WHERE 单独 COUNT |
| 排序 | published、name、name_desc 白名单，加 id 作为稳定次排序 |
| 搜索 | name、tagline、description，绑定参数，LIKE 特殊字符转义 |
| Category / Stage | 共享枚举校验，使用参数化 eq |
| 空库 / 空筛选结果 | projects 为空、total=0、pageCount=0 |
| 无 DB binding | 503 SERVICE_UNAVAILABLE |
| 非预期数据库错误 | 转为受控 500 envelope |
| Builder 关联 | 对本页 Project ID 集合一次联查，未见逐行 N+1 |
| catalog | 全站公开项目统计，独立于当前列表筛选 |

证据见 [API](/Users/apple/Desktop/Project/building.pub/server/api/projects/index.get.ts:6)、[Query parser](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:173)、[搜索 SQL](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:39)、[列表与关联](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:64)。

本地只读 handler 检查实际得到以下结果。

| 输入 | 状态 | total | 当前页条数 |
|---|---|---|---|
| 默认 Query | 200 | 13 | 12 |
| page=2 | 200 | 13 | 1 |
| q=Phase One | 200 | 1 | 1 |
| q 为字面 `%` | 200 | 0 | 0 |
| 不存在的搜索词 | 200 | 0 | 0 |
| category=Design | 200 | 1 | 1 |
| stage=Launched | 200 | 1 | 1 |
| stage=pending | 400 | — | — |

上述返回均没有包含本地未发布测试 Project。搜索中的 `%` 被作为字面条件处理。SQLite 的 lower/LIKE 对非 ASCII 大小写的行为、超深 offset 的性能以及同时写入时 list/count/catalog 的快照一致性尚需代表性数据验证。当前几个 COUNT 和列表由独立查询获得，并非单一快照事务。

### 6.2 前端核实

- 首页和 Directory 均使用 `await useFetch`，首次请求可参与 SSR，hydration 时读取各自 payload key。日期格式显式使用 UTC。静态检查没有建立确定的 Hydration Mismatch，浏览器验收仍待执行。证据见 [Grid](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectGrid.vue:5)、[Directory Fetch](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:81)、[日期格式](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:149)。
- Directory 的 q、category、stage、sort、page 取自 route.query，筛选变化重置页码，输入有 250 ms debounce，组件卸载清理 timer。长 q 问题见 P2-08。证据见 [Query 状态](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:52)、[Query 更新](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:128)、[清理](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:182)。
- Grid、Directory 区分 loading/error/empty，错误可 retry。HomeStats 出错显示破折号，但没有独立 retry。证据见 [Grid 状态](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectGrid.vue:11)、[Directory 状态](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:93)、[统计显示](/Users/apple/Desktop/Project/building.pub/app/components/home/HomeStats.vue:13)。
- 真实 Project 链接使用 `websiteUrl`，带 `target=_blank` 和 `rel=noopener noreferrer`。公开卡片和 Directory 已不再指向不存在的 `/products/:slug`。写入 parser 限制 HTTP(S) 且拒绝 userinfo，正文通过 Vue 插值渲染。证据见 [Card 链接](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectCard.vue:49)、[Directory 链接](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:341)、[Draft URL 校验](/Users/apple/Desktop/Project/building.pub/shared/submissions.ts:181)。
- `discoverStats` 中仍有旧数字，但当前 HomeStats 没有读取该数组。当前虚假可见统计主要位于 Builders 页，见 P2-10。证据见 [旧常量](/Users/apple/Desktop/Project/building.pub/app/data/discover.ts:51)、[统计组件](/Users/apple/Desktop/Project/building.pub/app/components/home/HomeStats.vue:17)。

catalog 的 `builders` 当前 COUNT 全部 Builder，界面文案为 Active Builders，库中没有 activity 字段。`launchesThisWeek` COUNT 最近七天所有新发布 Project，包含 Building/Experiment 阶段。上线前需要确认这两项统计的产品口径。证据见 [统计计算](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:48)。

## 7. Review C — Clerk、用户同步与授权

### 7.1 登录和 Users 同步

Clerk 模块仅在构建或启动时两个 key 都非空的情况下加载。已安装 SDK 会注册服务端 Middleware，验证请求后设置 `event.context.auth`。项目只接受 session_token 进入本地用户和 Admin 逻辑。Secret 位于私有 runtimeConfig，公开 runtimeConfig 只包含 publishable key 等客户端配置。证据见 [Nuxt 配置](/Users/apple/Desktop/Project/building.pub/nuxt.config.ts:1)、[会话读取](/Users/apple/Desktop/Project/building.pub/server/services/users.ts:41)、[Admin 会话读取](/Users/apple/Desktop/Project/building.pub/server/utils/admin-access.ts:3)。

`ensureLocalUser()` 从服务端已认证 userId 调用 Clerk Backend，再以 Clerk ID upsert。本地 ID 由服务器生成，冲突更新保留 id、Clerk ID、创建字段和 role。新用户显式写入 user，数据库也默认 user。用户 body、Clerk public metadata 都没有用于角色赋值。证据见 [同步](/Users/apple/Desktop/Project/building.pub/server/services/users.ts:67)、[受控更新字段](/Users/apple/Desktop/Project/building.pub/server/services/user-profile.ts:32)、[保护测试](/Users/apple/Desktop/Project/building.pub/server/services/user-profile.test.ts:4)。

登录页通过 Clerk 面板监听已登录状态，调用服务端 redirect-target 完成同步与返回目标选择。已登录用户再次访问 login 也会进入该处理。安全返回地址拒绝外部 URL、协议相对地址、反斜线、编码绕行、query/hash 和路径穿越，Admin 路径要求服务端验证的管理员状态。证据见 [登录完成](/Users/apple/Desktop/Project/building.pub/app/components/auth/ClerkLoginPanel.client.vue:44)、[服务端重定向](/Users/apple/Desktop/Project/building.pub/server/api/auth/redirect-target.get.ts:13)、[返回路径规则](/Users/apple/Desktop/Project/building.pub/shared/login-redirect.ts:10)。

当前环境的开发配置具备 Clerk 构建所需键，生产环境文件缺少有效键，因此本轮成功的 production build 使用了 Clerk 未启用路径。README 已明确构建时和 Worker 运行时都需要配置。真实 OAuth 回调、允许域名、首次登录、重复登录、退出和过期会话仍需要实际 Clerk 环境验收。证据见 [README 配置约定](/Users/apple/Desktop/Project/building.pub/README.md:50)。

`/api/me` 每次读取都会同步资料并记录 lastLoginAt。该字段因而更接近最近一次 me 调用，不能直接当成新的 Clerk 登录事件时间。该行为对权限没有赋值作用。证据见 [me](/Users/apple/Desktop/Project/building.pub/server/api/me.get.ts:11)、[登录时间选项](/Users/apple/Desktop/Project/building.pub/server/services/user-profile.ts:61)。

### 7.2 Admin 权限

| 保护层 | 当前实现 | 验证程度 |
|---|---|---|
| 页面 | admin Middleware 调用 `/api/auth/access` | 静态核实 |
| 未登录 | 页面转 login，API requireAdmin 返回 UNAUTHORIZED | GET handler Mock 得到 401 |
| 普通用户 | 页面 abort 403，API 检查 D1 role | GET handler Mock 得到 403 |
| 管理员 | 通过 D1 users.role 判定 | GET 列表 Mock 得到 200 |
| 直接 API 调用 | Project、Submission 列表/详情/approve/reject 全部调用 requireAdmin | 逐入口静态核实 |
| 审核写入 | reviewerId 来自 requireAdmin 返回的本地用户 ID | 静态核实 |
| 浏览器写请求 | JSON、Origin/Fetch-Site 校验和大小检查 | 现有 request-guard 测试通过，大小缺陷见 P2-02 |

证据见 [页面 Middleware](/Users/apple/Desktop/Project/building.pub/app/middleware/admin.ts:6)、[requireAdmin](/Users/apple/Desktop/Project/building.pub/server/utils/require-admin.ts:8)、[approve API](/Users/apple/Desktop/Project/building.pub/server/api/admin/submissions/[id]/approve.post.ts:13)、[reject API](/Users/apple/Desktop/Project/building.pub/server/api/admin/submissions/[id]/reject.post.ts:13)。

`adminClerkUserIds` 配置和 `clerkIdInAllowlist()` 仍残留，但当前授权入口没有调用它们，旧 allowlist 测试也无法覆盖 D1 role 判定。需要在后续维护时避免混淆两套说明。证据见 [旧配置](/Users/apple/Desktop/Project/building.pub/nuxt.config.ts:14)、[旧工具](/Users/apple/Desktop/Project/building.pub/shared/admin-access.ts:1)、[旧测试](/Users/apple/Desktop/Project/building.pub/shared/admin-access.test.ts:3)。

本轮没有建立伪造客户端 role、直接调用现有 Admin API 或资料同步覆盖 role 的可利用路径。真实 Clerk JWT 校验和真实用户角色切换未在本轮操作。

## 8. Review D — Metadata Extraction

### 8.1 字段与优先级

| 字段 | 当前实现 | 验证状态 |
|---|---|---|
| HTML title | title 文本块拼接，使用首个 title | 常规与分段测试通过，实体解码有 P1-03 |
| 普通 description | meta name=description | OG/Twitter 缺失时使用，现有测试通过 |
| OG title / description | property 或 name 键，转小写识别 | 优先于 Twitter 和 HTML/普通 Meta |
| OG image | 解析 HTTP(S) 绝对或相对资源 | 有 P1-03、P2-05 |
| OG site name | og:site_name，application-name fallback | 现有测试通过 |
| Twitter title / description / image | 普通 name/property 采集 | 现有测试通过 |
| Favicon | icon → shortcut icon → apple-touch-icon → 根 favicon 候选 | 与 imageUrl 分开，根候选未抓取验证 |
| Canonical | rel token 包含 canonical 的 link | 相对链接转换，有 P1-03、P2-05 |
| 空字段 | null，稳定保留字段结构 | 首条空白标签覆盖问题见 P3-04 |
| 长度 | title 300、description 1000、siteName/type 200，资源 URL 2048 | API 输出约束存在，与后续 Project 的 80/140 等字段上限需在表单集成时协调 |

证据见 [DTO](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:8)、[字段构造](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:133)、[Favicon 选择](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:278)、[URL 上限](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:3)。

原生 HTMLRewriter 使用真实标签 handler，正常闭合 Script 中的伪 Meta 不会作为元素采集。Node fallback 对正常闭合 Script 的移除也通过 Mock，未闭合或被截断的 Script 边界见 P3-04。

### 8.2 Fetch 行为

| 检查项 | 当前实现 |
|---|---|
| 协议 | 只允许 HTTP / HTTPS |
| 特殊 URL | 拒绝 userinfo、空 host、控制字符、空白、反斜线、port=0 |
| 重定向 | manual，最多跟随 3 次，每次重新校验，禁止 HTTPS 降级 HTTP |
| 请求头 | 固定 Accept、User-Agent，不转发调用者 Cookie/Authorization/headers |
| 超时 | 整个跳转链共用 8 秒 AbortSignal |
| 状态码 | 上游非 2xx → FETCH_FAILED |
| Content-Type | 仅 text/html 和 application/xhtml+xml |
| 读取上限 | 最多保留 512 KiB 解码输入，超出截断并取消 reader |
| Stream | redirect/error 分支取消 body，读取 finally 取消 reader |
| 错误输出 | 固定公开错误信息，意外异常仅记录固定代码 |
| 匿名限流 | 依赖可选 Binding，缺失时放行，见 P2-01 |

证据见 [Fetch Service](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:47)、[受限读取](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:121)、[错误契约](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/errors.ts:13)。

超时、重定向、非 HTML、截断和取消由现有 Mock 测试覆盖。真实网络中连接、解压、流取消和解析 CPU 耗时仍需要 Workers 环境验收。超时主要约束 fetch/读取，解析本身没有独立的 CPU 截止机制。

### 8.3 SSRF 与运行时安全保证

已验证的字符串防护包括 localhost 及多个本地域名后缀、RFC1918 IPv4、loopback、link-local、部分保留段、IPv6 loopback/ULA/link-local/multicast、IPv4-mapped IPv6 等。Node URL 解析先规范化，现有测试覆盖整数、十六进制、缩写 IPv4 和重定向到禁止地址。证据见 [IPv4/IPv6 校验](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:99)、[测试地址集合](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:313)。

| 边界 | 当前可确认事实 | 验证状态 |
|---|---|---|
| 任意公网域名解析到私有地址 | 代码只检查 hostname 文本，没有连接前解析地址校验或地址固定 | 实际生产可达性待验证 |
| DNS 重绑定 | 没有将一次解析结果绑定到实际连接的实现 | 防护保证待验证 |
| `http://[fec0::1]/` | 当前 checker 返回 ok=true | 实际 Workers 路由与可达性待验证 |
| `http://[::127.0.0.1]/` | 规范化为 `[::7f00:1]` 后返回 ok=true | IPv4-compatible 地址实际解释待验证 |
| `http://[64:ff9b:1::a00:1]/` | 当前 checker 返回 ok=true | NAT64 环境与私网映射可达性待验证 |
| 单标签 hostname | 当前 checker 接受 | 不同运行环境的 DNS 搜索行为待验证 |
| Worker 内网/Metadata 地址 | 已拦截常见字面地址与已知域名 | 生产基础设施是否全面隔离未核实 |

`url.ts` 已明确记录普通 Workers fetch 调用无法在连接前向这里提供解析地址。独立的 DNS-over-HTTPS 预检查也不能单独证明后续 fetch 使用同一地址。公网域名 allowlist、可信抓取服务或有明确出口策略的部署方案可以作为后续方案评估，本轮没有更换实现。证据见 [当前边界说明](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:37)。

本轮没有向内网、Metadata 服务或第三方受害主机发起验证请求。上述结果证明当前校验器的覆盖范围，SSRF 的实际可利用性与严重性需要结合目标 Workers 环境的网络策略继续验证。

### 8.4 第三方库评估边界

P1-03、P2-05、P2-06 和 P3-04 都有保留 HTMLRewriter 的修复方向。当前代码没有 App Store 或 Google Play 专用解析器，本轮也没有将其作为缺陷评估。

是否评估 url-metadata 等库，应等真实网站样本测试后，比较实体解码、编码、base、畸形 HTML、Worker 兼容性和包体收益。Fetch 安全、超时、限流及出口策略仍需由应用控制。本轮没有替换库或修改依赖。

## 9. Review E / F — Submit、持久化与跨模块一致性

| 检查 | 当前事实 |
|---|---|
| URL 校验 | 浏览器 type=url，服务端 normalizeProjectUrl 限定协议、长度和 userinfo |
| Mock timer | 当前 Begin 没有抓取 timer，Process 的进度为静态展示 |
| 重复点击 | Begin 在 submitting/pending 时禁用输入和按钮，函数也检查 submitting |
| Metadata Retry / 手工编辑 | 尚未接入，用户目前只能直接提交 URL |
| 旧 Metadata 覆盖新 URL | 当前入口没有 Metadata 请求，该流程的竞争保护需要在实现时建立 |
| Process 字段映射与编辑 | 尚未实现 |
| 返回上一步保留数据 | 尚未实现 |
| 最终编辑内容保存 | 尚未实现，见 P1-01 |
| 等待 Submission 写入 | 当前 Begin await POST，Service 完成 INSERT 后返回 201 |
| 返回 ID | API 返回真实 UUID、pending、submittedAt，前端没有保存 |
| 数据库失败 | 进入错误提示，可重试 |
| 已 pending 的 URL | 返回 409，前端展示“已经等待审核” |
| 已发布 Project URL | 普通顺序下返回 ALREADY_PUBLISHED |
| 状态来源 | 服务端固定 pending，客户端额外 status/role 被忽略 |
| 刷新 | Begin 的 ref 重置，没有 URL Query 触发成功页 |
| 审核后公开 | Approve 写入 Project publishedAt，公开列表统一读取该事实 |
| Builder 关联 | Schema 和读模型支持，当前审批输入没有 Builder 分配能力 |

证据见 [Begin 状态机](/Users/apple/Desktop/Project/building.pub/app/components/submit/submit_begin.vue:55)、[POST 结果](/Users/apple/Desktop/Project/building.pub/server/api/submissions/index.post.ts:24)、[Submission 创建](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:65)、[审批写入](/Users/apple/Desktop/Project/building.pub/server/services/submissions.ts:174)。

当前设计可以支持 URL 收件箱及管理员手动补全 Project 后发布。要支持目标三步流程，需要增量扩展 Submission 草稿字段和 API，保持 raw input、规范化 URL、最终编辑值及审核结果的来源清晰。approved 的 Project 仍应由管理员动作创建，用户可提交字段应有明确白名单。

现有 SubmitDone 内的固定参考编号、采集成功统计、24 小时估算、`/products` 链接和 Claim 文案都属于未接入的静态组件内容。后续接入前需要替换为真实响应和当前 v0 范围。证据见 [静态 Done 内容](/Users/apple/Desktop/Project/building.pub/app/components/submit/SubmitDone.vue:57)、[Claim 文案](/Users/apple/Desktop/Project/building.pub/app/components/submit/SubmitDone.vue:123)、[参考编号](/Users/apple/Desktop/Project/building.pub/app/components/submit/SubmitDone.vue:166)。

## 10. 历史对照、类型与验证边界

### 10.1 历史报告重新核实

| 历史判断 | 当前重新核实结果 |
|---|---|
| 没有 Project/Builder/Submission 表 | 已变化，当前有独立表及增量 Migration |
| 没有 Project API | 已变化，公开和 Admin 读取入口均存在 |
| 首页与 Directory 分别维护 Project Mock | 已变化，当前共用 D1 Service 和 DTO |
| 目录搜索筛选分页只是静态控件 | 已变化，当前已联动 API 与 URL Query |
| 首页统计写死 | 已变化，当前 HomeStats 读取真实 catalog |
| Project 链接到不存在的详情页 | 已变化，当前真实列表链接到外部网站 |
| Submit 只有 Mock Timer | 已变化，当前直接真实写入 URL pending；三步流程仍缺失 |
| Builder 轮播和 Builders 页是两份静态名单 | 仍成立，见 P2-10 |
| 首页 Hero 搜索没有行为 | 仍成立，见 P2-07 |
| Billing 商品与目录实体应隔离 | 当前已经使用独立实体 |
| Builder 与 Clerk User 的关系未定 | 当前 Schema 明确独立 |
| 审核状态与项目阶段应分开 | 当前已经分开 |
| Migration 链只有 0000 | 已变化，当前有 0000–0002 |
| 远端 D1 为占位配置 | 当前本地配置仍为占位，远端实际状态未核实 |

历史文件保留于 [_docs/data-layer-audit.md](/Users/apple/Desktop/Project/building.pub/_docs/data-layer-audit.md:1)。

### 10.2 代码质量与契约

- Project 核心 DTO 和 Query 在 shared 层统一，没有发现仍供首页和 Directory 使用的第二套 Project DTO。Submission 列表响应类型在 Admin 页面局部声明，当前保持兼容。证据见 [共享 DTO](/Users/apple/Desktop/Project/building.pub/shared/projects.ts:52)、[Admin 响应类型](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:25)。
- 核心生产模块没有直接使用显式 any。测试中的 Database 双重断言用来桥接 sqlite-proxy 与 D1 类型，不能替代 D1 Runtime 验证。当前新增的 Binding 类型为手写结构，本轮只确认实际访问的方法与本机配置一致。证据见 [测试适配器](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:102)、[Metadata Binding](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:6)。
- Project/Directory 返回 `{ success, data, code }`，Metadata 错误返回 `{ success: false, error: { code, message } }`，auth/access 返回布尔对象，redirect-target 返回 `{ to }`。现有模块各自可用，三步流程接入时需要准确适配不同错误结构。证据见 [Directory 错误](/Users/apple/Desktop/Project/building.pub/server/utils/directory-error.ts:55)、[Metadata 错误](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/errors.ts:43)、[Auth access](/Users/apple/Desktop/Project/building.pub/server/api/auth/access.get.ts:5)。
- Metadata 和 Directory 日志主要输出固定错误信息，Clerk Backend 错误没有附带原始 cause。公共 Project/Me 错误处理会记录经过 params 遮蔽的 message/stack。本轮没有在实际日志中发现 Secret 或用户资料泄露，未知异常路径的全面脱敏仍需结合故障日志验证。证据见 [Users 错误](/Users/apple/Desktop/Project/building.pub/server/services/users.ts:90)、[日志处理](/Users/apple/Desktop/Project/building.pub/server/utils/errors.ts:58)。
- GET `/api/me`、部分 Billing 读取会执行用户 upsert。它们在本轮全部现有测试之外的真实会话调用中没有执行。Admin 已有本地用户时直接查询 D1 role，能够避免每次都请求 Clerk Backend。证据见 [Users upsert](/Users/apple/Desktop/Project/building.pub/server/services/users.ts:100)、[Admin 查询](/Users/apple/Desktop/Project/building.pub/server/utils/require-admin.ts:12)。

### 10.3 官方运行时依据

以下资料在 2026-11-07 通过网页读取获取，用于核对运行时语义。

| 官方资料 | 本报告使用范围 |
|---|---|
| `https://developers.cloudflare.com/d1/worker-api/d1-database/` | batch 顺序执行，语句失败导致整组事务回滚 |
| `https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/` | 文本回调可能分块，需要拼接；实际实体行为另用本地 Workerd 验证 |
| `https://developers.cloudflare.com/workers/runtime-apis/fetch/` | Fetch 选项、缓存和响应读取语义；文档未为本项目建立连接前 IP 固定保证 |
| `https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/` | Rate Limiting Binding 的配置与按位置近似计数 |
| `https://developers.cloudflare.com/workers/best-practices/workers-best-practices/` | Binding、受限读取、Secret 与运行时审查原则 |

### 10.4 本轮验证限制

1. 生产 `.env.production` 未启用 Clerk。本次 Build 不能作为真实 Clerk Worker 打包或登录验收。
2. Admin GET 检查 Mock 了会话和本地用户行，真实令牌认证、角色撤销与 Cookie 流程待验证。
3. 没有运行真实审批、数据库故障注入或新的数据库写入用例。并发写入判断主要依据 SQL 条件、D1 官方语义和现有内存测试。
4. 没有浏览器检查 SSR 输出、Hydration、前进后退、图像失败或完整 Submit 交互。
5. Metadata 检查使用合成 HTML 和 Mock 上游，没有进行真实公网网站样本抓取，也没有验证生产私网访问能力。
6. 本地 SQLite 读取验证了当前开发结构，无法证明远端 D1 的版本、资源隔离或数据状态。
7. 仓库没有 commit，无法确认历史 Migration 文件的修改轨迹。

## 11. 后续手动复测步骤

以下为审查后的复测清单，当前没有执行其中的数据库写入和真实审批步骤。涉及写入的步骤应由操作者在明确隔离的测试库及测试 Clerk 应用中完成。

### 11.1 基础检查

1. 执行 `pnpm test:unit`、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`pnpm db:check`。
2. 记录当前已知的 5 个 Lint 错误。后续修复后以退出码和具体输出确认。
3. 在启用测试 Clerk 构建条件的环境再执行一次 Build，验证实际生产目标的认证路径。

### 11.2 Project 读取与浏览器

1. 使用已有本地数据启动 `pnpm dev`，分别打开 `/` 和 `/directory`。
2. 核对同一 Project 的名称、URL、分类、阶段、Builder 和图片一致。
3. 测试 Category、Stage、名称排序、关键字、字面 `%`/`_`/反斜线、第二页、无结果及无效 Query。
4. 直接刷新带筛选 Query 的 Directory，检查服务端 HTML、浏览器 Console、Network 和前进后退。
5. 粘贴 81 字符 q，验证当前会丢弃搜索条件，后续修复后应展示明确的限制或错误。
6. 在 DevTools 中阻断图片请求，检查回退。比较首页 Stats 与 Grid 请求及重复 catalog 查询。

### 11.3 Clerk 与授权

1. 匿名直达 Admin 页面及 API，分别确认登录跳转和 401。
2. 用测试普通用户登录，确认 D1 首次生成 user，重复登录仍是一条 Clerk ID 记录。
3. 使用预先配置的测试管理员登录，确认服务器从 D1 role 判定权限。
4. 由测试操作者改变该账号的 Clerk 资料，重新同步，核对 id、role、Billing 外键保持正确。
5. 测试退出、过期会话、普通用户直接调用 approve/reject，以及 body 中添加 `role=admin` 或 `status=approved`。
6. 用外部 URL、`//host`、反斜线、编码路径和 login 自循环值测试 returnTo。
7. 检查 Admin 导航分组、默认 Layout 和已登录访问 `/login` 的行为。

### 11.4 Metadata

1. 在受控测试站点提供第 4 节的实体、base、非 UTF-8、空白首标签及未闭合 Script 样本。
2. 调用 `POST /api/metadata/extract`，检查返回原始字段、归一字段和实际资源 URL。
3. 提供普通 Meta、OG、Twitter、相对地址、跨主机重定向、三次以上跳转、慢响应、非 HTML、空 body 和超过 512 KiB 的样本。
4. 确认 timeout/error 分支取消上游 stream，错误 JSON 结构稳定。
5. 在隔离 Mock 中移除 limiter，发送无 Content-Length 的超大 JSON，复现当前的放行和请求体上限缺口。
6. 在获准的目标 Workers 环境，用自有域名、自有目标和明确网络策略验证 DNS/IPv6 边界，记录实际出口行为及被拒绝原因。

### 11.5 Submit 与审核写入

1. 当前版本匿名提交一个测试 URL，确认 POST 201、返回真实 Submission ID、数据库 pending、公开列表没有该 URL。
2. 双击、并发提交同一 normalized URL，核对只有一条 pending，其他请求返回 ALREADY_PENDING。
3. 在隔离库预置最近一小时 59 条记录，从不同测试 bucket 并发提交不同 URL，检查全局限额竞争。
4. 通过 Mock 暂停新投稿的 Project 查重查询，批准该 URL 的已有 pending 后恢复投稿，检查跨表查重窗口。
5. 在后台用网络延迟制造 A/B 详情乱序，只捕获审批目标与 body，即可验证 P1-02。
6. 在测试数据库批准一条 pending，核对一条 published Project、Submission 关联、审核人及时间，两处公开页面同步可见。
7. 测试重复批准、批准/拒绝竞争、slug/URL 冲突和 batch 第二条语句故障，核对没有半完成关联。
8. 三步流程实现后，再测试 Metadata 失败手工填表、重试、返回保留数据、URL 变更作废旧结果，以及只在最终数据成功保存后进入带真实 ID 的 Done。

