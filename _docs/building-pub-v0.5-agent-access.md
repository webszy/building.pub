# V0.5 · 第三方 Agent 接入

## 客户端

从页脚的 [MCP & API](../app/pages/mcp.vue) 进入 `/mcp`。页面从服务端可信 APP_URL 获取环境地址，列出八个工具、HTTP 路径、输入参数、限制和错误。Copy Prompt 会引导 Agent 查重、查证开发者、列出草稿，等用户确认再提交。示例假设本地服务监听以下端口，未部署公网服务。

```toml
[mcp_servers.building-pub-local]
url = "http://127.0.0.1:34813/api/mcp"
```

也可沿用 [stdio 接入](building-pub-v0.3.2.1-anonymous-mcp.md#接入与回执)，配置 `BUILDING_PUB_API_BASE_URL=http://127.0.0.1:34813/api/v1` 后运行 `node scripts/mcp/server.mjs`。无需个人 Token。接入方式参考 [Codex MCP](https://developers.openai.com/codex/mcp/)。

## 协议与授权

- [POST /api/mcp](../server/api/mcp.ts) 提供无会话的 [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports)。每个请求一个 JSON-RPC 2.0 对象，Accept 包含 application/json 和 text/event-stream，返回 JSON，通知 202，GET 405。不提供客户端管理能力、SSE 长连接或任意上游转发。
- 本仓库 SDK 1.32.3 采用 [2025-11-25 初始化](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)，另支持 2025-06-18。新版按 [2026-07-28 发现](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) 和 [请求头规范](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) 实现 server/discover、按请求声明版本和客户端元数据，核对 MCP-Protocol-Version、Mcp-Method、Mcp-Name。不同版本的覆盖程度见下。
- [工具定义](../shared/agent-contract.ts) 由两个传输和 [v1](../server/api/v1/%5B...path%5D.ts) 共用。search_projects、get_project、search_builders、get_builder 只读当前公开数据，含可信 publicUrl、updatedAt 与已有公开主页。get_submission_schema 提供版本、字段、规则、示例和限额。submit_project、submit_builder 只写入待审队列。subscribe_submission_email 仅添加待核实官方候选，不能读取、替换地址。结果通过 `/submission-result/{id}` 查看。私密证明、回执、作者管理、审批、用户凭证均未开放。
- [同一执行服务](../server/services/agent/execute.ts) 直接使用原请求来源和 D1。MCP 总上限 20 KiB，工具参数上限 16 KiB，官方候选 4 KiB。拒绝非可信 Origin 和跨站请求。与 v1 共用默认每来源 60 次/分钟、投稿 5 次/分钟、项目 30 个/小时、全站 60 次受理/小时、在途 200 条。沿用原邮箱专项限流。重复提交使用原键，429 按 Retry-After 重试，业务错误见 isError 和 structuredContent.code。

## 验证

`pnpm test:remote` 六项通过，与受理、结果页和邮件合并 31/31。真实 SDK 在本机随机端口连接 H3，初始化、列出 8 个工具、四项查询、规范、匿名投稿、只添加一次候选、同一 API 幂等重放通过。初步验证使用内存 D1、捕获的队列消息和原消费者、实际结果页中间件。另以原始 HTTP 验证 2025-06-18 握手及 2026-07-28 发现、调用、元数据不一致、伪造 Origin、超长、非法 RPC、未知工具、隐藏资源、审批字段及共享限额。构建后实际本地队列、SSR、stdio 和 Codex 的结果见[总验收](building-pub-v0.6-pre-release-review.md)。

最终产物上，SDK 1.32.3 和 Codex app-server 0.179.0 分别用 stdio 与 Streamable HTTP 完成全流程，四种组合均通过。本机 Codex 临时配置只连接回环端口，无模型会话。每轮都执行了[工具发现和调用](https://modelcontextprotocol.io/specification/latest/server/tools)、待审入队、候选邮箱补填、跨入口幂等重放、审核后跳转以及变更和下架复查。schemaVersion 为 0.5.0。浏览器桌面与手机宽度均确认页脚可到达 /mcp、复制内容与页面提示词一致。

未连接 ChatGPT、Gemini 或外部产品。staging 外围服务凭证现只覆盖 /api/v1，不能据此访问 /api/mcp。明天先核对测试环境授权方式，再以获准客户端连接真实端点，验证查重、审核和跳转。未改变线上外围授权。
