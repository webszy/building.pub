# building.pub v0 — Submit 三步联调与持久化

日期：2026-11-07（Asia/Shanghai）。工作目录：`/Volumes/Development/Workspace/building.pub`。

## 1. Executive Summary

本轮实现 P1-01 的 Metadata → 用户编辑 → Submission 持久化 → 真实回执 → 管理员审核数据闭环。

- `/submit` 由页面拥有同一份草稿；Begin 只提取 Metadata 或手动继续，Process 才能最终提交。
- 结构化提交保存 Name、Tagline、Description、Logo URL、Preview Image URL、Category、Stage。旧 URL-only 请求继续可用。
- Done 只在 API 确认成功、返回真实 UUID、pending 状态和有效提交时间后出现。重复、失败和未确认响应保留表单。
- 管理员读取同一条 Submission 的完整资料，在原有 Session 身份检查通过后预填表单；Approve 继续使用原有 Service 与 D1 batch 创建正式 Project。
- Drizzle 生成 `0003_submission_details.sql`，只增加 submissions 的 7 个可空列；0000–0002、Project/Billing 表、Nitro Patch 与底层安全实现未修改。

完整单元测试 **324/324 PASS**；当前构建的 Workers 安全回归 **113/113 PASS**；Typecheck、Lint、Build、db:check 和生产调试页隔离检查均 PASS。真实本机浏览器完成匿名提交，并在独立 Miniflare D1 中核对成功页 ID。

`registry:check` 仍失败；`test:design-system` 为 **17 PASS / 1 FAIL**。根因是修改前已存在的 10 个业务组件漏登，本轮没有为通过检查扩展到其他页面。本轮三个 Submit 组件已登记，Props 校验通过；相关文档、示例和组件测试已补充。

**Ready for v0 End-to-End Acceptance: CONDITIONAL**。代码与本机隔离链路已验证；真实 Clerk 管理员浏览器会话、目标远端 D1 迁移及部署环境、公网 Metadata 样本仍需验收。

### 起始基线与授权边界

| 项目 | 实际状态 |
| --- | --- |
| 分支 / HEAD | `main` / `14d263199c0609065c0fff95aa0ad2a144d22117`，`fix: finish backend safety round 1.1` |
| 起始工作区 | 干净 |
| `v0.0.0-baseline` | 本地不存在；远端 `git ls-remote --tags origin 'refs/tags/v0.0.0-baseline*'` 成功且无匹配。不创建、移动或删除 Tag |
| Baseline 报告 | `_docs/building-pub-v0-baseline.md` 不存在 |
| 开发前阅读 | Backend Review、Backend Regression Round 1、Backend Fix Round 1.1、Registry、设计系统文档与 Stitch submit/submit2/submit3 参考 |
| CodeGraph | 无可用 MCP、无 `.codegraph/`，直接检索源码；没有初始化索引 |
| 流程 | 根据附件明确授权完成实现、增量 Migration、隔离测试、完整检查及本报告；使用 cdf 和 Workers best practices 指引控制范围 |
| 数据库 | 只在新建 `:memory:` SQLite 或 `d1Persist: false` 的独立 Miniflare D1 中应用 Migration 与写入合成数据 |
| Git / 部署 | 未 Commit、Push、Release、创建 Tag 或部署；未操作现有持久化 D1 或远端 D1 |

## 2. Architecture & Data Flow

```mermaid
flowchart TD
  Begin[SubmitBegin: Website URL] --> Extract[POST /api/metadata/extract]
  Extract -->|建议| Draft[页面拥有的 SubmissionDraft]
  Extract -->|失败| Manual[Retry / Continue Manually]
  Manual --> Draft
  Draft --> Process[SubmitProcess: 编辑 / 校验 / 预览]
  Process -->|最终确认| Submit[POST /api/submissions]
  Submit -->|await INSERT| Pending[D1 submissions: pending]
  Pending --> Receipt[真实 UUID + pending + submittedAt]
  Receipt --> Done[SubmitDone]
  Pending --> Review[Admin Session 身份检查 + 预填]
  Review -->|Reject| Rejected[rejected: 不公开]
  Review -->|Approve: 原有 D1 batch| Published[projects.published_at 非空]
  Published --> PublicAPI[GET /api/projects]
  PublicAPI --> Home[Homepage]
  PublicAPI --> Directory[Directory]
```

Metadata 不创建 Submission，也不把 canonicalUrl/finalUrl 写回网站地址。匿名提交只进入候审表；公开查询仍只读取已发布 projects。首页与 Directory 的生产代码及共同 Project Service 无需修改。

## 3. Changed Files

| 文件 | 实际变更 |
| --- | --- |
| `app/pages/submit.vue` | 页面持有 Session，绑定 Begin/Process/Done，连接真实 POST，卸载时取消请求 |
| `app/components/submit/submit_begin.vue` | 移除直接提交；URL 提取、真实加载/错误、Retry、Continue Manually；保留 Stitch 结构 |
| `app/components/submit/SubmitProcess.vue` | 真实编辑表单、共享枚举、字段错误、图片失败回退、预览、Back/Retry/Submit |
| `app/components/submit/SubmitDone.vue` | 真实项目、URL、ID、时间、Pending Review；Explore Projects 与重置；移除 Mock 与未实现承诺 |
| `app/utils/submit-session.ts`（新增） | 草稿、提取版本、AbortController、字段编辑归属、提交锁与回执校验 |
| `shared/projects.ts` | 提取原有 80/140/2000 上限为共享常量，枚举不变 |
| `shared/submissions.ts` | Draft/结构化 DTO/回执、双模式校验、复用 Project 字段校验、Admin DTO 扩展 |
| `server/database/schema/index.ts` | submissions 新增 7 个 nullable 字段 |
| `drizzle/0003_submission_details.sql`、`drizzle/meta/0003_snapshot.json`（新增）、`drizzle/meta/_journal.json` | Drizzle 生成的增量 Migration、快照与 journal |
| `server/api/submissions/index.post.ts` | 将已校验项目资料传入现有 Service，保留受限读取与现有返回格式 |
| `server/services/submissions.ts` | 保存项目资料并扩展管理员读模型；审核事务实现不变 |
| `app/utils/admin-review-session.ts` | 当前请求与对象身份核对通过后预填 7 个字段 |
| `app/pages/admin/projects.vue` | 列表显示名称/tagline，详情显示 ID、状态、审核时间与审核人 |
| `app/utils/submit-session.test.ts`（新增）、`shared/submissions.test.ts` | 提取、竞态、编辑、双模式、验证与成功门槛测试 |
| `server/api/submissions/integration.test.ts`（新增） | 实际 API handler、Drizzle D1 adapter、隔离 SQLite、审核与 Migration 回归 |
| `scripts/test-database.ts`（新增）、`server/services/submissions.test.ts` | 原有 Service 测试改用完整实际 Migration 链和独立 D1 形状适配器 |
| `scripts/submit-flow.workers.test.mjs`（新增） | 真实原生 HTMLRewriter、真实临时 D1、完整 Migration 和 API/审核/并发链路 |
| `scripts/submit-components.test.mjs`（新增）、`app/utils/admin-review-session.test.ts` | 编译真实 SFC 验证渲染/事件，扩展管理员资料预填与 A/B 保护 |
| `package.json` | 将新增测试加入现有 test:unit；不增加或升级依赖 |
| `registry/components.json`、`docs/design-system/components/submit-flow.md`（新增）、`dev/design-system.vue` | 本轮组件 Props/Events/状态、Registry 与开发模式 fixture 示例 |
| `scripts/check-registry.mjs`、`scripts/check-registry.test.mjs` | 按已安装 Nuxt 规则识别 Submit 重复目录前缀及下划线名称，补充针对性测试 |
| 本报告（新增） | 记录实现、真实证据、限制和未提交文件 |

工作期间另一个验收流程新增 `_docs/building-pub-v0-admin-publication-acceptance.md`。该文档针对固定 `14d2631` 的独立验收，不是本轮创建或修改的文件，已完整保留。其结论不冒充为当前新实现的验证结果。

## 4. Database Migration

生成命令：

```bash
pnpm --config.verify-deps-before-run=false db:generate --name=submission_details
```

产物 `drizzle/0003_submission_details.sql` 为 7 条 `ALTER TABLE submissions ADD ... text`：

| 列 | Drizzle 字段 | 兼容设计 |
| --- | --- | --- |
| name | name | nullable |
| tagline | tagline | nullable |
| description | description | nullable |
| logo_url | logoUrl | nullable |
| preview_image_url | previewImageUrl | nullable |
| category | category | nullable，API/TypeScript 共用既有 Project 枚举 |
| stage | stage | nullable，API/TypeScript 共用既有 Project 枚举 |

本轮不新增 Kind/Is Open Source 表单，因此不新增相应 Submission 列。没有增加 slug、发布、角色或用户归属字段。

既有 URL-only 行读取新列为 null；管理员继续手动补全。新请求经共享校验器检查字段类型、长度、URL 和枚举后落库；status/reviewedBy/reviewedAt/projectId 仍由服务端控制。保留 pending normalized URL 唯一索引、限流表与错误映射。

隔离 SQLite 测试先应用 0000–0002，预置旧 Submission 和 Billing sentinel，再应用 0003；旧行、Billing 数据和除 submissions 外全部 sqlite_master 定义保持一致，foreign_key_check 为空。真实 workerd/D1 测试也运行完整链并读取 Migration 前创建的旧行。

部署新代码前必须在对应获准目标库应用 0003；本轮没有执行该部署步骤。回退代码时可保留这些可空列，不需要删除数据或自动降级数据库。

## 5. API Contract

### Metadata

```http
POST /api/metadata/extract
Content-Type: application/json

{"url":"https://example.com/project"}
```

成功仍为 `{ success: true, data: WebsiteMetadata }`。实际返回包含 inputUrl、finalUrl、title、description、siteName、imageUrl、faviconUrl、canonicalUrl、og、twitter。

映射为 title → name，description → tagline/description，faviconUrl → logoUrl，imageUrl → previewImageUrl。null 变为空编辑字段。建议不截断；超出 Project 上限时明确显示错误，由用户修改。

Metadata 错误契约保持 `{ success: false, error: { code, message } }`，客户端按固定安全文案处理 429、413、503、超时、阻断地址、抓取失败与非 HTML。原生 HTMLRewriter、entities 解码、限流 Binding 与 8192-byte Guard 均未重写。

### Submission

旧模式：只有 projectUrl 的请求仍采用 URL-only 路径。与旧请求兼容，额外的审核、发布、角色字段被安全忽略。

结构化模式：任一项目资料字段出现即进入完整业务校验；name/category/stage 必须有效，不能因部分缺失退回 URL-only 并丢弃其他资料。tagline/description/图片可空；缺省或空串保存为 null。未接入的 kind/isOpenSource 被拒绝。

```json
{
  "projectUrl": "https://example.com/project",
  "name": "Example Product",
  "tagline": "A useful tool for builders",
  "description": "A lightweight developer tool.",
  "logoUrl": "https://example.com/favicon.ico",
  "previewImageUrl": "https://example.com/og.png",
  "category": "Developer Tools",
  "stage": "Building"
}
```

Name 必填且最多 80 字符；Tagline 最多 140，Description 最多 2000；URL 最多 2000，要求 http(s)、无 userinfo。Website URL 复用原规范化与去重规则。Category 五项与 Stage 三项完全复用 `shared/projects.ts`。

仍使用 `readLimitedJson(event, SUBMISSION_BODY_MAX)`，上限 **8192 bytes**。前端另检查完整 JSON 的 UTF-8 大小，提示文字/URL 总量超限；不会扩大原安全上限。

写入成功后返回 HTTP **201**，格式不变：

```json
{
  "success": true,
  "data": {
    "id": "65e47761-1695-4d65-8f54-55591760ca96",
    "status": "pending",
    "submittedAt": "2026-11-07T09:03:05.574Z"
  }
}
```

上例来自本轮真实浏览器对临时 D1 的提交。ALREADY_PENDING / ALREADY_PUBLISHED 仍为 409；无 Binding 为 503；非法字段为 400；超限 413；数据库失败受控返回失败。客户端 status、reviewedBy、reviewedAt、projectId、publishedAt、role 均不会成为持久化值。

Admin 列表和详情继续使用原 envelope，增加 7 个 nullable 字段及 reviewedBy。不新增公开 Submission 查询接口。

## 6. Frontend State Management

`submit.vue` 创建 `createSubmitSession()`，通过 Props/Events 连接三个现有组件，无新增状态库。页面内状态为 begin/process/done；提取 idle/loading/success/error；提交 idle/submitting/success/error。

- 提取请求使用 AbortController 和递增 serial；完成时再次核对 serial、当前 URL、disposed 状态。用户修改 URL、Back、手动继续、重置或卸载会作废旧请求。
- 对自动建议逐字段记录编辑归属。重试只刷新未编辑字段；请求期间新输入也会获得保护。URL 改变时清除未编辑旧建议，保留用户编辑并提示核对。
- 不采用 canonicalUrl/finalUrl 替换用户地址。提取不写库，也没有固定 Timer 模拟进度；12 秒 Timer 只用于真实请求超时。
- 提交前使用共享规则验证并生成独立请求快照；最终发送的就是当前表单的确认资料。submitting 期间锁定字段、Back、重置和重复提交。
- 失败保留整个草稿；冲突不制造回执。成功必须为 success=true、有效 UUID、pending 和有效 submittedAt，才构造 ConfirmedSubmission 并进入 Done。
- Submit Another Project 清空草稿、错误、编辑归属与回执。无 Query/Storage 恢复；刷新从 Begin 开始。
- Process 图片只使用远程 URL，经协议校验；加载失败进入图形或首字母占位，不开发上传。

Done 使用指定成功标题和描述，展示真实字段。移除了固定项目、虚构编号/统计、24h 承诺、Claim 文案及 `/products` 链接。Explore Projects 指向 `/directory`。

## 7. Admin Review Integration

`toPublic()` 返回 Submission 自身保存的资料。`applyDetail()` 保留既有 token、selectedId、detail.id 和 action 检查，检查通过后才写入 name/tagline/description/logoUrl/previewImageUrl/category/stage，再设置 formOwnerId。

打开 B 会重置 A 的表单；A 晚返回不能覆盖 B 的项目、分类、阶段或管理员编辑。关闭、切 Tab、操作锁与审批前归属检查保持原样。新增测试覆盖新字段的 A/B 乱序。

旧行 null 字段转为空输入；Category/Stage 沿用管理员原默认值。Slug 仍由管理员现有逻辑生成或补填，匿名提交不要求 slug，也不会拒绝合法的非拉丁项目名称。

管理员可再次编辑后批准；POST Approve 的最终表单进入原 parseProjectDraft 和原 D1 batch。Submission approved、projectId、reviewer 和时间与 Project published_at 一起验证；Pending/Rejected 不进入公开 Project API。本轮未改审批 Service 的事务模型、鉴权或 Billing。

## 8. Test Results

### 自动化检查

| 命令 | 实际结果 | 证据 |
| --- | --- | --- |
| `pnpm test:unit` | **PASS：324 tests，36 suites，0 failed/0 skipped** | `/tmp/building-pub-submit-flow/unit.log` |
| `pnpm typecheck` | **PASS，exit 0** | `/tmp/building-pub-submit-flow/typecheck.log` |
| `pnpm lint` | **PASS，exit 0，0 errors/warnings** | `/tmp/building-pub-submit-flow/lint.log` |
| `pnpm build` | **PASS，exit 0** | `/tmp/building-pub-submit-flow/build.log` |
| `pnpm db:check` | **PASS，exit 0** | `/tmp/building-pub-submit-flow/db-check.log` |
| `node --experimental-transform-types --import ./scripts/alias-register.mjs --test server/api/write-body-limit.workers.test.ts` | **PASS：113/113** | `/tmp/building-pub-submit-flow/built-worker.log` |
| `pnpm design-system:check-production` | **PASS：155 个输出文件无开发示例路由/fixture** | `/tmp/building-pub-submit-flow/production-isolation.log` |
| `pnpm registry:check` | **FAIL：原有 ProjectDirectory 等漏登** | `/tmp/building-pub-submit-flow/registry-check.log` |
| `pnpm test:design-system` | **17 PASS / 1 FAIL；唯一失败为原有 Registry 全组件覆盖检查** | `/tmp/building-pub-submit-flow/design-system.log` |
| `git diff --check` | **PASS** | 完成前实际执行 |

执行 pnpm 时加 `--config.verify-deps-before-run=false`，避免当前 pnpm 的依赖目录预检反复重装；最初已通过 `CI=true pnpm install --frozen-lockfile` 同步现有 lockfile 并应用已登记补丁，没有升级依赖或改 lockfile。已安装 ESLint 缺少顶层 bin 链接，因此 lint 用 `/tmp/building-pub-submit-flow/bin/eslint` 指向现有 eslint，并临时加入 PATH。没有修改项目依赖配置。

H3/Miniflare 初次在默认沙箱遇到回环监听 EPERM；允许本机监听后完整重跑通过。新测试编写中的适配器、夹具、类型和 lint 错误均修正后再执行，以表中最终结果为准。

### 覆盖与真实性

| 层次 | 通过内容 | 边界 |
| --- | --- | --- |
| 共享契约 / Session | 映射、null、长建议、校验、手动、Retry、URL 改变、旧响应、编辑保护、超时、互斥、冲突、坏回执、重置、卸载 | 网络可控，不冒称浏览器 |
| 真实 SFC 编译渲染 | Begin 错误与入口、全部输入、事件、锁、占位、Done 真实字段与无 Mock | Nuxt UI primitives 在此层隔离；真实交互另用浏览器 |
| 实际 handler + D1 adapter + SQLite | 完整字段与服务端归属、旧行迁移、并发、400/413/503、INSERT 故障、权限、编辑批准、公开过滤 | SQLite 为内存库，Clerk 会话为合成身份 |
| 真实 workerd + 原生 HTMLRewriter + D1 | 完整 Migration、旧行、提取到 pending、管理员预填与编辑批准、Project 关联/公开、同 URL 并发 201/409、已发布冲突、Rejected 隔离 | 真正 Miniflare D1，非 sqlite-proxy；上游 HTML 与 Clerk 身份为 fixture |
| 既有安全与 Billing | HTML entities、Metadata Fail-Closed、真实 Node/H3 413、原生 Workers 提前取消、Admin Session、Billing/角色等完整回归 | 目标部署环境仍需独立验收 |

### 实际浏览器验收

本轮在本机 IAB 打开当前 production bundle，Miniflare 绑定独立临时 D1 和静态资源。上游返回受控 HTML，使用真实前端、Nuxt UI、API、原生解析及 D1 写入，未接触现有持久化库。

1. 输入 `https://example.com/browser-integration`，提取后预填 5 个 Metadata 字段，保留原 URL。
2. 编辑 Name/Description 并选择共享 Category/Stage，Retry 后编辑保留。
3. Back → Continue Manually 恢复同一草稿。最终提交前直接读取临时 D1，结果为 `[]`。
4. 点击 Submit for Review 后展示真实 ID `65e47761-1695-4d65-8f54-55591760ca96`、Pending Review、最终名称和服务器时间；临时 D1 只读结果确认相同 ID、名称、URL、pending。
5. Submit Another Project 返回空 Begin；移动视口 390×844 下进入手动 Process、必填错误阻止提交，文档宽度未超出视口。
6. 刷新重置；保留阻断 URL 规则，失败后显示 Retry/Continue Manually；手动继续进入空资料表单。
7. 直达含 `?step=done&id=...` 的地址仍为 Begin，不能伪造成功。浏览器控制台未观察到 error/warn。

证据：`/tmp/building-pub-submit-flow/browser-done.png`、`browser-mobile-process.png`、`browser-persisted.json`。浏览器预览脚本位于同一临时目录，仅用于验收，未加入生产代码；收尾停止监听并释放临时数据库。

## 9. Remaining Risks

- **Registry 既有缺口**：开始修改前执行 `node scripts/check-registry.mjs` 已失败。本轮三个 Submit 组件的名称/Props/文档校验通过，但以下 10 个原有组件仍未登记：ProjectDirectory、FeaturedBuilders、HomeHero、HomeScrollIndicator、HomeStats、ProjectCard、ProjectGrid、AppFooter、AppHeader、AppSidebar。未为本轮实现顺带修改这些组件或重做全站注册表。
- **真实身份与部署环境**：未用真实 Clerk 管理员浏览器会话操作审核。开发配置的 Typecheck 通过；当前 production 构建的 Clerk 条件关闭，不能据此宣称启用 Clerk 的 Worker 已验收。
- **远端数据库**：新 Migration 尚未应用于现有本地持久化库或任何远端 D1。远端的迁移顺序、Binding、并发和故障恢复未验收。
- **公网抓取**：上游 HTML 为受控 fixture；真实公网网站、实际重定向、线上限流计数、DNS/出口策略未在本轮验收。保留原有安全实现及其已知边界，不替换抓取器。
- **先前范围外问题**：既有全局配额/跨表查重窗口、Admin 页码收敛、Directory 搜索、首页统计口径、其他页面图片回退等仍属各自工作范围。本轮保留现有并发唯一索引，不声称修复这些旧问题。
- **请求结果不确定性**：网络中断可能发生在 D1 已写入、响应未到达时；前端保留草稿并提示重试可能返回 ALREADY_PENDING，不将冲突伪装成新的成功回执。

上线前复测需在明确获准的测试 Clerk / D1 环境应用 0003，再用匿名提交与真实管理员账号完成批准/拒绝，检查首页和 Directory。常规复测按第 8 节命令，构建产物安全测试放在 Build 之后执行。

## 10. Final Verdict

| 项目 | Verdict | 依据 |
| --- | --- | --- |
| Submit Three-Step Integration | **PASS** | 真实浏览器、当前构建、独立 D1 已跑通提取/编辑/最终提交/回执与重置；状态和失败路径测试通过 |
| Submission Persistence | **PASS** | 真实临时 D1 完整 Migration、字段持久化、真实 UUID、并发唯一约束、旧行和失败不成功验证通过 |
| Admin Review Compatibility | **CONDITIONAL** | 真实 handler/Service/D1 的预填、编辑批准、关联发布及 A/B Session 测试通过；真实 Clerk 管理员浏览器未验收 |
| Backend Regression | **PASS** | 324/324 单元 + 113/113 构建 Workers；类型、Lint、构建和 db:check 通过 |

**Ready for v0 End-to-End Acceptance: CONDITIONAL**。

需要补齐真实 Clerk/目标 D1/公网抓取验收及既有 Registry 缺口。本轮实现与报告在此结束，不自动进入发布、生产 Migration 或下一阶段。

### Git Diff 与未提交文件

本轮 30 个未提交文件：20 个已跟踪文件修改，10 个新增文件（包含本报告）。另有 1 个并行验收文档保持未跟踪，已保留。

已跟踪文件的 `git diff --stat` 为 +640/-585 行；新文件（本报告除外）另有 3784 行。含 Drizzle 自动生成快照；没有 Git 提交或远端写入。

```text
 M app/components/submit/SubmitDone.vue
 M app/components/submit/SubmitProcess.vue
 M app/components/submit/submit_begin.vue
 M app/pages/admin/projects.vue
 M app/pages/submit.vue
 M app/utils/admin-review-session.test.ts
 M app/utils/admin-review-session.ts
 M dev/design-system.vue
 M drizzle/meta/_journal.json
 M package.json
 M registry/components.json
 M scripts/check-registry.mjs
 M scripts/check-registry.test.mjs
 M server/api/submissions/index.post.ts
 M server/database/schema/index.ts
 M server/services/submissions.test.ts
 M server/services/submissions.ts
 M shared/projects.ts
 M shared/submissions.test.ts
 M shared/submissions.ts
?? _docs/building-pub-v0-admin-publication-acceptance.md
?? _docs/building-pub-v0-submit-flow-integration.md
?? app/utils/submit-session.test.ts
?? app/utils/submit-session.ts
?? docs/design-system/components/submit-flow.md
?? drizzle/0003_submission_details.sql
?? drizzle/meta/0003_snapshot.json
?? scripts/submit-components.test.mjs
?? scripts/submit-flow.workers.test.mjs
?? scripts/test-database.ts
?? server/api/submissions/integration.test.ts
```
