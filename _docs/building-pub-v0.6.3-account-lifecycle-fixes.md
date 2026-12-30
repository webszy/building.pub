# building.pub V0.6.3 账号生命周期与隐私修复

2026-12-30 UTC · 本地候选 · `main` · `bc025f0d4fb73e18dd4b34813f4887f159e90246`

## 1. 结论

**本地工程验收 PASS，可以进入下一轮受保护 Staging 的准备与关卡 A 复核。实际发布 BLOCKED。** 真实 Clerk 投递、上游会话失效时点、真实发件及云端迁移均为 UNVERIFIED。支付保持关闭。未改外围保护、依赖版本、部署配置、历史迁移或公开目录查询资格。

开始与结束时 HEAD 相同。对照 [专项审计](building-pub-account-deletion-audit.md)、[V0.6.1 修复记录](building-pub-v0.6.1-release-fixes.md) 和 [V0.6.2 关卡 A](building-pub-v0.6.2-staging-validation.md)，逐项复核源码，基准之后没有已提交的重复修复。起始未跟踪项 `.codex/`、`.openidea/`、三份报告（专项审计、V0.6 review、V0.6.2 staging）保留。29 个实现、测试及迁移相关文件与最终隔离验证副本逐字节一致，另新增本报告。

PASS 为指定范围通过，FAIL 为实际未满足，PARTIAL 为边界或政策尚未闭合，UNVERIFIED 为本轮未验证，BLOCKED 为缺少放行前提。此前审计中的失败场景已经转成永久回归。最终本地验证无 FAIL。

## 2. 产品规则与结果

| 项目 | 实际实现和判定 |
|---|---|
| 公开目录与认领 | PASS。注销撤销本人 pending、needs_info、approved 认领及相关待审修改，清证据与历史私人 patch。公开 Project、Builder 和核实署名保留。A 管理权归零，B 可分别重新申请并获批。重复注销 A 不影响 B。Unclaim 继续仅撤销对应管理授权和待审变更 |
| P1-1 独立移除申请 | PASS。复用 Web 回执的原始 ID，新增仅适用于 removal 的脱离账号状态。保留目标、创建时间、状态、必要理由摘要、可核实公开链接、审核人和决定时间。既有未知决定时间留空。普通个人 update 随注销终止，移除申请仍可由有效管理员在 Requests 核对并结案。结案本身不下架资料 |
| P1-2 历史 Token 与任务 | PASS（本地）。封禁和注销均按 owner 撤销未撤销令牌，保留原撤销时间和历史状态。注销同时替换令牌名称。旧实名未交接任务和已排队但无法再执行的旧任务关闭，释放预留，清载荷。完成记录保留结果。已结束且明确拒绝的相应预留释放。租约存在但无确认的 unsent 记 HANDOFF_UNCERTAIN，保留时间及预留供对账，不占活动容量。未将旧任务转为匿名或重发 |
| P1-3 身份与草稿 | PASS（本地）。保留主键、唯一 Clerk 主体和禁用记录。删除个人字段并降权。按本人回执、submitted_by、实名任务及联合作品结果定位个人投稿。未批草稿拒绝并清正文、来源、网址或资料，保留必要的状态和关联。批准稿不再保留重复的个人资料正文，保留项目 URL 别名、审核决定及已发布实体。账单客户邮箱快照置空，订单、客户 ID、支付、退款、权益及财务关系保留 |
| P1-3 Builder 来源 | PASS（流程），PARTIAL（人工结论）。仅有管理权不证明资料来自本人。本人关联的已批 Builder 申请或已采纳的认领编辑会触发管理员复核。同一 Builder 同时仅一项待处理。已核实作品关系不作为其他资料的永久公开许可。机构及无该账号投稿或编辑关联的独立资料不受批量清理。待复核期间不自动改写公开资料 |
| P1-4 Webhook | PASS（隔离），UNVERIFIED（真实租户）。保持 SDK 签名、原始字节和大小检查。可信信号落库立即阻断本地权限，清理失败返回 503，已有定时任务补偿。敏感账号写入额外核实 Clerk 用户状态。网络故障拒绝此次操作，不能推断为永久注销 |
| P1-5 在途支付 | PASS（T10 的本地竞态），PARTIAL（支付生命周期）。订单插入在同一 SQL 检查启用状态、已验证邮箱和原账号，向提供方交接前再查一次。若第二次复查未通过，未交接订单记失败。外部交接后的不确定结果、退款、幂等重放和真实结算留给支付开放前专项。没有启用支付或请求真实支付 API |
| P2-1 机构业务 | PASS（可识别的机构来源）。后台直接录入和联合录入显式标记 institutional，原管理员失权后合法待审资料、无认领的平台提案和已完成审核保留。其他有效管理员可以接手。保留必要的操作人内部 ID，历史归属不确定项须在迁移前复核 |
| P2-2 通知 | PASS。明确经实名任务关联的等待和排队通知关闭，联系字段清除。sending 留给原交接状态机对账。匿名任务及同邮箱匿名确认凭证保持独立，重复确认失败，未授予任何账号权限 |
| P2-3 设备及限流 | PASS（服务端指定键），PARTIAL（设备）。删除本人 claim、write:admin、project:admin 键。其他摘要按现有窗口清理。`app/pages/submit.vue:116–121,150–185` 的草稿按主体隔离，支持主动清除及提交后清除。`app/composables/useDiscoverFeed.ts:108–118` 的隐藏偏好及 `app/components/billing/ClerkCheckoutButton.client.vue:16–29` 的重试键在浏览器本地。未把普通退出等同于注销，未批量清除其他身份数据。服务器无法擦除离线设备，未实测终端清理 |

### 移除信息最小化

脱离账号时清空 owner、联系地址、指纹、原关系、自由反馈，批次替换为仅与原申请 ID 有关的内部值。约束要求脱离后 owner、code_hash、contact 均为空，申请有目标和决定状态。原账号、其他普通用户、访客及原批次不能由此取得访问权。没有新建访客凭证。

原理由可能夹带私人信息，保留隐私、不准确信息、版权或一般移除的分类摘要，以及是否提供来源。仅保留与目标资料已有网站字段完全一致的链接。其余原文及不明链接不转存。旧材料有可能需要审核员重新核实，不应只凭分类判定移除。管理员处理后仅保留决定、审核人和时间。已丢失记录不补造。

### 可靠性与受控补偿

1. 验签通过后，仅删除事件和明确封禁事件进入 `account_cleanup`。每个外部主体只有一行。封禁可升级为注销，迟到封禁不能覆盖注销。接收批次为尚无本地用户的主体创建禁用占位，防止首次同步竞态。
2. `received` 表示本地接收时刻，不代表上游实际删除时刻。`completed IS NULL` 表示待清理。原子清理批次同时写完成时间，失败时清理变更整体回滚，已记录的禁止访问状态保留。批次前记录尝试次数及时间。重复完成的事件无需再次处理。
3. 只有原验签入口和 Worker 定时绑定会驱动补偿，没有开放任意指定用户的清理接口。每轮按尝试时间优先处理最多 4 项，同一项失败不阻止后续项。日志仅包含固定类别、失败数和尝试信息。受授权运维人员可用以下聚合查询检查积压，不输出主体或敏感数据。

```sql
SELECT deleted, count(*) AS pending, min(received) AS oldest_received,
       max(attempts) AS max_attempts, max(attempted) AS last_attempt
FROM account_cleanup WHERE completed IS NULL GROUP BY deleted;

SELECT state, count(*) AS needs_reconciliation
FROM agent_jobs WHERE owner IS NOT NULL AND error='HANDOFF_UNCERTAIN'
GROUP BY state;
```

4. 首次接收写入失败或根本未送达时，本地无法凭空发现该事件。排查脱敏日志、D1 可用性和提供方失败投递，由授权租户管理员在原渠道重送，核对积压及完成状态。不得直接构造未签名事件、改用户角色、按邮箱猜身份或反复重投旧任务。上游状态检查增加外部访问开销，实际延迟、限额、旧会话失效时间和告警送达仍待验证。

## 3. 文件与关键位置

| 范围 | 文件及工作树行号 |
|---|---|
| 信号接收、清理、补偿 | `server/api/webhooks/clerk.post.ts:7–40`、`server/services/account-cleanup.ts:10–50`、`server/services/account-lifecycle.ts:10–149`、`server/plugins/agent-queue.ts:7–14` |
| 授权和旧任务容量 | `server/services/users.ts:52–113,146–150`、`server/utils/require-admin.ts:9–18`、`server/utils/web-applicant.ts:9–18`、`server/services/projects.ts:55–68`、`server/services/agent/intake.ts:149–150` |
| 来源与审批 | `server/services/submissions.ts:225–234,325–326`、`server/services/builder-submissions.ts:51–56,88`、`server/services/web-submissions.ts:120–122`、`server/services/web-progress.ts:65–81,113–153` |
| 后台和隐私说明 | `app/pages/admin/projects.vue:272–279,667–686,742`、`app/pages/privacy.vue:10–21`。检查了 `app/pages/terms.vue`，其现有条款已区分审核与授权 |
| 支付边界 | `server/utils/zBilling/application/create-checkout.ts:341–354,383,407–418`、`server/utils/zBilling/test/create-checkout.test.ts` |
| 数据层 | `server/database/schema/index.ts:1036,1151,1241–1256,1316–1332`、`drizzle/0016_account_lifecycle.sql`、`drizzle/meta/_journal.json`、`drizzle/meta/0016_snapshot.json` |
| 永久回归 | `scripts/account-fixture.mjs` 从 `scripts/authority-races.test.mjs` 提取公共夹具。`scripts/account-lifecycle.test.mjs:68–410` 覆盖 T1–T10，411 起覆盖失败补偿、封禁及迁移。`package.json` 把新脚本纳入 test:unit 与 test:claims |
| 身份替身 | `scripts/claims.test.mjs`、`scripts/publication-check.mjs`、`scripts/submit-flow.workers.test.mjs`、`server/api/submissions/integration.test.ts`。隔离返回对应合成主体，保留应用层身份和 D1 角色检查 |

## 4. 迁移与恢复

当前最后迁移是 `0016_account_lifecycle.sql`。0015 及以前文件未改。新增清理状态、Builder 复核记录，扩展两种投稿的机构标记。重建 Web 回执的约束并显式复制原列，恢复原索引。现有移除申请保留原身份及访问边界，默认未脱离，未虚构历史决定时间。仅在收到对应注销时脱离。迁移不会自动重放过去的注销或删除资料。

- **全新初始化 PASS**。隔离 Miniflare D1 和 SQLite 均运行 0000–0016。Python 内存库核对迁移账本、前序快照 ID、32 张表的列名、索引名、42 个外键列及各表外键数量。`quick_check` 返回 ok，`foreign_key_check` 无记录。临时副本再执行 `drizzle-kit generate --name check_only` 退出 0，无差异。
- **增量升级 PASS**。SQLite 内存库加载至 0015，加入待审、已决定及访客移除申请、机构投稿、公开作品、署名和账单客户。事务回滚后复跑成功，重复直接运行在首个已存在表处安全失败，原申请没有复制。验证约束、访客摘要、去身份、目录和财务连续性。未对真实历史行进行数量或归属判断。
- **上线前提**。先核对真实账本及绑定。按 0015 时的写入路径，迁移将当时仍有管理员角色、无 Web 回执且不匹配 Agent 任务的提交者记录标为机构录入。角色变动、丢失来源及早期人工导入可能使判断不完整。迁移前需核对无回执行、旧管理员、已禁用主体的历史残留、未知交接及待审事项。无法确定来源时暂缓涉及这些记录的破坏性处理，不按姓名、邮箱或网址批量猜测。旧库中只有 disabled_at 的账号无法区分封禁和注销，应经可信事件对账。
- **恢复**。经授权后才可停写、暂停相关消费与维护、保留上游重试、取得一致备份并在独立目标验证恢复。先于副本顺序演练缺失迁移及同一版本应用，再核对回执、外键、公开资格、撤销状态和积压。依赖迁移账本和事务保证一次应用。部分执行时先核对表、索引及备份，不直接重复执行或覆盖原库。旧程序无法正确解释脱离后的回执，禁止混跑。恢复前须复核期间已完成的注销、撤权、拒收和财务交接，避免恢复失效权限及已清理信息。

## 5. 本轮验证记录

Node 24.19.0，已安装 pnpm 11.24.0。临时 HEAD 副本叠加工作树，独立 HOME、缓存和临时目录，未复制真实环境文件。Nuxt 类型及构建使用合成 Clerk 配置，测试仅使用模拟 Clerk、合成签名、本地回环、临时 D1、Mock 邮件和模拟支付。未运行远端或日常持久库命令。

下表按本机已安装的 `node …/pnpm/11.24.0/bin/pnpm.cjs --config.verify-deps-before-run=false --config.offline=true run <脚本名>` 执行，单列 Node 命令除外。各套件有重叠，不累计。最终测试均无跳过、取消或 todo。

| 脚本或命令 | 最终退出码 | 结果 |
|---|---|---|
| `lint`、`typecheck`、`db:check` | 各 0 | PASS |
| `registry:check`、`test:design-system` | 各 0 | 33 个组件，18/18 |
| `test:unit` | 0 | 496/496 |
| `test:claims` | 0 | 39/39，含本轮新增 13 项 |
| `test:auth`、`test:web` | 各 0 | 24/24、28/28 |
| `test:products`、`test:geo`、`test:discover` | 各 0 | 25/25、21/21、13/13 |
| `test:remote`、`test:agent` | 各 0 | 7/7、49/49。含本地 HTTP、SDK stdio、Queue、SSR、邮件替身和九个发布状态 |
| `build`、`design-system:check-production` | 各 0 | 新建 cloudflare-module 产物。检查 289 个文件，未发现调试路由或示例标记 |
| `node --test scripts/staging/worker.test.mjs` | 0 | 1/1，本地包装器隔离验证 |
| `git diff --check` | 0 | 无空白问题 |

T1 检查同一 Builder 的两项作品，比较 A 持有、注销、B 获批后的 slug、发布时间、双向署名、发现结果、canonical、索引指令、JSON-LD 和 Sitemap。T2 验证主动解除认领、已决和待审移除、普通更新、拒绝越权与管理端继续处理。T3–T4 分别覆盖历史身份数据与独立同邮箱通知。T5–T9 覆盖机构提案、Clerk 故障与锁定、迟到发布、后台直接录入、认领审批中途注销。T10 在模拟商品预检期间完成注销，后续未创建订单也未进入模拟结账交接。另验证两次失败后的定时恢复、迟到封禁不回退注销、其他账号隔离以及原时间不被改写。

首次临时验证遇到包管理器自动联网重试，停止了这两次旧副本进程。改用已有完整 pnpm、离线配置和新副本。无合成 Clerk 参数时类型检查缺少模块声明，改用合成配置后通过。Agent 首轮 48/49，旧测试替身拒绝新增的状态读取，更新替身后完整复跑 49/49。构建有插件耗时提示和 `server/api/billing/history.get.ts:48` 的既有 BigInt 与 es2019 目标兼容性警告。未改动这条无关支付历史路径，也未据此放行支付。

## 6. 剩余关卡

**需站长确定**。账号禁用主体及清理状态、审核人与机构记录、移除摘要及公开证据、旧任务及财务审计的访问范围和保留期限。需确认本人提供的 Builder 字段复核标准、处理责任人、申诉和紧急下架流程、正式隐私条款、运营主体及联系渠道。页面没有虚构固定期限或法定依据。

**V0.6.2 关卡 A 仍 BLOCKED**。沿用原报告第 72–74 行待办，未重新读取任何云端状态。需要独立 Clerk 测试租户、普通身份 A/B 与独立 Admin C、可处置测试身份、签名配置及重试验证，隔离发件域与允许收信范围，以及两条可控作品、Builder 来源和官方候选来源。还需复核实际版本、预检、备份恢复演练、旧任务、队列和定时绑定。若账本仍停在 0010，按 0011 至 0016 顺序在副本演练，不跳号。后续涉及实账号、发信、远端迁移及部署均等待单独授权。

**UNVERIFIED** 包括托管注销入口、真实 Clerk 延迟和重送、旧会话时效、实际邮件确认及退订、生产支付以及浏览器交互和离线设备状态。当前范围允许继续本地验收和准备下一轮 Staging，禁止据本报告直接放行生产。本轮未提交、推送、部署或操作真实账号。
