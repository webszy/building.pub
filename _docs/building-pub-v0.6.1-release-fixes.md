# building.pub V0.6.1 首发阻塞缺陷修复与回归

2026-12-30 · 本地工作树 · **本地回归通过，生产不放行**

## 1. 范围与结论

复核基线为 `main` 的 `16e149a529f663c7da94d8a35d9461413a06c2d2`，与 [V0.6 独立审查](building-pub-v0.6-review.md) 一致。开始时另有未跟踪的 `.codex/`、`.openidea/` 和独立报告，均保留。独立报告 SHA-256 为 `9ccd19c8203f078bbcee8f1c856b3312a809f4844278024142a20fcfa07f8a3b`。对照了 V0.3.2 至 V0.6 的实施记录和当前实现。以下行号指本轮工作树，原问题依据独立报告第 3 节同号条目。标为“基线”的观察来自原审查，下文区分本轮专项反例和真实服务验收。

| 范围 | 当前裁定 |
|---|---|
| 审核写入、身份失效、私人申请、Queue 交接、网址归属 | FIXED，本地 D1、SQL、控制器和 Worker 有对应回归 |
| 收件人确认与撤销、审核结果、定期清理 | FIXED，本地仅捕获邮件。真实发信和线上维护为 UNVERIFIED |
| 认领、自主管理、账号注销、紧急撤回 | 隔离路径 FIXED。真实 Clerk 两账号、Admin、签名投递、用户注销入口及旧会话为 UNVERIFIED |
| 发布前置条件 | 预检与本地外围路由 FIXED。真实资源、生产 Queue、发信身份与实际投递为 UNVERIFIED。当前生产预检明确失败 |
| 政策及运营信息 | 站长独立任务，DEFERRED 至放行前核对。未改相关页面。P3 两项不在本轮 |

FIXED 仅覆盖注明的代码与验证层。**首发必须正式开启邮件、Project/Builder 认领及自主管理**。没有用 DISABLED 结案。未部署、推送或操作远端资源，未改日常持久库、AI 爬虫规则、隐私与条款页面、支付与广告业务逻辑。没有真实登录、投稿、发信、付费、转化、GSC 或 IndexNow 请求。

## 2. P0 与 P1 逐项证据

本节的服务文件用相对 `server/services/` 的路径，测试脚本用相对 `scripts/` 的路径。D1 并发测试使用原处理器和数据库，`authority-races.test.mjs:45–116` 在原批次提交前或单条语句的 `raw()` 之前完成第二次操作。合成登录态与上游快照用于控制时序，签名事件走原验证器。

### P0-01 · 失效审核人仍可批准 · FIXED

- 基线为入口鉴权后先注销审核人，原请求仍返回 200 并改写公开版，下次请求才 403。本轮在提交前分别插入删除或降级，反向顺序也执行。
- `account-lifecycle.ts:6–9` 提供当前账号条件。`publication.ts:60–94` 在创建操作、拒绝、批准的写入边界核验有效本地 Admin 或有效申请人，保留作者授权和单次 decisionId。只有该次决定命中才能改公开版。
- 同样保护项目首次发布、挂到已有项目和拒绝（`submissions.ts:324–333,362–399,429–457`），Builder 审核（`builder-submissions.ts:82–148`），档案新增、编辑、发布、署名核实与解除（`builder-admin.ts:13–113`），认领决定和撤权（`claims.ts:48–59,100–118`），纠错处理与补件要求（`web-progress.ts:125–141`）。未引入权限框架。
- `authority-races.test.mjs:119–175,235–266`、`claims.test.mjs:217–257,353–392` 通过。失效先提交时决定失败，旧公开内容、待审状态及空 reviewer/decisionId 保持，未建立额外项目、作者或署名，未进入成功后排队路径。原管理员重试 403。合法批准先提交则保留结果。另测拒绝、竞争批准、撤权与解除署名。

### P1-01 · 首次登录与删除或封禁竞争 · FIXED，真实 Clerk UNVERIFIED

- 基线为删除事件找不到用户行，迟到的首次同步重新建成活跃账号。专项在取得上游快照后暂停同步，先提交已签名的删除或封禁，再放行旧快照并重复投递。
- `server/api/webhooks/clerk.post.ts:7–36`、`account-lifecycle.ts:13–53` 按唯一上游主体写入最小禁用记录，与撤权、驳回待审管理修改同批。无旧行时不保存邮箱、头像或姓名。既有 `users.ts:109–145` 冲突更新仅对未禁用行生效，无返回行即拒绝同步。
- `authority-races.test.mjs:133–151,177–199`、`claims-webhook.test.mjs:75–122` 通过。先同步后删、先删后同步、重复与乱序、旧会话、错误签名均覆盖。注入清理失败时整批回滚，重新投递后撤权与清理成功。误封流程见 P2-02。

### P1-02 · 清理后迟到的账号申请 · FIXED

- 基线为注销已结束，旧请求仍以 201 写入关联联系方式。本轮对联合投稿、纠错及移除控制删除先后顺序，另在补充提交前封禁，并用另一账号尝试访问同一回执。
- `submissions.ts:210–238` 将 owner 有效性放进回执 INSERT，失效时触发现有 `web_authority` 约束，原申请、两份回执和批内计数一同回滚。`web-submissions.ts:119–165`、`web-progress.ts:59–110`、`claims.ts:62–96` 保护回放、补件、撤回、认领申请和资料变更，管理员单独录入也检查当前权限。
- `authority-races.test.mjs:201–233` 通过。迟到批次 403，联合申请两张表均无残留。跨账号补充 404，封禁先于补充时写入 409、旧会话再读 403。先成功再删除时清除所属私人回执、关联资料和申请证据，保留独立匿名记录和公开实体。没有按邮箱相似性清理。

### P1-03 · 发送租约被误当成受理 · FIXED，线上 Queue 与 Cron UNVERIFIED

- 本轮先跑并发反例，第二请求在首次发送未返回时错误取得 accepted。`agent/intake.ts:92–146` 现在仅在 Queue 已确认或消费已完成时承诺受理。未确认或失败返回 `SEND_PENDING_REPLAY_KEY` 或 `SEND_FAILED_REPLAY_KEY`，重试提示 30 秒，按原幂等键与原内容重试，发送租约 60 秒。REST 返回 503，MCP 返回工具错误，`agent/catalog.ts:21` 明示同键重试。
- `agent/intake.ts:191–254` 的消费提交标记防止重复入审。瞬时消费错误最多处理 5 次，永久错误或用尽尝试后清空负载、联系资料和占位。`server/plugins/agent-queue.ts:7–19` 共用一个维护入口，配置每 10 分钟一次。每轮最多关闭 32 个已满 24 小时且没有有效发送租约的匿名 unsent/queued 任务。`submission-result.ts:58–63` 与 `app/pages/submission-result/[...id].vue:17–21` 显示不可用。任务多时需多轮，不能据此承诺云端准时执行。
- `agent-intake.test.mjs:100–153,182–234,253–309`、`agent-worker.test.mjs:219–222` 通过。覆盖并发失败、丢确认、租约超时、同键恢复、重复消费、终态失败、容量释放和无访客时触发 scheduled。成功路径最多一份实际待审记录。历史带账号任务需单独核销。

### P1-04 · 主站与批准别名跨表冲突 · FIXED，远端历史 UNVERIFIED

- 基线为同一键获批为两个项目各自的主站和别名。改动前只复制日常本地 D1 的数据库与 WAL 字节到临时位置，仅在副本上只读查询。源文件前后摘要一致。副本 quick_check 为 ok，迁移记录 7 条、项目 1 条。主站对别名及别名之间跨项目冲突均 0，无冲突 ID 可列。没有打开原库执行 SQL 或做升级。
- `submissions.ts:292–296,324–333,360–419` 在写入本身检查原网址和批准主站的归属，已有项目分支只容许同一实体。新项目使用受条件限制的 INSERT SELECT 和批内对应审批。`agent/catalog.ts:67–73` 在公开精确匹配存在歧义时拒绝选取任一项目。
- `web-submissions.test.mjs:212–266` 用反向批准、同实体别名、不同入口、精确查询和人为冲突验证。另在新项目预检后、批次前先提交另一条别名，后写失败，未产生半份批准。迁移前须在获授权环境单独运行 `database/check-project-url-conflicts.sql:1–12`。出现结果时按列出的项目和申请 ID 暂停审批，人工核对官方来源、归属及审计记录。未自动合并、删项目或改历史 slug。

### P1-05 · 未验证收件人可能收到通知 · 本地 FIXED，真实发信 UNVERIFIED

基线为陌生人先填任意地址即可占位，跨项目可向该地址投递最终通知。保留结果页主动填写和官网公开候选，复用原通知表、队列和 Cloudflare 邮件绑定。

| 环节 | 当前行为及代码 |
|---|---|
| 发起 | `submission-email.ts:16–101`、`app/pages/submission-result/[...id].vue:41–65,118–124`。仅仍待审的有效匿名申请可提出请求，Web 私密联系资料不构成订阅。主动请求只发中性确认信。每结果允许两份活跃主动申请，另有一份独立官方候选。相同地址去重，先确认者胜出。对外返回统一接收文案，不返回已有邮箱、其他申请或凭据 |
| 官网候选 | `app/pages/admin/projects.vue:882–886`、`publication-email.ts:38–88`。审核人核对公开来源并明确勾选，服务端复核其批准记录，才可邀约。未勾选不发。已确认者优先，审核员无权代收件人同意。`app/pages/mcp.vue:90–92` 和 Copy Prompt 保留原入口 |
| 确认与撤销 | `publication-email.ts:114–195`、`server/api/submission-result/consent.get.ts:3–60`、`server/api/submission-result/consent.post.ts:7–24`。确认和撤销使用独立随机凭据，各由两个随机 UUID 组成。数据库仅保存绑定结果、请求、地址摘要、动作的摘要。确认有效 24 小时，确认后仅保留本次通知剩余期内的撤销摘要。凭据放在 HTTPS 片段，页面加载后清除。独立文档无第三方资源，CSP 限制来源，no-store、noindex、no-referrer。GET 不变更权限，按钮同源 POST 才生效。凭据不用于身份或认领 |
| 防滥用 | `submission-email.ts:53–98`、`publication-email.ts:151–195,239–252`。申请按来源 5 次/分钟、全站 120 次/小时。确认信按地址摘要及结果各 3 封/24 小时，全站 60 封/小时。发布通知另按地址 3 封/24 小时、全站 60 封/小时。拒收后以地址摘要抑制未来 30 天的重复邀请。已确认的独立通知须用其自己的撤销凭据 |
| 发送 | `publication-email.ts:26–112,197–261`、`drizzle/0015_notice_confirmation.sql:25–101`。批准在先和确认在先共用同一目标预留。消费时再核公开资格、目标与撤销状态，条件更新抢占交接权，清除地址和可用凭据。最终邮件仅指向公开地址。未交接前可撤销，供应商已经接收的邮件无法追回。失败不撤回批准，交接不确定不盲目重发 |
| 配置 | `submission-email.ts:32–48`、`wrangler.jsonc:29–30`、`scripts/staging/deploy.mjs:34–87`。使用已有 `PUBLICATION_EMAIL.send`，要求返回 messageId。已核对本机 Worker 类型，未作供应商在线验证。必须有受信 HTTPS APP_URL、有效发件地址、启用值、发送绑定及队列。缺少能力时拒绝受理联系申请，结果页不提供无法工作的表单。生产无捕获替身 |

`publication-email.test.mjs:98–522` 与 `submission-result.test.mjs:43–181` 共 26 项通过。覆盖官方来源复核、主动填写、抢占与竞争、批准前后确认、扫描、过期与错凭据、撤销、跨项目限流、缺绑定、失败、丢确认、重复消费、下架恢复。标准产物每轮捕获 4 封邀请、3 封最终通知，覆盖两个竞争地址、独立作者及官网候选。没有实际邮件出站。**真实 sender、DNS、供应商权限、真实收件确认和去重均待独立联调**。

### P1-06 · 作者关系失配及长期等待 · FIXED，线上清扫 UNVERIFIED

- 基线为新作者仅获批档案，指定作品已核实给另一人，原结果和地址仍一直等待。`submission-result.ts:12–79` 将结果页与通知统一到同一资格判断。指定作品必须核实到该作者，其他作品不替代。待审、持有有效占位或一般档案等待首作可继续等待。指定作品已释放且不匹配、拒绝、撤回、下架或任务失败时关闭。公开作者仍有其他作品时仅保留合法的通用公开资格。
- `builder-admin.ts:70–99`、`publication-email.ts:90–112,265–284`、`drizzle/0015_notice_confirmation.sql:56–101` 处理错配、解除、撤回及过期。维护每条清扫语句每轮最多 64 行。未确认邀请 24 小时过期，普通等待或排队按通知更新时间满 30 天关闭，已批准的指定作品占位按审核时间满 30 天释放，尚在待审的申请不按这一规则强制拒绝。发送中超 24 小时标记 `DELIVERY_UNCERTAIN`。一般首作可继续等待审核，即使通知已到期也不保留其收件地址。上述时限为本轮技术取值，需站长核定。
- `submission-result.test.mjs:43–181` 和邮件专项通过。核实给他人、核实成功、多作品、最后署名解除、恢复和老化均有覆盖。公开页面可以恢复，终态通知不能被旧消息复活。

### P1-07 · 预检与外围路由 · 本地 FIXED，实际配置 UNVERIFIED

- 基线为只提供模拟 Clerk 参数也能通过缺 Queue 的预检，staging 的服务密钥不能访问 MCP，签名回调进不了验证器。
- `scripts/check-deployment.mjs:6–74`、`scripts/check-deployment.test.mjs:33–77` 检查环境、D1、可信 origin、Clerk 环境和签名配置、Queue 双端及重试、维护触发器、邮件与元数据限流，交叉核对 Worker、D1、Queue 和限流命名空间。测试环境必须隔离，限制批准收件人。
- `scripts/staging/worker.mjs:18–53` 仅为精确无查询的 POST `/api/mcp` 接受专用外围服务密钥，保留既有 v1，精确无查询的 POST `/api/webhooks/clerk` 放行至原始字节签名校验。其余页面继续受外围保护，后台还检查应用权限。`scripts/staging/worker.test.mjs:65–142` 覆盖错误方法、带查询或尾斜线、Admin、私人结果、确认页、篡改签名及合法投递。
- 无真实参数执行 `node scripts/check-deployment.mjs` 退出 **1**，明确列出 Clerk 环境密钥、签名密钥、匹配的 Queue 及邮件配置四类问题。生产文件未声明实际生产 Queue，本轮没有虚构资源名或 ID。`wrangler.staging.jsonc:31–35` 有隔离 Queue 与维护声明，实际部署脚本才向临时配置写入指定测试收件人。没有探测远端。

### P1-08 · 账号注销与紧急撤回 · 本地技术路径 FIXED，真实闭环 UNVERIFIED

- 基线复核显示已有 `app/components/auth/ClerkActions.client.vue:7` 的 Clerk UserButton 和 `app/pages/admin/projects.vue:614–658` 的 Publication 操作。是否允许本人从实际租户发起注销尚无证据。未另造注销系统，也未用本地删行模拟上游注销。
- 本地签名删除通过 `account-lifecycle.ts:13–54` 清除账号联系资料、角色、认领证据、私密回执等并撤权，保留必要失效事实、独立公共实体和审计关系。封禁保留账号资料但拒绝后续操作。对公开作品、作者资料或独立匿名记录的纠正及删除要分别核实范围。
- 紧急处置由有效 Admin 核实纠错或移除申请和实体 ID。若有冲突的待审编辑，先审查并 Reject，已有待撤回请求则直接复核。Publication 选择目标 → Request unpublish → Approve withdraw，核对详情、署名、目录、API、MCP、Sitemap 与通知已关闭，记录决定 ID、审核者和时间。必要时解除错误署名、撤销管理权，按账号清理或已核实的资料范围处理私密数据。恢复前复核理由与公开资格，再 Request republication → Approve restore。作者需有真实公开作品。移除诉求的受理或结案本身不改变公开状态，撤回也不等同于物理删除所有记录。
- `claims.test.mjs:333–475`、`publication.ts:18–94` 以及九阶段实测通过，审核记录保留拒绝、下架、恢复三个决定。没有增加无审计的强制删除入口。政策与运营文案另行处理。

## 3. P2 与保留边界

| 条目及裁定 | 基线现象 | 本地修复和复测 |
|---|---|---|
| P2-01 FIXED | 已打开首页与 Discover 站内返回仍显示已撤回卡片 | `app/composables/useDiscoverFeed.ts:40–106,152–186` 按原种子与深度重取，丢弃旧响应及失效卡片，同步首页侧栏，保留隐藏与滚动。`scripts/discover.test.mjs:326`、桌面和移动浏览器返回、恢复前台、503 重试通过 |
| P2-02 FIXED，人工解封待真实核验 | 签名有效的迟到封禁可能误停，活跃事件不代表重新授权 | `server/api/webhooks/clerk.post.ts:30–36`、`server/services/account-lifecycle.ts:13–54`、`scripts/claims-webhook.test.mjs:93–113` 采用保守失效。收到误封反馈先核实上游主体、事件时间、当前状态与是否曾删除，复核旧会话和现有授权，双人或站长留痕确认后只可单独恢复已核实的普通账号资格。已删除或无法判明的一律不恢复。历史 Admin、认领和待审修改不得复活，须重新授权。没有自动解封器 |
| P2-03 FIXED | MCP 占位仍在时 Web 可再次接受同作品的新作者 | `server/services/web-submissions.ts:60–91` 与 `server/services/agent/intake.ts:61–80` 共用判断，检查已核实关系、两类待审项、work 与 request 占位。有效占位时两入口均拒绝第二份，拒绝、释放或合规到期后可另提建议。人工可核实不同作者，建议不授予署名，单一已核实关系仍由库约束。`scripts/agent-intake.test.mjs:235–251`、`scripts/web-submissions.test.mjs:267`、结果页错配测试通过 |
| P2-04 FIXED | Web 嵌套权限字段曾被静默忽略 | `server/services/web-submissions.ts:17–32`、`server/services/submissions.ts:144–151,184–201`、`server/api/submissions/index.post.ts:16–25` 检查可编辑字段和作者资料。Web/Agent 拒绝 owner、approved、published、Admin 等。旧 URL 单字段入口仍兼容无权限含义的标量元数据。`scripts/web-submissions.test.mjs:267`、`server/api/submissions/integration.test.ts:109,416` 验证拒绝、零写入及合法表单回执 |
| P2-05 FIXED，URL 语义边界 DEFERRED | 同 slug 不同公开身份被直接返回为已有作者 | `server/services/agent/intake.ts:43–59` 要求公开身份链接相交，否则 409 并提示人工核对。`scripts/agent-intake.test.mjs:310` 通过。`shared/projects.ts:129–155` 沿用旧键，`https://example.org/#/a` 与 `#/b` 的片段会被去掉，`?x=2&x=1` 与 `?x=1&x=2` 会排序到同一键。需人工核对这两类站点，未批量重算历史键 |
| P2-06 FIXED | 恢复时间覆盖首次收录，重新获得新鲜度 | `drizzle/0014_first_publication.sql:1–56`、`server/services/projects.ts:84,143,172`、`builders.ts:30,43,60`、`discover.ts:62–77`、`directory-products.ts:9–20` 使用首次日期。当前公开时间决定可见性，updatedAt 反映实际变动。`shared/geo.ts:41–49`、`app/pages/product/[slug].vue:361–363` 对未知日期省略 datePublished 和 Added，不进入最近收录。`scripts/discover.test.mjs:252,289` 与九阶段测试通过 |
| P2-07 FIXED | stdio 的 429 缺等待时间 | `scripts/mcp/server.mjs:63–74` 从响应头补齐有效的正整数秒数。`scripts/agent-worker.test.mjs:213–218`、`scripts/remote-mcp.test.mjs:257–281` 覆盖真实 429、正常 17 秒、缺失、负数、小数、非数字和指数写法。补测先发现 `1e2` 被误读为 100，收紧后通过 |
| P2-08 FIXED | 无署名卡片与未认领混淆，首页 MCP 操作不可用 | `app/components/discover/ProjectCard.vue:21,58–60,79–93` 分开显示 No verified builder、真实 Builder 和项目认领。`app/components/home/SubmissionCard.vue:11–13,78–88`、`app/composables/useAgentPrompt.ts:3–27` 复用 /mcp 与复制操作。键盘复制、已认领无署名、未认领有署名及已有目录组合测试通过。CLI 未开放 |
| P2-09 FIXED | Miniflare 宿主可在 Worker 外获取公共元数据 | 先禁用默认获取。`scripts/` 下 `agent-worker.test.mjs:73`、`authority-races.test.mjs:47`、`ads-capi.test.mjs:216`、`discover-worker.test.mjs:17`、`login-flow.workers.test.mjs:71`、`submit-flow.workers.test.mjs:66`、`staging/worker.test.mjs:37` 及 `server/api/write-body-limit.workers.test.ts:98`、`server/utils/metadata/parser.workers.test.ts:83` 均设置 cf 为 false。移开临时依赖副本自带的旧缓存后复跑，未生成新 cf.json。外联边界见第 5 节 |
| P2-10 FIXED | Codex 客户端退出后偶发 ENOTEMPTY | `scripts/codex-mcp-check.mjs:30–41` 等待子进程关闭后仅对专用目录有限重试 4 次，最终失败仍向上抛出。两轮独立 Codex stdio、HTTP 均成功，退出后无对应目录残留 |
| P2-11 FIXED | 注销仍保留含用户 ID 的 claim 窗口 | `server/services/claims.ts:87`、`submissions.ts:67–89,109–114`、`account-lifecycle.ts:49–53` 将限流写入绑定有效账号。注销时同批删除该主体的键。普通逾期键随下一次投稿按一小时阈值分批清理，非定时物理删除。`scripts/claims.test.mjs:477` 测得其他用户的有效计数未变 |

P3-01 全集扫描与分页成本、P3-02 历史样例清理均为 DEFERRED。未调整 GPTBot、ClaudeBot、Google-Extended 等既有爬虫策略。

## 4. 迁移和数据完整性

新增 `0014_first_publication.sql` 与 `0015_notice_confirmation.sql`，同步 `server/database/schema/index.ts:887,989–1015,1118`、`drizzle/meta/_journal.json` 和两份 snapshot。0014 为 Project 与 Builder 各记录首次公开日期，4 个触发器负责首次写入。历史项目优先采用可与审批时间核对的创建记录，未发现历史撤回或恢复时可用公开时间，无法确定保留 NULL。0015 新增确认表、按申请和地址去重及到期索引，增加 verified_id 和授权、终态、下架与解除署名相关触发器。

在临时 Miniflare D1 和 SQLite 各建 5 库，空库从零，另 4 库在对应历史版本注入合成样例后按顺序升级至 0015。对齐 16 份迁移、186 个按断点拆分的语句、journal 及 snapshot 前后关系。最终 30 张业务表、356 列、41 个外键列、88 个显式索引、15 个触发器。

| 起点 | 样例表数 | 原行数 | 比对旧字段值数 | 结果 |
|---|---:|---:|---:|---|
| 空库 | 0 | 0 | 0 | 两种引擎从零成功 |
| 0000 | 2 | 5 | 69 | 保留 |
| 0010 | 13 | 28 | 386 | 保留 |
| 0012 | 14 | 36 | 488 | 仅 6 个预期旧通知值变化 |
| 0013 | 15 | 43 | 597 | 仅 6 个预期旧通知值变化 |

- 按历史版本比对已有 ID、slug、作者、审批、私密回执、认领及关系。旧 queued 通知转 closed，旧 sending 转 failed 并标记交接不确定，相关地址及来源清除。旧 waiting/sent 不因迁移自动获得收件人授权。待处理旧地址须按期限清除，不得重新解释为同意。
- `foreign_key_check` 返回 0 行，`quick_check` 为 ok。17 个无效约束样例均被拒绝，日期、去重及通知触发器测试通过。各历史样例无 URL 冲突。在 0015 末尾注入失败约束，两种引擎均回滚该批 DDL 和 DML，恢复合法迁移后成功。4 份 SQLite 备份均可恢复后重新升级。
- 以上为隔离演练，未给真实库迁移，未验证远端 D1 的恢复能力。日常库只读核对结果见 P1-04。

## 5. 完整回归与证据边界

### 环境与执行结果

从 HEAD 建立临时源码副本，叠加工作树代码，使用已安装依赖副本、独立 HOME、TMPDIR、缓存、合成 Clerk 参数和临时 D1/Queue。未复制实际环境文件。Node 24.19.0，已安装的 pnpm 11.24.0。下表脚本按 `pnpm --config.verify-deps-before-run=false --config.offline=true run <名称>` 执行。Node 测试加载器为 `node --experimental-transform-types --import ./scripts/alias-register.mjs --test`。逐项核对进程退出码和断言，最终各测试的 skipped、cancelled、todo 均为 0。

| 脚本或命令 | 最终结果 |
|---|---|
| `lint`、`typecheck`、`db:check` | 分别退出 0 |
| `registry:check`、`test:design-system` | 33 个组件，18/18 |
| `build`、`design-system:check-production` | 标准 cloudflare-module 构建成功，扫描 289 个产物，无展示路由和样例标记 |
| `test:unit` | 483/483 |
| `test:web`、`test:products` | 28/28、25/25 |
| `test:claims`、`test:auth` | 26/26、24/24 |
| `test:discover`、`test:geo` | 13/13、21/21 |
| `test:remote`、`test:agent` | 7/7、49/49 |
| Node 加载器运行 `scripts/ads.test.mjs scripts/ads-capi.test.mjs scripts/login-panel.test.mjs server/api/write-body-limit.workers.test.ts` | 139/139，涵盖广告本地替身、登录面板和真实 workerd 请求体边界 |
| `node --test scripts/staging/worker.test.mjs` | 1/1，仅本地外围包装器 |
| Node 加载器运行 `scripts/agent-worker.test.mjs`，分别附加 `BUILDING_PUB_TEST_REMOTE=1`、`BUILDING_PUB_TEST_CODEX=1`、同时设置两者 | 依次为 SDK HTTP、Codex stdio、Codex HTTP，均 1/1。SDK stdio 已在 Agent 套件中 |
| `node scripts/check-deployment.mjs`，不注入任何真实参数 | 退出 1，符合缺配置时应拒绝发布的预期。生产仍不具备放行条件 |

结果不累加。Unit 已含多个专项、签名事件、SQL、H3、部分 Worker 和付费逻辑隔离测试。Agent 包含 Remote、邮件、结果页、受理及 SDK stdio。多个脚本重复运行登录面板、产品和图谱断言。浏览器和迁移演练单列，不计入套件数量。

### 同一标准 Worker、D1 和 Queue 的九个阶段

`scripts/agent-worker.test.mjs:34–123,182–223` 与 `scripts/publication-check.mjs:104–169,207–238,295–357,388–561`。每种客户端组合各建一个独立实例，在它自己的同一份数据上连续完成九步。SDK 1.32.3 和实际安装的 Codex app-server 0.179.0 均只连接本机回环，未发起模型任务。每轮同时使用另一种传输的 SDK 客户端复核公开读取，写入只执行一次。Admin 和管理者操作使用合成身份与原处理器。

每阶段都断言目录、Discover、Sitemap、项目及作者公开资格、结果页，以及详情和 API/MCP 可见性。公开详情核对 SSR 正文、H1、链接、canonical、Meta、JSON-LD、日期、API 和两种 MCP 的数据一致性。不可见时检查缺失、结果等待或终态、目录移除等相应条件。四组日志各有 9 个阶段完成标记。

| 阶段 | 实际断言结果 |
|---|---|
| 待审 | 项目、作者均不公开，结果等待，目录和图谱无草稿 |
| 批准项目 | 两个项目已公开，结果跳转公开页。未出现未核实作者，作者结果仍等待 |
| 核实署名 | 同一 Builder 关联两项，双方链接、图谱与结果同步。项目仍未认领 |
| 认领 | 项目认领状态改变，署名与首次日期不因认领重建 |
| 候选修改 | 待审文本不进入正文、DTO、图谱，Sitemap 保持 |
| 获准修改 | 标题和描述同步更新，修改时间与 lastmod 改变，输出正确转义 |
| 解除署名 | 解除第二项后作者只保留第一项，公开关系与反向图谱同步 |
| 下架 | 第一项不可见，仅剩该作品的作者也退出公开集合，两条结果均显示不可用 |
| 恢复 | 原 ID、首发时间及合法关系保留，更新与恢复时间独立，已发通知仍为 3 封 |

另查预览域、过滤页、私密页 noindex 和图谱隔离，公开 canonical 去除跟踪参数，独立无引用样例物理移除及最后外键检查。多客户端在同一来源连续读取会超过 60 次的读窗口。测试仅在阶段间把隔离库的 `v1:%` 窗口起点拨早 61 秒，未改变业务限额。真实 429、双入口共享额度和 Retry-After 另有独立断言。没有测外部收录、排名或 AI 引用。

### 已打开页面与真实浏览器

- 临时 Chromium 使用 1440×920、390×844。对已打开页面经原 Publication 控制器核准下架与恢复。站内离开和返回首页、Discover 后，旧项目、作者及最近收录均消失。隐藏项、滚动、恢复、模拟 503 后重试正常。前台恢复用 DOM visibilitychange 触发。20 次 Discover 请求，页面 JS 错误 0，外部请求拦截计数和 Worker 出站计数均 0，外键错误 0。使用合成 Clerk 访客和剪贴板替身。两种尺寸均通过键盘复制与 /mcp 文本一致性、CLI 禁用和署名独立性断言。
- 两种尺寸另从审核结果页输入合成邮箱，勾选并点击 Notify me，单次 POST，反馈正确。打开捕获信后同标签页依次确认、撤销、重放。3 次 GET 不改变授权，3 次 POST 依次 200、200、404，撤销后地址清空。另经本机 HTTPS 回环连接 staging 包装器，浏览器先收到 401 Basic challenge，再携带合成外围认证完成相同三次操作。没有观察到第三方请求、Referrer 泄漏、统计或广告请求和页面异常。浏览器脚本使用断言，失败会非零退出，脚本及数据仅存在于临时环境。
- 覆盖浏览器页面行为和真实本地客户端协议。未用真实 Clerk 账号，未使用真实邮箱，设备为 Chromium 视口模拟。

### 失败、复跑、告警与外部尝试

1. 初始全局 pnpm 12.11.2 在解析项目指定版本时尝试访问 `registry.npmjs.org/pnpm`，报 ENOTFOUND，未下载依赖。离线镜像未命中，直接调用不完整的启动文件也因缺入口失败。随后使用已安装的 11.24.0 完整可执行文件，离线并停用运行前依赖校验。回环监听初次受限，后续只为本地隔离回归使用允许监听的执行环境。
2. 全部 Miniflare 构造点关闭宿主公共元数据获取，同时设置 `CLOUDFLARE_CF_FETCH_ENABLED=false`，禁用 Nuxt、Wrangler 遥测。副本依赖带有与工作区同摘要的旧 `cf.json`，移走副本这份文件后重跑涉及 Worker 的 Unit、Ads、staging、Agent、Discover 和客户端组合，退出后无新缓存或 Codex 工作目录。浏览器拦截第三方请求，Worker 使用本地替身或受限出站。Clerk SDK 在本地测试模式打印遥测提示，未连接真实 Clerk。没有全机网络抓包，不作全程零外联声明。
3. 中间构建暴露邮件调用漏传绑定与测试 Miniflare 手写类型漏列 cf，分别为 TS2554、TS2353，补齐后重建通过。构建仍有 `server/api/billing/history.get.ts:48` 的 BigInt 与 es2019 目标兼容告警、PLUGIN_TIMINGS。Node 输出实验性 TypeScript 转换提示。缺少 .env.development 和 .env.production 为有意隔离。失败分支会输出元数据提取、限流器、目录和模拟 Clerk 获取失败日志。未改无关计费模块。
4. 初次 Unit 472/478，旧 H3 URL 请求大小边界因标量附加字段被误拒。保留合法标量兼容，权限字段和嵌套输入仍拒绝，原 HTTP 边界断言通过。旧集成测试原本混入权限字段并期待忽略，现在分别断言明确拒绝且无写入，再以合法输入跑原成功和回执断言。首次 139 项组合因未传合成 Clerk 运行参数仅通过 29 项，补齐与构建配套的占位参数后 139/139，未跳过用例。
5. 两种 MCP 对照首轮出现连接关闭，纠正按 URL 选择 peer 传输。另一次连续读取触发 429，按上述办法分隔模拟时间窗口。中间版本一次仅捕获到预期两封中的一封，统一构建和测试源码后未再出现，保留原交付数量断言。首次浏览器检测发现同标签页重复打开同类链接不会重新加载，清理地址时改为 `?read`。另修正同源 POST 对外围认证的支持。HTTPS 桥接首轮误拦本机回环，放行本机 127.0.0.1 后通过。其他外部访问仍拦截。

## 6. 进入受保护 staging 的条件与生产阻塞

下一步仅限站长审阅后**另行授权**的 staging 联调。以下操作本轮均未执行。

### 配置和人工验收最小清单

- [ ] 确认测试 Worker、可信 HTTPS origin、D1、Queue 生产者和消费者、限流命名空间、Cron 及测试凭据均与生产隔离。保护静态资源、Admin、结果和确认页面，保留 noindex，保持支付和广告关闭。先走隔离构建和预检，确认实际资源与绑定，不把静态检查当成远端存在证明。
- [ ] 站长指定测试租户的两名普通用户和独立 Admin，确认用户删除入口可用。提供独立浏览器外围凭据、MCP 服务密钥与 `CLERK_WEBHOOK_SIGNING_SECRET` 的安全配置，确认准确的签名 POST 回调。不得把密钥、会话、邮箱或一次性链接写进报告。
- [ ] 两账号分别申请 Project 和 Builder、竞争同一目标、补充、拒绝、通过、编辑、撤权。确认跨账号不可管理，撤权及审核人降级后旧会话不能提交。真实用户从 Clerk 发起注销，核对回调重试、资料清理、旧会话失效、重新访问和重复事件。实际演练一次受理纠错、审批撤回及复核恢复。
- [ ] 确认 Cloudflare 邮件发送能力、域名和 DNS、发件身份、`PUBLICATION_EMAIL_FROM`、`PUBLICATION_EMAIL_ENABLED=true`、`PUBLICATION_EMAIL` 绑定及唯一批准的 `STAGING_EMAIL_RECIPIENT`。staging 仅投递到获准测试收件人。分别完成主动和官网候选流程，核实真实收件、扫描不授权、先确认后批准及反序、拒收或撤销、重复消息与下架恢复不重发。核对供应商交接记录与实际收件，清理合成样例及测试授权。
- [ ] 以受保护 MCP 发一份经批准的测试申请，对照真实 Queue 消费、真实维护触发和过期清理。复查 SSR、目录、API、两种 MCP、Sitemap 与非生产页面隔离。生产必须另配独立 Queue 双端、生产凭据、生产发信绑定并通过预检。
- [ ] 站长独立核实隐私政策、使用条款、运营主体、有效联系方式、处理范围、第三方服务、各类数据留存期限、申诉与注销流程、紧急撤回负责人。确认 24 小时邀请及任务时限、30 天等待和拒收摘要期限符合正式规则。政策未完成前不放行生产。

### 升级与回退顺序

1. 确认目标环境、当前版本、绑定、运行中 Worker 与消费者版本。停止投稿、审核及其他写入，先盘点队列和处理中任务。保留签名事件的可重试投递安排，协调暂停消费者与定时维护，确保升级中没有并行写入。
2. 对旧 v1 带账号或 token 的任务逐一核销。当前入口仅消费 v2 匿名任务和 v3 邮件，v1 不会转成匿名任务，历史未决项还可能占容量。区分已受理、未确认、已写入、失败及发送不确定，按 ID 对照库、队列、回执与交接记录，禁止盲重放或批量删除。先排清旧消费者再切换，未知投递由人工核销。
3. 制作受控备份、记录恢复点和完整迁移账本，另存 Worker 配置版本与必要计数。在隔离库演练恢复并核对历史样例、外键和完整性。运行只读 URL 冲突脚本，存在冲突则先人工处置。不得导出私密内容到公开日志。
4. 按目标真实账本依次补齐未执行迁移，最后到 0014、0015。检查表、索引、触发器、首次日期空值、历史通知终态、ID 与引用、quick_check、外键及 URL 冲突。先在保护状态验证匹配版本的 Worker，再恢复对应消费者和维护，观察重试、积压、失效与去重后逐步恢复写入。
5. 发现异常即停写并暂停消费者和维护，隔离新消息。确认旧版兼容性，涉及不可逆清理时使用迁移前恢复点在隔离目标验证后再切换到匹配的 Worker、数据库与队列版本。逐项对账备份后的事件，保留删除、撤权、拒收和已交接邮件事实，避免恢复旧权限或重复发信。不得让旧消费者直接重放新版消息。核验通过后再开放。

**放行结论**　当前可供站长审核本地修复。受保护 staging 需先满足隔离、授权、配置与备份条件。真实邮件投递、真实账号生命周期与认领、远端资源和迁移、政策及运营信息均为生产放行前待确认事项。
