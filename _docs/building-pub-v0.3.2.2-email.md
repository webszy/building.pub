# building.pub V0.3.2.2 · 投稿联系邮箱、审核通知与 Agent Prompt

2026-12-29 UTC，本地隔离验收。基于 [V0.3.2.1](building-pub-v0.3.2.1-anonymous-mcp.md) 和原有工作区继续开发。真实发信默认关闭，邮件仅在内存中捕获。未部署，未操作远端 D1、Queue、邮件服务、DNS 或 Git 远端。

## 入口与数据

沿用匿名投稿、同一结果 ID、Admin 和现有 INTAKE_QUEUE。没有新增账号、Token、订阅列表或领取权限。旧 Web 回执的 `contact` 缺少本次通知授权，不会自动导入。原元数据服务没有可靠的官方业务邮箱字段，查证由 Agent 和审核人完成。服务器不会访问提交的来源网址。

| 操作 | 实际入口与约束 |
| --- | --- |
| 查投稿规范 | `get_submission_schema({})` 对应 `GET /api/v1/submission-schema`，版本 0.3.2.2，8 个工具。沿用 [stdio 配置](building-pub-v0.3.2.1-anonymous-mcp.md#接入与回执) |
| 新项目 | `submit_project` 对应 `POST /api/v1/submissions/projects`。原幂等键和确认字段不变。项目官方邮箱和来源须同时提供或一并省略。只建议已有项目署名时不能附带候选 |
| 补官方候选 | `subscribe_submission_email` 对应 `POST /api/v1/submission-emails`，JSON 上限 4096 字节。只接收待审新项目的结果 ID、官方业务邮箱和来源。拒绝浏览器请求，不另需幂等键。客户端仅访问配置的 API 基址，不跟随重定向 |
| 主动订阅 | `/submission-result/{id}` 等待页上勾选单次通知并点 Notify me。同源 `POST /api/submission-result/{id}/email`，JSON 为 `{ email, confirmed: true }`，上限 1024 字节。项目和作者各用自己的结果 ID |
| 站长核实 | `/admin/projects` 待审详情的 Public business contact 区域。仅授权的 `GET /api/admin/submissions/{id}` 返回候选和来源。修改即取消勾选，核实后随原批准接口提交 `confirmedContact`。主动订阅地址不回显 |

下面是工具调用示意。首次提交和已有申请补填按需选用。变量均由实际来源及原回执提供。

```js
submit_project({ ...projectFields, projectContactEmail: publicBusinessEmail, contactSourceUrl: officialPage })
subscribe_submission_email({ resultId, email: publicBusinessEmail, contactSourceUrl: officialPage })
```

[0012](../drizzle/0012_submission_notifications.sql) 仅新增私有表 `submission_notifications`。主键 `id` 为稳定结果 ID，`job_id` 外键指向原任务。分别记录 `email`、`project_contact_email` 和 `contact_source_url`，并用 `confirmed_by`、唯一的公开实体 `target`、`state`、`error` 和 `updated_at` 记录处理情况。初投候选与任务同批保存，联系方式剥离出任务正文、幂等比对、队列和公开资料。重放原投稿不会改变候选。

## 通知与隐私

- [补填服务](../server/services/submission-email.ts) 在写入时复核匿名受理任务或待审申请。两种来源各自首写生效。重复或换地址都只返回 `Request received.`，不能判断已有订阅或覆盖地址。审批终结后关闭补填，包括作者已批准但尚待作品的阶段。结果页不回显地址，维持 no-store、noindex、no-referrer。公开链接不能操作私密回执或后台。
- [校验](../shared/submission-email.ts) 限一个正常邮箱，最长 254 字符，拒绝控制符、多个地址、伪造 ID、带凭证或本地来源。补填共享每个来源每分钟 5 次、全站每小时 120 次的上限。发送最多每小时 60 次、每个地址每 24 小时 3 次。限流表使用地址摘要，随后续投稿分批清理过期桶。地址未经所有权验证，无法证明首填者身份，持有链接者可能抢先填写。
- [审核后处理](../server/services/publication-email.ts) 与 [结果页](../server/services/submission-result.ts) 复用相同的公开资格。首选主动地址，其次为站长已确认的官方候选，其他情况不发。作者要有核实过的公开作品。指定作品时核对实际配对。拒绝、失败、修改、下架、恢复和仅打开链接均不触发新邮件。
- 确认可公开后，以条件写入预约唯一实体，原队列只传 `{ v: 3, id }`。消费者再次检查当前公开资格及实体，只有抢到 `queued → sending` 的一次投递可调用发件绑定。发送前清除地址和来源，已关闭、拒绝、失败或禁用也清理这三项。未结束申请仍保留所需联系方式。记录通用错误码，通知用途见 [隐私说明](../app/pages/privacy.vue)。
- 调度读失败最多尝试两次，准备阶段遇短暂异常最多三次。队列不可用记录 `QUEUE_UNAVAILABLE`，发送结果不明记录 `DELIVERY_UNCERTAIN`。不依赖提供方幂等，不在可能已发送后重试。审批提交与调度跨步骤，进程中断或持续数据库故障可能留下 waiting、queued 或 sending，需人工核查，可能漏发。发布与跳转不回滚。sent 表示发送器接受，不能证明送达收件箱。

## Copy Prompt 实测

Chromium 两种宽度均从剪贴板读回 574 字符。下面只截短了隔离库结果 ID。链接由可信 APP_URL 和当前申请生成，未带令牌、邮箱、私密码、草稿或身份。点击只复制文本。

```text
请打开以下 building.pub 审核结果链接，查看本次申请的公开状态。
https://building.pub/submission-result/b1c7443c…

如果已跳转到公开详情、申请不可用或当前不接受补填，只报告状态。若仍在等待审核且允许补填，请按以下规则操作。

如果我明确提供了接收邮箱，并确认仅用于本次发布通知，请优先使用此页表单。项目和作者申请都可以这样订阅。

如果我未提供邮箱且这是项目申请，请先向我索取项目官网。仅查阅无需登录的官网 Contact、About 页面或官方仓库、商店，核实项目明确公开的业务联系邮箱，并注明实际来源页面。找不到可靠邮箱就留空，不要猜测或使用私人邮箱。

查到的官方邮箱只能作为候选，通过 building.pub MCP 的 subscribe_submission_email({resultId, email, contactSourceUrl}) 提交，等待站长核实。resultId 取上方链接末段，contactSourceUrl 填实际来源页面网址。不得用表单把候选地址当作我的主动订阅。

不要再次提交 Project 或 Builder，不要查询或替换已有订阅。最后告诉我结果链接、是否已公开以及邮箱补填结果。
```

## 本地证据

1. 查阅 [Plausible 官方联系页](https://plausible.io/contact) 的公开业务联络方式，将候选和实际来源只传入一次性内存库。核对原 Admin 详情中的两项与来源一致，批准后状态为 disabled，回执和任务正文未含地址，地址及来源已清空。未向对方发信或在任何外部站点投稿。
2. 真实 Codex 0.179.0 app-server 经 stdio 发现 8 个工具。另用 SDK 复测。每轮在同一 Miniflare Worker 与隔离 D1 中执行投稿、查结果、补交候选、审核、核实、解除关联、下架和恢复。第二个项目初投无邮箱，待审时通过 MCP 补候选。三条任务产生两个项目、两个作者申请，补填没有新增投稿。客户端由脚本直接调工具，未将 Prompt 交给外部模型自动运行。
3. Chromium 在 1440 × 920 和 390 × 844 下验收待审、复制、刷新、批准跳转、下架与无效 ID。桌面实填，未勾选时按钮禁用，提交后只有通用反馈，刷新无地址。两种宽度无横向溢出，未观察到过渡页广告或活动上报。申请页、公开详情、MCP、SEO、Sitemap 和错误日志检查未发现测试联系方式。
4. 使用隔离管理员身份调用原 Admin 处理器，保留 D1 角色校验，未授权返回 401。另在 Chromium 用模拟身份和列表数据打开构建后的后台页，详情和批准接入同一隔离库的原处理器。核实勾选默认关闭，修改即复位，格式错误不能确认。重新确认并点击 Approve & Publish 后验证结果跳转和捕获。未使用站长真人会话或真实 Clerk 登录。
5. 拒绝、无邮箱、未经确认和不合格的作者均没有投递。重复写入、篡改结果 ID、跨域、头注入、并发消费、重复审核事件、同一实体多个回执、发送容量耗尽、调度失败和发送超时均有回归。核实不同作者导致原署名申请关闭时会清理地址。发送失败不影响已批准项目的访问。

### 捕获的邮件

[联调脚本](../scripts/agent-worker.test.mjs) 只替换最终发送绑定，使用合成收件地址。每个完整发布场景捕获 3 封，重复投递、关联第二个项目、修改、下架和恢复后仍为 3 封。发送后库中邮箱和来源均为空。下表链接仅为本地 Worker 模拟地址，原结果均返回 302，详情返回 200。

| 来源 | 邮件主题 | 获准名称和唯一链接 |
| --- | --- | --- |
| 项目同时有主动和官方地址，仅选主动 | Your project is now live on building.pub | Unique fixture first · `https://building.pub/product/first` |
| 站长确认官方候选 | A project is now listed on building.pub | Unique fixture second · `https://building.pub/product/second` |
| 作者首次有核实公开作品后 | Your builder profile is now live on building.pub | Fixture · `https://building.pub/builder/fixture` |

官方候选邮件正文示例，纯文本，无追踪参数或草稿信息。

```text
Unique fixture second is now published on building.pub.

View the project: https://building.pub/product/second

This one-time listing notice was sent to the public business contact verified for this project.
```

### 回归结果

各组有重叠，未加总。以下为移除临时浏览器钩子后的结果。

| 检查 | 结果 |
| --- | --- |
| Wrangler 本地临时库、`pnpm db:check` | 0000 至 0012 共 13 项，quick_check 为 ok，外键异常 0。另以 0011 内存夹具升级，原 Web 回执和匿名任务不变，新增表为空 |
| `pnpm test:unit`、`pnpm test:web` | 423/423、25/25，含项目、作者、原 Web 私密回执、后台、支付与登录 |
| `pnpm test:agent`、真实 Codex、`pnpm test:discover` | 26/26、1/1、10/10，含构建产物、Queue、SSR、SEO 和通知 |
| 本地 staging 入口模拟 | 1/1。Miniflare 传入的 Host 为回环地址，测试适配器按模拟 URL 还原 Host。原应用和外围校验保持不变。同源补填 200，跨域 403，仅外围服务凭证访问网页表单 401 |
| AdsManager、CAPI、登录面板、Worker 写入限制 | 139/139，使用占位配置和本地测试替身 |
| `pnpm lint`、`pnpm typecheck`、`git diff --check` | 通过 |
| Nuxt build、Registry、设计系统、生产隔离 | 构建通过，33 个组件、18/18、247 个输出文件通过。使用占位 Clerk 键、禁用广告和支付、`build --dotenv /dev/null`，未加载生产配置。仍有构建性能提示和既有 billing/history 的 ES2019 BigInt 警告 |

构建后可用 `pnpm test:agent` 重跑 SDK 流程。实际 Codex 和外围模拟分别运行以下本地命令。

```sh
BUILDING_PUB_TEST_CODEX=1 node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/agent-worker.test.mjs
node --test scripts/staging/worker.test.mjs
```

## 独立开通前的检查

- 先核对目标库备份、迁移版本和旧队列积压，依序应用缺失迁移至 0012。确认现有 INTAKE_QUEUE 的生产者和消费者都接入支持 v2、v3 的同一应用版本。staging 继续保留外围认证和禁索引。正式 Worker 配置尚缺该队列，不能直接照搬 staging 资源。
- 沿用 Cloudflare Worker，未开通服务、设置真实发件人或修改云端绑定。站长需另行确认服务与费用、完成发件域名 DNS 验证，在目标环境配置 [Cloudflare 发信绑定](https://developers.cloudflare.com/email-service/configuration/send-bindings/) `"send_email": [{ "name": "PUBLICATION_EMAIL" }]`，测试时限制到获准的测试收件人。按 [Workers 发件 API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) 调用 `PUBLICATION_EMAIL.send({ from, to, subject, text })`，检查返回的 `messageId`。
- 设置可信 HTTPS 源站 `APP_URL`，不带路径、查询或末尾斜杠。配置服务端 `PUBLICATION_EMAIL_FROM` 和 `PUBLICATION_EMAIL_ENABLED=true` 后才启用。默认关闭时符合条件的通知记为 disabled，清理地址，日后不自动补发。先用新申请独立验收真实登录、人工审核、测试邮箱收件、重复投递与故障处理，再决定是否正式开放。本轮未验证云端送达、退信和真实 DNS 配置。
