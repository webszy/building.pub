# building.pub 账号注销逻辑专项审计

2026-12-30 UTC · main · `bc025f0d4fb73e18dd4b34813f4887f159e90246` · V0.6.2 候选源码

## 1. 结论与放行建议

**总体 PARTIAL。公开目录连续性 PASS，移除申请独立性 FAIL，历史 Token 显式撤销 FAIL，真实 Clerk 端到端 UNVERIFIED。建议暂缓正式发布。**

在独立 D1 中，A 投稿、获批并认领 Project 和 Person Builder。签名注销回调生效后，两项资料仍然公开，双方署名、原 slug、发布时间、canonical、JSON-LD 和 Sitemap 均未变。A 的管理权归零。B 分别申请并由管理员批准后获得两项管理权。再次收到 A 的删除事件也不影响 B。

最需要站长先处理的是**独立移除申请会丢失**。A 已提出但未处理的 Builder 移除申请和已处理的 Project 移除决定，都会随 A 的回执被删除。公开资料仍在，审核员却看不到待处理事项。另有私密字段残留、历史令牌未记撤销、支付开启时在途请求可继续写入等问题，见第 6 节。

判定按单项约束划分。PASS 表示在标明的边界内得到满足，FAIL 表示可复现反例，PARTIAL 表示部分场景满足或规则尚未确定，UNVERIFIED 表示没有相应运行证据。测试通过数包括用断言确认问题存在的场景。

## 2. 注销调用链与三类操作

### 2.1 Delete Account

1. **用户侧入口**。`app/components/site/Header.vue:58` → `app/components/auth/Actions.vue:5` → `app/components/auth/ClerkActions.client.vue:3–7`。登录后渲染 Clerk `UserButton`。未找到本站独立注销按钮、本地删除 API 或主动调用 Clerk 删除用户的实现。租户是否允许自助注销、用户确认界面与上游会话失效时间均未验证。`app/pages/privacy.vue:10–16` 明示注销和保留条款待确定。
2. **回调进入**。候选 `scripts/staging/worker.mjs:21–45` 对精确的无查询串 `POST /api/webhooks/clerk` 单独放行，转发前移除外围认证与 Cookie。`server/middleware/clerk.ts:4–11` 不要求该路由有登录会话。此处仅核对候选源码，未访问线上入口。
3. **签名与事件**。`server/api/webhooks/clerk.post.ts:7–36` 读取服务端签名配置，缺配置返回 503，缺签名、验签失败或目标事件无合法 ID 返回 400，长度声明非法或声明及实际大小任一超过 65,536 字节返回 413。保留原始字节交给 `@clerk/nuxt/webhooks` 的 `verifyWebhook`。仅 `user.deleted` 触发删除清理，`user.updated` 且 `banned === true` 触发禁用。普通更新、解禁等事件不恢复权限。锁定另由用户同步检查。
4. **身份与事务**。`server/database/client.ts:14–19` → `server/services/account-lifecycle.ts:13–54`。以唯一 `clerk_user_id` 插入或更新禁用记录，同批 SQL 解析本地 ID。回调先于第一次登录也建立禁用记录。`coalesce` 保留首次禁用时间。删除时清空主邮箱、姓名、用户名、头像、Clerk 创建及更新时间、最后登录时间，验证标志置假，角色降为 user。保留本地 ID、Clerk ID、本地创建、更新和最近活动时间。禁用分支仅执行账号禁用、取消在审认领变更、撤销认领。
5. **关联清理**。同一 D1 batch 拒绝本人有 `claim_id` 的待审编辑或下架申请并清空 patch，将其 pending、needs_info、approved 认领改为 revoked 并递增版本。删除事件另清本人作为申请人的全部认领证据、来源、反馈和备注。按 `web_receipts.owner` 找投稿 ID，清空两类投稿的提交者、证据和补件，pending 转 rejected，删除本人认领限流桶和全部本人 Web 回执。没有对公开主表或署名表执行删除。
6. **响应与重试**。处理成功才返回 `received: true`。非预期数据库错误包装为 INTERNAL_ERROR 并抛出。无独立事件 ID 收件表，靠唯一主体、状态条件、原子批次和重复清理实现结果幂等。相同签名事件重放、不同事件 ID 重复删除、禁用后删除、批次失败回滚再投均有本地证据。未见该路径自建重试调度、漏投对账或持续失败告警。真实重送配置及送达率 UNVERIFIED。

### 2.2 Unclaim 与 Removal Request

| 操作 | 实际边界 | 证据 |
|---|---|---|
| Unclaim | 本人 `/api/manage` 的 release 或管理员 revoke 要求有效身份、当前版本和已批准认领。撤销该认领并拒绝其待审变更，保留账号、公开条目和署名。先 release 再注销会留下已拒绝编辑正文 | `server/api/manage.post.ts:7–18`、`server/services/claims.ts:48–70,100–116`，T2 |
| Removal Request | 详情页引导提出独立申请，`change.action=removal` 与 update 的目标、理由、来源、决定和反馈只存于 Web 回执。resolve 只改决定，不直接下架。注销删除整行 | `app/pages/product/[slug].vue:329–330`、`app/pages/builder/[slug].vue:117–118`、`server/services/web-submissions.ts:93–133`、`server/services/web-progress.ts:113–141`，T2 |
| 实际下架与恢复 | `publication_changes` 的 withdraw 或 restore 经审核才修改 published_at。认领者的提案绑定具体授权，管理员提案可无 claim_id。公开资格还受独立署名核验控制 | `server/services/publication.ts:18–44,55–95`、`server/services/builder-admin.ts:71`，T1、T5 |

### 2.3 迟到会话、审批与其他写入

- `server/utils/admin-access.ts:3–17` 只接受 Clerk 会话。`server/api/auth/access.get.ts:8–17`、`server/utils/web-applicant.ts:9–15`、`server/utils/require-admin.ts:8–16` 优先读已存在的本地用户。禁用落库后即使 Mock 仍认定已登录，access 也返回未登录且非管理员，管理写入返回 403。**回调到达前有条件窗口**。如果上游仍认可会话且本地行尚未禁用，已有账号路径不会逐次向 Clerk 核验。T6 验证了此条件，未证明真实 Clerk 一定接受旧会话。
- `server/services/users.ts:40–70,73–145` 在同步时读取 Clerk 用户。取数失败、ID 不一致、被禁用或锁定都会拒绝本次同步，不会据此自动将现有本地行设为禁用。冲突更新要求 `disabled_at IS NULL`，迟到的旧快照无法重新激活相同主体。相同邮箱不同主体不会据此继承旧授权。
- `server/services/account-lifecycle.ts:6–9`、`projects.ts:55–68`、`claims.ts:83–117,136–159`、`publication.ts:55–94`、`submissions.ts:211–235,308–337`、`builder-submissions.ts:86–94`、`web-progress.ts:65–109`（后六个路径均在 `server/services/`）在关键写入复查有效身份、版本、待审状态或指定认领。注销先提交时，旧申请审批、补件、编辑及普通 Web 投稿审批不能恢复授权或发布已取消投稿。先完成的合法审核保留。无认领的管理员提案另见 T5、T8。
- REST `server/api/v1/[...path].ts:18–38` 与 `server/api/mcp.ts:53,113` 共用 `server/services/agent/execute.ts:14–38`、`shared/agent-contract.ts:35–55`。当前工具集不提供认领、审批或恢复账号的能力。匿名投稿仍可成为新待审数据。外围 staging 服务密钥与个人 Token 无关。
- `server/services/agent/intake.ts:33–35,148–163,191–254` 仅消费无 owner 且无 token_id 的匿名任务，旧 v1 消息直接确认，过期维护跳过历史实名任务。`server/services/submission-email.ts:16–28,52–101`、`publication-email.ts:121–150,211–263` 和 `submission-result.ts:49–63` 将邮件确认与匿名任务、邮箱及发布状态关联。未发现能授予目录管理权的邀请链接。上游 Clerk 邀请配置未核查。

## 3. 数据库和级联关系

在 SQLite 内存库启用外键，按文件名顺序应用 `drizzle/0000_fast_magdalene.sql` 至 `0015_notice_confirmation.sql` 全部 16 份迁移。对照 `server/database/schema/index.ts` 和 `drizzle/meta/0015_snapshot.json`。30 张业务表的列名与快照一致，`PRAGMA foreign_key_list` 合计 41 个外键列，`foreign_key_check` 为空，`quick_check` 为 ok。另在 Miniflare D1 重放同组迁移，T1 重认领后外键检查仍为空。

**11 条外键直接指向 users.id，5 条 RESTRICT、6 条 NO ACTION，0 条 ON DELETE CASCADE。** 两种限制都不会沿用户关系删除子表。实际注销保留禁用行。15 个触发器挂在公开资料、署名或通知表，未发现 users 删除触发器。全库仅两处删除级联，分别从 Project 到曝光记录、从通知到确认记录。`ON UPDATE CASCADE` 不表示删除级联。

下表行号均指 `server/database/schema/index.ts`。未特别注明的文本 ID 不受外键约束。

| 表及行号 | 关联与删除规则 |
|---|---|
| `users` 41–85 | 本地主键，Clerk 主体唯一。公开资料表没有用户外键 |
| `billing_customers` 191–224、`billing_subscriptions` 296 起、`billing_orders` 392 起、`entitlement_grants` 616 起、`entitlement_transactions` 696 起 | 五个 user_id 均 RESTRICT。客户邮箱快照见 205。订单、订阅还关联客户、商品、价格，交易关联授权，均 RESTRICT |
| `billing_refunds` 514、`billing_disputes` 799、`billing_refund_credit_adjustments` 750 | 经订单、退款、授权、交易间接关联，均 RESTRICT |
| `billing_products` 88、`billing_prices` 120、`product_entitlements` 226、`billing_webhook_events` 572 | 商品配置及支付事件。价格和权益配置关联商品，事件无用户外键。支付事件表不记录 Clerk 投递 |
| `projects` 860、`builders` 1102、`project_builders` 1167 | 两个公开主表独立。署名两端外键均 RESTRICT，verified_by 和 evidence 为审核信息，无用户级联 |
| `agent_tokens` 943、`agent_jobs` 955 | 两个 owner → users，token_id → agent_tokens，均 NO ACTION。0011 保留旧行，允许新匿名行两列均空 |
| `submission_notifications` 982、`notice_confirmations` 1002 | job_id → agent_jobs 为 NO ACTION，notice_id → 通知为 CASCADE。confirmed_by 记录确认候选联系信息的审核人，不代表收件账号 |
| `submissions` 1016、`builder_submissions` 1137 | 前者 project_id 为 RESTRICT，builder_receipt_id、suggested_builder_id 分别关联任务、Builder。后者关联 Project、项目投稿、Builder，其余五项 NO ACTION。两表 submitted_by、reviewed_by 均无用户外键 |
| `web_receipts` 1227–1252 | owner → users 为 NO ACTION，owner 与 code_hash 必须二选一。id 逻辑匹配投稿，target_id、reviewed_by 没有外键。注销显式删除回执 |
| `claim_requests` 1254–1280 | user_id、reviewer、revoked_by → users，project_id、builder_id → 各公开主表，均 NO ACTION。目标二选一。approved 的部分唯一索引约束每项只有一个持有人，撤销后释放 |
| `publication_changes` 1281–1297 | claim_id → claim_requests 为 NO ACTION，author、reviewer、target 为文本，管理员提案可无认领 |
| `submission_rate_limits` 1086、`ads_order_links` 1198、`ads_deliveries` 1208 | 限流键可含本地 ID 或摘要。广告归因使用订单标识、点击和过期信息，无用户外键 |
| `discover_impressions` 1216、`discovery_events` 1299 | 会话摘要不直接关联 users。仅前者 project_id → projects 为 CASCADE |

关键迁移依据（相对 `drizzle/`）包括 `0000_fast_magdalene.sql:9,64,197,251,281`、`0001_project_directory.sql:17–26,65–75`、`0006_content_review.sql:1–36`、`0007_agent_intake.sql:16,37`、`0008_discover_impressions.sql:6`、`0009_web_receipts.sql:1–25`、`0011_anonymous_mcp.sql:20–39`、`0012_submission_notifications.sql:12`、`0013_creator_claims.sql:17–33`。触发器见 `0010_publication_analytics.sql:31–55`、`0014_first_publication.sql:26–48`、`0015_notice_confirmation.sql:10,27–88`。

## 4. 产品原则逐项核对

| 数据或权限 | 预期 | 实际结果 | 判定 |
|---|---|---|---|
| Clerk 身份 | 可发起注销且上游失效 | 仅见托管组件，未实际操作租户 | UNVERIFIED |
| 本地身份和旧会话 | 立即停用，不能重建 | 已处理事件后禁用可靠，先到事件也能锁定主体。送达之前依赖上游会话与本地状态一致 | PARTIAL |
| 登录及管理权 | 注销后拒绝访问和写入 | 回调提交后旧管理请求 403，角色降级，管理集合为空。T1、T5、T9 | PASS |
| 私人邮箱及联系方式 | 删除或按规则匿名化 | 主邮箱和本人回执联系信息删除。既存账单邮箱快照、部分草稿和历史载荷保留。没有已确定的统一保留规则 | PARTIAL |
| API Token | 全部撤销 | 合成未到期历史行 revoked 仍为空，agent_disabled_at 未改变。当前应用无历史 Token 鉴权消费路径，未观察到旧令牌可授权 | FAIL |
| 未完成认领 | 取消并拒绝迟到审批 | 待审、待补件和已批均 revoked，旧版本无法批准。T1、T5、T9 | PASS |
| 已认领 Project | 保留并可重新认领 | 原项目仍公开，A 失权，B 经申请和审批接手。T1 | PASS |
| 已认领 Builder | 撤权，按公开来源和本人资料分别处理 | 管理权可转移，已验证署名保留。本人填写的简介与网站仍公开，未见按资料来源区分的注销处理。删除回执还会失去 relationship | PARTIAL |
| 已批准投稿和公开署名 | 事实独立保留 | 本人 Web 投稿保持 approved 并解除提交者关联，项目和作者仍双向可见。授权仅来自有效认领 | PASS |
| 待审投稿和编辑 | 取消或明确转人工 | 普通 Web 投稿转 rejected，在审认领变更被取消。后台无回执投稿和无认领提案可由其他管理员继续审批，历史内容保留规则待定 | PARTIAL |
| 移除申请 | 与注销独立 | 待审和已决工单随本人回执消失。未自动移除条目。T2 | FAIL |
| 队列任务 | 不再代表已注销身份执行 | 旧任务冻结但仍占用状态及唯一值，匿名任务独立运行，无权限授予。T3、T4 | PARTIAL |
| 待发通知与确认链接 | 取消账号相关任务 | 未见面向本地账号的邀请授权通道。同邮箱匿名确认仍能完成，不能据邮箱相同认定属于该账号。T4 | PARTIAL |
| 审计和历史记录 | 必要且脱敏留存 | 申请证据已清，内部主体、审核人及部分文本仍在，移除决定却被整行删除。T1–T3、T8 | PARTIAL |
| 支付在途操作 | 注销后不能以旧身份发起新写入 | 测试条件下，在商品预检期间注销，随后仍写本地订单并向 Mock 传递旧邮箱。T10 | FAIL |
| 公开发现和索引资格 | 不因投稿者或认领者注销改变 | 服务查询、元信息计算与序列化结果保持一致。实际线上 HTML 和抓取状态未验证 | PASS（本地） |

### 公开页面与 SEO/GEO 的判断依据

`server/services/projects.ts:51–68,128–163` 将公开时间、核验署名与当前有效认领分开。`server/services/builders.ts:16–67` 要求 Builder 已公开且存在已核验的公开作品。`server/services/discover.ts:53–103` 和 `server/services/sitemap.ts:6–18` 沿用公开资格。前端 `app/pages/product/[slug].vue:82–83,289–324`、`app/pages/builder/[slug].vue:32–33,90–115` 使用当前 claimStatus 展示认领状态，署名不代表当前管理者。

T1 用真实 `shared/page-content.ts:23–41`、`app/composables/usePageMeta.ts:18–55` 和模拟的 Nuxt 路由及 Head 接口，在允许索引、无查询参数时检查 `https://building.pub/product/new` 和 `https://building.pub/builder/new` 的 canonical 与 `index, follow`。比较 `shared/geo.ts:41–88,110` 的序列化结果及 `shared/indexing.ts:54` 的 XML，两个方向的作品和作者引用均在。`server/middleware/indexing.ts:9–26`、`app/composables/usePublicGraph.ts:5–15` 另有限制，staging 应保持 noindex，不据此推断生产索引失效。未构建 SSR 页面，未向搜索引擎发请求。

## 5. 隔离测试与证据边界

使用本次审计基准提交的临时副本和本地已安装依赖。Node v24.19.0，独立 HOME、临时目录与缓存，不加载项目私有环境配置。Miniflare 仅绑定回环，`d1Persist: false`，Worker 出站服务禁用，使用合成 A、B、审核人和临时签名材料。Clerk 用户读取、队列和发件接口按场景模拟，签名回调由项目实际验签函数处理。未接触真实用户、日常 D1、云端或真实发件和支付服务。

**已有 106 项全部通过，失败、跳过及取消均为 0。** 以下为临时副本中执行的专项测试入口（使用支持花括号展开的 shell）。

```sh
node --experimental-transform-types --import ./scripts/alias-register.mjs --test \
  scripts/{claims,claims-webhook,authority-races,web-submissions,agent-intake,remote-mcp,submission-result,publication-email,geo,discover}.test.mjs \
  server/services/user-profile.test.ts shared/indexing.test.ts
```

- `scripts/claims-webhook.test.mjs:75–126` 覆盖同一签名事件重放、禁用与删除区别、无效签名、超时、大小和缺配置。`scripts/authority-races.test.mjs:119–266` 覆盖角色变动、批处理故障回滚和再投、首登快照迟到、Web 竞态与其他用户隔离。
- `scripts/claims.test.mjs:375–452,477` 覆盖旧会话、认领撤销、公开内容、重认领和限流。`scripts/web-submissions.test.mjs:145–155` 验证更新和移除申请本身不改变公开内容。
- `scripts/agent-intake.test.mjs:57–99,182–221,287`、`scripts/remote-mcp.test.mjs:86–138,222–254` 覆盖历史迁移、匿名协议、权限边界和队列。`scripts/publication-email.test.mjs:309–383,399–441,482` 覆盖确认、拒收、撤回和过期处理。另跑结果页、发现、图谱、用户资料及路径索引测试。

**额外 10 个临时场景均得到下表结果。** 复用 `scripts/authority-races.test.mjs:1–117` 的 D1、签名事件和请求夹具，每个场景独立建库。T3 的历史行直接构造，其余业务流程尽量经原处理器和服务执行。断言描述现状，不等于 10 项产品要求均达标。临时脚本未加入仓库。

| 编号 | 复测方法 | 实测结果 |
|---|---|---|
| T1 | A 通过 Web 联合投稿，审核人分别批准 Project、Person Builder 并核验署名。A 申请两项认领并获批，再发起编辑及另一项待审认领。两次签名删除 A，B 正常认领两项，再次投递 A 的删除事件 | A 的 3 条认领撤销且证据清空，编辑被拒绝并清空，访问失效。两项状态均 claimed → unclaimed → claimed。B 获得 2 项，批准记录、署名证据、简介、Discover、发布时间、canonical、图谱和 XML 验证通过 |
| T2 | A 认领后提交编辑，主动 release，再提出 Project 和 Builder 移除申请。管理员 resolve 前者，后者待审，随后删除 A | release 后账号仍有效。注销前 1 条已决、1 条待审，注销后审核列表及回执均为 0。两项公开资料仍在，先前被拒绝的编辑 patch 仍含原文 |
| T3 | 写入合成账单邮箱、未到期历史令牌、带 owner 的旧 queued 任务、无回执的历史投稿及正常待审 Web 联合投稿。注销后交付 v1 消息并执行过期维护 | 主邮箱清空，账单快照仍在。历史令牌未记撤销，任务被确认但未执行，状态、载荷及 entity 仍在。无回执投稿仍 pending 且保留提交人和证据。两项 Web 稿均 rejected，Builder 草稿 profile 和来源仍在 |
| T4 | 创建两个匿名任务，首个用 A 相同的合成地址申请通知，Mock 捕获确认信。删除 A 后消费第二任务、确认首封邀请、重复确认、审批并模拟交付 | 两任务均为匿名成功。首次确认有效，重复确认失败，Mock 收到一次发布通知。A 仍禁用，认领数为 0 |
| T5 | 认领转 needs_info 后删除申请人。另由管理员提出无 claim_id 编辑，再注销该管理员 | 认领撤销并清反馈。原管理员降级且审批返回 403，另一有效管理员仍可批准原提案，项目名称更新 |
| T6 | 分别模拟 Clerk ID 不一致、用户读取失败和锁定，然后在本地账号尚未禁用、Mock 仍接受会话时调用 access 和 manage，再投递注销 | 同步分别返回 INTERNAL_ERROR、SERVICE_UNAVAILABLE、UNAUTHORIZED，均未新增用户。回调前已有账号仍可申请，回调后申请被撤销，再写返回 403 |
| T7 | 普通 Web 联合投稿，管理员批准项目的批次落库前先提交投稿者删除事件，再审核 Builder | 两次批准均失败，两稿均 rejected，没有新项目或 Builder |
| T8 | 经两个后台录入接口创建无回执的 Project 和 Builder 投稿，再注销录入管理员 | 两项仍 pending 且保留 submitted_by，Builder 证据和两个管理员限流键仍在。另一管理员能批准项目，未产生认领 |
| T9 | 在认领审批读取申请之后、写入决定之前投递申请者删除事件 | 审批失败，申请保持 revoked |
| T10 | 在临时库加载 `database/catalog.sql` 并启用合成商品。以先前有效的用户资料调用 `initiateCheckout`，在 Mock 商品验证返回前完成签名删除，创建结账也全程 Mock | 用户已禁用且主邮箱为空，仍有 1 笔本地订单写入并持久化 Mock 标识，Mock 收到注销前邮箱。未实际创建外部订单或收款 |

**仍缺少的验证**包括真实租户自助注销入口、旧会话实际失效时间、投递失败与最终重送、候选 SSR 输出和客户端缓存更新、历史数据规模及实际残留量、邮件提供商已接手的信件与真实支付状态。以上均为 UNVERIFIED。未做云端抽样，不能把合成数据的行数当作云端存量。修复后应把 T1–T10 变为持久回归，另补来源不同的 Builder、多个作品共用同一 Builder、匿名与实名同邮箱的独立选择、拒收先于发送、移除工单失去原账号后仍可复核、账单保留期到期和不同主体重用邮箱。

## 6. 问题分级和最小修复建议

以下均为建议，未修改实现或数据库。P0 指确认发生公开目录误删、已禁用身份重新取得管理权等严重后果。P1 应在对应功能正式开放前解决或完成明确的产品决策。P2 适合补强审计及运维。

**P0 · 本轮未复现。** 未观察到用户级联删除公开资料、注销事件生效后重获认领或注销主体被旧快照重建。该结论限于已测路径。

| 优先级 | 发现及证据 | 最小修复及复测 |
|---|---|---|
| P1-1 | 移除工单与普通回执共用生命周期，待审请求及已决结果被无条件删除。T2，`server/services/account-lifecycle.ts:41–52`、`web-progress.ts:113–141` | 在删除普通回执前，按站长决定将独立工单转入仅审核员可见的去身份记录，或保留明确的终止决定。不要原样保留联系方式或把账号回执变成访客凭证。`server/database/schema/index.ts:1227–1252` 的互斥约束不允许直接清空 owner 和 code_hash。若需新存储，再单独评审迁移。同步调整 `web-submissions.ts` 和 `web-progress.ts`，复测重复投递与管理员结案 |
| P1-2 | 历史 Token 未明确撤销，旧任务一直占用唯一值及全局容量。T3，`server/database/schema/index.ts:943–980`、`server/services/agent/intake.ts:149,221–254` | 在 `account-lifecycle.ts` 同批按 owner 幂等记 revoked。保留匿名隔离，盘点冻结任务后按策略关闭、释放预留并清除不必要载荷，避免重放为匿名任务。区分历史审计与活动容量。复测已过期、已撤销、已完成及其他账号的行 |
| P1-3 | 清理范围依赖回执及 pending 状态。先 release 的 patch、未发布 Builder 草稿、旧投稿、客户邮箱快照仍可留存。公开本人简介没有来源分类，回执删除又丢失 relationship。T1–T3、T8 | 在 `server/services/account-lifecycle.ts` 按表和提交来源分别处理，配合 `claims.ts:48–60`、`builder-submissions.ts:30–55`、`submissions.ts:159–235` 区分未发布私稿、已核验事实和机构记录。审核留存字段须用允许清单，账单邮箱按确认的例外规则处理。不得仅因 submitted_by 相同删除公开主表或署名。更新 `app/pages/privacy.vue:10–16` |
| P1-4 | 上游删除到本地禁用之间没有独立的最终一致性保障。T6 说明会话仍被接受时的条件窗口，实际时长未知 | `server/api/webhooks/clerk.post.ts:29–36` 补脱敏失败观测与受控补偿流程。按要求的时效决定是否在 `server/utils/web-applicant.ts`、`require-admin.ts` 引入敏感写入前的上游状态复核。单次网络故障不应触发永久删除。保留落库时身份复核，补漏投和恢复测试 |
| P1-5（支付开启时） | 在途结账仍可在注销后写订单及传递旧邮箱。T10，`server/api/billing/checkout.post.ts:17–38`、`server/utils/zBilling/application/create-checkout.ts:304–348,399–430` | 订单插入同一 SQL 复核有效主体，外部交接前重新确认资格及可用邮箱。对已经交接的订单规定对账流程，避免误删财务记录。`nuxt.config.ts:4` 为显式开关，`scripts/staging/worker.mjs:40–42` 拦截支付路由。若支付持续关闭，此项不单独阻塞目录联调 |
| P2-1 | 注销后的管理员录入和机构提案仍可由有效管理员采纳，审核人 ID 和备注可长期关联。T5、T8，`server/api/admin/submissions/index.post.ts:18–19`、`server/api/admin/builder-submissions/index.post.ts:16`、`server/services/publication.ts:67–94` | 明确归属。若属机构资料，保留独立审核并最小化作者信息。若必须终止，在注销批次和最终审批条件同时限制。无需撤销其他管理员权限 |
| P2-2 | 匿名订阅与账号没有可靠连接，邮箱相同的确认链接仍独立有效。T4，`server/services/submission-email.ts:16–28`、`server/services/publication-email.ts:121–150,211–253` | 先确定订阅承诺。若将来存在明确绑定账号的通知，再按稳定关联取消并在交付前复核。不要只凭同一邮箱批量取消第三方或项目公共邮箱的申请 |
| P2-3 | 限流及终端残留。T8 证实 `write:admin:<id>`、`project:admin:<id>` 未即时删除，后续写入才有窗口清理。浏览器以用户 ID 区分本地偏好、公开草稿或结账重试键 | 核对 `server/services/submissions.ts:94–116`、`app/composables/useDiscoverFeed.ts:19,108–118`、`app/pages/submit.vue:116–121,150–185`、`app/components/billing/ClerkCheckoutButton.client.vue:16–29`。按政策过期或仅清当前主体的本地键。服务器回调无法清除离线设备，未实测浏览器实际残留 |

## 7. 待站长决定与 V0.6.2 影响

1. **独立工单**。待处理 removal 是否去身份继续审核，已决记录和必要理由应保留多久，update 是否同样处理。若注销即取消某类工单，如何向申请人明示并留可复核的终止记录。
2. **个人资料**。哪些字段视为有独立来源的公开事实，哪些仅由本人提供。个人 Builder、团队及第三方推荐是否适用不同的复核或隐藏规则。署名有争议时采用哪种独立处理流程。
3. **最小留存**。Clerk 主体禁用记录、审核人 ID、未公开草稿、账单邮箱、历史任务和审计文本分别保留哪些字段、多久、谁可见。管理员以机构身份录入的资料是否继续流转。
4. **权限时效和通知**。即时失效以哪一个确认时点为准，漏投由谁补偿。独立匿名订阅与同邮箱账号的注销是否互相影响。若要求关联，如何取得明确授权并避免误伤其他收件人。

**V0.6.2 Staging** 可以继续独立准备和非破坏性联调。注销专项暂不签收。先处理移除工单丢失问题并确定数据清理规则，再以另行授权的专用身份验证真实入口、签名送达、重复投递、失败重送、A 失权及 B 接手。既有 `_docs/building-pub-v0.6.2-staging-validation.md:3–13` 记录关卡 A 为 BLOCKED，仅用于说明此前进度。本轮未重新核对云端，不更改原结论。

**正式发布** 建议暂缓。优先解决 P1-1 至 P1-4 和隐私说明，验证实际租户及候选环境，再按支付开放范围处理 P1-5。公开目录保留路径已具备本地证据，无需因注销去删除公开数据。此次仅产出审计报告，未更改业务代码、Schema 或配置，未运行云端迁移、真实注销、部署、提交或推送。
