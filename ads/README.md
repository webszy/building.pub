# AdsManager

客户端负责 GA4、X Pixel 和授权后的归因，服务端只消费已确认的业务结果。两端共享同一个 X 事件配置和转化回执。**目前仅通过隔离测试，未验证正式 Ads API 权限、真实收数或平台去重。**

## 模块边界与迁移

| 目录 | 作用 |
| --- | --- |
| `shared/` | types 统一类型，events 事件名、回执与 X 标签解析，attribution 归因协议，config 公开配置白名单 |
| `client/` | 浏览器入口 index、AdsManager、AttributionManager 和异步 GA4、Pixel 适配器 |
| `server/` | 服务端入口 index、分发管理、DeliveryStore 幂等接口及基于 Web Crypto、fetch 的 OAuth 与 X CAPI 适配器 |
| `../app/plugins/analytics.client.ts`、`../app/utils/site-ads.ts` | Nuxt 路由、页脚授权、偏好同步和归因绑定 |
| `../server/services/ads.ts` | Cloudflare 运行环境检查、waitUntil、D1 幂等与订单归因 |
| `../drizzle/0004_ads_attribution.sql` | 独立广告表和索引，不改变用户、投稿或支付表 |

迁移时复制整个 ads 目录。框架层分别导入 client/index 和 server/index，不要从客户端导入 server。构建阶段用 adsConfig(env) 生成公开白名单，仅序列化返回值。密钥只从服务端环境读取。替换路由和 CMP 绑定，为服务端实现原子 claim、finish 以及每次请求前的授权复查。纯静态站可只用 client，可信转化另需后端。

```ts
import { AdsManager, type AdsConfig, type Consent, type ConversionReceipt } from './ads/client/index'

const ads = new AdsManager()
export function mount(config: AdsConfig, consent: Consent) {
  ads.init({ ...config, consent })
  ads.pageView({ path: location.pathname, title: 'Products' })
}
export function changeConsent(consent: Consent) {
  ads.setConsent(consent)
  ads.pageView({ path: location.pathname })
}
export function submitted(receipt: ConversionReceipt) {
  ads.track('submit_product', receipt)
}
```

只在浏览器挂载后调用 mount。SSR 调用 init、track、pageView 为空操作。在 SPA 导航确认或页面就绪后调用 pageView，连续相同路径及仅 query、hash 变化不重复，A → B → A 计三次。Nuxt 使用公开路径生成安全标题，初始引荐只保留来源站点。

新增事件时更新 shared/types、shared/events、公开 ID 白名单及映射。新增客户端平台实现 Provider 的启用条件、用途、可选过滤、异步初始化、授权切换和同步分发，再加入默认列表或向 init 注入完整列表。新增服务端平台沿用回执和授权检查，按目的地隔离幂等键。业务页面只调用 AdsManager。

## 默认分发与业务事实

| 事件 | GA4 | X Pixel | X CAPI | 触发与去重依据 |
| --- | --- | --- | --- | --- |
| page_view | page_view | 首次基础访问，后续页面事件 | 关 | 首次挂载和路径变化 |
| project_card_click | 同名，item_id | 关 | 关 | Discover 卡片打开作品的实际点击 |
| builder_view | 同名，item_id | 关 | 关 | 前台显示已公开 Builder 详情 |
| view_product | view_item | 开 | 关 | 成功显示已发布或精选项目 |
| outbound_click | 同名 | 开 | 关 | 目录和详情页官网链接，仅传产品 slug |
| sign_up | 同名 | 开 | 开 | 已验证 Clerk 会话和后台创建时间，首次同步插入成功，服务端生成独立 UUID |
| login | 同名 | 按 ID | 关 | Clerk 登录尝试与当前 session 匹配且同步成功 |
| submit_product | 同名 | 开 | 开 | 服务器 pending 回执中的 id 和 submittedAt |
| begin_checkout | 同名 | 开 | 可选 | 新建且持久化结账成功，使用 checkout- 加本地订单号，幂等重放不再触发 |
| purchase | 同名 | 开 | 开 | 以本地订单号及 paidAt 为准，服务端仅在验签、到账校验及 Webhook processed 后处理 |

注册按新 Clerk 账户创建后 10 分钟内首次成功写入本地用户表计数。已有账号首次同步、延迟同步或先经其他接口建档可能漏报。重复同步不重新生成转化。支付回跳只读所属订单状态，paid 才上报，浏览器不传金额。服务端仅对当前支持的 USD 订单传经付款流程校验的订单快照金额。定价入口仍下线。没有可从浏览器提交任意转化的 API。

## 授权、归因和数据保留

- 首访 Cookie 卡片和页脚 Privacy choices 共用一份状态。卡片延迟约 3 秒显示，授权状态在客户端初始化时立即恢复。SSR 从 Cloudflare 原始请求的 `cf.country` 读取国家代码，只向客户端传递两项默认值。仅 `shared/consent.ts` 的已审核地区可按用途例外开启，目前名单为空。未知地区、读取失败、旧版或损坏记录均关闭可选追踪。地区默认值仅适用于没有记录的首次访问，不能覆盖主动拒绝。
- 浏览器 localStorage 的 `building.pub:consent:v1` 仅保留最近一次明确选择，包含 `savedAt`（毫秒）、`policyVersion`、`scope`、`analytics` 和 `advertising`，不写 D1。存储键与政策版本独立，重大政策调整时递增 `policyVersion`，不要更换键。GA4、Pixel、CAPI 启用组合变化时自动重新征求选择。关闭卡片不写记录，存储失败时只在当前页面会话生效。清除本地数据后将重新询问。
- 页脚 Privacy choices 分别控制站内统计（含已启用的 GA4）和 X，默认拒绝。未授权事件直接丢弃，授权后只重新评估当前页面和产品。GA4 拒绝广告存储、广告用户数据和个性化，关闭 Google Signals。撤回停止分发、清空队列和对应去重记录。已发送数据和第三方 Cookie 需要另按平台规则处理。
- 广告授权后在当前落地页读取 twclid、utm_source、utm_medium、utm_campaign、utm_content、utm_term。使用 Secure、SameSite=Lax、Path=/ 的第一方 `__Host-bp_attribution` Cookie，最多 7 天。新 Click ID 替换旧归因，普通导航不延长旧点击。离开落地页后才授权可能无法恢复原参数。扩展 Click ID 请更新 shared/attribution 的键和校验规则。
- 归因只能作为匹配线索，不能证明注册或支付。只把 twclid 用作 X CAPI 匹配字段，不哈希。无有效点击跳过。UTM 保留在第一方归因上下文，不提交给 CAPI。未采集邮箱、电话、IP 或 UA 作匹配。新增邮箱或手机号匹配前须另行确认授权，并按 [X 匹配规范](https://docs.x.com/x-ads-api/measurement/web-conversions) 规范化后做无盐 SHA-256。禁止把个人信息写进 UTM。
- X 脚本会读取当前 URL。仅放行安全路径字符、有效归因参数及订单 UUID，遇到 hash、搜索、投稿预填和其他未允许参数的页面或引荐页会跳过。GA4 手动页面地址剔除 query 和 hash。
- 结账成功时把获授权的 cookie token、twclid 和到期时间关联到订单。Webhook 不依赖浏览器在线。撤回清除 Cookie，并通过同源 `POST /api/ads/revoke` 删除相关订单归因、写入短期撤回标记，阻止在途任务重试。接口只接受随机撤回令牌。撤回网络请求最多 3 次，最终失败会在页脚提示。断网、直接清 Cookie 或未能送达的撤回可能使已有服务端关联持续到期。已经发出的请求无法撤回。
- 到期按时间立即拒绝使用。D1 在后续广告任务中清理过期行，无流量或停用时物理删除会延后。若要求定点删除，需另外安排定时清理。客户端每平台最多保留 100 个转化标识，24 小时有效，后续写入淘汰。服务端幂等标识保留 24 小时，不含 Click ID。上线前补全隐私政策。

## 平台与凭据配置

### 1. 环境开关

复制 [环境模板](../.env.example) 所需项到实际环境文件。开关只接受 true。构建阶段读取 ADS_ENABLED、ADS_DEBUG、GA4_ENABLED、GA4_MEASUREMENT_ID、X_PIXEL_ENABLED、X_PIXEL_ID、各 X_PIXEL_*_EVENT_ID 和 X_CAPI_ENABLED。改动后重新构建。构建时需 APP_ENVIRONMENT=production。若 APP_ENVIRONMENT 仅在 Wrangler vars 中提供，在 .env.production 设置 ADS_ENVIRONMENT=production 供构建读取，避免将同名 Worker 变量重复配置为 Secret。构建时已有 APP_ENVIRONMENT 时它优先。另需正式 origin 等于 public.siteUrl、非开发测试环境及对应授权。CAPI 还检查 Worker APP_ENVIRONMENT 和 X_CAPI_ENABLED。缺凭据时跳过 CAPI，不影响客户端。开发模式 ADS_DEBUG=true 只显示本地分发，生产 debug 仍会真实发送。

GA4_EVENTS 和 X_PIXEL_EVENTS 是独立逗号分隔白名单，未设置时允许所有已映射事件。X_CAPI_EVENTS 为服务端白名单，默认 sign_up,submit_product,purchase，可加入 begin_checkout。仅四个服务端可信触发点接入 CAPI。无效或未配置 X 事件 ID 跳过。客户端开关不控制 CAPI，单独启用 CAPI 仍需 X_PIXEL_ID 和对应事件配置。

### 2. GA4 与 X Ads 后台

GA4 按 [官方手动统计指南](https://developers.google.com/analytics/devguides/collection/ga4/views) 配置 G- 开头的 Web Measurement ID，关闭增强型衡量中的历史变化页面统计。检查自动出站点击、站内搜索和表单采集，避免重复或自动发送完整网址。代码使用 gtag.js，禁用自动 page_view，无 GTM 容器。

在 X Ads 的 Tools → Events Manager 创建或选择 Pixel。为各转化建立代码事件，两端复用同一条事件，避免再建重复 URL 规则。将基础代码的 Pixel ID 填入 X_PIXEL_ID，把完整 `tw-<pixel>-<event>` 填入 `X_PIXEL_<大写统一名称>_EVENT_ID`。基础 config 记录首次符合条件的访问，SPA 后续切页另配 X_PIXEL_PAGE_VIEW_EVENT_ID。即使过滤手动页面事件，加载基础 Pixel 仍可能记录首次访问。需完全关闭请关闭 X_PIXEL_ENABLED。

REST 使用 [X Web Conversions](https://docs.x.com/x-ads-api/measurement/web-conversions) 的 v12 POST 路径 `https://ads-api.x.com/12/measurement/conversions/<pixel>`。Pixel 使用完整标签，REST event_id 使用同一标签最后一段。两端 conversion_id 完全一致，不从浏览器另造 ID。版本见 [Ads API Versions](https://docs.x.com/x-ads-api/fundamentals/versioning)。

### 3. API 权限与 Worker Secrets

1. 按 [官方申请流程](https://docs.x.com/x-ads-api/getting-started/step-by-step-guide) 开通开发者账号和 App，每个 App 单独申请 Ads API。Conversion Only 可用于转化读写，Standard 也涵盖该能力。获批后重新授权或生成用户令牌。令牌对应用户需具备目标广告账户 AD_MANAGER 或 ACCOUNT_ADMIN 权限。
2. 按 [Ads API 认证指南](https://docs.x.com/x-ads-api/fundamentals/making-authenticated-requests) 新应用设置 X_CAPI_AUTH=oauth2，使用带 ads.read 和 ads.write 的 OAuth 2.0 用户访问令牌，填入 `NUXT_X_CONVERSION_API_ACCESS_TOKEN`。仅在新变量不存在时兼容旧名 `X_CAPI_ACCESS_TOKEN`。新变量留空会停用认证。应用自身的 app-only Bearer 不适用。模块消费现有令牌，未托管 OAuth 登录或刷新，过期前由运营侧更新。
3. 已启用 OAuth 1.0a 的存量应用可设置 X_CAPI_AUTH=oauth1，另配 X_CAPI_CONSUMER_KEY、X_CAPI_CONSUMER_SECRET、X_CAPI_ACCESS_TOKEN_SECRET。每次请求以 Web Crypto 重新签名。官方计划 2027-03-31 停用该认证方式，请提前迁移。
4. 只在受保护的 Worker Secrets 设置认证材料。项目部署脚本读取未提交的 .env.production，也可以用 `pnpm exec wrangler secret put NUXT_X_CONVERSION_API_ACCESS_TOKEN` 等交互式录入。避免下一次部署用旧值覆盖。不要写入 public、NUXT_PUBLIC_*、日志、SQL、Git 或测试快照。
5. 先审核并应用 0004 迁移，再开启 CAPI。项目的 db:deploy 命令会写远端 D1，须单独授权。回滚可直接关闭 Worker 的 X_CAPI_ENABLED，保留幂等表直到记录到期，按需重新构建以同步页脚和客户端配置。

## 可靠性与诊断

使用 Nitro event.waitUntil，独立于业务事务，不引入 Queues。D1 主键原子抢占，只有赢得写入的任务可以调用 X。重试保持原始时间、内容和 ID，每次重新检查授权。模块采用 1 小时本地补发上限，超期不补发，该上限不代表 X 保证的去重窗口。SDK 加载队列每平台 50 条，超时 10 秒。

XCapi.send 支持同一 Pixel 的 1 至 100 条事件，调用方须先逐条完成幂等抢占并提供整批授权复查。当前业务逐条发送。单次超时 4 秒，网络错误、408、429、5xx 最多尝试 3 次。等待超过 3 秒的限流指示会停止当前任务。重定向不跟随，其他明确失败不重试。HTTP 200 且 conversions_processed 等于批次数才记 sent，部分成功或响应不明记 uncertain，不整批重发。日志仅包含事件名、状态、次数和 HTTP 码。检查 ads_deliveries 的状态和次数即可诊断，不导出用户数据。

waitUntil 无持久重放保障。进程中断、结账关联写入晚于极快的支付回调、网络长期异常都可能漏报。claimed 状态不自动重新发送。跨设备或存储清空也可能重复。需要更高可靠性时再评估事务 Outbox 或队列。广告数据不可作为订单账本。

## 验证

本地测试使用隔离数据库、模拟 SDK、拦截外网的 workerd，禁止向正式平台模拟转化。

```sh
node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/ads.test.mjs scripts/ads-capi.test.mjs scripts/login-panel.test.mjs
pnpm typecheck
NUXT_X_CONVERSION_API_ACCESS_TOKEN=bp_test_capi_token X_CAPI_CONSUMER_KEY=bp_test_capi_key X_CAPI_CONSUMER_SECRET=bp_test_capi_secret X_CAPI_ACCESS_TOKEN_SECRET=bp_test_capi_token_secret pnpm build
node scripts/check-ads-production.mjs
pnpm design-system:check-production
```

1. 本地开启 debug，分别切换两项授权。检查拒绝时无 SDK、无归因 Cookie，开发环境无真实请求。
2. 正式配置后用真实 X 广告链接进入，在落地页授权，观察 Cookie 有效期和字段名，不复制值。检查首页 → 目录 → 详情和 hash 变化的页面数，配合 GA4 实时报告和 [X Pixel Helper](https://business.x.com/en/help/troubleshooting/faqs-about-pixels)。
3. 用真实的新账号注册或完成投稿，核对服务端回执和 Pixel 的 conversion_id，检查对应 D1 状态及 Events Manager 的 Recent Activity、诊断和去重。分别停用 Pixel 和 CAPI 验证另一端。服务端返回 sent 不能证明平台最终归因。
4. 恢复真实定价入口后再做合法订单联调。确认 Webhook 处理后才有 purchase，刷新回跳不重复，撤回后未付款订单关联删除。重复通知、伪造签名、限流和请求失败仅在隔离测试中验证。
