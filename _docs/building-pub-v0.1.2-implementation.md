# building.pub V0.1.2 · Content Submission & Review

2026-12-29，本地开发与验收记录。范围截至 V0.1.2。已有 V0.1.1 工作区修改保留，未提交或推送 Git，未操作远端 D1，未部署。

**结论**　十个业务场景在本地验证通过。全库 Lint 仍有已记录的基线错误，详见第 8 节。管理员入口为 `/admin/projects`，公开投稿入口为 `/submit`。

## 1. 现有实现审计及复用

核对了 AGENTS、README、[V0.1.1 仓库审计](building-pub-v0.1.1-repository-review.md) 与 [实现及最终验收记录](building-pub-v0.1.1-implementation.md)，并对照实际 D1、Drizzle、服务、路由、页面和组件 Registry。

- 本地迁移记录连续到 0005，存在 `verified_at`、Builder 发布字段和每项目最多一条已核实署名的部分唯一索引。历史库有 1 个 Project、1 条 Project 申请，无 Builder、用户或署名数据。带历史署名的迁移回归在隔离库执行。
- Project 原有 URL 提取、三步草稿、匿名限流、待审 URL 唯一约束、管理员审核会话、条件写入与公开查询可复用。旧版只提交 URL 的请求继续有效。
- Builder 原有资料写入、显式核实、解除和公开资格判断可复用。缺少独立申请、来源、证据、候选署名和管理界面。本轮只增加一张业务表。
- 保留原有 Nuxt UI、Clerk 会话和 D1 角色检查。更新 SubmitProcess、组件文档、Registry 和开发示例。未改首页、Discover、详情页设计、支付、AdsManager 或鉴权配置。

## 2. 本轮功能

- Project 草稿支持可选 Kind 枚举、无作者、搜索已有公开作者、建议新作者。候选作者须附署名依据。
- Builder 支持独立建单、来源、关联已公开作品、待审编辑、复用已有记录、批准及拒绝。档案可含名称、slug、类型、简介、头像、网站、GitHub、X、LinkedIn。
- 原管理页增加 Projects、Builders 和 Credits 三个入口。提供姓名或项目名称相似提示、身份链接匹配、选择已有资源、私密备注、明确核实与发布、解除署名和真实详情跳转。
- 沿用 pending、approved、rejected。审核结果、发布时间、Stage、署名核实和认领分别处理。没有创建用户、授予所有权或设置自动批准。

## 3. 数据库与增量迁移

[0006_content_review.sql](../drizzle/0006_content_review.sql) 与 Drizzle 快照、journal 同步，0000–0005 SQL 保持不变。本地执行 `WRANGLER_SEND_METRICS=false pnpm db:deploy-local`，仅应用 0006。未重建或删除已有表。

| 对象 | 用途及约束 |
| --- | --- |
| builder_submissions | 白名单资料 JSON、候选 slug、来源与依据、提交及审核记录。候选目标可选已有项目或 Project 申请，二者互斥。批准后关联 Builder ID。包含三个外键、状态检查、待审 slug 和联合申请唯一索引。 |
| submissions | 新增可空 kind、suggested_builder_id 外键、evidence、submitted_by，复用原有 review_note。 |
| project_builders | 新增可空 verified_by 和 evidence，保留联合主键、外键及单一核实署名约束。 |

本机迁移前 SQLite 一致性备份位于 Git 忽略目录 `.wrangler/backups/pre-v012.UHeZj0/backup.sqlite`。备份可独立读取。验收前后 `integrity_check` 均为 ok，`foreign_key_check` 均为空。以备份原列逐表比较行值和重复次数，20 张原业务表完全一致，排除引擎元数据和迁移日志。原 ID、slug、审核状态不变，最终 Builder 申请数为 0。浏览器使用单独持久化目录，服务已停止，隔离副本、账号和数据已清理。

如需本机回退，先停止写入并另存当前库，确认没有需要保留的新记录，再将备份恢复至独立目录核对 0005 数据与匹配版本代码。不可直接用迁移前快照覆盖后续真实投稿。未执行回退。

## 4. Service 和 HTTP 接口

业务实现集中在 [submissions.ts](../server/services/submissions.ts)、[builder-profile.ts](../server/services/builder-profile.ts)、[builder-submissions.ts](../server/services/builder-submissions.ts) 和 [builder-admin.ts](../server/services/builder-admin.ts)。共享枚举、资料类型、校验与身份链接处理位于 shared。原公开读服务仍使用已发布、已核实和时间可见性条件。

| 接口 | 行为 |
| --- | --- |
| POST /api/submissions | 原匿名投稿，接收可选 author，返回申请 ID、pending 和时间。保留同源 JSON、8192 字节上限、IP 和全局限流。 |
| GET /api/builders | 复用公开目录提供作者选择，排除私有及未核实资料。 |
| GET /api/admin/submissions、GET /api/admin/submissions/:id | 原管理员队列和详情，增加候选人、Kind、私密记录。使用 AdminSubmission，与匿名回执分开。 |
| POST /api/admin/submissions | 管理员提交 Project 并记录本地操作者，沿用投稿服务。 |
| POST /api/admin/submissions/:id/approve、/reject | 复用审核，支持私密备注，批准可指定 existingProjectId。 |
| GET、POST /api/admin/builder-submissions | 按状态分页读取申请及对应项目，或创建独立申请。 |
| POST /api/admin/builder-submissions/:id | approve 或 reject，支持编辑后的资料、existingBuilderId 和备注。 |
| GET /api/admin/resources | 私有候选选择、当前署名、联合申请及已有作者建议。 |
| POST /api/admin/attributions | verify 明确核实并公开，unlink 按准确的 ID 对解除。 |

所有管理读写均经 requireAdmin，身份来自会话和 D1 users.role。管理写操作沿用 JSON 来源检查和 16384 字节上限。申请状态只在管理员侧查询。公开 Project、Builder DTO 不含审核备注、提交人、来源及署名证据。

## 5. 收录流程

1. 在 `/submit` 提取元数据或手动输入。确认名称、网址、分类、Stage 和可选 Kind。默认可以不填 Builder。
2. 选择已有 Builder 时，服务器复核其公开资格，申请保存 ID 与依据。选择新 Builder 时，Project 申请和独立 Builder 申请在同一个 D1 batch 中提交，以申请 ID 关联。两种路径都不写正式署名。
3. 管理员也可在 Builders → Add builder 录入档案和来源，选已有公开 Project 并提供依据。首作尚未收录时可以先保留档案，随后在 Projects 添加作品，或使用联合投稿。
4. Project 按规范化 URL、待审记录、已确认的其他平台 URL 和发布 slug 查重。管理员可将另一入口指向已有公开项目。Builder 按 slug、公开主页及社交链接比对，识别待审冲突。名称相似仅提示，由管理员根据来源选择，复用 ID 不覆盖已有资料。

## 6. 审核与发布

- Projects → Add project 可直接从 URL 建单并进入原审核表单。管理员修改资料、选择已有项目或批准发布新项目，也可以备注后拒绝。批准不依赖 Builder。
- Builders → Pending → Review 可修改公开资料，核对原始来源，批准为私有档案或指向已有 Builder。原申请保留供审核追溯。两类申请允许任意批准顺序，单独批准不会核实署名。
- 在 Builders → Approved → Review credit 或 Credits 选中两个正式资源，核实证据后执行 Verify & publish。已公开 Project 和核实署名是公开 Builder 的共同条件。一个 Builder 可有多个作品，冲突作者需先明确解除。移除最后一个合格关联后，公开查询立即隐藏该 Builder。
- 审核采用 pending 条件写入。新建资源和更新申请在一个 D1 batch 内完成。重复审核返回冲突，不重复建档。署名与首次发布同批写入，冲突或失败回滚。必要记录包括申请来源、管理员提交人、审核人、时间、备注，以及当前核实关系的操作人、时间和依据。

## 7. 测试及验收

| 实际执行 | 结果 |
| --- | --- |
| pnpm db:check、pnpm registry:check | 通过，31 个注册组件 |
| 投稿集成专项 | 15 项通过，已包含在完整单测中 |
| pnpm test:unit | 376/376，通过，含原生 workerd、隔离 D1、登录及公开查询 |
| pnpm test:design-system | 18/18，通过 |
| pnpm typecheck、pnpm build | 通过，生成本地 Cloudflare Module 产物 |
| pnpm design-system:check-production | 通过，检查 219 个产物，未发现调试入口或演示标记 |
| scripts/ads.test.mjs、scripts/ads-capi.test.mjs、server/api/write-body-limit.workers.test.ts | 130/130，通过。使用测试占位配置、隔离 Worker 和模拟外部请求。 |
| pnpm lint | 未通过，1 个既有错误、12 个既有警告。V0.1.2 涉及的 TS、Vue 和测试文件单独执行 ESLint --max-warnings 0 通过。 |
| git diff --check | 通过 |

浏览器使用本机无头 Chromium，桌面 1366×920、移动视口 390×844。Nuxt 临时源码副本使用测试会话中间件和独立 Wrangler D1，保留实际角色判断、服务、页面和 HTTP 处理器。未向仓库加入测试登录入口。

| 场景 | 证据和结果 |
| --- | --- |
| 01 独立 Project | 浏览器手动投稿并批准，公开接口作者数组为空，移动详情正常。 |
| 02 已有 Builder | 浏览器选择公开作者，批准后显式核实，作者作品数从 1 到 2。Project → Builder → 另一 Project 可点击，解除后回到 1，原作品署名清空。 |
| 03 联合投稿 | 浏览器先批 Project，单批 Builder 后仍 404，核实后公开。原生 workerd 覆盖先批 Builder 的顺序。 |
| 04 独立 Builder | 后台选已有公开作品，核实后详情显示对应 Project。集成测试覆盖复用已有档案。 |
| 05 重复提交 | 浏览器验证同名提示和不同 URL 指向同一 ID。集成测试验证规范化 URL、已确认别名、slug 和社交链接冲突。 |
| 06 拒绝 | 浏览器分别拒绝两项并保存备注，两类详情接口均 404，目录无拒绝内容。 |
| 07 管理员直接收录 | 浏览器从 Add project、Add builder 到核实发布，关联正确。测试确认没有新用户或自动认领。 |
| 08 权限 | 浏览器未登录访问管理资源返回 401。集成测试模拟普通用户访问 8 个管理处理器均为 403，未写入。 |
| 09 异常恢复 | 原生 workerd 并发批准同一申请，一次 200、一次 409，仅一个 Builder。冲突署名没有发布失败方。SQLite 触发器分别注入联合写、批准和发布失败，确认整批回滚。 |
| 10 回归 | 全量测试覆盖旧 URL-only 投稿、元数据、登录回跳、历史关联、审核、公开目录和详情。移动视口检查投稿、审核、署名和详情宽度。 |

## 8. 已知问题与边界

- 全库 Lint 仍报 `ads/client/providers/x-pixel.ts:67` 的 prefer-spread，以及 ProjectDirectory.vue、product/[slug].vue 的 12 个属性排序警告。与 V0.1.1 基线一致，按范围未调整。构建仍提示 Billing history 的 BigInt 与 ES2019 目标兼容性。开发日志偶见 lucide:palette 加载警告。
- 本轮没有使用真实 Clerk 账户、外部广告或支付平台，也未进行真机或跨浏览器验收。浏览器验证手动投稿，元数据提取由自动化测试覆盖。
- 公开独立 Builder 投稿页、匿名申请查询、认领、完整操作历史均未开放。解除关联沿用原有删除逻辑，不保留完整的历史署名版本。
- 查重没有自动识别所有跨平台身份。候选选择和身份链接比对面向冷启动目录，读取现有资源进行筛选。不同 slug 并发提交同一链接仍可能出现两张待审单，批准时会复核。期间其他档案新增可能导致保守的冲突提示，需刷新复核。Project 的管理员建单也沿用原有限流。
- 单一已核实作者限制沿用 0005。同名、多平台入口和作者真实性仍由管理员判断。

## 9. 后续 API 与 MCP 可复用能力

| 领域 | 可直接调用的入口 |
| --- | --- |
| Project | parseSubmissionBody、parseProjectDraft、normalizeProjectUrl、findProjectByUrl、getProjectById、createSubmission、listSubmissions、getSubmission、approveSubmission、rejectSubmission |
| Builder | profileFields、requiredProfile、identityLinks、findBuilderDuplicates、prepareBuilderSubmission、createBuilderSubmission、listBuilderSubmissions、getBuilderSubmission、reviewBuilderSubmission |
| 署名及公开查询 | reviewResources、verifyProjectBuilder、unlinkProjectBuilder、setBuilderPublished、listPublishedBuilders、getPublishedBuilderBySlug、listPublishedProjects |

数据库服务需要可信调用方提供 D1 上下文、限流标识和经验证的操作者。现有署名管理函数接收带会话的服务端事件。未来入口需独立处理身份、权限、请求限制与返回字段，不能把管理员审核、发布函数或私有查询结果直接交给投稿方。本轮未添加 Agent、公共开发者 API 或 MCP 入口。
