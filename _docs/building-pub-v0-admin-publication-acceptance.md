# building.pub v0 — Admin Review & Public Display Acceptance

验收日期：2026-11-07（Asia/Shanghai）。工作流 B，仅验收，不实施业务修复。

## 1. Executive Summary

**管理员审核的核心发布链路在本轮隔离环境中成立，但完整验收尚未通过。** 合成的 URL-only pending Submission 经实际 Admin HTTP handler、Service、Drizzle D1 adapter 和本机 Miniflare D1 后，创建了已发布 Project，并正确保存 approved、project_id、reviewed_by 和 reviewed_at。独立拒绝场景没有创建 Project，也没有增加公开列表总数。

重复审批、两个管理员同时审批、批准与拒绝竞争、预检后唯一索引冲突、INSERT 失败、batch 第二条 UPDATE 失败回滚、预检后状态变化，以及提交成功后 HTTP 响应丢失再重试，均通过本机隔离验证。本轮没有确认 P0/P1 权限绕过、错误对象审批或半完成发布事务。

仍有明确的验收缺口：Admin 审核后没有收敛越界页码，详情 DTO 不返回审核人，Directory 超长搜索被静默丢弃，快速更改筛选可能互相覆盖，首页统计文案与 SQL 口径不一致，坏图没有回退。详见第 11 节。Builder Directory 的历史 Mock 状态单独注明，没有在本轮开发。

现有单元测试 **279/279 PASS**；Typecheck、Lint、Build、Drizzle 快照检查和生产调试页隔离检查通过。补充 API/Service/D1 检查 **45 项：44 PASS、1 FAIL**；当前 Vue setup/函数检查 **18 项：15 PASS、3 FAIL**。失败项均如实保留。

构建产物第一次使用复制来的已安装依赖时为 **48 PASS、65 FAIL**，原因是该 Nitro 安装副本没有实际应用仓库已登记的流式请求补丁。在临时依赖副本应用原有补丁、重新构建后，现有构建产物测试 **113/113 PASS**。这不是本轮业务代码修复。收尾时主工作目录的同一安装文件已出现该补丁，是并行环境的外部变化，未据此宣称工作流 A 的新版本通过。

本轮实际打开了本机 Worker 的首页和 Directory：已批准项目、分页、普通搜索、组合筛选、排序、刷新、前进后退及空结果均有浏览器证据。真实 Clerk 登录、真实管理员浏览器审核、远端 Cloudflare D1 和已部署 Worker 仍为 NOT RUN。

## 2. Test Environment

### 2.1 Git 与隔离边界

| 项目 | 实际状态 |
|---|---|
| 主工作目录 | `/Volumes/Development/Workspace/building.pub` |
| 起始分支 / HEAD | `main` / `14d263199c0609065c0fff95aa0ad2a144d22117`，提交说明 `fix: finish backend safety round 1.1` |
| 起始工作区 | 干净 |
| `v0.0.0-baseline` | **BLOCKED**：Tag 不存在；没有修改或创建任何 Tag |
| `_docs/building-pub-v0-baseline.md` | **BLOCKED**：文件不存在 |
| 实际验收版本 | 上述 HEAD 的独立 detached clone；不是冒称已建立的 `v0.0.0-baseline` |
| 隔离目录 | `/private/tmp/building-pub-admin-acceptance.fGBV9R/repo` |
| 建立方式 | 本机 `git clone --no-hardlinks --no-checkout` 后 checkout 指定 SHA；不共享工作树或修改主仓库 refs |
| 依赖 | 复制现有 node_modules 到独立目录；没有修改主工作目录的依赖、版本或锁文件 |
| 工作流 A | 验收过程中主工作区开始修改 Submit、Schema、DTO、Admin 等文件；所有测试继续针对固定 clone，未跟随这些改动 |
| CodeGraph | 没有可用 CodeGraph MCP，也没有 `.codegraph/` 索引；使用直接检索，没有初始化索引 |
| 流程指引 | 使用项目提供的 karpathy-guidelines 只读审查指引，以及 Workers 运行时审查指引 |

开始前阅读了 Backend Review、Regression Round 1、Fix Round 1.1 三份既有报告，再逐项核对当前固定提交的源码和测试。历史报告的“已修复”“通过”没有直接当作本轮结果。

**本报告的源码行号全部对应 `14d2631`。** 工作流 A 正在修改主目录，因此第 11 节提供固定 clone 的点击链接。临时目录被系统清理后，可用 `git show 14d2631:<文件路径>` 还原对应源码；不能把本报告的行号直接套用到 A 的新版本。

### 2.2 Runtime、配置与数据

| 项目 | 本轮方式 |
|---|---|
| Node / pnpm | `v24.19.0` / 实际执行 `11.25.0`；packageManager 声明 `11.24.0` |
| Nuxt / Vue / Drizzle | `4.6.4` / `3.5.45` / `0.45.2` |
| H3 | `1.15.11`，真实回环 HTTP listener 和客户端 |
| Miniflare / workerd | `4.20260722.0` / `1.20260722.1` |
| Worker compatibility | `2026-07-28`、`nodejs_compat` |
| 数据库 | `d1Persist: false` 的独立本机 Miniflare D1；不是开发者持久化 D1，也不是远端 D1 |
| 建库 | 将固定提交现有 0000–0002 SQL 逐语句应用到新建临时库；没有编辑 Migration |
| 服务端执行 | 实际 Service、实际 Drizzle D1 adapter；不是手写 sqlite-proxy 替代 D1 batch |
| Clerk | Mock `event.context.auth` 和 Clerk Backend；授权仍读取临时 D1 的真实 users.role |
| 本机浏览器 | IAB，访问 `127.0.0.1:8789` 的本轮构建 Worker 和静态资源 |
| 浏览器夹具 | 14 个已发布 Project、1 个未发布 Project、1 个 pending、1 个 rejected；含一条经 approve 创建的 Project 和真实 Builder 关联 |
| 生产/开发凭据 | 临时 clone 的两个 env 文件替换为空配置，未使用或输出真实密钥 |
| 主配置核对 | binding 为 `DB`、migrations_dir 为 `drizzle`，包含 `METADATA_RATE_LIMITER`；D1 ID 非占位，但未证明是获准的隔离测试库，因此没有连接 |
| Clerk 配置核对 | 主开发配置的两个 Clerk 键均非空，生产配置的两个键均为空；只检查存在性，未输出值或认定开发凭据有效 |

所有业务写入、admin/user fixture 角色和故障注入均局限于临时数据库。没有变更真实用户权限，没有执行远端 Migration、远端种子、生产审批、部署、Git commit 或 Tag。主工作目录中本轮唯一主动创建的正式文件是本报告。

本机预览已停止，8789 不再有监听。测试脚本在结束时 dispose 自己的 Miniflare；辅助脚本、日志和固定源码副本保留于临时目录供复核，没有使用 Git clean。

### 2.3 检查命令与安装环境调整

先运行项目原有检查，再补充定向验收。实际通过的命令均在隔离 clone 内执行；pnpm 前增加 `--config.verify-deps-before-run=false`，避免当前 pnpm 对复制的 node_modules 自动重装。此标志不改变依赖版本或业务逻辑。

| 检查 | Result | 证据与边界 |
|---|---|---|
| `pnpm test:unit` | PASS | 279 tests、36 suites、0 fail、0 skipped；包含现有 SQLite、Mock、真实 H3 HTTP 和原生 HTMLRewriter 测试 |
| `pnpm typecheck` | PASS | exit 0，隔离的无 Clerk 凭据配置 |
| `pnpm lint` | PASS | exit 0；复制的依赖缺少 eslint bin 链接，仅在临时副本补回指向已安装 eslint 的链接 |
| `pnpm build` | PASS | exit 0，Cloudflare module；无真实 Clerk 模块配置 |
| `pnpm db:check` | PASS | exit 0，只检查 Drizzle snapshot 链，不能作为数据库完整性结论 |
| `pnpm design-system:check-production` | PASS | 157 个输出文件，未发现 showcase 路由或夹具标记 |
| 已构建 Worker 测试，复制依赖原状 | FAIL | 113 tests：48 pass、65 fail；提前读取/取消断言失败，见 ENV-01 |
| 已构建 Worker 测试，应用已登记补丁后 | PASS | 113 tests、0 fail、0 skipped；实际 workerd + 当前构建产物 |

首次 pnpm 命令被依赖目录重装检查拦住，没有进入测试。首次默认沙箱测试的 H3/workerd 监听遇到 EPERM；允许本机回环监听后完整重跑通过。这两类初始环境阻塞不作为业务功能失败。UI 临时 harness 的一次 `window is not defined` 也已补全浏览器全局 stub 后重跑，不计为产品缺陷。

## 3. Authentication & Authorization

Clerk 认证边界为 `sessionClerkUserId()`，只请求 `session_token`。`requireAdmin()` 查询或同步本地用户，再检查 `users.role === 'admin'`。五个 Admin 入口均独立调用它，不依赖页面 Middleware 或客户端角色。[权限入口](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/server/utils/require-admin.ts:8)

| 场景 | Result | 本轮实际结果 |
|---|---|---|
| 匿名访问 Admin Projects、Submission 列表、详情、Approve、Reject | PASS | 五个入口均 401，`cache-control: no-store` |
| 普通用户访问上述五个入口 | PASS | 均 403 |
| D1 admin 读取列表/详情并批准/拒绝 | PASS | 200；写入结果再由临时 D1 查询核对 |
| 普通用户 body 含 role、reviewedBy、status，或 role header | PASS | 仍为 403，pending 没有改变 |
| 伪造 Cookie/Authorization、缺失或抛错的 auth context | PASS | Mock 会话边界下返回 401；不等于真实 Clerk JWT 校验测试 |
| 新用户同步 | PASS | 默认 role=user；Clerk publicMetadata 中 role=admin 被忽略；重复同步保持同一本地 ID |
| 管理员资料同步 | PASS | 保留原本地 ID 和 admin 角色 |
| `/api/auth/access` | PASS | 匿名 false/false、user true/false、admin true/true；no-store |
| 匿名 `/admin/projects` | PASS | 已构建 Worker 302，浏览器最终到 `/login?returnTo=/admin/projects` |
| 真实普通用户/管理员登录、登出、令牌过期 | NOT RUN | 无测试账号会话；没有使用生产用户或修改角色 |

资料同步的 conflict update 不含 role，创建路径显式写 user。公开 Submission body 的 role/status/projectId/reviewedBy 也被忽略，最终持久化仍为 pending、project_id=null、reviewed_by=null。[创建与同步](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/server/services/users.ts:119)

## 4. Admin Review UI

实际 Tab 为 Pending、Published、Rejected。Pending/Rejected 读取 `/api/admin/submissions`，Published 读取 `/api/admin/projects` 的已发布 Project。Published Tab 不是 Approved Submission 审计清单；approved 关联通过 Submission API 和数据库单独验证。[页面查询](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/pages/admin/projects.vue:47)

Pending 数据来自临时 D1，status 过滤、total、counts、分页以及 `submitted_at DESC, id ASC` 稳定排序通过。相同 submittedAt 的夹具按 ID 稳定排序；重复查询一致、相邻页无重复。Rejected 能读到拒绝记录，Pending 不再包含它。Admin Project API 能读取已批准 Project，未发布 Project 不混入。

页面源码有 Loading、Error、Empty 分支；当前 setup 的三 Tab 请求参数已经执行验证。动作成功会 refresh 并清理 selection。**最后一页被清空后的页码问题 FAIL**，见 B-01。不同 Tab 的真实浏览器快速切换及 Nuxt 请求调度没有通过 Mock 冒充已验收。

URL-only Submission 详情的 ID、URL、status、projectId、submittedAt、reviewedAt 与数据库一致，缺少结构化字段不会使现有表单报错；管理员可以填充名称、slug、分类、阶段和图片等发布字段。**审核人未返回，FAIL**，见 C-01。审核页使用默认 Layout，没有独立布局覆盖；这是静态核实。

本轮执行当前页面脚本，保留真实 Vue refs 和 `createAdminReviewSession()`，Mock 网络和列表刷新，验证了：

- 打开 A 后立即打开 B，A 晚返回不能覆盖已编辑的 B，最终审批 URL 与 body 都属于 B。
- A 先返回而 B 后返回时，旧 A 被忽略，B 加载前保持无详情。
- 加载时关闭或切 Tab，使旧详情失效并清空表单归属。
- Approve 双击、Approve 后 Reject、审核时打开其他条目/关闭/切 Tab，都只发出一个稳定 ID 的动作请求。
- 发请求后继续编辑，不改变已经快照的请求 body。
- 详情失败重开、审核失败重试，以及人为破坏 formOwnerId 的安全拒绝。

这些是 **Vue 函数 Mock PASS**。现有 Session 单元测试也随 279 项套件通过；不把它们称为管理员浏览器 E2E。

## 5. Approve & Reject

### 5.1 正常批准与公开可见性

正常场景通过实际回环 HTTP Approve handler 执行。请求携带伪造 reviewedBy，但服务端保存的是临时 D1 管理员本地 ID。

```text
submissionId = 4fbc8713-dc56-4f6d-be4e-5aebbb27c038
projectId    = e7e5ba3c-4be6-470b-a01d-ad3dbd8e1522
reviewedBy   = cfb79d70-3b22-42ff-b4bd-a4e5593986f6
published_at = 1794041595
status       = approved
```

以上都是本轮合成数据。Project 有真实生成 UUID、publishedAt 非空，Submission 指向同一 Project、reviewedAt 保存为 Unix 秒。审批前后实际公开 API total 增加 1，新 Project 可通过名称搜索找到。原未发布、pending 和 rejected 记录保持不可见。

非法 slug、非 HTTP(S) 网站、带 userinfo URL、非法 Category/Stage、过长名称、错误布尔类型和 data: 图片 URL 均返回 400 / INVALID_PROJECT，没有插入或改变 pending。现有契约允许管理员修正网站 URL，没有强制发布 URL 必须逐字等于原 URL-only 投稿；这不作为批准错误对象的证据。

### 5.2 重复、冲突与异常

| 场景 | Result | 实际结果 |
|---|---|---|
| 同 Submission 重复批准 | PASS | 409 / NOT_PENDING，不增加 Project |
| 两个管理员、不同 draft 同时批准同一 Submission | PASS | 一次成功，一次 NOT_PENDING；只有一个新 Project |
| 同 Submission 批准/拒绝竞争 | PASS | 8 次本机并发尝试均只有一个 terminal 结果，无孤立 Project |
| Slug / normalized URL 已存在 | PASS | 409 / SLUG_TAKEN 或 URL_TAKEN；Submission 留在 pending |
| 两个请求均完成预检后再放行同 Slug / URL 的 batch | PASS | 真实唯一索引拒绝一个 batch；一条 approved、一条 pending |
| INSERT 触发 CHECK 失败 | PASS | 没有 Project，Submission 仍 pending |
| 第二条 UPDATE 被临时触发器 RAISE(ABORT) 拒绝 | PASS | 前面的 Project INSERT 同时回滚 |
| 预检后、batch 前被另一个审核人拒绝 | PASS | 条件 INSERT/UPDATE 不发布，返回 NOT_PENDING |
| batch 调用抛出模拟数据库传输错误 | PASS | INTERNAL_ERROR，未写入 Project，pending 保持 |
| 成功提交后丢失 HTTP 响应，再发同一批准请求 | PASS | 测试 wrapper 在 handler 成功后销毁响应 socket；数据库已 approved；重试 409 / NOT_PENDING，Project 总数不再增加 |

当前行为是**防重复创建**，不是“重复请求返回第一次完全相同的成功 envelope”。响应丢失后，客户端需要通过列表/详情重新确认结果；本轮没有添加幂等键或新业务。

Project 已存在时，本轮确认现有契约为冲突拒绝，不会擅自复用并关联既有 Project。没有把单纯 total 不增加当作关联通过。

### 5.3 拒绝

独立 pending 经实际 Reject handler 变为 rejected，reviewedBy 来自真实本地 fixture 管理员，reviewedAt 非空，projectId 保持 null。Project 数和公开 total 不变，Rejected 查询包含该记录，Pending 不包含。

重复 Reject、Reject 已批准 Submission 返回 409 / NOT_PENDING。客户端不能伪造审核人或用 body 改变 terminal 状态。当前业务没有拒绝 Note 输入/保存契约：接口忽略额外 reviewNote，数据库仍为 null；按“如现有业务支持”的条件不作为 Note 持久化失败。本轮没有通知或邮件操作。

## 6. Database Integrity

批准的核心 SQL 在同一个 `database.batch()`：第一条 INSERT SELECT 再次检查 Submission=pending；第二条 UPDATE 同时检查 pending 和本次 Project 存在；batch 后再读取并验证发布状态及 projectId。[批准 batch](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/server/services/submissions.ts:209)

| 完整性检查 | Result | 证据 |
|---|---|---|
| Project INSERT + Submission UPDATE 原子性 | PASS | 本机 Miniflare D1，第二步 RAISE(ABORT) 后总数和 pending 均恢复 |
| project_id 外键 | PASS | 指向不存在 Project 的更新被拒绝；foreign_key_check 无行 |
| Slug、normalized_url 唯一索引 | PASS | 顺序冲突和预检后并发冲突都拒绝第二次写入 |
| pending URL 部分唯一索引 | PASS | 现有单元测试及真实 Migration 建库核实 |
| role/status CHECK | PASS | owner 角色、虚构 Submission status 被数据库拒绝 |
| 所有 Service 创建的 approved 关联 | PASS | LEFT JOIN 检查不存在缺 Project、缺 publishedAt、缺 reviewedAt 或缺 reviewedBy 的 approved 行 |
| 真实远端 D1 并发、故障恢复 | NOT RUN | 本机模拟不证明 Cloudflare 部署环境的所有交错和故障模式 |

通过浏览器读取了 [Cloudflare D1 batch 官方文档](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)：batch 语句顺序执行，语句失败会中止/回滚整组。这是 SQL 设计依据，不能替代远端实测。

数据库没有 reviewed_by→users.id 外键，也没有强制 approved 与 project_id/reviewed_at 组合的 CHECK。本轮真实 handler 将管理员本地 ID 写入的路径通过；未来新增导入或其他写入口仍要维护同一不变量。没有为了强化约束修改 Schema。

## 7. Public Project API

实际公开来源是 `projects`，过滤 `published_at IS NOT NULL`；没有把 submissions 当公开数据源。测试通过实际 HTTP GET handler、共享 Query parser 和真实 D1 adapter。

| 查询/异常 | Result | 结果 |
|---|---|---|
| 默认、page、pageSize、total、pageCount | PASS | 默认12，指定2时相邻页稳定且无重复；越界页 rows=[]、total 保持真实总数 |
| Name 搜索 | PASS | 已批准项目可检索；实际也搜索 tagline/description |
| Category / Stage / 组合筛选 | PASS | 合成 Design、Experiment 与组合只返回匹配项 |
| name / name_desc / published 排序 | PASS | 对返回列表验证顺序；相同时间/名称由 id 次排序 |
| 无结果 | PASS | projects=[]、total=0、pageCount=0 |
| 非法 Query | PASS | 非正页码、超限pageSize、非法枚举/排序、重复page、81字符q 返回400 |
| 字面 `%`、`_`、反斜线和 SQL 注入串 | PASS | 作为字面搜索，200/0条，不扩大结果 |
| 缺 DB / 数据库错误 | PASS | 503 / 500；公开响应不包含注入的内部错误标记 |
| Builder 关联 | PASS | Project ID→Builder ID、名称、slug、avatar 与合成关联一致 |
| Catalog | PASS（数值） | 与独立 SQL 对照一致；文案语义问题见 G-02 |

filtered total 与 catalog 是不同口径：total 对应当前筛选，catalog 是全站统计；没有把两者强制相等。列表、COUNT 和 catalog 由独立查询取得，持续写入时不保证同一快照，本轮没有将静态夹具一致性扩展为该保证。

## 8. Homepage & Directory

固定提交的首页 ProjectGrid、Directory 和 HomeStats 均请求实际 `/api/projects`；公开项目不依赖旧 Project Mock。[ProjectGrid](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/components/home/ProjectGrid.vue:5) [ProjectDirectory](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/components/directory/ProjectDirectory.vue:81)

### 8.1 同一 Project 的事实一致性

| 字段 | 首页 | Directory | 验证方式 |
|---|---|---|---|
| Project ID | 同一 ProjectPublic.id | 同一 ProjectPublic.id | 当前 setup + 同一实际 API 数据；浏览器不额外显示 ID |
| Name | QA Approved Browser | QA Approved Browser | 本机浏览器 |
| Website URL | `https://qa-browser-0.example/` | 同左 | 浏览器链接 + D1 fixture |
| Category | Developer Tools | Developer Tools | 本机浏览器 |
| Stage | Launched | Launched | 本机浏览器 |
| Tagline | Browser acceptance tagline | 同左 | 本机浏览器 |
| Builder | QA Browser Builder | QA Browser Builder | 同一 project_builders 关联 |
| Logo / Preview | 首页使用 preview，Directory 使用 logo | 同一 DTO 中不同展示字段 | 未发现事实冲突；加载失败回退为 FAIL |

SSR `/`、`/directory`、带 q 的 Directory 均返回200，HTML 包含已批准项目、不包含未发布夹具。浏览器客户端筛选和分页可用，观测的 warn/error 日志为空；这是本次页面样本的 Hydration 冒烟证据，不是全站无 Hydration 风险的证明。

Directory 在路由完成后组合 Design + Building + name_desc 得到5条，刷新保持状态；page=2 显示13–14/14；带 q=QA&sort=name 的前进后退保留查询和页码。无结果展示正确，Clear All 恢复14条。

**两个 Query 场景 FAIL**：81字符搜索仍显示14条；快速 Stage→Sort 导航会丢掉尚未提交到 route 的 Stage，分别见 G-01、G-04。坏图在浏览器中实际失败且没有回退，见 G-03。Loading/Empty/Error 和错误 envelope 通过当前 setup + Mock useFetch 验证；其中 Loading 和空结果也在浏览器实际观察，数据库故障的浏览器错误 UI 没有现场注入。

### 8.2 Stats 与 Builder 范围

| UI 文案 | 实际 SQL | 验收 |
|---|---|---|
| Total Projects | 所有 published_at 非空 Project | PASS |
| Open Source Projects | published 且 is_open_source=true | PASS |
| Active Builders | COUNT 全部 builders，没有活动条件 | FAIL：文案未表达实际总量 |
| Launches This Week | 最近滚动7天发布的全部 Project，包括 Building/Experiment | FAIL：未限定 Launched，也不是自然周；应明确产品口径 |

浏览器夹具显示14/1/7/14，其中只有5个 Project 为 Launched。这些数值真实来自本机 D1，没有使用虚构常量，但不能据此把“14次发布”称作已经验证的“本周上线14个产品”。

首页 FeaturedBuilders 仍带可见 MOCK 标记；`/builders` 仍使用本地 Mock 名单和固定统计。这是已知独立 Builder 模块问题，未影响本轮 Project DTO 的 Builder 关联查询；本轮没有改动 Builder 模块。

## 9. Security Verification

| 检查 | Result | 验证等级与限制 |
|---|---|---|
| 服务端 Admin 权限、body role/reviewer/status 伪造 | PASS | 实际 HTTP handler + 本机 D1 + Mock Clerk；真实 JWT 未测 |
| 管理员身份从本地 users.role 取得 | PASS | 实际服务；未知、普通及 admin 合成用户 |
| URL、slug、分类、阶段及长度校验 | PASS | 实际 Approve handler + 共享 parser |
| SQL 参数化与 LIKE 转义 | PASS | Drizzle 源码核对 + 实际注入/通配符查询 |
| 文本安全渲染 | PASS | Vue 插值静态审查；浏览器 script 字符串按文本显示且没有生成对应 script 节点 |
| CSRF / Origin / JSON | PASS | 实际 HTTP handler 拒绝 cross-site、不同 host Origin、非 JSON；现有 request-guard 单元测试通过 |
| Body 字节上限和 Node/H3 流式处理 | PASS | 279套件中的真实 H3 HTTP测试，包含长度/无长度/chunked、多字节、边界、413和中断 |
| Worker 流式处理与取消 | PASS（归一依赖后） | 构建 workerd 113项；未应用既有 Nitro patch 的首次安装副本失败 |
| Metadata limiter fail-closed | PASS（受控 Binding） | 构建产物覆盖缺失、无效、拒绝、抛错、dev/prod标记；没有目标Fetch或数据库副作用 |
| Admin Review Session 乱序与重复操作 | PASS | 当前页面函数 Mock + 现有Session测试；真实管理员浏览器未测 |
| 数据库唯一约束及重复审核 | PASS | 本机 Miniflare D1冲突、回滚与竞争实验 |
| 错误泄露 | PASS（定向输入） | 数据库故障公开envelope没有内部错误标记；服务端仍记录诊断日志，不等于全量日志隐私审计 |
| Cloudflare真实限流计数、真实Clerk、生产安全扫描 | NOT RUN | 不连接生产，也没有执行安全扫描 |

请求保护并不检查 body.role 来决定权限；Forge 测试不能替代 Clerk SDK 的令牌签名、来源域名和会话撤销验收。Metadata 和公开API测试没有对第三方受害目标发起探测。

## 10. Test Matrix

等级说明：`Local D1/H3` 是本机 Miniflare D1 + 实际Service/Drizzle/HTTP handler，Clerk为Mock；`Vue Mock` 是当前页面setup/函数和真实Vue响应性，网络/路由受控；`Browser` 是本机已构建Worker上的实际浏览器；`workerd` 是本机原生Workers runtime，均不代表远端Cloudflare。

定向检查原始结果：[API/Service/D1 JSON](/private/tmp/building-pub-admin-acceptance.fGBV9R/acceptance-results.json)、[Vue函数 JSON](/private/tmp/building-pub-admin-acceptance.fGBV9R/ui-function-results.json)、[浏览器观察记录](/private/tmp/building-pub-admin-acceptance.fGBV9R/browser-results.json)。下表的 ID 对应结果文件中的同名项。

| Test Case | Result | Environment | Evidence |
|---|---|---|---|
| Baseline Tag | BLOCKED | Git | v0.0.0-baseline不存在；固定14d2631副本验收 |
| Unit regression | PASS | Node / SQLite / Mock / H3 / workerd | unit.log：279/279，exit 0 |
| Typecheck | PASS | Nuxt，无Clerk凭据 | typecheck.log，exit 0 |
| Lint | PASS | 固定源码 + 隔离依赖 | lint.log，exit 0 |
| Build (copied dependencies) | PASS | Cloudflare module | build.log，exit 0；不能证明流保护通过 |
| Drizzle snapshot | PASS | Drizzle kit | db-check.log，exit 0 |
| Built Worker original dependencies | FAIL | workerd | built-worker.log：48 PASS / 65 FAIL，ENV-01 |
| Build (declared Nitro patch applied) | PASS | Cloudflare module | build-patched.log，exit 0 |
| Built Worker normalized dependencies | PASS | workerd | built-worker-patched.log：113/113，exit 0 |
| Production showcase isolation | PASS | 构建文件检查 | design-system-production.log：157 output files |
| A-list-401 — list: anonymous denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"UNAUTHORIZED"} |
| A-list-403 — list: qa-user denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"FORBIDDEN"} |
| A-published-401 — published: anonymous denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"UNAUTHORIZED"} |
| A-published-403 — published: qa-user denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"FORBIDDEN"} |
| A-detail-401 — detail: anonymous denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"UNAUTHORIZED"} |
| A-detail-403 — detail: qa-user denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"FORBIDDEN"} |
| A-approve-401 — approve: anonymous denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"UNAUTHORIZED"} |
| A-approve-403 — approve: qa-user denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"FORBIDDEN"} |
| A-reject-401 — reject: anonymous denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"UNAUTHORIZED"} |
| A-reject-403 — reject: qa-user denied | PASS | Local D1/H3 + Mock Clerk | {"success":false,"data":null,"code":"FORBIDDEN"} |
| A-admin — D1 admin can read all lists/details | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，A-admin；断言全部满足 |
| A-forge — Client role/status/reviewer cannot elevate a normal user | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，A-forge；断言全部满足 |
| A-expired — Missing/expired/forged Clerk session fails closed | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，A-expired；断言全部满足 |
| A-sync-new — New Clerk sync creates user role despite publicMetadata=admin | PASS | Local D1/H3 + Mock Clerk | {"role":"user","stableId":true} |
| A-sync-admin — Clerk profile sync preserves local admin role and id | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，A-sync-admin；断言全部满足 |
| A-access — Access endpoint represents anonymous/user/admin and no-store | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，A-access；断言全部满足 |
| B-pagination — Pending list stable order, page/total/counts, no duplicates | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，B-pagination；断言全部满足 |
| B-invalid — Admin list invalid query / detail missing or malformed | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，B-invalid；断言全部满足 |
| C-detail — URL-only detail matches selected record and timestamp | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，C-detail；断言全部满足 |
| C-audit-fields — Reviewed detail exposes real reviewer (acceptance expectation) | FAIL | Local D1/H3 + Mock Clerk | AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: + actual - expected  + undefined - 'cfb79d70-3b22-42ff-b4bd-a4e5593986f6' |
| D-normal — Approve through actual HTTP handler atomically publishes and links | PASS | Local D1/H3 + Mock Clerk | {"result":{"submissionId":"4fbc8713-dc56-4f6d-be4e-5aebbb27c038","projectId":"e7e5ba3c-4be6-470b-a01d-ad3dbd8e1522","status":"approved"},"reviewedBy":"cfb79d70-3b22-42ff-b4bd-a4e5593986f6","publishedAt":1794041595} |
| D-retry — Lost-response retry / repeat approve produces 409 and no extra project | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-retry；断言全部满足 |
| D-lost-wire — HTTP response lost after successful commit; retry cannot create another project | PASS | Local D1/H3 + Mock Clerk | {"afterLostResponse":"approved","retry":"NOT_PENDING"} |
| D-validation — Invalid slug/URL/category/stage/length/type rejected without mutation | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-validation；断言全部满足 |
| D-conflicts — Slug and normalized URL conflict return 409 without insert/link | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-conflicts；断言全部满足 |
| D-insert-failure — Project INSERT constraint failure leaves submission pending | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-insert-failure；断言全部满足 |
| D-update-rollback — Batch UPDATE trigger failure rolls back prior Project INSERT | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-update-rollback；断言全部满足 |
| D-concurrent-approve — Two admins approve same submission concurrently; exactly one project | PASS | Local D1/H3 + Mock Clerk | [{"submissionId":"a34cf84b-6c0a-4cdd-a4b8-2aaa9c58e803","projectId":"f68d6a84-97bc-4c9b-b14e-19898558106d","status":"approved"},{"code":"NOT_PENDING"}] |
| D-concurrent-reject — Approve and reject race resolves to one terminal state without orphan | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-concurrent-reject；断言全部满足 |
| D-state-change — State changed after preflight but before batch prevents publication | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-state-change；断言全部满足 |
| D-conflicts-at-batch — Concurrent slug/URL conflicts after both preflights rely on actual unique indexes | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-conflicts-at-batch；断言全部满足 |
| D-db-error — Database batch transport error leaves pending row and no Project | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，D-db-error；断言全部满足 |
| E-reject — Reject persists actual reviewer/time, creates no public Project, repeat=409 | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，E-reject；断言全部满足 |
| DB-constraints — Migrations enforce FK/slug URL unique/status role CHECK | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，DB-constraints；断言全部满足 |
| DB-orphans — All service-created approved rows link to a published project | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，DB-orphans；断言全部满足 |
| F-filter — Public source only projects, published only; pending and rejected hidden | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-filter；断言全部满足 |
| F-pagination — Default/page/pageSize/total/pageCount/stable ordering | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-pagination；断言全部满足 |
| F-filters — Search/category/stage/combined/name ascending and descending | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-filters；断言全部满足 |
| F-builder — Public DTO joins correct builder and avatar | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-builder；断言全部满足 |
| F-invalid — Illegal query returns 400; SQL injection and LIKE wildcard literal safe | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-invalid；断言全部满足 |
| F-db-errors — Missing DB=503; broken DB=500; no internal error details exposed | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，F-db-errors；断言全部满足 |
| F-stats — Catalog counts match SQL; recent Building/Experiment counted as launches | PASS | Local D1/H3 + Mock Clerk | {"projects":7,"openSource":7,"launchesThisWeek":6,"builders":1} |
| H-origin — Cross-site and mismatched Origin denied; same-origin allowed | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，H-origin；断言全部满足 |
| H-forge-create — Public Submission body cannot set approved/project/reviewer/role | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，H-forge-create；断言全部满足 |
| B-empty — Empty status page returns valid empty state contract | PASS | Local D1/H3 + Mock Clerk | acceptance-results.json，B-empty；断言全部满足 |
| UI-race-late-A — Open A then B; A late cannot replace edited B or target | PASS | Vue Mock | ui-function-results.json，UI-race-late-A；断言全部满足 |
| UI-race-late-B — A early and B late; stale A ignored while loading B | PASS | Vue Mock | ui-function-results.json，UI-race-late-B；断言全部满足 |
| UI-close — Close while loading prevents stale detail reappearing | PASS | Vue Mock | ui-function-results.json，UI-close；断言全部满足 |
| UI-tab — Tab switch clears form and invalidates pending detail | PASS | Vue Mock | ui-function-results.json，UI-tab；断言全部满足 |
| UI-actions — Double approve/reject/select/close during action results in one stable request | PASS | Vue Mock | ui-function-results.json，UI-actions；断言全部满足 |
| UI-retry — Detail error then reopen; action rejection preserves correct form and retry | PASS | Vue Mock | ui-function-results.json，UI-retry；断言全部满足 |
| UI-mismatch — Inconsistent formOwner cannot send approval/rejection | PASS | Vue Mock | ui-function-results.json，UI-mismatch；断言全部满足 |
| UI-list-contract — Current Pending/Published/Rejected requests use actual APIs and correct pagination | PASS | Vue Mock | ui-function-results.json，UI-list-contract；断言全部满足 |
| UI-last-page — Review final row on page 2 must retain navigation to remaining 20 pending rows | FAIL | Vue Mock | AssertionError [ERR_ASSERTION]: page=2, pageCount=1, total=20, rows=0 |
| G-data — Home and Directory consume same endpoint and retain identical ProjectPublic fields | PASS | Vue Mock | ui-function-results.json，G-data；断言全部满足 |
| G-state-ready — Home + Directory ready | PASS | Vue Mock | ui-function-results.json，G-state-ready；断言全部满足 |
| G-state-empty — Home + Directory empty | PASS | Vue Mock | ui-function-results.json，G-state-empty；断言全部满足 |
| G-state-loading — Home + Directory loading | PASS | Vue Mock | ui-function-results.json，G-state-loading；断言全部满足 |
| G-state-failure — Home + Directory failure | PASS | Vue Mock | ui-function-results.json，G-state-failure；断言全部满足 |
| G-state-bad-envelope — Home + Directory bad-envelope | PASS | Vue Mock | ui-function-results.json，G-state-bad-envelope；断言全部满足 |
| G-query — Directory derives query from route and resets pagination when category changes | PASS | Vue Mock | ui-function-results.json，G-query；断言全部满足 |
| G-long-query — 81-char Directory q must not silently become unfiltered (acceptance expectation) | FAIL | Vue Mock | AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: + actual - expected  + undefined - 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' |
| G-route-race — Rapid Stage then Sort before route commit must preserve both filter intents | FAIL | Vue Mock | AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: + actual - expected  + undefined - 'Building' |
| Browser-Home — 首页已批准项目、字段、Builder 和真实 catalog | PASS | Browser + local built Worker | 14 published / 1 builder / 7 open source / 14 rolling-7-day publications；QA Approved Browser visible；pending/rejected/unpublished fixtures absent |
| Browser-Directory — Directory 同一项目和 Builder | PASS | Browser + local built Worker | QA Approved Browser / https://qa-browser-0.example/ / Developer Tools / Launched / QA Browser Builder 与首页一致 |
| Browser-Filters — 等待路由完成后的分类 + 阶段 + 名称倒序组合 | PASS | Browser + local built Worker | ?category=Design&stage=Building&sort=name_desc；5 条 Design/Building；名称倒序 |
| Browser-Refresh — 筛选 URL 刷新 | PASS | Browser + local built Worker | reload 保留 Design / Building / name_desc 和 5 条结果 |
| Browser-Empty — 无结果与清空筛选 | PASS | Browser + local built Worker | q=no-such-qa-project 显示 No projects match these filters；Clear All 恢复14条 |
| Browser-Pagination — 第二页及前后导航 | PASS | Browser + local built Worker | page=2 显示 QA Project 12/13，Showing 13–14 of 14；q=QA&sort=name 在后退/前进后保持，首/二页结果恢复 |
| Browser-LongQuery — 81 字符搜索不应成为无条件列表 | FAIL | Browser + local built Worker | 输入81个x，URL和筛选芯片保留q，仍显示14 matching、Showing 1–12 of 14 |
| Browser-RapidFilters — 快速阶段与排序更改应保留两者 | FAIL | Browser + local built Worker | Design下连续 select Building、name_desc 后 URL只有category=Design&sort=name_desc，Stage恢复All、结果7条；单独再选Building为5条。G-route-race对当前函数确定性重现。 |
| Browser-Images — 已配置但404的图片回退 | FAIL | Browser + local built Worker | 首页missing-preview img.complete=true,naturalWidth=0，坏图仍存在；Directory missing-logo显示坏图；无替代分支 |
| Browser-XSS — 合成script文字按文本渲染 | PASS | Browser + local built Worker | `QA <script>alert(1)</script>`显示为文字；DOM没有textContent恰为alert(1)的script节点 |
| Browser-AnonymousAdmin — 匿名访问后台跳到登录 | PASS | Browser + local built Worker | /admin/projects -> /login?returnTo=/admin/projects；登录页说明Clerk未配置 |
| Browser-Hydration — 样本页面SSR/客户端导航及日志 | PASS | Browser + local built Worker | SSR HTML含D1项目，客户端筛选/分页可用；观测的warn/error日志为空。仅限本次样本，不涵盖真实Clerk页面 |
| Browser-RealAdmin — 真实Clerk普通用户/管理员、登出和过期 | NOT RUN | Browser + local built Worker | 隔离构建刻意不提供真实Clerk密钥；未进行真实登录或角色变更 |
| Remote D1 batch/concurrency | NOT RUN | Cloudflare远端 | 没有获准且明确隔离的远端测试资源 |
| Real Clerk sessions | NOT RUN | Clerk真实测试应用 | 未登录真实普通用户/Admin，没有改动用户权限 |
| Admin browser E2E | NOT RUN | Browser + real Clerk | 已测匿名跳转；登录后的完整审核未测 |
| Structured Submission integration | NOT RUN | Workstream A | Integration Pending — Awaiting Workstream A |

## 11. Findings

**必须先修复的 P0/P1：本轮未确认。** 下列验收失败不得因为现有279项测试通过而省略。ENV-01记录安装环境差异，不归因于本轮业务代码变更。

### B-01 — 审核清空末页后，页码越界且分页入口消失

- **Issue ID:** B-01
- **Severity:** P2
- **Module:** Admin Projects / 审核后刷新
- **File:** `app/pages/admin/projects.vue`
- **Line:** 179、205、282（固定提交）
- **Evidence:** `UI-last-page` FAIL：`page=2, pageCount=1, total=20, rows=0`；refresh后没有页码收敛。分页只在pageCount>1时渲染。[源码](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/pages/admin/projects.vue:179)
- **Steps to Reproduce:** 准备21条pending；进入第2页，审核唯一一条；refresh返回20条总数、1页、当前页空数组。当前页面函数测试执行了该返回序列。
- **Expected:** 回到有效页并显示剩余pending，或保留可返回前页的入口。
- **Actual:** 停留page=2；total仍20，pendingRows为空，分页消失。
- **Impact:** 审核成功后看不到剩余队列，需要刷新或切Tab恢复；数据库审核结果本身正确。
- **Recommended Fix:** 成功动作后将页码收敛到有效页并重新加载；补充最后一页变空的组件/浏览器回归。本轮不修改。

### C-01 — 审核详情没有输出已保存的审核人

- **Issue ID:** C-01
- **Severity:** P2
- **Module:** Submission Detail / 审计信息
- **File:** `server/services/submissions.ts`、`shared/submissions.ts`、`app/pages/admin/projects.vue`
- **Line:** 29、41、288（分别对应上述文件，固定提交）
- **Evidence:** `C-audit-fields` FAIL：临时D1 reviewed_by为真实合成管理员本地ID，但GET详情data.reviewedBy为undefined。DTO和toPublic均缺少该字段。[映射](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/server/services/submissions.ts:29)
- **Steps to Reproduce:** 以Admin拒绝一条pending；查询数据库reviewed_by；再GET `/api/admin/submissions/<id>`。
- **Expected:** 适用的审核详情能核对审核人及时间。
- **Actual:** reviewedAt存在，审核人未返回；当前审核面板也不展示审计信息。
- **Impact:** 数据库有审计事实，但后台详情无法完成本轮要求的审核人核验；不是审核人被客户端伪造。
- **Recommended Fix:** 后续独立变更通过Admin专用详情契约安全返回并展示审核人；协调工作流A，避免直接扩展公开数据契约。本轮不修改DTO。

### G-01 — Directory 超长搜索仍显示未搜索的完整结果

- **Issue ID:** G-01
- **Severity:** P2
- **Module:** Directory Query
- **File:** `app/components/directory/ProjectDirectory.vue`
- **Line:** 77、243（固定提交）
- **Evidence:** `G-long-query`及`Browser-LongQuery` FAIL；81个x保留在输入、URL和筛选芯片，结果仍为14 matching / 1–12 of14。[请求条件](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/components/directory/ProjectDirectory.vue:77)
- **Steps to Reproduce:** 在Directory搜索框粘贴81字符并等待debounce，或直接访问带该q的URL。
- **Expected:** 按共享80字符契约限制输入/显示错误，不将其当作有效筛选后静默丢弃。
- **Actual:** requestQuery不发送q，服务端返回全列表；同样q直接请求API会400。
- **Impact:** URL、用户所见筛选与真实查询不一致。此项为旧报告问题，本轮重新复现。
- **Recommended Fix:** 输入、路由和API统一使用共享搜索长度契约；不要用省略q处理非法值。

### G-02 — 首页两项统计文案没有表达实际SQL口径

- **Issue ID:** G-02
- **Severity:** P2
- **Module:** HomeStats / Catalog
- **File:** `server/services/projects.ts`、`app/components/home/HomeStats.vue`
- **Line:** 48、21（分别对应上述文件，固定提交）
- **Evidence:** 实际SQL COUNT所有builders；launchesThisWeek COUNT滚动7天内所有published Project。浏览器14个published中只有5个Launched，却显示14 Launches This Week。[统计SQL](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/server/services/projects.ts:48)
- **Steps to Reproduce:** 在临时D1准备最近发布的Building/Experiment项目及没有活动记录的Builder，读取API catalog并打开首页。
- **Expected:** 文案明确表达Total Builders、最近7天发布数，或SQL按明确的Active/Launch/自然周定义统计。
- **Actual:** 展示Active Builders与Launches This Week，但SQL没有活动、Launched或自然周条件。
- **Impact:** 数字来自真实D1，但用户可能把站点收录误解成活跃或正式上线数量。
- **Recommended Fix:** 明确统计定义，再调整文案或查询；本轮不替产品决定新的活动规则。

### G-03 — 图片URL存在但加载失败时没有回退

- **Issue ID:** G-03
- **Severity:** P3
- **Module:** Homepage ProjectCard / Directory
- **File:** `app/components/home/ProjectCard.vue`、`app/components/directory/ProjectDirectory.vue`
- **Line:** 28、336（分别对应上述文件，固定提交）
- **Evidence:** `Browser-Images` FAIL；本机404预览图complete=true、naturalWidth=0仍保留img，Directory logo也显示坏图；仅URL为空才进入占位分支。[图片分支](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/components/home/ProjectCard.vue:28)
- **Steps to Reproduce:** 将合成Project的previewImageUrl/logoUrl指向本机不存在的图片，打开首页和Directory。
- **Expected:** 加载失败后展示现有占位图形。
- **Actual:** 继续显示坏图，没有error状态转换。
- **Impact:** 图片404/禁止热链时损害展示；不影响Project权限或发布事实。
- **Recommended Fix:** 增加图片加载错误状态并复用现有占位内容，包含Builder头像回归。本轮未修改UI。

### G-04 — 快速连续筛选会覆盖尚未完成的路由更新

- **Issue ID:** G-04
- **Severity:** P2
- **Module:** Directory 筛选导航
- **File:** `app/components/directory/ProjectDirectory.vue`
- **Line:** 128、137、147、152（固定提交）
- **Evidence:** `Browser-RapidFilters`及`G-route-race` FAIL；Design下快速先选Building再选name_desc，最终URL仅category=Design&sort=name_desc，阶段恢复All、返回7条；单独补选Building后为5条。[Query合并](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/app/components/directory/ProjectDirectory.vue:128)
- **Steps to Reproduce:** 在第一次router.replace尚未反映到route.query时触发下一筛选。当前函数测试用受控未提交路由稳定重现：第二个target包含sort但不含stage。
- **Expected:** 连续意图合并为category=Design、stage=Building、sort=name_desc。
- **Actual:** 每次从旧route.query构造完整Query，后一次更新覆盖前一次待完成筛选。
- **Impact:** 快速操作时筛选丢失；等待每次导航完成后逐项操作正常。
- **Recommended Fix:** 维护待提交Query或串行/合并导航，并对快速组合筛选做浏览器回归。

### ENV-01 — 复制的安装依赖与锁定的Nitro补丁不一致

- **Issue ID:** ENV-01
- **Severity:** P2（安装环境观察；临时副本归一后通过）
- **Module:** Worker 构建依赖 / Body Guard
- **File:** `patches/nitropack@2.13.6.patch`、`pnpm-workspace.yaml`、已安装Nitro的`dist/presets/cloudflare/runtime/_module-handler.mjs`
- **Line:** patch 9–10；安装副本89（固定安装快照）
- **Evidence:** 仓库声明body=request.body，复制的已安装文件却是Buffer.from(await request.arrayBuffer())；首次构建测试48/113通过，取消/提前停止等65项失败。应用原有patch并重建后113/113通过。[既有补丁](/private/tmp/building-pub-admin-acceptance.fGBV9R/repo/patches/nitropack@2.13.6.patch:9)
- **Steps to Reproduce:** 用该未应用补丁的安装副本Build，再运行`server/api/write-body-limit.workers.test.ts`；limiter缺失场景产生29字节而期望0，超限流没有被提前取消。
- **Expected:** 安装产物与锁文件补丁一致，Guard/limiter之前不完整预读Body。
- **Actual:** 首次复制依赖不一致；业务guard虽能返回413，无法阻止更早的整流读取。
- **Impact:** 安装错配可使流式读取保护失效；仅Build和test:unit通过无法发现。
- **Recommended Fix:** 在后续正式环境按现有锁文件确认补丁实际生效，再运行构建产物测试。收尾只读检查已发现主目录安装文件含补丁，不能将初始问题继续断言为该目录当前状态；工作流A的新构建未在本轮复测。

## 12. Remaining Risks

| 未覆盖范围 | Result | 必须补做 |
|---|---|---|
| 命名Baseline追踪 | BLOCKED | 由负责基线的流程明确Tag/commit；本轮没有擅自建Tag |
| 真实Clerk认证 | NOT RUN | 测试应用中普通用户/Admin、session_token校验、登出和过期 |
| 启用真实Clerk的生产Worker | NOT RUN | 构建时/运行时配置、SDK中间件及真实Cookie流程 |
| 管理员浏览器审核 | NOT RUN | 真账号下三Tab、详情、动作、刷新、键盘/网络延迟与最后页 |
| 远端Cloudflare D1 | NOT RUN | 明确隔离测试库中的batch、并发、网络故障、失败恢复及读后写 |
| 正式域名部署 | NOT RUN | 不推断building.pub已上线，没有部署或生产扫描 |
| 浏览器API失败/超时UI | NOT RUN（浏览器） | 当前有Vue Mock PASS；需在测试环境现场故障注入 |
| 跨地域限流、真实网络中断 | NOT RUN | 本轮Binding和上游受控；本机HTTP断线不等于Cloudflare网络层 |

本轮不证明所有并发交错穷尽：Node中的Service对本机Miniflare D1 binding发出并发操作，分布式网络、平台调度和故障恢复仍存在验证边界。数据库外键也没有替代业务授权。

临时日志可能被系统清理。持久报告保留了SHA、脚本入口、关键实际输出、复现条件和判定；辅助测试脚本未安装进项目正式测试套件。后续独立修复应将对应失败用例转成项目回归测试。

## 13. Integration Dependencies

**Integration Pending — Awaiting Workstream A**。

本轮仅证明固定提交已有的URL-only Submission审核和公开发布路径，不因缺少Structured Submission字段判定工作流B失败。测试期间已观察到A正在主工作区修改相关文件，但没有读取其半完成结果进行混合验收。

A完成后必须固定新SHA，重新验收：真实Metadata→SubmitProcess最终编辑→Structured Submission写入D1 pending→Admin详情预填→Approve→Published Project→Homepage与Directory。同一Submission ID、最终编辑字段、审核表单归属、projectId和公开DTO必须逐项对应；重跑本轮发现的分页、详情审计和Query失败场景。

复测入口（在明确隔离的新版本执行，不连接生产）：

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm build
pnpm db:check
pnpm design-system:check-production
node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/api/write-body-limit.workers.test.ts
```

本轮临时脚本可从固定clone复核，先确认本机端口可用：

```bash
cd /private/tmp/building-pub-admin-acceptance.fGBV9R/repo
node --experimental-transform-types --import ./scripts/alias-register.mjs ../acceptance.mjs
node --experimental-transform-types --import ./scripts/alias-register.mjs ../ui-functions.mjs
```

这两个脚本仍包含针对已确认缺口的失败断言，预期不会因为正常业务路径通过而退出0。没有在报告完成后自动修复或进入A/B联调。

## 14. Final Verdict

这里的PASS只指已说明的验证等级；CONDITIONAL表示核心可用但存在本轮缺口或关键真实环境未测；FAIL表示已复现的验收要求不成立。

| Module | Verdict | 依据 |
|---|---|---|
| Admin Authorization | CONDITIONAL | 本机HTTP/D1授权与角色同步通过；真实Clerk未测 |
| Pending Submission List | CONDITIONAL | 数据、分页、排序通过；B-01审核后越界页码失败 |
| Submission Detail | CONDITIONAL | URL-only详情与乱序保护通过；C-01审核人缺失 |
| Approve | CONDITIONAL | 本机成功、冲突、回滚、并发和响应丢失重试通过；真实Clerk/远端D1未测 |
| Reject | CONDITIONAL | 本机拒绝、审核人、时间、重复及公开隔离通过；真实环境未测 |
| D1 Integrity | CONDITIONAL | 原生本机D1 binding完整性验证通过；远端平台未测 |
| Public Project API | PASS | 本机实际handler/Service/D1的过滤、查询、分页、关联和错误契约通过；统计文案另列 |
| Homepage Display | CONDITIONAL | 本机浏览器真实Project可见；G-02统计语义和G-03图片回退缺口 |
| Directory Display | FAIL | G-01超长搜索和G-04快速筛选丢失已复现；G-03图片回退缺失 |

**Admin Review Baseline Acceptance: CONDITIONAL**

**Public Display Baseline Acceptance: FAIL**

**Ready for Structured Submission Integration: CONDITIONAL**

**Ready for v0 Production: NO**

管理员审核发布核心可以作为后续集成的依据；完整验收需补齐记录的UI/审计缺口、明确命名Baseline并完成真实Clerk与隔离远端D1验证。公开展示存在确定失败，不能以单元测试通过给出生产上线结论。本轮在本报告交付处停止，未自动进行业务修复。
