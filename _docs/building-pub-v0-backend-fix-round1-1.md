# building.pub — Backend Fix Round 1.1 修复与验证报告

审查及修复日期为 2026-11-07，工作目录为 `/Users/apple/Desktop/Project/building.pub`。

本轮 F-01、F-02、F-03、F-04 均通过本地验收。完整单元测试 279/279 通过，构建产物 workerd 测试 113/113 通过，Typecheck、Lint、Build 和 Drizzle 快照检查均退出 0。可以进入后续 Submit 三步联调。

执行依据为本轮用户要求及 Round 1 回归报告，已完整阅读其第 3、4、6、7、9 节，并重新执行其中的失败场景。[回归报告](/Users/apple/Desktop/Project/building.pub/_docs/building-pub-v0-backend-regression-round1.md)

## 1. 执行基线与修复前复现

执行开始时 Git 为 `main`，仓库尚无 commit，相关源码大部分为 untracked。本轮先保存文件内容与 SHA-256 基线，再实施修改，并按该基线检查实际差异。基线及验证日志位于 `/tmp/building-pub-fix-round1-1/`。

收尾时仓库已经建立提交，HEAD 为 `5216ac651d34634c307ff9137c5f11ff011bc2dc`。执行期间观察到该 Git 状态变化，本轮改动归属按起始文件快照核对，共 16 个文件含本报告，受保护路径的内容对比通过。

| 问题 | 修复前真实结果 | 复现方式 |
|---|---|---|
| F-01 | 常见命名实体、无分号形式、名称大小写和非法数字引用四类断言失败 | 真实 workerd HTMLRewriter 与 Node fallback 对照 |
| F-02 | Metadata 五种超限输入返回 400 / INVALID_URL，目标 Fetch 为 0 | 当前已构建 Worker 与原报告定向脚本 |
| F-03 | 四接口分别测试声明超限与 chunked 超限，8/8 得到 ECONNRESET | H3 `createApp()`、`toNodeListener()` 与真实 `node:http` 客户端 |
| F-04 | 源码存在两条重复 import 报错及两条控制字符正则报错 | 核对当前源码和回归报告中的 Lint 输出 |

修复前 workerd 脚本的目标项为 49 PASS、9 FAIL，另有 2 项范围外观察。修复前 H3 HTTP 为 16 PASS、8 FAIL。两个脚本会捕获单项断言，因此本报告依据逐项结果判断，未将脚本的退出码 0 当作全部通过。

修复前结果保存在 `before-runtime-results.json`、`before-h3-results.json`、`before-workerd.log` 和 `before-h3.log`。

## 2. 根因及修复方法

### F-01 — 按 HTML 文本及属性上下文进行一次解码

原解码器依赖六个名称的手写正则，强制分号并统一转小写，数字引用也缺少 HTML 的替换规则。

检查现有依赖后，选用项目已经间接安装的 `entities@7.0.1`，将其声明为精确版本的直接依赖。实际使用 `entities/decode` 导出的 `decodeHTML()` 和 `decodeHTMLAttribute()`。该入口及其解码表使用普通 JavaScript，已通过原生 workerd 和生产构建验证。[依赖声明](/Users/apple/Desktop/Project/building.pub/package.json:35)

Title 的原始分段文本先拼接，再按文本上下文解码。Meta 的 property/name、content，以及 Link 的 rel、href 按属性上下文解码。采集的原始值只进入一次解码，后续字段选择和 URL 解析使用解码结果。[采集及解码](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:96)

| 输入 | 修复后 Title |
|---|---|
| `&copy; &eacute; &euro;` | `© é €` |
| `Tom &amp Jerry &#169 text` | `Tom & Jerry © text` |
| `&Amp; &Nbsp; &AMP;` | `&Amp; &Nbsp; &` |
| `&#0; &#55296; &#x110000; &#128;` | `� � � €` |
| `&copycat &amp=1 &notit;`，文本上下文 | `©cat &=1 ¬it;` |
| `&copycat &amp=1 &notit;`，属性上下文 | 保留这些有歧义的字符引用 |
| `&amp;amp;` | `&amp;` |

原生测试覆盖 OG Title、OG Description、OG Image、Favicon、Canonical、属性名中的字符引用、双重编码、未知引用、十进制及十六进制引用。每组夹具均使用普通输入和一字节输入流运行真实 HTMLRewriter，并与 Node fallback 的完整 DTO 对比。[原生测试](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.workers.test.ts:94)

### F-02 — Metadata 明确映射 PAYLOAD_TOO_LARGE 为 413

原 API 将 `PAYLOAD_TOO_LARGE` 与 `INVALID_BODY` 一起转为 `INVALID_URL`。

现在 Metadata 错误代码包含 `PAYLOAD_TOO_LARGE`，状态码为 413，公开响应如下。非法 URL、空 Body 和非法 JSON 仍通过 400 契约返回。[错误契约](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/errors.ts:15) [API 映射](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:21)

```json
{
  "success": false,
  "error": {
    "code": "PAYLOAD_TOO_LARGE",
    "message": "Request body exceeds the allowed size."
  }
}
```

Metadata 仍先调用 limiter，再读取最多 8192 bytes 的 JSON，最后进入目标网站 Fetch。现有两条超限测试改为断言 413 及上述 envelope，Fetch 计数断言继续执行。[路由回归测试](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:443)

### F-03 — 按实际 Runtime 停止消费并保留 HTTP 响应

原 `stopRequestBody()` 在响应发出前直接销毁 Node Request，连同响应使用的 socket 一起关闭，导致客户端得到 ECONNRESET。

真实 Node 请求现在通过 `iterator({ destroyOnReturn: false })` 转为按需拉取的 Web Stream。超限后结束迭代、暂停读取，并设置 `Connection: close`，由 Node 在响应发送后关闭连接。统一读取器逐块检查实际字节数，保存的块总量受上限约束，并在结束时取消 reader、释放锁。[Node 流适配](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:90) [取消及连接处理](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:121)

实现还直接识别三种已有 Web Stream 来源，即 `event.web.request.body`、H3 的 `_requestBody` 和 Nitro 模拟 Node Request 上的 `body`。这样可以使用原生取消语义，并避开模拟 Request 中未实现的 `iterator()`。[流来源识别](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:112)

实际构建产物验证额外确认，Nitro 2.13.6 的 Cloudflare module 适配器原本在进入 API 前调用 `request.arrayBuffer()`。这会提前完整读取上传数据，使后续 Guard 无法保护读取过程。

本轮通过项目已有的 pnpm patch 机制，将该适配器的一行改为 `body = request.body`，并锁定补丁。该传输修改直接依赖于 F-03 的提前停止读取要求。后续升级 Nitro 时需重新核对该补丁与适配器实现。[单行补丁](/Users/apple/Desktop/Project/building.pub/patches/nitropack@2.13.6.patch:9) [补丁登记](/Users/apple/Desktop/Project/building.pub/pnpm-workspace.yaml:13)

构建产物测试证明，声明长度超限时底层测试源产生 0 bytes，实际流超限时会取消源。在 257-byte 分块夹具中，数倍超限请求产生量不超过上限加 257 bytes，数据库及目标 Fetch 调用均为 0。

### F-04 — 清理四条 Lint 错误并保留 URL 检查

合并 `submissions.test.ts` 中同一模块的两个 import。URL 校验使用字符编码逐个检测 C0 和 DEL，继续检测空白及反斜杠，避免 `no-control-regex` 报错。新增测试逐一覆盖 0–31、127，以及资源 URL 的反斜杠和正常查询参数。[Import](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:16) [字符检查](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:99) [安全校验回归](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:381)

## 3. 修改文件

| 文件 | 本轮变更 |
|---|---|
| [package.json](/Users/apple/Desktop/Project/building.pub/package.json:22) | 声明 entities 直接依赖，将真实 H3 HTTP 测试加入 test:unit |
| [pnpm-lock.yaml](/Users/apple/Desktop/Project/building.pub/pnpm-lock.yaml:6) | 锁定直接依赖和 Nitro patch，相关依赖版本保持原精确版本 |
| [pnpm-workspace.yaml](/Users/apple/Desktop/Project/building.pub/pnpm-workspace.yaml:13) | 登记 Nitro patch |
| [nitropack@2.13.6.patch](/Users/apple/Desktop/Project/building.pub/patches/nitropack@2.13.6.patch:1) | 将 Cloudflare module 的 Body 传递改为 Stream |
| [parser.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.ts:1) | 使用完整字符引用解码器，区分文本与属性上下文 |
| [errors.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/errors.ts:1) | 增加 Metadata PAYLOAD_TOO_LARGE 契约 |
| [extract.post.ts](/Users/apple/Desktop/Project/building.pub/server/api/metadata/extract.post.ts:21) | 分别映射超限与非法 JSON |
| [request-guards.ts](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.ts:17) | 按 Runtime 选择流、取消消费、释放 reader 并发送可读错误响应 |
| [url.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/url.ts:46) | 使用字符编码检查控制字符 |
| [metadata.test.ts](/Users/apple/Desktop/Project/building.pub/server/services/metadata.test.ts:381) | 更新 413 断言，补充公开错误结构和控制字符测试 |
| [submissions.test.ts](/Users/apple/Desktop/Project/building.pub/server/services/submissions.test.ts:16) | 合并重复 import |
| [request-guards.test.ts](/Users/apple/Desktop/Project/building.pub/server/utils/request-guards.test.ts:89) | 增加 Nitro/H3 已有流来源和取消读取测试 |
| [parser.workers.test.ts](/Users/apple/Desktop/Project/building.pub/server/utils/metadata/parser.workers.test.ts:94) | 扩展为 11 组原生解析与 fallback 对照夹具 |
| [write-body-limit.node.test.ts](/Users/apple/Desktop/Project/building.pub/server/api/write-body-limit.node.test.ts:80) | 新增真实 H3 HTTP 四接口边界测试 |
| [write-body-limit.workers.test.ts](/Users/apple/Desktop/Project/building.pub/server/api/write-body-limit.workers.test.ts:109) | 新增当前构建产物的流读取、取消、错误契约和限流测试 |
| [本报告](/Users/apple/Desktop/Project/building.pub/_docs/building-pub-v0-backend-fix-round1-1.md) | 记录修复、实际证据及验证边界 |

## 4. 真实 Node/H3 与 workerd 验证

### 4.1 Node/H3 HTTP

测试使用真实 H3 `createApp()`、`toNodeListener()` 和回环 HTTP 连接，四个当前 handler 通过正常 HTTP 请求进入。共 65 个子场景通过，连同父测试计 66 项，已计入完整单元测试的 279 项。

| 覆盖内容 | Metadata 8192 | Submission 8192 | Approve 16384 | Reject 16384 |
|---|---|---|---|---|
| 正常请求、恰好等于上限 | PASS | PASS | PASS | PASS |
| 无 Content-Length、显式 Chunked | PASS | PASS | PASS | PASS |
| 超出 1 byte、多倍超限 | 413 JSON | 413 JSON | 413 JSON | 413 JSON |
| 中文及 Emoji 正常值、边界及超限 | PASS | PASS | PASS | PASS |
| 空 Body、非法 JSON、无效 UTF-8 | 400 | 400 | 400 | 400 |
| 超限后客户端持续保持上传未结束 | 返回 413 后连接关闭 | 返回 413 后连接关闭 | 返回 413 后连接关闭 | 返回 413 后连接关闭 |
| 客户端中断未超限上传 | Handler 结束，零业务副作用 | Handler 结束，零业务副作用 | Handler 结束，零业务副作用 | Handler 结束，零业务副作用 |

超限场景均验证可读 JSON、关闭连接及零 Fetch、零数据库访问、零 Auth 调用。正常 Metadata 为 200。正常 Submission 在该 Guard 夹具中继续到缺失 D1 的 503，匿名审核继续到 401。正常匿名持久化的 201 由第 6 节的隔离数据库测试验证。

客户端主动销毁连接的中断场景，以 Handler 结束及零副作用作为验收条件。请求超限场景均要求真实客户端收到 413。

### 4.2 原生解析与已构建 Worker

测试实际使用 Miniflare `4.20260722.0`、workerd `1.20260722.1`、compatibility date `2026-07-28`。原生解析测试明确要求 `HTMLRewriter` 存在。

构建产物测试导入当前 `.output/server/index.mjs`，共 112 个子场景通过，连同父测试计 113/113。包含四接口的 104 个 Body 场景和 8 个限流场景。

| 验证项 | 结果 |
|---|---|
| 正常及恰好上限请求 | 正确进入下一业务层 |
| 无长度、真实长度、伪小长度的超限输入 | 413 及对应 JSON |
| 声明超限、实际小 Body | 413，源读取 0 bytes，已取消 |
| 多倍超限输入 | 读取提前结束，已取消，数据库和目标 Fetch 为 0 |
| 中文与 Emoji、空 Body、非法 JSON | 边界及 400 契约通过 |
| 原生流中途异常 | 安全拒绝，零 Fetch、零数据库调用，公开响应无内部错误标记 |
| limiter 缺失、形状错误、拒绝、抛异常 | 503 或 429，读取 0 bytes，零业务副作用 |
| production / development 标记下的限流拒绝 | 均通过 |

测试包装器先持有有界的合成夹具，再以原生 Stream 注入应用，用产生量和 cancel 回调检查实际应用读取行为。伪造 Content-Length 也在该包装器中完成。

## 5. 自动化检查

以下命令均在项目根目录执行。最终有效结果如下。

| 命令 | 结果 | 退出码 | 证据 |
|---|---|---|---|
| `pnpm test:unit` | PASS，279/279，36 suites，0 fail，0 skipped | 0 | `/tmp/building-pub-fix-round1-1/unit.log` |
| `pnpm typecheck` | PASS，开发配置 | 0 | `/tmp/building-pub-fix-round1-1/typecheck.log` |
| `pnpm lint` | PASS，0 errors，0 warnings | 0 | `/tmp/building-pub-fix-round1-1/lint.log` |
| `pnpm build` | PASS，Cloudflare module 构建完成 | 0 | `/tmp/building-pub-fix-round1-1/build.log` |
| `pnpm db:check` | PASS，Drizzle 快照链检查通过 | 0 | `/tmp/building-pub-fix-round1-1/db-check.log` |
| `node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/api/write-body-limit.workers.test.ts` | PASS，113/113，0 fail，0 skipped | 0 | `/tmp/building-pub-fix-round1-1/built-worker.log` |

`db:check` 执行 Drizzle 快照一致性检查。数据库业务测试在独立 `:memory:` 数据库内运行。

本轮验收记录包含源码快照、逐项标准、检查结果及范围核对。[验收记录](/tmp/building-pub-fix-round1-1/completion-gate.json)

执行期间曾出现并解决以下中间失败，最终结果采用表中重跑结果。

- 默认沙箱禁止本机监听，初次原生复现出现 EPERM。获准启动隔离运行时后复跑成功。
- 新测试初稿出现类型推断错误和一条 void 泛型 Lint 错误，修正测试类型后检查通过。
- 初轮构建产物测试发现模拟 Node iterator 与 Nitro 完整预读取问题，已由本轮流识别及单行 patch 解决。
- workerd 测试包装器初稿复用了环境对象，使数据库拒写哨兵影响后续正常场景。改为每次请求独立环境后，原 503 预期及全部安全断言通过。
- pnpm 补丁操作中的网络限制、以及检查时的依赖存储环境差异，均通过获准的同一依赖环境完成重试。最终依赖版本和 patch 内容已核对。

## 6. 已通过功能与跨模块回归

| 组别 | 实际结果 | 验证方式及边界 |
|---|---|---|
| P1-02 Admin 乱序及互斥 | 原有 8 项 Session 测试通过，当前页面函数 11/11 通过 | 当前页面脚本、真实 Session 和 Vue refs，Mock 网络与刷新 |
| P2-01 Metadata 限流 | 单元、配置、Handler 和已构建 Worker 检查通过 | 使用受控 Binding，验证 fail-closed 及零目标 Fetch |
| 原报告 Handler 场景 | 67/67 PASS | 当前四个 handler、真实 Web Streams、Fetch/数据库哨兵 |
| 原报告 workerd 目标场景 | 58/58 PASS | 14 项原生实体、36 项已构建 API Body、8 项 limiter |
| 跨模块冒烟 | 26/26 PASS | 实际 API、Service、Drizzle D1 adapter、隔离内存数据库及 Mock Clerk |

原 workerd 脚本另包含 base href 与字符集的两项范围外观察，脚本总计为 60 PASS。上述 58 项为本轮目标验收计数。

跨模块检查覆盖以下行为。

- Project 公开查询过滤未发布记录，搜索、分类、阶段、分页、total、Builder 关联和空结果均通过。
- Home 与 Directory 的当前 setup 读取同一 `/api/projects` fixture，并正确区分 ready、loading、empty、error。
- 匿名 Submission 真实写入隔离内存库并返回 201 / pending，包含 Submission ID，project_id 为空。
- 同 URL pending 重复提交返回 409，已发布 URL 返回 409，非法 URL 与超限输入无写入。
- 匿名管理员 API 返回 401，普通用户为 403，D1 role=admin 为 200。
- 首次和重复用户同步维持同一本地 ID，默认 role=user，同步管理员资料保留 role=admin。

内存库的 DDL 来自只读打开的本地 SQLite，合成数据与写入发生在内存库。测试对原 SQLite 主文件比较 SHA-256，结果一致。最终冒烟结果保存在 `after-smoke-results.json`。

本轮检查未发现新增业务回归。原有 Billing 单元测试也随完整单元套件通过。

## 7. 环境与验证边界

| 项目 | 当前证据 |
|---|---|
| 真实 Cloudflare 已部署 Worker | 尚未进行线上验证 |
| 真实 Cloudflare 分布式限流计数 | 使用 Mock Binding，线上计数未验证 |
| 生产 D1、远端并发和故障恢复 | 使用内存库，线上行为未验证 |
| 真实 Clerk 登录、会话过期及控制台配置 | Role 和同步为隔离验证，真实会话未验证 |
| 开启 Clerk 的生产 Workers bundle | 开发 Typecheck 启用 Clerk，当前生产构建条件关闭 Clerk |
| 浏览器 SSR、Hydration 与交互 | 当前证据来自页面脚本、状态测试与 Build |
| 公网 Metadata 站点样本 | 使用合成 HTML 与受控上游 |
| 原始 HTTP framing 的错误长度声明 | Node HTTP 使用合法 framing，伪长度由 Web Request 包装器覆盖 |
| 真实客户端在 Cloudflare 网络层中断上传 | 本机 Node 使用真实断连，workerd 使用受控原生流异常 |

传输中断的公开错误分类继续使用当前契约。workerd 内原生流报错时，Metadata 为 422 / EXTRACTION_FAILED，其他三个接口为 500 / INTERNAL_ERROR，均没有业务副作用或内部错误标记泄露。中断流分类可单独跟踪。

Nitro 补丁属于公共请求传递路径。现有套件及本轮正常请求验证通过，后续升级 Nitro 应检查上游是否已经原生支持流传递，并重跑本报告的构建产物测试。

## 8. 复测入口

在 `/Users/apple/Desktop/Project/building.pub` 执行以下检查。构建产物测试应放在 Build 之后运行。真实 H3 和 Miniflare 测试需要允许本机监听端口。

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm build
pnpm db:check
node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/api/write-body-limit.workers.test.ts
```

聚焦实体及 Node HTTP 可执行以下命令。

```bash
node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/utils/metadata/parser.workers.test.ts server/api/write-body-limit.node.test.ts
```

临时定向脚本及其原始结果位于 `/tmp/building-pub-regression-round1/`。本轮执行日志、修复前后 JSON、源码基线和逐文件 diff 位于 `/tmp/building-pub-fix-round1-1/`。临时目录可能被操作系统清理，持久化的原生及 HTTP 回归用例已经保存在项目测试文件中。

## 9. 完成判定

| 用户完成标准 | 结果 |
|---|---|
| F-01 修复验证通过 | PASS，四类失败及属性上下文、分段、一次解码均通过 |
| F-02 修复验证通过 | PASS，Node handler 与当前构建 workerd 均返回 413 契约 |
| F-03 修复验证通过 | PASS，真实 Node/H3 413 可读，原生流取消及 Nitro 提前读取保护通过 |
| Lint 检查通过 | PASS，退出码 0 |
| 原有测试没有新增失败 | PASS，279/279 |
| Typecheck 和 Build 通过 | PASS，均退出码 0 |
| 不影响 Project、Clerk、Submission 已有业务 | PASS，当前隔离回归通过，真实环境边界见第 7 节 |
| 修复报告已写入 `_docs/` | PASS，本文件 |

本轮状态为完成。Ready for Submit Three-Step Integration 为 YES，判定依据为本轮后端修复及本地回归通过。

当前 Agent 已完成 F-01 至 F-04 的代码、依赖 patch、回归测试、实际验证和本报告交付。与当前需求无关的代码改动为无。
