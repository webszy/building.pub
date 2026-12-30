# building.pub V0.6.2 受保护 Staging 验收报告

2026-12-30 UTC · 关卡 A 只读核查 · **BLOCKED**

## 一页摘要

| 核查点 | 结论 |
|---|---|
| 候选 | `main` · `bc025f0d4fb73e18dd4b34813f4887f159e90246`。V0.6.1 修复已提交。工作树中的应用、服务、迁移与 staging 脚本与该提交一致。未复用旧构建 |
| 实际环境 | [受保护的 staging 首页](https://building-pub-staging.cycceme.workers.dev/) · 当前部署 `705a451…ac41`，Worker 版本 `3dbe4bb…c239` 100%，部署时间 2026-12-29 15:44:29 UTC。为 V0.3.1 历史部署，非本轮候选 |
| 迁移 | 云端只读确认 0000–0010 共 11 条，与本地账本前缀一致。仓库 0000–0015 共 16 条。待演练 0011–0015。本轮迁移前后无变更 |
| 备份与恢复 | UNVERIFIED。尚未停写、记录一致恢复点、导出或演练恢复。当前查询时间不等于可恢复的切换点 |
| V0.6.2 部署 | BLOCKED。测试租户、账号分工和邮件授权未确认。真实配置预检未通过。未上传、切换或修改云端 |
| 真实功能 | 旧版外围、D1、历史项目、队列当前状态和部分索引响应有本轮实测。候选全链路 UNVERIFIED |
| 生产放行 | BLOCKED。真实邮件、认领、注销、签名回调、备份恢复及候选部署验收均待完成。生产环境未操作 |

开始时 `git status -sb` 为 `main...origin/main`，已有未跟踪 `.codex/`、`.openidea/`、`_docs/building-pub-v0.6-review.md`。保留原内容。本轮仅新增本报告，未修改业务代码、测试、环境配置、政策、运营资料、抓取策略，未提交或推送。既有 [V0.3.1 部署记录](building-pub-v0.3.1-staging-validation.md)、[V0.6 发布前记录](building-pub-v0.6-pre-release-review.md)、[独立审查](building-pub-v0.6-review.md)、[V0.6.1 修复报告](building-pub-v0.6.1-release-fixes.md) 作历史对照。前轮的 483 项 Unit 和本地九阶段均不计为本轮云端通过。

## A. 实际资源及隔离证据

只读校验使用项目内 Wrangler 4.114.0、Node 24.19.0。当前 Wrangler OAuth 登录匹配指定账户，具有 Worker、D1、Queues 和 Email Sending 相关权限。权限范围不证明发件域已验证。仅对照仓库的生产配置，未向生产资源查询。下列 PASS 均限定在本轮实际读取的**旧版**状态。

| 项目 | 云端或本地证据 | 关卡判断 |
|---|---|---|
| Worker 与入口 | `building-pub-staging`，workers.dev 已开启，版本预览关闭。实际 APP_ENVIRONMENT、APP_URL、NUXT_PUBLIC_SITE_URL 与 staging 配置相符。ASSETS 绑定存在。名称、入口、origin 与生产文件分离 | PASS 当前目标。配置 `routes: []`、`run_worker_first: true`，尚未核验所有已部署路由或资产优先级 |
| 认证层 | 首页无外围凭据 401 Basic，响应 noindex、no-store。两份本地外围文件不同，目录 0700、文件 0600、Git 忽略。旧版存在 `STAGING_BROWSER_PASSWORD` 和 `STAGING_MCP_KEY`，浏览器外围认证实测可用 | PASS 首页。MCP 外围密钥本轮未发往线上，未将旧版视为已支持新版 MCP |
| D1 | `building-pub-staging-db`，`05254…ba07`。当前 Worker 的 DB 绑定、D1 返回 ID、staging 配置一致，区别于生产文件。D1 info 报告 28 表 | PASS 只读识别，后续切换 BLOCKED |
| Queue | `building-pub-staging-submissions`，`aa97a…0ad7`，与历史 ID 一致。唯一生产者、唯一消费者均为该 Worker。批大小 1，最大等待 1000 ms，最大并发 1，最多重试 5 次。官方 [Queue metrics](https://developers.cloudflare.com/queues/observability/metrics/) 读取积压 0 条、0 字节 | PASS 瞬时状态。未注入消息，不能代替真实新消费或停写后核销。生产文件未配置该队列 |
| 定时维护 | 实际 schedules 返回 0 条。候选 `wrangler.staging.jsonc` 定义 `*/10 * * * *`，由 `server/plugins/agent-queue.ts` 处理 | 旧版未启用，候选 UNVERIFIED |
| Metadata | `METADATA_RATE_LIMITER` 命名空间 `18472…3631` 与 staging 配置一致，区别于生产文件，实际 30 次/60 秒。候选 `server/services/metadata.ts` 设置 8 秒、512 KiB、最多 3 次跳转，手动处理跳转与地址校验，缺限流器则拒绝 | PASS 绑定。未向外站发送元数据提取请求，未验证平台级出站规则 |
| 统计与付费 | 云端 ADS_ENABLED、NUXT_PUBLIC_ADS_ENABLED、NUXT_CREEM_PAYMENT_ENABLED、NUXT_PUBLIC_CREEM_PAYMENT_ENABLED 均与 staging 关闭值一致 | PASS 配置。未进行真实平台投递或浏览器网络全量验收 |
| Clerk | 云端有两项 Clerk 密钥名称，本机 `.env.development` 中两项为测试前缀。签名密钥名称在当前远端和本机均缺失。未读取云端 Secret 值，不能由名称证明租户一致 | BLOCKED。现有 Admin 角色计数 1，未获授权将其当作可丢弃账号 |
| 邮件 | 当前 Worker 无 `PUBLICATION_EMAIL`、`PUBLICATION_EMAIL_FROM`、`PUBLICATION_EMAIL_ENABLED`，本机无 FROM、ENABLED 及 `STAGING_EMAIL_RECIPIENT`。部署脚本需从本机注入单一限制地址，收件人本身无需成为 Worker Secret | BLOCKED。未指定发件域，未查询账户内无关域、变更 DNS、创建收费资源或发信 |

### 历史数据和页面

- 本轮远端执行四次只读 SELECT，逐次确认 `rows_written=0`。项目 1、Builder 0、署名 0、投稿 1、已批准 1。带旧身份及令牌关联的成功任务 1，非成功任务 0。尚无 `claim_requests` 或 `submission_notifications`。本轮没有读取个人资料、消息负载或回执内容。旧任务最终核销须在停写后复核。
- DeepUsername 仍为 `7d1df80e…f120`，slug `deepusername`，规范网址匹配，发布时间 2026-12-29 15:54:10 UTC，公开资格有效，批准记录 1，已核实署名 0。详情显示未认领，旧库没有新版认领表。按 `database/check-project-url-conflicts.sql` 的查询统计跨实体冲突 0。没有重新投稿、认领、下架或修改该项目。
- 带外围认证的首次 HTML 导航返回 307，未跟随重定向，也不推断登录结果。常规 GET 回读 [DeepUsername](https://building-pub-staging.cycceme.workers.dev/product/deepusername) 返回 200，SSR 的 H1、官网链接和测试域 canonical 匹配，响应 noindex、no-store。robots 禁止抓取，默认 Sitemap 无 loc，受保护预览含历史详情。没有向搜索或结构化数据服务提交任何地址。
- **G 阶段待处理的验收差异**。旧版该页未见 JSON-LD。候选 `server/middleware/indexing.ts:10–15` 仅对正式环境和正式 origin 设置 allowIndex，`app/composables/usePublicGraph.ts:7–15` 将图谱输出与此开关关联。候选按现状不会在 staging 输出正常详情图谱。切换前要核对如何在保持外围、noindex、禁抓和默认空 Sitemap 的条件下验证图谱，不能用生产样式的本地结果冒充线上通过。未更改该行为。另需按候选 `shared/agent-contract.ts:36–50` 核验 v1 的路径与方法，现有外围 v1 规则与精确 MCP POST 规则不同。

### 已执行检查和退出状态

命令采用仓库 `node node_modules/wrangler/bin/wrangler.js`，指定 `--config wrangler.staging.jsonc`。关闭 Wrangler 磁盘日志及遥测，子进程结果仅输出筛选后的状态。下表省略无关版本帮助和本地文件查阅。

| 检查 | 结果 |
|---|---|
| `git status -sb`、`git rev-parse HEAD`、`git diff --exit-code HEAD -- scripts/staging scripts/mcp server app shared wrangler.staging.jsonc drizzle` | 均 0。核对 journal、16 份 SQL 和 snapshot 前后 ID 无分叉。Codex CLI 0.179.0，读取版本时有本机 PATH 别名权限提示，SDK 1.32.3 |
| `whoami --json`、`deployments status --name building-pub-staging --json`、`versions view <当前版本> --name building-pub-staging --json` | 均 0。账号、当前流量版本及绑定核对成功 |
| `d1 info building-pub-staging-db --json`、`queues info building-pub-staging-submissions` | 均 0 |
| `d1 execute building-pub-staging-db --remote --command <SELECT> --json` | 账本、非隐私计数、指定项目摘要、URL 冲突计数，四次均 0 |
| Cloudflare 官方 API GET，限定当前脚本 schedules、subdomain、settings 和指定队列详情、metrics | 均 HTTP 200，进程退出 0。使用现有 Wrangler 登录在内存中认证，不保存原始响应 |
| 只读 HTTPS 客户端 | 首轮 307 后主动停止，客户端退出 3。第二轮使用常规 GET，退出 0。两轮均不跟随跳转，不使用 Clerk 会话 |
| Node 调用 `scripts/check-deployment.mjs` 的 `collectDeploymentIssues`，按 `scripts/staging/deploy.mjs` 组装本地 staging 输入 | 退出 1，实际缺签名 Secret、可用发件设置及收件限制三类条件。未运行会部署、生成外围密钥或读取旧产物的脚本 |
| 标准新构建、lint、typecheck、db:check、Registry、产物检查及核心回归 | 本轮尚未执行。按关卡顺序在恢复演练和迁移通过后执行。未将旧构建上传 |

## B–G. 验收矩阵

| 检查项 | 方法与本轮实际结果 | 判定与下一条件 |
|---|---|---|
| P1-07 · 部署、D1、队列、维护和外围 | 上述真实读取已确定旧部署与缺失项。候选预检不通过 | **FAIL** 预检，**BLOCKED** 部署。先补关卡 A |
| P0-01 · 审核人失效 | 原处理器交错仅有 V0.6.1 隔离 D1 证据 | UNVERIFIED 真实撤权后的拒绝。保留本地时序覆盖，不在云端强行制造竞争 |
| P1-01、P1-02、P1-08 · 注销、封禁、迟到写入、紧急撤回 | 无已指定的 A/B/C 或可丢弃主体，无签名回调配置。真实生命周期未开始 | BLOCKED。需实际登录、回调、权限失效、个人资料清理和审计 |
| Project 与 Builder 认领和自主管理 | 未新增测试作品、账号或认领 | BLOCKED。需真实两账号隔离、独立 Admin 审批、竞争、补证、拒绝、撤权、候选作废与重新认领 |
| P1-03、P1-04 · REST、Codex stdio、Remote MCP 与消费 | 旧库 URL 冲突 0，未走新工具或跨传输重放。真实新任务和计划清理未触发 | UNVERIFIED。需受控草稿确认、八工具、免个人令牌受理、幂等及真实 Cron |
| P1-05、P1-06 · 收件人、署名与通知 | 未发出邀请，未验证实际收件、撤销与关闭 | BLOCKED。发件域、绑定及批准收件人就绪后核对真实收件箱 |
| 九阶段 SSR、API、MCP、SEO/GEO、Sitemap、桌面及移动端 | 仅有旧版历史页基线。新版本待审至恢复未实测 | UNVERIFIED。需同一部署、同一库及同一队列，另复核图谱条件 |
| noindex、外围、广告与支付隔离 | 旧版首页与索引基线 PASS。新版本静态资产、私密路径、备用路由、llms.txt 和浏览器网络未验 | UNVERIFIED 新版覆盖面 |

### 通过关卡 A 所需的站长操作

1. 确认 `.env.development` 的 Clerk 测试实例独立，指定普通测试身份 A、B 与独立 Admin C，明确用于封禁和本人注销的可丢弃测试身份。现有站长账号不用于破坏性测试。按 [Clerk 验签说明](https://clerk.com/docs/guides/development/webhooks/syncing) 在测试实例准备精确路径 `/api/webhooks/clerk` 的 `user.updated`、`user.deleted`，仅在本机写入 `CLERK_WEBHOOK_SIGNING_SECRET`。旧版接收条件未就绪前勿触发真实注销。保留 [失败重试](https://clerk.com/docs/guides/development/webhooks/overview)。
2. 确认独立且已验证的测试发件域、获准收信的测试邮箱及使用范围。在 Git 忽略且权限 0600 的本机 `.env.development` 中设置 `PUBLICATION_EMAIL_FROM`、`PUBLICATION_EMAIL_ENABLED=true`、`STAGING_EMAIL_RECIPIENT`。不在聊天发送实际地址、密钥、验证码或确认链接。指定域后才查该域权限。如需共享 DNS、正式资源或收费，先停下。按 [Cloudflare 发送绑定](https://developers.cloudflare.com/email-service/configuration/send-bindings/) 限定唯一收件人，核对 [套餐与地址验证条件](https://developers.cloudflare.com/email-service/platform/pricing/)。[发送接口](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) 返回的 messageId 只用于交接核对。
3. 指定两条可控作品网址、一个 Builder 公开资料来源及可核实官方候选的公开来源。提交前确认唯一标记和草稿。建议首项主动确认后批准，第二项由 Admin 核实官方候选并先批准后确认，独立作者申请用于拒收或撤销，拒收安排最后。若已有窗口不足或流程需要更多邀约，等待额度恢复。每地址确认信与最终信分别最多 3 封/24 小时。邀请时限 24 小时，通知等待及拒收摘要 30 天。

### 解阻后的执行顺序、回退与清理

1. 重新读取部署、实时资源和账本，核验站长确认项及发件资格，协调暂停写入、消费者和维护。保留 Clerk 事件重试。按任务 ID 对照旧 v1 的成功状态与申请，复核未决、失败和交接不确定项，不重放旧任务。
2. 保留旧版本与 [D1 恢复点](https://developers.cloudflare.com/d1/reference/time-travel/)，按 [D1 导出与导入说明](https://developers.cloudflare.com/d1/best-practices/import-export-data/) 将受控备份在独立临时目标实际恢复，不覆盖原库。验证可恢复后先在副本顺序演练 0011、0012、0013、0014、0015，核对账本、外键、约束、URL、历史主体和旧通知，按实时缺项迁移 staging。未知旧任务或需有损处理时停止。
3. 使用新副本和隔离环境完成构建、专项及产物检查，只走显式 staging 预检与部署。核对新版本、Cron、Queue、外围和索引隔离后恢复受限流量。按 [Codex MCP 官方说明](https://developers.openai.com/codex/mcp/) 通过临时配置使用现有 stdio 适配与 HTTP 的环境变量请求头，不写入个人业务 Token。依次验证真实身份、最少合成数据、邮件及公开生命周期。
4. 异常时停写、保留脱敏审计并停相关消费及维护，先在隔离恢复目标核对删除、撤权、拒收和已交接邮件，再决定版本及数据回退。未经单独确认不恢复或覆盖真实库。
5. 本轮测试台账为空。无新账号、项目、作者、申请、邮箱授权、队列消息、测试密钥、导出文件或恢复库需要清理。既有 DeepUsername、旧账号与外围配置保留。仅供站长复核的旧入口为 [首页](https://building-pub-staging.cycceme.workers.dev/)、[Admin](https://building-pub-staging.cycceme.workers.dev/admin/projects)、[DeepUsername](https://building-pub-staging.cycceme.workers.dev/product/deepusername)。[MCP 文档预定路径](https://building-pub-staging.cycceme.workers.dev/mcp) 尚未核验新版可用性。没有可列的合成实体链接。

## 生产发布前仍须确认

- 真实邮件收件与撤销、真实 Clerk 账号注销、签名回调和认领全部通过，不能以关闭能力放行。
- 单独核对正式域名和环境、独立生产 D1、Queue、Cron、Clerk 与发件身份，核验备份恢复、迁移、访问保护、发布检查和回退方案。
- 站长确认隐私政策、条款、运营主体、联系渠道、紧急撤回、资料删除、申诉和注销入口及负责人。正式 GSC 和 GA4/X Pixel 同意与统计验收另行安排。未调用任何生产服务或外部收录接口。

本轮停留在受保护旧版。关卡 A 获得真实配置与明确测试授权后，再继续关卡 B。
