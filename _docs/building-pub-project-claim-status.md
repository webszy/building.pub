# Project Detail：Builder 认领状态

本轮只增加公开状态契约和详情页卡片展示。`shared/projects.ts` 中的 `ClaimStatus` 为 `claimed | unclaimed`；Project DTO 新增必填 `claimStatus`，原字段及 Builder 关联保持原样。

## 当前数据来源

当前 `projects` 表没有认领状态、验证时间或验证凭据，`project_builders` 仅记录多对多资料关联。公开列表和详情共用 `server/services/projects.ts` 的映射，统一返回 `claimStatus: 'unclaimed'`。这不是根据 Builder 数量、Stage 或 Submission Status 推断的结果。Admin Approve 只批准收录，不能验证创造者身份。

本轮不修改 Schema、Migration、Submit 三步源码或 Admin 发布逻辑，也不把本地展示样本标记为已认领。

## 展示条件

- `unclaimed` 或旧响应缺失状态：按最新参考图显示 Unclaimed Project、盾牌图标、No verified Builder yet 和创造者说明。按用户确认显示禁用的橙色 Claim This Project 按钮，底部标注 Coming soon；按钮没有链接或点击动作。不展示关联者的姓名、头像或 Browse Builders。
- 明确 `claimed` 且存在有效关联资料：显示 Meet the Builder、Claimed 标签、实际 Avatar/Name/Slug，以及 `/builders/{slug}` 链接。支持多个 Builder，每个有效记录都有自己的个人主页入口。
- `claimed` 但无有效资料：显示 Builder information unavailable；不改写为 Unclaimed，也不展示虚构身份。部分资料无效时只显示有效记录。开发环境记录 Project ID/Slug 和关联数量，生产环境不输出诊断日志。

有效资料需要非空 ID、有效名称和安全的 slug；可缺少头像，由原生 UAvatar 回退。资料结构校验不构成所有权验证。未来可信的 Claim 服务必须先验证项目所有权，并保证 Claimed 项目返回的 Builder 关联均经验证，才能输出 `claimed`。

## 待合并的独立持久化变更

1. 为 Project 增加 `claim_status` 字段，默认 `unclaimed`，限制取值 `claimed | unclaimed`；既有数据也应默认未认领。
2. 另行设计验证凭据、审核及多 Builder 关联的验证来源。未实现验证之前，不允许 Submit、Admin Approve、元数据提取或客户端输入写入 `claimed`。
3. 合并独立的增量 Migration 后再替换当前 DTO 默认值；保持 Project 与 Builder 独立、`project_builders` 多对多关系以及 Stage/Submission Status 的现有语义。
4. 按本轮确认，`/builders/[slug]` 真实主页另做；当前只接好卡片的路由契约。Builder 表尚无 Bio/Headline/X/GitHub 等字段，当前不伪造这些内容，待真实资料来源与主页一起补齐。

本轮不实现 Claim 申请 API、网站 Token、身份审核、Claim 管理后台、Builder Dashboard、邮箱验证、自动认领或权限系统。

## 验证入口

`pnpm test:products` 检查 API 的安全默认值、阶段和关联隔离、Admin 发布仍未认领、两种卡片、多 Builder、不一致数据及开发日志；Claimed 分支仅使用隔离测试 fixture 验证，线上和当前本地样本都不会被伪造为已认领。另运行 `pnpm typecheck`、`pnpm lint`、`pnpm build`、Registry 和设计系统校验。浏览器检查本地 Webify 在桌面和手机宽度下的 Unclaimed 卡片、顶部测试提示条与菜单偏移。

## 本轮修改文件

- `shared/projects.ts`：ClaimStatus 与 Project Public DTO 字段。
- `server/services/projects.ts`：列表、详情共用的未认领安全默认值。
- `app/pages/products/[slug].vue`：Builder 卡片条件展示、有效资料检查和开发诊断；左侧内容、预览图规则和下方 Project Details 原样保留。
- `app/components/layout/AppHeader.vue`：黄色测试环境提示条。
- `app/assets/css/main.css`、`app/layouts/default.vue`、`app/components/layout/AppSidebar.vue`：共享顶部高度和菜单/内容偏移，适配新增提示条。
- `server/api/projects/detail.test.ts`、`scripts/product-detail.test.mjs`、`scripts/submit-flow.workers.test.mjs`：DTO、两种卡片、异常资料、多 Builder、Admin 发布状态回归。
- `README.md`、本说明：当前行为、状态来源及独立后续变更记录。

## 2026-11-08 实测结果

| 验证 | 结果 |
| --- | --- |
| `pnpm typecheck` | PASS |
| `pnpm lint` | PASS；修复本机 node_modules 中缺失的 ESLint 可执行链接，未改依赖或 lockfile |
| `pnpm build` | PASS，Cloudflare Module 生产构建完成 |
| `pnpm test:products` | 14/14 PASS，含隔离原生 D1 的真实发布及公开详情链路 |
| 额外现有 Project/Submit Service 回归 | 8/8 PASS |
| `pnpm design-system:check-production` | PASS，137 个生产输出文件无调试页或 fixture 标记 |
| `pnpm registry:check` | 既有失败：`app/components/directory/ProjectDirectory.vue` 未登记 |
| `pnpm test:design-system` | 17/18 PASS；唯一失败为上述 Registry 既有问题 |
| localhost 桌面 | Webify 显示 Unclaimed Builder，无假姓名、认领按钮或 Browse Builders；无横向溢出 |
| localhost 手机宽度 | Unclaimed 卡片宽度 327px、高度 169px，文字换行正常；提示条、header、侧栏和菜单遮罩顶部对齐，无横向溢出 |
| 受保护源码 | Submit/Admin 源码、数据库 Schema、所有 Migration、footer、Project 左侧及 Project Details 内容摘要一致 |
| 生产诊断隔离 | `[project-claim]` 开发诊断文案未出现在生产 JS/MJS 输出 |

本轮未部署或修改远端 D1。浏览器验证使用已有本地 Webify 样本，没有为展示 Claimed 而改写真实记录。

后续卡片视觉更新：用户提供 Unclaimed Project 参考图，并明确选择“显示禁用按钮并注明 Coming soon”。当前展示条件遵循上方最新说明；原状态模型验收表保留改版前的记录。Claim 状态的数据来源及完整业务流程的范围保持原约定。

Claimed 卡片随后按用户提供的 Meet the Builder 参考图调整状态标签、头像/姓名排布与个人主页按钮。用户再次确认暂不迁移、只展示数据库已有资料：实际资料继续来自 `projects → project_builders → builders`，只展示已有 Avatar/Name/Slug，不从 `app/data/builder-profiles.ts` 等本地展示数据补入示例简介或社交链接，也不展示缺乏数据库依据的在线状态。由于数据库尚无 Claim 字段，当前公开项目仍默认 `unclaimed`，不为视觉验收制造真实认领记录。
