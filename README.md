# building.pub

building.pub 的 Web 项目，基于 Nuxt 4 + Clerk + Creem + AdsManager + Cloudflare Worker + D1。目标站点为 `https://building.pub`；当前运行配置仍保留开发环境及模板占位值，需在部署前单独配置。

## 当前功能

- `/` 首页、`/directory` 已发布项目目录、`/login` 登录/注册与全局登录弹窗。
- 定价页暂时下线，访问 `/pricing` 会跳回首页。支付回跳地址 `/pricing?order=...` 保留，仅展示订单状态。
- Clerk 会话鉴权、D1 本地用户同步、安全登录返回地址。Clerk 控制台中配置的 OAuth/邮箱登录方式由 Clerk 组件承载。
- Creem 一次性购买、商品价格校验、幂等订单、HMAC webhook 验签、原子发放额度、退款按比例回收、争议记录。
- [AdsManager](ads/README.md) 统一管理 GA4、X Pixel 和可选的服务端 X Conversion API，默认拒绝追踪。访客可在页脚分别控制统计和广告授权。
- D1 + Drizzle 初始迁移、离线可展示的页面、Worker 本地预览及部署脚本。

项目投稿入口为 `/submit`，作者投稿为 `/submit?type=builder`。通过 `/submissions` 查询、补充或撤回，管理员在 `/admin/projects` 审核。访客应分别保存各项申请的编号和私密码。当前仅接受有公开链接的作品，详见 [V0.2 本地验收](_docs/building-pub-v0.2-web-submissions.md)。

匿名 MCP 入口为 `node scripts/mcp/server.mjs`，只需配置 `BUILDING_PUB_API_BASE_URL`，例如本机 `http://127.0.0.1:34813/api/v1`。沿用 [V0.3.2.1 的 Codex 配置](_docs/building-pub-v0.3.2.1-anonymous-mcp.md)。运行 `get_submission_schema({})` 查看当前八个工具和参数。无需登录或个人令牌。

登录后的创作者通过详情页进入 `/manage`，认领项目或作者后仍须送审资料变更及下架。管理权和署名分开。参见 [V0.4 权限说明](_docs/building-pub-v0.4-claims-management.md)。

第三方 Agent 可从页脚进入 `/mcp`。Streamable HTTP 连接 `/api/mcp`，例如隔离本地服务的 `http://127.0.0.1:34813/api/mcp`。与 stdio 和 `/api/v1` 共用数据、限额和待审队列。参见 [V0.5 接入与权限](_docs/building-pub-v0.5-agent-access.md)。

可信正式域上的公开详情会从已批准资料生成 JSON-LD，`/llms.txt` 提供目录和机器读取入口。预览环境继续禁止索引。参见 [V0.6 GEO](_docs/building-pub-v0.6-geo.md) 和 [统一验收清单](_docs/building-pub-v0.6-pre-release-review.md)。

### 可选的一次发布通知

新项目可在 `submit_project` 参数中同时加上 `projectContactEmail` 与 `contactSourceUrl`。仅采用项目方在官网、官方仓库或商店明确公开的业务联系地址，保留显示该地址的页面。找不到就省略两项。站长在原项目审核表单核实后才能使用候选。

已投稿时先打开回执中的 `/submission-result/{id}`。待审时，可在页面确认用途后填写自己的通知邮箱，或点击 **Copy Prompt** 交给 Agent。若只想补交项目官方候选，使用下面的 MCP 调用，按实际回执和查证结果替换变量。

```js
subscribe_submission_email({
  resultId: new URL(receipt.url).pathname.split('/').at(-1),
  email: verifiedPublicBusinessEmail,
  contactSourceUrl: officialContactPage
})
```

工具只提交官方候选，不能读取或替换已有地址。个人主动订阅优先。请勿重新投稿或把联系方式放进公开介绍。默认关闭真实发信。迁移、HTTP 示例、开通条件及测试证据见 [V0.3.2.2 验收报告](_docs/building-pub-v0.3.2.2-email.md)。

## AI-Ready Design System

UI 开发先检索 [组件注册表](registry/components.json)，再阅读 [设计系统使用说明](docs/design-system/README.md)。第一版基于现有 Nuxt UI 4.10.0，包含 5 个项目组合组件和已有登录／支付入口，不新增 UI 框架或远端运行依赖。

本地运行 `pnpm dev` 后访问 `/__dev/design-system` 检查组件状态。该路由仅在开发模式注册；`pnpm registry:check` 校验组件元数据，`pnpm test:design-system` 运行组合组件及 Registry 测试，生产构建后执行 `pnpm design-system:check-production` 检查调试内容未打包。实际验证记录见 [validation.md](docs/design-system/validation.md)。

## 本地启动

按 `package.json` 使用 Node 22.22.3+（22.x）、24.15.0+（24.x）或 >=26，以及 pnpm 11.24.0；Node 24.18.0 满足要求。Nuxt 固定为 4.6.4，Wrangler 固定为 4.114.0；Worker compatibility_date 为 2026-07-28。

```sh
pnpm install --frozen-lockfile
```

`.env.example` 是公开模板，不会自动加载。项目使用 `.env.development` 和 `.env.production` 两个本地环境文件。开发配置写入 `.env.development`，正式配置写入 `.env.production`。本地环境配置示例：

```dotenv
NUXT_CREEM_PAYMENT_ENABLED=false
NUXT_PUBLIC_CREEM_PAYMENT_ENABLED=false
```

在 `.env.development` 中另加 `APP_ENVIRONMENT=development`、`APP_URL=http://localhost:3000`。需要登录或支付时，再按下文添加各自密钥。

```sh
pnpm db:deploy-local
pnpm db:seed-local
pnpm dev
```

默认访问 `http://localhost:3000`。不填密钥也可查看首页和法律页面，登录显示不可用。默认 D1 使用占位 ID，仅用于本地模拟，尚未配置 building.pub 的远端数据库。

`pnpm dev` 和 `pnpm typecheck` 读取 `.env.development`；构建、生成、预览及部署前检查读取 `.env.production`。`pnpm preview:worker` 通过 Wrangler 的 `--env-file .env.production` 显式加载本地 Worker 环境。两个环境文件均被 Git 忽略，`pnpm deploy` 会将 `.env.production` 中的变量同步为 Worker Secrets。Clerk 模块是否加载是在 Nuxt 启动/构建时确定的，所以配置后必须重启/重新构建。

## Clerk

启用 Clerk 登录前，需要进入 Clerk 后台，选择自己的应用及对应环境，从应用的 API Keys 页面复制 Publishable key 和 Secret key，分别填入 `.env.development` 或 `.env.production` 中的 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`。

这两个变量都配置后，项目才会加载 Clerk 模块并启用登录。填写后需要重启开发服务，正式环境需要重新构建。Secret key 仅供服务端使用，不能放入 `NUXT_PUBLIC_*` 变量或提交到 Git。

开发环境使用 Clerk 测试 key，`.env.production` 使用正式 key。`pnpm preview:worker` 也读取 `.env.production`，`pnpm deploy` 同步同一文件中的密钥，确保构建和 Worker 运行时使用相同的 Clerk 实例。正式 key 启用前，需按 Clerk 正式实例的 Domains 页面完成 `clerk.building.pub`、`accounts.building.pub` 等 DNS 记录和域名验证。在 Clerk 配置允许的应用域名和 OAuth 回调。登录后默认回到 `/`。

Clerk 登录成功后，登录页和弹窗统一经过 `/api/auth/redirect-target`：验证服务端 Clerk session，从 Clerk Backend 取得当前用户资料，按 Clerk 用户 ID 写入或更新 D1，并记录 `lastSeenAt`、`lastLoginAt`。成功后才关闭弹窗、跳转首页或服务端确认的站内返回页；失败停留并提供 Try again。已有用户的本地 ID、角色和创建时间保持原值。OAuth 回跳统一先回 `/login` 继续该流程。

当前用户资料在登录完成接口中同步到 D1，暂不提供账户资料与额度查询接口。`pnpm test:auth` 验证真实登录组件的同步等待、失败重试及账号切换，并在隔离的原生 D1 中检查字段写入、重复登录和异常写入。保留原项目 Clerk 2.6.21 的 runtimeConfig 合并 patch，版本已固定，升级 SDK 时应重新检查该 patch。

当前没有 `/api/webhooks/clerk`，不提供 Clerk 删除用户的自动同步；如需要，应新增独立的验签 webhook 和业务数据处理策略。

## Creem 配置

1. 使用自己的 Creem 测试商品。共享商品定义在 `shared/billing-catalog.ts`，默认示例是 5 / 10 / 30 credits，USD 4.99 / 8.99 / 19.99，有效期 365 天。
2. 初始 schema 迁移在 `drizzle/`；`database/catalog.sql` 创建默认禁用的商品，不含 provider ID。
3. 复制 `database/configure-products.sql.example` 到本地 SQL 文件，填写对应 Creem product ID，运行：

```sh
pnpm exec wrangler d1 execute DB --local --file /absolute/path/to/your-products.sql
```

4. 在对应的 `.env.development` 或 `.env.production` 设置 `CREEM_API_KEY`、`CREEM_WEBHOOK_SECRET`。仅 `APP_ENVIRONMENT=production` 使用正式 Creem API，其余环境使用测试 API。正式和测试环境应使用不同 D1 数据库及商品 ID。
5. 对应的 `.env.development` 或 `.env.production` 与 Wrangler 运行配置中同时设置 `NUXT_CREEM_PAYMENT_ENABLED=true` 和 `NUXT_PUBLIC_CREEM_PAYMENT_ENABLED=true`，重启应用。服务端开关控制是否允许创建订单，前端开关控制按钮。
6. building.pub 上线时，在 Creem 设置 webhook：`https://building.pub/api/webhooks/creem`；本地需要自备可被 Creem 访问的 HTTPS 地址。`APP_URL` 设置为应用可信 origin，不含路径/query/hash；用于服务端生成成功回跳地址。

保留支持的事件：`checkout.completed`、`refund.created`、`dispute.created`。未知事件验签后确认接收，不提供订阅续费/取消功能。`billing_subscriptions` 表是现有支付关系的预留结构，不代表已实现订阅功能。退款处理是**处理 Creem 退款事件**，不提供用户主动调用 Creem 退款的接口；争议仅审计 opened 状态。

只有验证通过的 webhook 可以确认付款、发放额度，成功回跳 URL 本身不会触发到账。购买及退款写入额度流水；building.pub 的业务额度消费逻辑尚未实现。

修改示例套餐后运行 `pnpm db:seed:generate` 更新初始化种子。种子对已有记录不会覆盖；上线后商品价格/权益变更请新建数据库迁移，历史订单保持购买时快照。共享商品编码同时用于服务端购买校验与账单摘要。

## AdsManager 和 SEO

参见 [配置、迁移和验证指南](ads/README.md)。按 `.env.example` 在构建环境设置 `ADS_ENABLED=true`，分别启用 GA4 和 X、填写公开平台 ID 和 X 事件 ID，重新构建。旧 GA4 固定 ID 已移除。只有 `APP_ENVIRONMENT=production`（构建时未设置该项则读取 `ADS_ENVIRONMENT`）的正式构建在配置的 siteUrl 且获得对应授权后才会发送。开发环境使用 `ADS_DEBUG=true` 查看本地分发。

服务端 X CAPI 默认关闭。启用前审核 `drizzle/0004_ads_attribution.sql`，在 Worker Secrets 配置 `NUXT_X_CONVERSION_API_ACCESS_TOKEN`，并按 [权限、授权与联调步骤](ads/README.md) 配置 X_CAPI_ENABLED 和事件白名单。双端复用服务端转化 ID。授权后的 X 点击归因有效期 7 天，支付只在已验证 Webhook 处理成功后上报。

GA4 采用手动页面统计，在 Web 数据流的增强型衡量中关闭基于历史记录的页面变化。X 基础代码记录首次访问，SPA 切页需要 `X_PIXEL_PAGE_VIEW_EVENT_ID`。页脚 Privacy choices 默认关闭站内统计，启用 GA4 后沿用相同统计授权，X 授权独立。上线前补齐隐私政策。

首页使用 `shared/site.ts` 中的 `sitePages.home` 和 `usePageSeo`，canonical 指向 `/`。已发布项目目录通过 `app/config/seo.ts` 与 `usePageMeta` 设置页面信息，canonical 指向 `/directory`。

```vue
<script setup lang="ts">
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.directory)
</script>
```

canonical 使用配置中的正式网址 `https://building.pub`，不包含访问地址中的查询参数或 hash。支付状态页设置 `noindex, nofollow`。登录、后台和法律占位页的 robots 规则在 SEO 配置中维护。`APP_URL` 继续用于服务端支付回跳地址，与页面 SEO 分别配置。

站内公开详情使用 `/product/{slug}` 与 `/builder/{slug}`。只有项目仍公开时，`/products/{slug}`、`/tools/{slug}` 才跳转到规范地址。未公开内容返回 404。`/sitemap.xml` 直接查 D1。仅生产绑定和正式 origin 同时匹配时允许索引，其他环境返回空 Sitemap。管理入口 `/admin/projects` 的 Publication 用于提交和审核变更，Analytics 查看最近 7 或 30 天的汇总。见 [V0.3 验收与发布前检查](_docs/building-pub-v0.3-seo-analytics.md)。

公开 Project DTO 另提供独立的 `claimStatus`。当前没有可信的认领持久化字段，服务统一默认 `unclaimed`；Builder 关联和 Admin 批准发布均不会变成 Claimed。详情卡片的展示条件、数据异常处理、Builder 主页依赖及后续独立 Migration 计划见 [认领状态说明](_docs/building-pub-project-claim-status.md)。

全站固定使用 `app/layouts/default.vue` 的页头、侧栏、页脚和主内容区间距，页面无需单独引入布局组件。首页和 `/discover` 从 `/api/discover` 读取公开项目和已核实署名。`/directory` 保持独立排序。

`/terms`、`/privacy` 仅说明测试期行为，`/refund-policy` 仍为占位页。上线前核实实际条款、联系方式及数据清理流程。账号管理使用 Clerk UserButton。

## building.pub 部署配置

部署前配置 `wrangler.jsonc` 和 `.env.production`。开发环境单独使用 `.env.development`，分别填写对应环境的配置。首次配置时，如尚无这些文件，可执行：

```sh
cp wrangler.jsonc.example wrangler.jsonc
touch .env.development .env.production
# 编辑 wrangler.jsonc 和两个环境文件，填入各环境对应的值
```

本机的 `pnpm build` 和 `pnpm deploy` 读取 `.env.production`。Clerk 变量名必须是 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`。两个本地环境文件均不提交到 Git；`pnpm deploy` 使用 Wrangler 的 `--secrets-file .env.production`，在上传代码时同步该文件中的变量为 Worker Secrets。仅修改本地文件或单独运行 `wrangler deploy` 不会更新已有的远端 Secrets。

当前源码未配置 building.pub 的正式云资源；以下为待执行步骤，不代表已部署。先登录 Wrangler，创建 building.pub 的 D1：

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create building-pub-db
```

V0.6 完成且站长另行授权后，先核对 `wrangler.jsonc` 的 Worker、D1 名称和 ID、Queue 生产者与消费者、`APP_ENVIRONMENT` 与 `APP_URL`。当前模板或测试绑定不能直接作为生产目标。站点名称、描述和 SEO 正式网址在 `app/config/seo.ts` 中维护。按需绑定 building.pub 自定义域名 routes 并配置支付开关。公开统计配置在构建时读取。

`pnpm deploy` 会同步 `.env.production` 中的 Secrets。若需单独更新某项 Secret，也可使用 Wrangler（不要提交密钥到源码）：

```sh
pnpm exec wrangler secret put NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY
pnpm exec wrangler secret put NUXT_CLERK_SECRET_KEY
pnpm exec wrangler secret put CREEM_API_KEY
pnpm exec wrangler secret put CREEM_WEBHOOK_SECRET
```

Clerk publishable key 是公开配置，也可作为 vars；secret key 和 Creem keys 必须保持服务端 secret。构建环境的 `.env.production`/CI 也需配置两个 Clerk keys，以启用 Clerk 模块。以上命令仅为操作说明。

```sh
pnpm db:deploy
pnpm db:seed
# 在自己的远端 D1 执行正式商品映射 SQL
pnpm cf-typegen
pnpm deploy:check
pnpm deploy
```

`deploy` 包含占位 D1 ID、生产 origin 和 Clerk 构建配置检查，并通过 `--secrets-file .env.production` 同步运行时 Secrets。该文件中所有变量都会成为 Worker Secrets，包括公开配置；文件本身不会作为静态资源发布，文件中未列出的既有 Secrets 会被保留。`deploy:check` 仅构建和 dry-run 打包，不验证远端 Secrets、Clerk 登录或真实支付。

## 验证和开发

```sh
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm build
pnpm db:check
pnpm preview:worker
```

`db:deploy-local` / `db:seed-local` 只修改本地模拟 D1；无 `local` 的对应命令操作你配置的远端 D1。Worker 预览默认端口 8787，预览时将 `.env.production` 中的 APP_URL 改成实际访问 origin；正式部署前恢复正式地址。

核心文件：`shared/billing-catalog.ts`（商品）、`server/utils/zBilling`（支付核心）、`server/api/webhooks/creem.post.ts`（到账/退款）、`server/database/schema/index.ts`（数据库）、`app/plugins/analytics.client.ts`（AdsManager）、`nuxt.config.ts` / `wrangler.jsonc`（运行配置）。

### 验证记录

Nuxt 已从 4.5.2 升级至 4.6.4，Node 版本要求同步更新；Vue 从 3.5.40 升级至 3.5.45，Vue Router 从 5.2.0 升级至 5.4.0，以满足 Nuxt 的依赖要求。依赖安装禁用了生命周期脚本，未执行测试、类型检查、lint、构建、运行或部署；模板中的历史验证结果不作为当前版本的验证记录。

升级后请先手动执行 `pnpm install --frozen-lockfile`，让 `postinstall` 重新生成 Nuxt 类型及配置，再按上方命令依次复测。重点检查 Clerk 登录及现有 runtimeConfig 补丁、Creem 购买回跳及 webhook、Cloudflare Worker 打包；真实登录和支付需使用 building.pub 对应的配置验证。
