# building.pub v0 Backend Fix Round 1 回归测试

测试日期为 2026-11-07，时区为 Asia/Shanghai。测试对象为 `/Users/apple/Desktop/Project/building.pub` 当前工作区。

## 1. Executive Summary

**Ready for Submit Three-Step Integration 为 NO。**

P1-02 的请求身份、表单归属和操作互斥已经通过针对当前页面函数的受控测试。P2-01 的绑定缺失、名称错误及限流异常均会停止抓取，配置模板和部署预检查也已补充对应检查。

P1-03 的原始实体样本已经通过真实 workerd 验证，但完整的 HTML 字符引用语义仍有失败。P2-02 已经实现读取期间的实际字节上限，仍有两个响应问题。Metadata 超限返回 400，Node/H3 超限时销毁请求导致客户端收到 ECONNRESET。这些结果使本轮验收门槛尚未满足。

| Issue | 总体结果 | 主要依据 |
|---|---|---|
| P1-02 Admin 审核请求乱序 | **Verified Fixed** | 现有 8 项 Session 测试通过，另对当前页面函数执行 11 组受控场景并捕获审批 ID 与 body |
| P1-03 HTMLRewriter 实体解码 | **Not Fixed** | 原始样本与一次解码通过，扩展实体语义有 4 组失败，Node fallback 和真实 workerd 均复现 |
| P2-01 Metadata 限流绑定缺失 | **Verified Fixed** | Node handler、已构建 Workers 路径及配置检查通过，缺失或异常时目标 Fetch 为 0 |
| P2-02 请求体大小限制绕过 | **Not Fixed** | 字节限制生效，Metadata 的 413 契约和 Node/H3 的可读错误响应仍失败 |

现有测试最终为 **199 tests、36 suites、199 passed、0 failed、0 skipped**。Typecheck、Build 和 Drizzle 检查通过。Lint 仍有 **4 个错误**，均能对应到原审查报告中的既有错误位置。

针对本轮修复及相关模块另执行了 186 个临时检查，164 项 PASS、22 项 FAIL。失败断言聚合为第 6 节的三个修复相关问题。另有两项专门用于重新确认 `base href` 和非 UTF-8 旧问题的观察，不计入这 186 项。正式测试文件保持原样。

本轮没有确认新的可利用 P0。原 P1-03 的完整验收仍未通过。新发现的 Node/H3 连接重置属于当前 Body Guard 的运行时问题。由于仓库没有 commit，也缺少 Round 1 修复报告，本报告以当前代码和复现实验描述问题，提交级别的引入时间仍无法核实。

Project、Submission 和 Users 角色同步的隔离冒烟测试通过。真实 Clerk 会话、浏览器交互及 Cloudflare 线上分布式限流仍需独立验收。

## 2. Test Environment

### 2.1 基线与文档

| 项目 | 实际状态 |
|---|---|
| Git 分支 | `main` |
| Git 历史 | 尚无 commit，`git log -3 --oneline` 退出码为 128 |
| 工作区 | `.env.example` 为预先存在的 AM 状态，其余大量文件为 untracked |
| `git diff --stat` | 只显示已跟踪 `.env.example` 的既有差异，无法表示本轮修复的完整差异 |
| 原始审查报告 | 存在，已重新阅读四项问题、相关历史结论和验证限制 |
| Round 1 修复报告 | `_docs/building-pub-v0-backend-fix-round1.md` 不存在，文档对照标记为 **BLOCKED** |
| 当前回归报告 | 开始时不存在，本轮创建 |
| CodeGraph | 没有 `.codegraph/`，工具发现也没有 CodeGraph MCP，按当前 AGENTS.md 的无索引规则使用直接检索 |
| 源码变更保护 | 测试前记录 app、server、shared、scripts、配置、Migration 和文档的 SHA-256，检查期间基线文件无变化 |

修复内容的判断来自当前实现与测试。原始报告保留于工作区。[原始审查报告](/Users/apple/Desktop/Project/building.pub/_docs/building-pub-v0-backend-review.md:1)

### 2.2 工具与运行时

| 项目 | 版本或方式 |
|---|---|
| Node.js | `v24.18.0` |
| pnpm | `11.24.0` |
| Nuxt | `4.6.4` |
| Vue | `3.5.45` |
| Drizzle ORM | `0.45.2` |
| H3 | `1.15.11`，真实 `createApp()` 与 `toNodeListener()` |
| Wrangler | `4.114.0` |
| Miniflare | `4.20260722.0` |
| workerd | `1.20260722.1` |
| Workers compatibility date | `2026-07-28` |
| Workers API 回归 | 导入本轮 `.output/server/index.mjs`，在隔离 Miniflare 中执行已构建 Nitro Worker |
| Metadata 上游 | Node 使用 Mock fetch，Workers 使用 Miniflare outboundService，全部返回受控 HTML |
| 数据库 | 现有测试的内存 SQLite，加本轮独立 `:memory:` SQLite 与 D1 接口适配器 |

本轮内存库通过只读读取现有本地 SQLite 的建表与索引定义来初始化，然后写入合成 Project、Builder、User 和 Submission 测试数据。生产和开发持久化数据均没有用作写入目标。被读取的本地数据库主文件 SHA-256 在读取前后相同。

隔离数据库检查执行了当前 API handler、Drizzle D1 adapter、Service 和共享校验器。SQLite 适配器与真实 Cloudflare D1 的差异列于第 7 节。

### 2.3 Clerk 与安全边界

- `.env.development` 对应的构建条件启用 Clerk，Typecheck 在此配置下通过。
- `.env.production` 对应的构建条件关闭 Clerk，本次 Build 和已构建 Worker 测试覆盖该配置。
- Auth 冒烟使用 Mock `event.context.auth` 和 Mock Clerk Backend，角色来自隔离内存库的 `users.role`。
- 所有审核前端操作只捕获 Mock 请求。现有审核 Service 测试使用测试自建内存库。
- Miniflare API 测试没有持久化 D1 绑定，目标网站请求全部由 outboundService 截获。
- 本轮正式文件写入范围为本报告。辅助脚本和日志保存在 `/tmp/building-pub-regression-round1/`。

本轮未执行生产 Migration、远端数据库写入、真实审批、真实用户角色修改、Clerk 配置修改或部署。

### 2.4 官方语义依据

通过 agent-reach 的网页读取路径获取了 WHATWG HTML 字符引用规则、Cloudflare HTMLRewriter、Rate Limiting Binding 和 Workers Best Practices。原文临时保存在测试日志目录。

参考地址为以下官方资料。

```text
https://html.spec.whatwg.org/multipage/parsing.html#character-reference-state
https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/
https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
https://developers.cloudflare.com/workers/best-practices/workers-best-practices/
```

HTMLRewriter 的文本分块通过真实运行时另行验证。Rate Limiting Binding 的计数按 Cloudflare location 近似执行，本轮没有对线上计数精度或跨位置行为作测试。

## 3. Fix Verification

| Issue | Result | Evidence | Remaining Risk |
|---|---|---|---|
| P1-02 | **Verified Fixed** | 请求序号过滤旧详情，formOwnerId 校验对象归属，action 锁阻止切换及重复操作，当前页面函数 11/11 PASS | 浏览器点击、键盘和真实网络环境为 NOT RUN |
| P1-03 | **Not Fixed** | 原始样本、分段文本、双重编码通过，4 组实体语义 FAIL | 解码表不完整，大小写与数字实体规则不完整 |
| P2-01 | **Verified Fixed** | 缺失、改名、错误形状、抛异常均拒绝抓取，生产和开发运行标记下均成立，模板与部署检查通过 | Cloudflare 实际 Binding 及分布式计数为 NOT RUN |
| P2-02 | **Not Fixed** | 实际 UTF-8 字节限制和提前停止通过，Metadata 400 与 Node/H3 ECONNRESET 失败 | 见 F-02、F-03，中断流错误分类也仍需明确 |

### 3.1 当前修复确实存在

Admin 页面已接入 `createAdminReviewSession()`。`open()` 递增请求序号并重置表单，`applyDetail()` 检查当前请求和 Submission ID，`beginAction()` 检查 detail、selectedId 与 formOwnerId 一致。审批函数先取得稳定 ID，再构造普通对象 body，然后执行请求。[Session 实现](/Users/apple/Desktop/Project/building.pub/app/utils/admin-review-session.ts:85) [页面操作入口](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:149)

Parser 现在在 `collector.collected()` 中统一解码，fallback 的属性读取保留原文，因此一次字符引用解码发生在采集结束之后。剩余语义问题集中在 `decodeHtmlEntities()`。[统一解码](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:112) [解码器](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:247)

Metadata 缺失 limiter 时会抛出 SERVICE_UNAVAILABLE，API 在解析 Body 和执行 Fetch 前调用限流。模板包含 `METADATA_RATE_LIMITER`，部署预检查会检查名称、namespace 和 30/60 配置。[限流实现](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:23) [API 顺序](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:15) [配置模板](/Users/apple/Desktop/Project/building.pub/wrangler.jsonc.example:27) [部署检查](/Users/apple/Desktop/Project/building.pub/scripts/check-deployment.mjs:15)

四个写入口都已改为 `readLimitedJson()`。共享工具逐块累计 `Uint8Array.byteLength`，超限立即抛错，JSON 解析发生在读取结束之后。[流读取](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:17) [Submission 入口](/Users/apple/Desktop/Project/building.pub/server/api/submissions/index.post.ts:14) [Approve 入口](/Users/apple/Desktop/Project/building.pub/server/api/admin/submissions/[id]/approve.post.ts:13) [Reject 入口](/Users/apple/Desktop/Project/building.pub/server/api/admin/submissions/[id]/reject.post.ts:13)

## 4. Regression Test Results

### 4.1 项目现有检查

已先检查 package.json，以下五个要求命令均存在。[命令定义](/Users/apple/Desktop/Project/building.pub/package.json:5)

| 命令与执行条件 | 状态 | 退出码 | 实际结果 |
|---|---|---|---|
| `pnpm test:unit`，默认沙箱 | **BLOCKED** | 1 | 199 tests，198 pass，1 fail，原生测试启动本机监听端口时出现 EPERM |
| `pnpm test:unit`，允许隔离运行时启动后重跑 | **PASS** | 0 | 199 tests，36 suites，199 pass，0 fail，0 skipped |
| `pnpm typecheck` | **PASS** | 0 | 开发配置检查通过 |
| `pnpm lint` | **FAIL** | 1 | 4 errors，0 warnings |
| `pnpm build` | **PASS** | 0 | Cloudflare module 构建完成，Clerk 构建条件关闭 |
| `pnpm db:check` | **PASS** | 0 | Drizzle 快照链检查通过 |

首次原生测试的 EPERM 属于测试环境阻塞。重跑完整测试后该项通过，最终单元测试结果采用 199/199。没有跳过原生测试。

原审查记录为 181 项测试。当前为 199 项，净增加 18 项。新增文件及新增覆盖如下。

| 测试位置 | 当前新增覆盖 | 数量 |
|---|---|---|
| [admin-review-session.test.ts](/Users/apple/Desktop/Project/building.pub/app/utils/admin-review-session.test.ts:18) | 乱序、关闭、切换、互斥、失败重试、身份不一致和成功清理 | 8 |
| [request-guards.test.ts](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.test.ts:8) | 空与非法 JSON、无效 UTF-8、流提前停止、Emoji 字节数、声明长度提前拒绝 | 4 |
| [write-body-limit.test.ts](/Users/apple/Desktop/Project/building.pub/server/api/write-body-limit.test.ts:79) | 审核入口源码断言、审核上限、Submission handler | 3 |
| [parser.workers.test.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.workers.test.ts:93) | 真实 HTMLRewriter 与 fallback 对比 | 1 |
| [check-deployment.test.mjs](/Users/apple/Desktop/Project/building.pub/scripts/check-deployment.test.mjs:29) | 限流配置校验 | 1 |
| [metadata.test.ts](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:195) | 标题拼接后仅解码一次 | 1 |

Metadata 原有的限流和 API 测试也已调整。当前 API 测试明确断言超限为 400，这与本轮要求的 413 有差异，见 F-02。

### 4.2 临时定向验证统计

| 组别 | 执行项 | PASS | FAIL | 方式 |
|---|---|---|---|---|
| Admin 当前页面函数 | 11 | 11 | 0 | 提取当前 script setup，保留实际 Session、Vue refs 和页面操作函数，Mock 网络与列表刷新 |
| Node handler 与配置 | 67 | 62 | 5 | 实际四个 handler、真实 Web Streams，Mock limiter、Fetch 和禁止写入的 D1 哨兵 |
| workerd 本轮目标检查 | 58 | 49 | 9 | 14 项实体、36 项已构建 API Body、8 项已构建 API 限流 |
| Node/H3 HTTP | 24 | 16 | 8 | 实际回环 HTTP 请求及 H3 Node adapter |
| 跨模块冒烟 | 26 | 26 | 0 | 隔离内存库、实际 Drizzle/Service/API、Mock Clerk 与前端 useFetch |
| 合计 | 186 | 164 | 22 | 相同根因在不同 Runtime 和输入中有重复断言 |

临时脚本逐项捕获断言并保存 JSON，脚本运行完成的退出码为 0。表中的 PASS/FAIL 取自逐项断言结果。它们与正式 `pnpm test:unit` 的测试计数分别记录。

### 4.3 Test A — Admin 审核状态

| 场景 | 状态 | 观察 |
|---|---|---|
| A 后返回，B 先返回并被编辑 | **PASS** | A 被忽略，审批路径为 B，body.name 为 Edited B |
| A 先返回，B 后返回 | **PASS** | 等待 B 期间 detail 为空，B 返回后建立正确归属 |
| 连续 A/B/C，按 C/B/A 返回 | **PASS** | 最终 selectedId、detail.id、formOwnerId 均为 C |
| 详情加载时关闭面板 | **PASS** | 旧响应不能重新填充或打开面板 |
| 详情加载时切换 Tab | **PASS** | 旧响应失效，选中项和表单清空 |
| 详情失败后重新打开 | **PASS** | 清除旧错误，重新加载当前条目 |
| Approve 双击、随后 Reject | **PASS** | 只产生一个操作请求 |
| 审核期间切换条目、关闭或切 Tab | **PASS** | action 锁保持当前 Submission |
| Approve/Reject 超时或拒绝 Promise | **PASS** | 保留同一条目的表单和错误，允许重试 |
| 成功后刷新列表 | **PASS** | 调用 refresh，成功后清空面板 |
| 审核成功、列表刷新失败 | **PASS** | 保留已成功操作结果，结束 action，未重复写请求 |
| detail 与 formOwnerId 人为不一致 | **PASS** | Approve/Reject 都不发请求 |

表中部分行为由同一个组合场景覆盖，因此行数与 11 个临时场景的数量不同。

当前页面函数捕获到的请求示例为以下内容。

```text
selectedId = B
detail.id = B
formOwnerId = B

POST /api/admin/submissions/B/approve
body.name = Edited B
body.websiteUrl = https://b.example
```

加载期间允许 detail 为 null。详情存在时，测试要求其 ID 与选中项一致。操作目标和表单归属在发请求前再次校验。[动作校验](/Users/apple/Desktop/Project/building.pub/app/utils/admin-review-session.ts:93) [Approve 快照](/Users/apple/Desktop/Project/building.pub/app/pages/admin/projects.vue:161)

### 4.4 Test B — HTML Entities 与 Metadata

以下 14 个场景同时对比 Node fallback 和真实 workerd HTMLRewriter。两条路径在这些输入上的输出一致，其中 4 项的一致输出仍违反预期语义。

| 场景 | 状态 | 实际结果 |
|---|---|---|
| 原始 Title、Description、OG Image、Canonical、Favicon 样本 | **PASS** | `Tom & Jerry 🚀`，查询参数为 `a=1&b=2` |
| 十进制数字实体 | **PASS** | `&#84;&#111;&#109; &#128640;` → `Tom 🚀` |
| 十六进制数字实体 | **PASS** | 大小写 x 和合法 Unicode code point 正确 |
| 原始中文、日文、重音字母与 Emoji | **PASS** | 内容保留 |
| 真实原生解析器的一字节输入流 | **PASS** | 分段实体拼接后正确解码 |
| 双重编码文案与资源 URL | **PASS** | `&amp;amp;` → `&amp;`，一次解码 |
| 未知实体及无数字的非法实体 | **PASS** | `&unknown;`、`&#xZZ;` 保持原文 |
| 普通 Meta、空 OG 和无图回退 | **PASS** | 使用普通 title/description，imageUrl 为 null |
| OG 优先和 Twitter fallback | **PASS** | 优先级和相对 URL 正确 |
| 空文档 | **PASS** | 稳定的 null 字段与根 Favicon 候选 |
| 常见命名实体 | **FAIL** | `&copy;`、`&eacute;`、`&euro;` 等保持编码原文 |
| HTML 允许的无分号字符引用 | **FAIL** | `&amp `、`&#169 ` 未解码 |
| 命名实体大小写 | **FAIL** | 无效 `&Amp;`、`&Nbsp;` 被错误解码 |
| 无效数字实体及兼容替换 | **FAIL** | null、surrogate、越界与 C1 替换不符合 HTML 规则 |

原有 Metadata Service 测试中的 OG、Twitter、普通 Meta、重定向、禁止地址跳转、3 次跳转上限、非 HTML、512 KiB 截断、超时和公开错误结构均通过。[现有 Service 测试](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:36)

Metadata Fetch 在已构建 Workers 中也执行成功，受控上游返回 `<title>Worker &amp; integration</title>` 后接口返回 200。

### 4.5 Test C — 限流

| 场景 | 状态 | 响应 | 目标 Fetch |
|---|---|---|---|
| Binding 存在且 success=true | **PASS** | 200 | 1 |
| success=false | **PASS** | 429 / RATE_LIMITED | 0 |
| Binding 缺失 | **PASS** | 503 / SERVICE_UNAVAILABLE | 0 |
| Binding 改名为 OTHER_LIMITER | **PASS** | 503 / SERVICE_UNAVAILABLE | 0 |
| 对象缺少 limit 或 limit 非函数 | **PASS** | 503 / SERVICE_UNAVAILABLE | 0 |
| limit 抛异常 | **PASS** | 503 / SERVICE_UNAVAILABLE | 0 |
| limit 返回 null | **PASS** | 503 / SERVICE_UNAVAILABLE | 0 |
| 返回空对象或非布尔 truthy success | **PASS** | 429 / RATE_LIMITED | 0 |
| 已构建 Worker，production/development 标记，缺失/错误/拒绝/异常 | **PASS** | 8 个场景分别为 503 或 429 | 全部为 0 |
| 部署配置正确 | **PASS** | 不报告 limiter 缺失 | 不适用 |
| 部署配置缺失、改名、宽松额度、缺 namespace | **PASS** | 报告 limiter 配置问题 | 不适用 |
| 本机及 example 的绑定名称与 30/60 一致 | **PASS** | 与 API 读取名称一致 | 不适用 |
| Cloudflare 线上实际连续计数、跨位置精度 | **NOT RUN** | 使用 Mock Binding 的测试没有覆盖该项 | 不适用 |

当前限流函数没有依赖 NODE_ENV 或 APP_ENVIRONMENT 放行的分支。Workers 测试包装器只在临时环境注入 Binding 和环境标记，生产代码不包含这些测试入口。[限流拒绝逻辑](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:23)

### 4.6 Test D — Body 大小和解析

| 接口 | 上限 |
|---|---|
| Metadata POST | 8,192 bytes |
| Submission POST | 8,192 bytes |
| Admin Approve POST | 16,384 bytes |
| Admin Reject POST | 16,384 bytes |

上限来自当前源码常量。[Metadata 上限](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:8) [Submission/Review 上限](/Users/apple/Desktop/Project/building.pub/shared/submissions.ts:15)

| 场景 | Node handler Mock | 已构建 workerd | Node/H3 HTTP |
|---|---|---|---|
| 正常小型 JSON | **PASS**，通过 Guard 并进入后续处理 | **PASS**，Metadata 200，缺 DB 的 Submission 503，匿名审核 401 | **PASS**，相同下一层状态 |
| Body 恰好等于上限 | **PASS**，未被 Guard 错误拒绝 | **PASS** | **PASS** |
| 超出 1 byte | Metadata **FAIL** 400，其余 **PASS** 413 | Metadata **FAIL** 400，其余 **PASS** 413 | 四接口 **FAIL**，ECONNRESET |
| 数倍超限、无 Content-Length | Metadata **FAIL** 400，其余 **PASS** 413，读取提前结束 | Metadata **FAIL** 400，其余 **PASS** 413 | 四接口 **FAIL**，chunked 请求 ECONNRESET |
| 声明长度小于实际超限大小 | Metadata **FAIL** 400，其余 **PASS** 413 | 相同结果，测试包装器设置 Web Request 声明值 | **NOT RUN**，未发送有歧义的原始 HTTP framing |
| 声明长度大于上限、实际 Body 很小 | Metadata **FAIL** 400，其余 **PASS** 413，读取 0 bytes | 相同结果 | **NOT RUN** |
| 声明值大于实际但仍在上限内 | **PASS**，按实际 Body 解析 | **NOT RUN** | **NOT RUN** |
| 中文和 Emoji 的正常 JSON | **PASS** | 独立 Unicode 解析通过，四写接口的正常中文 JSON **NOT RUN** | **NOT RUN** |
| Emoji 实际字节超限 | Metadata **FAIL** 400，其余 **PASS** 413 | 相同结果 | **NOT RUN** |
| 空 Body | 四接口 **PASS** 400 | 四接口 **PASS** 400 | 四接口 **PASS** 400 |
| 非法 JSON | 四接口 **PASS** 400 | 四接口 **PASS** 400 | 四接口 **PASS** 400 |
| 无效 UTF-8 | 四接口 **PASS** 400 | **NOT RUN** | **NOT RUN** |
| 读取中途抛异常 | **PASS**，安全拒绝，Fetch/数据库调用为 0 | **NOT RUN** | **NOT RUN** |

Node handler Mock 对合法 Submission Body 使用禁止写入的 D1 哨兵，因此通过 Guard 后会返回哨兵导致的 500。该检查的通过条件为到达下一层且字节边界正确。正常业务请求的 201 另由第 5 节的隔离数据库测试验证。

中途异常流采用“拒绝请求、没有业务副作用、公开响应没有错误标记或堆栈”的验收标准。当前 Metadata 返回 422 / EXTRACTION_FAILED，另外三个接口返回 500 / INTERNAL_ERROR。任务明确要求非法 JSON 为 400，中途传输错误的具体状态未单独定义，本报告将其分类一致性列为剩余风险。

超大流读取证据如下。超限块被发现后 reader 已取消，后续业务调用为 0。

| 接口 | 输入大小 | 已产生字节 | 状态 | 后续调用 |
|---|---|---|---|---|
| Metadata | 40,960 bytes | 8,704 bytes | 400 | Fetch 0 |
| Submission | 40,960 bytes | 8,704 bytes | 413 | 数据库 0 |
| Approve | 81,920 bytes | 16,896 bytes | 413 | Auth 0，数据库 0 |
| Reject | 81,920 bytes | 16,896 bytes | 413 | Auth 0，数据库 0 |

这里已产生字节包含触发拒绝的最后一块。保留的 chunks 在加总前检查 maxBytes，未将完整超大 Body 读完再执行 `JSON.stringify().length`。

## 5. Cross-Module Smoke Tests

### 5.1 Project 与页面数据

隔离内存库包含 3 个已发布 Project、1 个未发布 Project、1 个独立 Builder 及关联记录。

| 检查 | 状态 | 结果 |
|---|---|---|
| GET `/api/projects` | **PASS** | total=3，pageSize=2 时第一页 2 条 |
| 第二页 | **PASS** | 1 条，pageCount=2 |
| Published 过滤 | **PASS** | 未发布 Project 未返回 |
| 搜索 | **PASS** | Alpha 只返回 Alpha QA |
| Category | **PASS** | Design 只返回 Beta QA |
| Stage | **PASS** | Experiment 只返回 Gamma QA |
| 组合筛选 | **PASS** | Developer Tools + Launched 只返回 Alpha QA |
| 字面 `%` 和无结果 | **PASS** | total=0，pageCount=0 |
| 非法 Stage | **PASS** | 400 / INVALID_QUERY |
| 缺 DB Binding | **PASS** | 503 / SERVICE_UNAVAILABLE |
| Builder 关联 | **PASS** | 返回 Independent QA Builder，实体与 User 独立 |
| Pending 投稿公开性 | **PASS** | 写入 Submission 后公开 total 不增加 |
| HomeGrid 与 Directory API 入口 | **PASS** | 当前两个 setup 均请求 `/api/projects` |
| 核心字段和 Loading/Empty/Error | **PASS** | 在相同 API fixture 下执行两个当前 setup，name、Builder 和状态计算正确 |
| 浏览器 SSR、Hydration、实际交互 | **NOT RUN** | 本轮没有浏览器会话 |

Project 查询的底层服务和 DTO 保持共用。前端状态测试使用当前 script setup 和 Mock useFetch，模板布局及浏览器运行情况仍需后续检查。[Project Service](/Users/apple/Desktop/Project/building.pub/server/services/projects.ts:64) [HomeGrid](/Users/apple/Desktop/Project/building.pub/app/components/home/ProjectGrid.vue:5) [Directory](/Users/apple/Desktop/Project/building.pub/app/components/directory/ProjectDirectory.vue:81)

### 5.2 Clerk、Users 与 Admin

| 检查 | 状态 | 结果 |
|---|---|---|
| 匿名 Admin Projects/Submissions GET | **PASS** | 两个 handler 均返回 401 |
| 普通用户直接调用上述 API | **PASS** | 两个 handler 均返回 403 |
| D1 role=admin 的用户 | **PASS** | 两个 handler 均返回 200 |
| 首次 ensureLocalUser | **PASS** | 创建 role=user |
| 同 Clerk ID 重复同步 | **PASS** | 本地 ID 相同，记录数仍为 1 |
| 管理员资料同步 | **PASS** | 更新 firstName 后 id 与 role=admin 保留 |
| 原有 User Profile 测试 | **PASS** | conflict update 排除 role 和身份字段 |
| 真实 Clerk JWT、Cookie、OAuth、过期会话 | **NOT RUN** | 当前使用 Mock session 和 Backend |
| 启用 Clerk 的生产目标 Build | **NOT RUN** | 本次 `.env.production` 条件关闭 Clerk |

Mock 仅提供身份事实，实际 `requireAdmin()` 仍通过 Service 查询隔离数据库的角色。测试经过当前用户同步 upsert 路径。[Users 同步](/Users/apple/Desktop/Project/building.pub/server/services/users.ts:67) [Admin 授权](/Users/apple/Desktop/Project/building.pub/server/utils/require-admin.ts:8)

### 5.3 Submission

| 检查 | 状态 | 结果 |
|---|---|---|
| 匿名合法 URL，经 Body Guard 到 INSERT | **PASS** | 201，返回真实测试 UUID，内存库保存 pending |
| URL 规范化 | **PASS** | `/app/` 保存为 normalized `/app` |
| 重复 Pending | **PASS** | 409 / ALREADY_PENDING，仍只有一条 |
| 非法 URL | **PASS** | 400 / INVALID_URL，写调用为 0 |
| 超限 Body | **PASS** | handler/内存库检查为 413，写调用为 0 |
| 已发布 URL | **PASS** | 409 / ALREADY_PUBLISHED |
| 原有 Submission Service 测试 | **PASS** | 4 项，包括匿名、重复、重新投稿、审核冲突及访问者限流 |
| Node/H3 超限响应 | **FAIL** | 连接重置，见 F-03 |
| Cloudflare 线上 D1 持久化与审核 | **NOT RUN** | 本轮没有真实业务写入 |
| Submit 三步浏览器流程 | **NOT RUN** | 独立 P1-01，当前仍为 URL 直接投稿 |

原始 P1-01 的实现缺口仍在当前源码中。`/submit` 渲染 Begin，Begin 直接调用 Submission API。这属于独立的后续工作。[Submit 页面](/Users/apple/Desktop/Project/building.pub/app/pages/submit.vue:2) [URL 投稿](/Users/apple/Desktop/Project/building.pub/app/components/submit/submit_begin.vue:55)

## 6. Failed Tests

### F-01 — P1-03 的实体解码仍不符合完整 HTML 语义

**严重度沿用原问题 P1，结论为修复未完整通过。** 原始样本已修复，以下输入仍失败。

| 输入 | 预期 Title | 实际 Title |
|---|---|---|
| `<title>&copy; &eacute; &euro;</title>` | `© é €` | `&copy; &eacute; &euro;` |
| `<title>Tom &amp Jerry &#169 text</title>` | `Tom & Jerry © text` | `Tom &amp Jerry &#169 text` |
| `<title>&Amp; &Nbsp; &AMP;</title>` | `&Amp; &Nbsp; &` | `& &` |
| `<title>&#0; &#55296; &#x110000; &#128;</title>` | `� � � €` | `\u0000 &#55296; &#x110000; \u0080` |

根因是只支持六个命名实体、正则要求分号、统一 lower-case 名称，以及数字转换缺少 HTML replacement 规则。这个解码器被两个 Runtime 共用，因此输出一致仍会发生共同错误。[数字与名称解码](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:247)

复现步骤为在隔离 Miniflare 中调用当前 `parseMetadataHtml()`，将以上 HTML 传入后交给 `buildWebsiteMetadata()`。再以 `parseMetadataHtml(html, null)` 执行 fallback 对照。两条路径均输出表中实际结果。临时脚本中对应 `entities/common named entities` 等四个场景。

影响范围包括 HTML Title、Meta/OG/Twitter 文案和采集属性。常见重音字母、版权及货币符号会保持错误文案，错误实体识别还会改变原文。

建议继续保留 HTMLRewriter，补全按 HTML 文本与属性上下文处理的一次字符引用解码，覆盖命名实体大小写、允许省略分号的规则和数字替换。新增完整语义的断言后再判断库评估需求。本轮没有替换库或修改实现。

当前原生测试只覆盖原始样本、双重编码及 OG 优先三组 HTML，测试范围没有包含上述失败输入。[现有原生样本](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.workers.test.ts:12)

### F-02 — Metadata 超限返回 400，未满足 413 契约

**严重度为 P2，关联 P2-02。**

在正确 limiter 下，发送 8,193-byte JSON、无 Content-Length 的 40,960-byte JSON、声明长度过大或 Emoji 字节超限输入，期望 HTTP 413。Node handler 与已构建 workerd 都返回 HTTP 400 / INVALID_URL，Fetch 为 0。

原因是 API 将 PAYLOAD_TOO_LARGE 和 INVALID_BODY 合并映射为 INVALID_URL，后者固定返回 400。[错误合并](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:20) [状态映射](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/errors.ts:14)

复现步骤为在隔离环境提供允许请求的 Mock limiter，然后 POST 以下结构，将 pad 填充到整个 JSON 的 UTF-8 长度为 8,193 bytes。无 Content-Length 与伪小声明长度均可复现。

```json
{"url":"https://example.com","pad":"..."}
```

预期为 413，实际为以下响应。

```json
{
  "success": false,
  "error": {
    "code": "INVALID_URL",
    "message": "Enter a valid http or https website URL."
  }
}
```

字节限制本身阻止了抓取。当前问题影响客户端区分 Body 超限和 URL 错误的能力，并直接不满足本轮 D2 要求。建议保留稳定 Metadata envelope，同时为 Body 超限提供正确的 413 映射。

现有测试在声明超限和流超限时都明确断言 400，应在后续修复中同步调整测试契约。[声明超限断言](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:530) [流超限断言](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:554)

### F-03 — Node/H3 超限时销毁连接，客户端无法读取错误响应

**严重度为 P2，关联 P2-02，属于本轮新暴露的运行时问题。**

`readLimitedJson()` 在声明超限或流读取超限时调用 `stopRequestBody()`，后者直接执行 `event.node.req.destroy()`。真实 Node/H3 中，此时响应尚未发出，客户端收到 ECONNRESET。[调用位置](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:66) [销毁请求](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:94)

复现步骤如下。

1. 在临时 Node 进程中创建 H3 `createApp()`，接入四个当前 handler，使用真实 H3 helpers。
2. 监听 `127.0.0.1` 的随机端口，为 Metadata 提供 Mock limiter 和 Mock Fetch。
3. 分别向 Metadata/Submission 发送 8,193 bytes，向 Approve/Reject 发送 16,385 bytes，并声明对应的实际 Content-Length。
4. 再向各接口发送四倍上限的 chunked JSON。
5. 使用 `node:http` 读取响应和 error 事件。

8 个超限场景全部得到 ECONNRESET，响应状态和 JSON 均不可读，目标 Fetch 为 0。正常小 Body、恰好上限、空 Body 和非法 JSON 共 16 个场景通过。测试进程没有捕获到额外 uncaught exception。

原生 Workers 路径中 Submission/Approve/Reject 返回正确 413，Metadata 受 F-02 影响返回 400。该问题影响 Node/H3 的本地或服务端使用路径，以及希望显示明确超限错误的客户端。

建议按 Runtime 正确停止消费请求体，并在响应仍可发送时输出错误。通过真实 HTTP 客户端验证 413 和公开 JSON，再确认不继续接收无界 Body。当前 Web Request Mock 没有真实 socket，无法覆盖 `req.destroy()` 的后果。[现有 Mock event](/Users/apple/Desktop/Project/building.pub/server/api/write-body-limit.test.ts:40)

### F-04 — Lint 仍有四个既有错误

| 文件及行号 | 规则 | 当前错误 |
|---|---|---|
| [submissions.test.ts](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:16) | import/no-duplicates | shared/submissions.ts 重复导入，16、17 行分别报告 |
| [metadata/url.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:46) | no-control-regex | 正则包含 `\x00`、`\x1f` |
| [metadata/url.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:81) | no-control-regex | 同类控制字符正则 |

执行 `pnpm lint` 即可复现，预期退出 0，实际退出 1。原审查中的 `metadata.ts` 无用赋值错误已消失，其余 4 个仍存在。本次输出没有出现新增位置的 Lint 错误。

建议在后续独立修复中合并重复导入，并以保留安全过滤行为的方式处理正则规则。本轮保持现有源码和测试文件。

## 7. Environment Limitations

| 项目 | 状态 | 限制 |
|---|---|---|
| Round 1 修复报告对照 | **BLOCKED** | 指定文件不存在 |
| 修复前后 Git diff | **BLOCKED** | 无 commit，修复相关文件大多为 untracked |
| 本机 Miniflare/workerd | **PASS** | 原生解析与已构建 API 已实际运行 |
| 真实 Cloudflare deployed Worker | **NOT RUN** | 本轮没有部署或调用生产业务入口 |
| Cloudflare 实际分布式限流 | **NOT RUN** | Binding 行为以 Mock 提供，未测试线上计数 |
| Cloudflare 实际 D1 写入、并发、故障恢复 | **NOT RUN** | 数据库写入只发生在隔离内存库 |
| 真实 Clerk 登录和会话过期 | **NOT RUN** | Mock Auth/Backend，生产构建条件未启用 Clerk |
| 浏览器 SSR、Hydration、点击和网络面板 | **NOT RUN** | 前端验证限于当前 setup/函数及 Build |
| 公网网站抓取样本 | **NOT RUN** | 使用合成 HTML 和受控上游 |
| 真实 DNS 重绑定或内网可达性 | **NOT RUN** | 本轮没有安全探测外部目标 |
| 原始错误 HTTP Content-Length 的线级处理 | **NOT RUN** | 错误声明长度通过 Mock/Web Request 注入，真实 Node HTTP 仅测试合法 framing |
| 原生 Worker 输入流中途错误 | **NOT RUN** | 中途异常流仅在 Node Web Streams 中执行 |

本地 workerd 能验证原生 HTMLRewriter 与当前构建产物的兼容性。Cloudflare 线上平台、Clerk 控制台配置和生产数据库状态仍是各自独立的验收范围。

## 8. Remaining Risks

### 8.1 本轮修复仍遗留

- P1-03 的命名实体、无分号、大小写和数字实体语义需要继续修复，原始样本通过只覆盖了部分输入。
- P2-02 的 Metadata 413 契约需要补齐，Node/H3 socket 生命周期需要处理。
- 中途传输错误目前使用 422/500。可以安全拒绝并避免副作用，后续需要明确统一的错误分类。
- 审核页面的浏览器实际交互仍需复测，特别是请求进行期间的键盘、表单编辑和列表切换。
- Lint 的四个既有错误仍需清理。

### 8.2 原报告中独立于本轮的事项

| 事项 | 本轮状态 | 观察 |
|---|---|---|
| P1-01 Submit 三步联调 | **NOT RUN**，源码重新核实 | 当前仍为 Begin 直接 URL 投稿，Process/Done 尚未接入 |
| P2-05 base href | **FAIL**，确认旧问题仍存在 | 原生解析将 image.png 解析为 `https://example.com/docs/image.png`，HTML base 指向的正确地址为 `https://cdn.example.com/assets/image.png` |
| P2-06 非 UTF-8 | **FAIL**，确认旧问题仍存在 | ISO-8859-1 的 Café 仍返回 Caf�，当前 Fetch Service 固定 UTF-8 |
| Submission 全局配额与跨表查重竞争 | **NOT RUN** | 本轮未执行新的并发数据库实验 |
| Submission 索引与容量策略 | **NOT RUN** | 没有把 db:check 解释为查询性能验收 |
| Hero 搜索、Builder Mock、图片回退等 | **NOT RUN** | 本轮未进行对应产品交互验收 |
| DNS、IPv6 和部署出口策略 | **NOT RUN** | 仍需获准目标和实际 Workers 网络环境 |

`base href` 与 charset 的旧问题通过独立输入重新确认。二者在当前修复范围之外，本报告没有将其计为本轮新回归。[相对资源基准](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:144) [固定 UTF-8](/Users/apple/Desktop/Project/building.pub/server/services/metadata.ts:170)

### 8.3 后续需要新增的正式测试

本轮没有修改现有测试文件。建议后续修复阶段补充以下覆盖。

1. 完整命名实体、大小写、HTML 数字替换和文本/属性上下文规则，并继续执行真实 HTMLRewriter。
2. 四个接口的 max、max+1、无声明、错误声明、多字节和流中断测试，按公开契约断言状态码。
3. H3 `toNodeListener()` 的真实 HTTP 超限测试，确保能读到 413 JSON。
4. 当前页面函数或组件级请求乱序测试，捕获 URL 中 Submission ID 和完整 body，覆盖列表刷新失败。
5. 在隔离 Cloudflare 环境验证真实 Binding、D1 和启用 Clerk 的构建。
6. 浏览器中的 Home/Directory 加载、无结果、失败重试，以及 Admin 操作期间的 UI 状态。

## 9. Final Verdict

| Module | Result | 判定范围 |
|---|---|---|
| Admin Review Race Condition | **Pass** | Session 和当前页面函数的受控竞态与互斥测试通过 |
| Metadata Entity Parsing | **Fail** | 原始样本通过，4 组 HTML 语义失败 |
| Metadata Rate Limiting | **Conditional** | 缺失或异常时的拒绝与配置检查通过，实际 Cloudflare 限流仍为 NOT RUN |
| Request Body Guard | **Fail** | 字节上限生效，Metadata 状态码和 Node/H3 响应失败 |
| Project Regression | **Pass** | 当前 handler、Service、Drizzle 与前端状态的隔离测试通过 |
| Clerk & Role Regression | **Conditional** | 隔离角色与同步测试通过，真实 Clerk 会话仍为 NOT RUN |
| Submission Regression | **Conditional** | 正常匿名持久化及查重通过，Node/H3 超限错误响应仍失败 |

**Ready for Submit Three-Step Integration 为 NO。**

继续联调前需要解决 F-01、F-02、F-03，并重跑对应的原生解析、四接口边界和 H3 HTTP 检查。现有测试全部通过和 Build 成功不足以覆盖这些已复现失败。Lint 还需要恢复通过。

修复报告缺失和无 Git 基线属于审计追踪限制。真实 Clerk、Cloudflare 分布式限流及浏览器验收仍需按第 7 节补充。P1-01 是等待后续开展的独立实现工作，本轮测试在报告交付处结束。
