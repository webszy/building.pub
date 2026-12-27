# building.pub

## 项目概况

- 项目名称：`building.pub`；目标站点：`https://building.pub`。
- 技术栈：Nuxt 4、Vue 3、Nuxt UI、Clerk、Creem、Drizzle、Cloudflare Worker 和 D1。
- 当前源码包含首页、登录、定价、支付和法律占位页；运行配置仍有模板默认名称和开发环境占位值，不能据此认定 building.pub 已上线。
- 本地环境和部署说明见 `README.md`，命令及依赖版本以 `package.json` 为准。

## AI 开发 UI 前必须先检索

1. 阅读 `registry/components.json` 和 `docs/design-system/README.md`，按 name、purpose、keywords 查找现有组件；再阅读对应 docs 和源码。
2. 复用公开领域入口 AuthActions、AuthLoginPanel、AuthLoginModal、BillingPlans、BillingCheckoutButton、BillingPaymentStatus。Registry 中标记 internal 的 Clerk 实现由这些入口调用，不复制登录或支付流程。
3. 优先直接使用 Nuxt UI 原生组件。按钮、卡片、表单、弹窗、Table、Hero 和 CTA 不需要无意义的转发封装；以实际安装的 `@nuxt/ui` 类型与源码核实 API。
4. 通用组合组件放在 `app/components/ui/`，Marketing 组合组件放在 `app/components/marketing/`。遵守 Nuxt 目录前缀命名，公开 Props/Slots 和适用状态必须有文档、Registry 和本地示例。
5. 颜色与默认样式修改 `app/app.config.ts`，圆角等语义 token 修改 `app/assets/css/main.css`；不添加全局 `.card`、`.container`、`.error` 或无作用域的排版规则。
6. 调试页面只能由开发模式模块注册，源码不放在 app/pages/public/server；构建后执行 `pnpm design-system:check-production` 验证生产隔离。
7. 新增或修改组件后运行 `pnpm registry:check`、`pnpm test:design-system`；仅当本次用户授权时执行完整测试、lint、typecheck 和 build。

## AdsManager

- 先读 [模块说明](ads/README.md)。可迁移的 TypeScript 核心在 `ads/`，客户端和服务端分别从 client、server 导入，只共用 shared。CAPI 绑定在 `server/services/ads.ts`，复用服务端回执、D1 幂等和授权复查，Nuxt 初始化在 `app/plugins/analytics.client.ts`，业务从 `~/utils/site-ads` 使用 ads。不要另插 SDK、GTM 或硬编码 ID。
- 环境开关及公开字段见 `.env.example`，不要将密钥加入 public。统计与广告分别授权，默认拒绝。仅真实业务成功后上报，不传身份、表单、完整 URL，支付必须以所属订单接口确认 paid 为准。
- 修改后专项验证使用 `node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/ads.test.mjs scripts/ads-capi.test.mjs scripts/login-panel.test.mjs`。本地保持 dry run，不向正式平台模拟转化。

## 工作流程

- 默认先使用 cdf skill；用户明确不使用 cdf，或任务仅查询、阅读代码且不修改时，使用 karpathy-guidelines skill。
- 阅读、搜索代码时优先使用 CodeGraph MCP。已有 `.codegraph/` 索引时，也可使用 `codegraph explore "<问题或符号>"`；没有索引则跳过，由用户决定是否初始化。
- 修改仅覆盖当前需求，保留已有改动；不要顺带重构或修改依赖、支付、鉴权和云资源配置。
- 修改完成后不要自动编译、运行或推送 Git；结束当前流程，向用户说明修改内容，并列出复测步骤和未验证项。
- 不提交 `.env`、`.dev.vars`、密钥或用户数据；部署和远端 D1 写入需有明确授权。

## 目录与复测入口

- `app/`：页面、组件、组合式函数、客户端插件与样式。
- `server/`：API、服务、支付实现和数据库 schema。
- `shared/billing-catalog.ts`：共享商品定义。
- `drizzle/`、`database/`：数据库迁移与商品种子。
- `scripts/`：部署检查、商品种子生成和测试加载辅助。
- `nuxt.config.ts`、`wrangler.jsonc`：应用和 Worker 配置。
- 用户手动复测命令：`pnpm test:unit`、`pnpm typecheck`、`pnpm lint`、`pnpm build`；本地查看使用 `pnpm dev`。
- `db:deploy-local`、`db:seed-local` 操作本地 D1；`db:deploy`、`db:seed` 操作远端 D1。不要为了文档或名称更新执行数据库操作。
