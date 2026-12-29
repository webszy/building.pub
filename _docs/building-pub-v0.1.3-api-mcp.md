# building.pub V0.1.3 · 站长收录 API 与 MCP

> 版本存档。以下记录描述当时的九工具和凭证机制。现行接入、限额、重试与状态检查见[V0.3.2.1 匿名 MCP 与审核过渡页](building-pub-v0.3.2.1-anonymous-mcp.md)。

2026-12-29 本地验收。主链路为 Codex 或 SDK 客户端 → 本地 stdio → /api/v1 → D1 受理记录 → Cloudflare Queues → 原投稿表 → 站长人工审核。只在本机运行。示例中的作者、分类、阶段、证明均为隔离测试资料，不能用于真实收录。

## 1. 核对与改动

起点为 main，HEAD 为 `86abffbfe24b5c0c95ca67dba9e4dd037f215535`。工作区已包含未提交的 [V0.1.1](building-pub-v0.1.1-implementation.md) 和 [V0.1.2](building-pub-v0.1.2-implementation.md)。保留原有修改。仓库未找到另外的 Agent PRD 或首发精简方案。原来的 0006 允许一对一联合投稿、独立批准和署名核实，缺少可复用待审作者、本人回执、补充、凭证与队列。

| 位置 | 实现及原因 |
| --- | --- |
| [0007](../drizzle/0007_agent_intake.sql)、server/database/schema/index.ts、Drizzle 快照和 journal | 新增 agent_tokens 和 agent_jobs，复用 submission_rate_limits。增加 users.agent_disabled_at、两类申请的 revision，以及项目来源和 builder_receipt_id。旧迁移不变。两个已有用户测试夹具仅补齐可空列，支付业务不变。 |
| [契约](../shared/agent-contract.ts) | 9 个工具共享 HTTP 字段、枚举、上限、条件校验和不可信资料提示。复用项目 URL、分类、阶段、类型与 Builder 校验器。 |
| [版本化路由](../server/api/v1/%5B...path%5D.ts)、[领域服务](../server/services/agent/) | catalog 复用公开 DTO 和可见条件，access 负责令牌和共享限流，intake 负责受理、校验、引用、消费及状态。原提交和审核服务支持版本条件与署名候选。Web 入口仍同步投稿。 |
| [Nitro 队列钩子](../server/plugins/agent-queue.ts)、[本地 Wrangler 配置](../wrangler.agent.local.jsonc) | 本仓库 Nitro 2.13.6 的 Cloudflare Module 已转发 cloudflare:queue，沿用一个 Worker。批大小和并发均为 1，消费顺序串行。只新增本地配置。 |
| [后台](../app/pages/admin/projects.vue)、/api/admin/agent-tokens、/api/admin/builder-submissions/:id | 复用 Clerk 会话、requireAdmin 和 D1 角色。站长可以签发、查看元数据、撤销自己的令牌，直接定位两类申请。Credits 显示双方审核通过后的候选。 |
| [stdio 入口](../scripts/mcp/server.mjs) | 开发依赖 @modelcontextprotocol/sdk 锁定解析到 1.32.3，负责协议、能力、工具发现与客户端联调。Zod 4.4.3 支持 SDK 和启动地址校验。pnpm-lock.yaml 已更新。Worker 和页面不导入 MCP SDK。 |

## 旧版隔离验收资料

原签发、客户端配置、私有读写及轮询示例已退役。

**实际隔离回执摘录**　来自最后一次空库运行。下列编号已随测试库清理，仅作证据，不能作为现存申请打开。审核前两个项目和作者的公开检索命中数均为 0。

| 对象 | 入口 | 真实 receiptId |
| --- | --- | --- |
| Fixture Studio | MCP | 8a6ae55d-e095-4e07-9291-e27b44391162 |
| DeepUsername | MCP | 2f91fdab-713f-42b7-8d5c-f592d19fac5d |
| CodeToken | 直接 HTTP | 9db6a427-3fa1-44a5-af17-77d32790adc7 |

```json
{
  "receiptId": "9db6a427-3fa1-44a5-af17-77d32790adc7",
  "taskStatus": "succeeded",
  "operation": "project",
  "reason": null,
  "submissionId": "9db6a427-3fa1-44a5-af17-77d32790adc7",
  "reviewStatus": "approved",
  "revision": 0,
  "publicUrl": "http://127.0.0.1:34813/product/codetoken",
  "creditPublic": true,
  "reviewUrl": "http://127.0.0.1:34813/admin/projects?project=9db6a427-3fa1-44a5-af17-77d32790adc7",
  "next": "stop"
}
```

## 7. 实测结果

2026-12-29，Node 24.19.0。两轮 Wrangler 隔离库在临时目录顺序执行 0000–0007。使用本地 Worker、Queues、D1、独立 HTTP fetch、SDK stdio 子进程和无头 Chromium。后台浏览器在临时副本中注入测试 Clerk 会话，保留实际 requireAdmin、D1 用户和角色、页面与请求处理器。另用仓库原始编译产物做独立 Miniflare 联调。未新增生产鉴权旁路。

| 编号 | 结果与证据 |
| --- | --- |
| 01 | 通过。无令牌读规范和公开数据，私有请求即使带管理 Cookie 仍为 401。只读令牌写入为 403。 |
| 02 | 通过。独立 SDK 客户端及 Codex 0.179.0 app-server 临时线程实际发现 9 个工具。SDK 通过 stdio 调用全部九种。校验缺项、非法字段及无效回执。 |
| 03 | 通过。先收录一个 Builder，DeepUsername 走 MCP，CodeToken 走独立 HTTP，共用未获批回执。审批前公开候选为零。 |
| 04 | 通过。隔离服务测试覆盖项目回执先行及独立无署名作品。真实 Worker 解除署名后针对原项目 ID 申请补署名，再次核实保留 slug 和 ID。 |
| 05 | 通过。同键同内容跨入口返回相同编号，改内容 409。不同键重复拦截。隔离数据库并发重放、重复消息、乱序和 Worker 重启后重放没有重复行。 |
| 06 | 通过。两个主体、同一主体两枚可写令牌和只读令牌。跨主体查状态、补充、引用均 404，换令牌仍 429。 |
| 07 | 通过。构建产物的本地队列延迟期间撤销令牌，原任务失败且未生成该申请。过期、降权、禁用以及队列发送故障和同键恢复通过隔离服务测试。发送失败使用故障注入。 |
| 08 | 通过。Chromium 点击受保护审核链接。只批作品时作者为空，单批作者后仍 404，随后核实两条署名并跨作品导航。另一个候选在尚未核实时被拒。解除最后一条关系后作者不可见，重新核实恢复。认领均为 unclaimed。 |
| 09 | 通过。MCP 补充被写入原待审表单，旧 revision、终结后修改、审批与补充冲突均被拦截。拒绝记录不公开，状态不含内部备注。 |
| 10 | 通过。私有轮询 429 附 30 秒重试提示，MCP 报告 retryAfterSeconds。管理发布和核实接口仅带 Agent 令牌均 401。390 像素视口创建只读令牌，一次显示，撤销后 401。 |
| 11 | 通过自动回归。既有匿名 Web、登录、目录、审核及请求防护测试通过，Ads 使用离线模拟。未调用正式广告平台。 |

最终隔离统计为 **2 个公开项目、1 位公开 Builder、2 条核实关系**。按项目规范网址、作者 slug、正式关系分别计数，重复组均为 0。另有独立拒绝的测试申请，未产生公开资源。SQLite 完整性 ok，外键异常为 0。站长在资料完整的常规样例中无需重填业务字段，仍需人工审批、核对来源与确认两条署名。两轮临时令牌均已撤销，Worker 已停止，隔离目录已清理。原持久化开发库未迁移。

```sh
pnpm db:check
pnpm registry:check
pnpm test:design-system
pnpm test:unit
pnpm lint
pnpm typecheck
pnpm build
pnpm design-system:check-production
pnpm test:agent
```

| 验证 | 结果 |
| --- | --- |
| Drizzle、组件 Registry、设计系统 | 通过，31 个注册组件，18/18 测试 |
| 完整 test:unit | 387/387 通过 |
| test:agent | 12/12 通过，其中 11 项也在 test:unit 中，另 1 项运行已构建 Worker、队列与 MCP 客户端 |
| 额外 ads.test、ads-capi.test、write-body-limit.workers.test | 130/130 通过，Clerk 测试占位配置，外部请求隔离 |
| Typecheck、Build、生产隔离 | 通过，检查 216 个文件，未发现展示入口、测试会话或 MCP SDK 运行代码 |
| Lint | 全库未通过。V0.1.2 已记录的 ads/client/providers/x-pixel.ts:67 prefer-spread 错误和 ProjectDirectory.vue、product/[slug].vue 的 12 个属性排序警告仍在。改动范围单独 ESLint --max-warnings 0 通过，git diff --check 通过。构建仍有原 Billing BigInt 目标警告。 |

**未验证**　Codex 的临时 app-server 线程实际调用 get_submission_schema、get_project、get_builder、get_submission_status 和 submit_project 重放。没有连接模型执行整句自然语言指令，没有在当前桌面聊天热加载服务，没有使用真实 Clerk 账号或跨浏览器真机验收。真实作者身份、作品关系、技术栈、开源状态和业务资料未经查证。没有向正式站提交样例。

## 8. 上线前另行处理

本地验证不代表已上线。远端操作未执行。后续需另行授权，核实正式 D1 和 Worker 绑定，备份并核查历史迁移后再顺序补齐。创建独立正式队列，配置 INTAKE_QUEUE 生产者与同一 Worker 的消费者，确认部署保留 queue 事件，设置并发、重试、监控及异常补投。配置可信 HTTPS APP_URL、真实 Clerk、权限同步与密钥管理，验证同源管理页、凭证隔离、日志脱敏、配额、积压与撤销。不要直接部署本地配置。回退时先停止受理并核对在途任务和数据库快照，保留历史资料。没有修改全局 MCP 配置、远端 Queue、D1、R2、Secrets 或域名，没有部署或推送 Git。

核对了 [MCP 传输](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)、[授权](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)、[工具](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)、[Codex MCP](https://developers.openai.com/codex/mcp/)、[Cloudflare Queues 本地开发](https://developers.cloudflare.com/queues/configuration/local-development/) 和[批处理与重试](https://developers.cloudflare.com/queues/configuration/batching-retries/)。协议以已安装 SDK 和客户端实测为准。
