# V0.4 · 认领与自主管理

本地阶段完成。起点为 main 的 86abffb 和原有未提交工作。先用前一版本现有产物运行匿名、旧接口关闭、队列、结果页和模拟邮件回归，26/26。未动 staging、远端、默认本地库或 Git 历史。

## 权限和路径

- [0013_creator_claims](../drizzle/0013_creator_claims.sql) 新增 claim_requests。project_id、builder_id 两个外键中恰有一个非空。有效用户的一条 approved 记录就是该资源的管理权。条件唯一索引限制一名管理者、一人一个正式 Builder、同人同目标一个开放申请。Project 数量不限。无旧数据自动认领，公开 claimStatus 从当前授权派生。署名、邮箱、投稿人、结果 ID 和名称相似度均不授予权限。
- 详情页经安全站内回跳到 `/manage/project/{slug}` 或 `/manage/builder/{slug}`。[My listings](../app/pages/manage/%5B...claim%5D.vue) 汇总本人作品、作者、申请和变更，链接到原 Web 回执。GET/POST /api/manage 从 Clerk 会话解析申请人，检查本地状态。申请须附官方 HTTPS 页面和授权说明，证明只供后台人工核验。站长可要求申请人补充与本次申请对应的公开控制证据。没有自动核实、密码上传或管理 Token。
- /admin/projects 的 Claims 使用 GET/POST /api/admin/claims。按 revision 要求补充、批准、拒绝或撤权，原授权尚在时不能批准竞争请求，管理员不能自批认领。申请人只能查看面向本人的反馈或主动放弃。审核、回执、证据不进入公开接口。具体逻辑见 [claims.ts](../server/services/claims.ts)。
- [Publication](../server/services/publication.ts) 在原 publication_changes 增加可空 claim_id。作者只能提议名称、摘要、介绍和下架。写入及批准时复核原授权、当前用户和公开资格。待审继续展示旧版。撤权会取消尚未生效的变更，重新认领不复活历史权限。保留独立项目和核实署名。未开放作者直改、恢复、访客明细或团队权限。

## 生命周期和边界

[回调](../server/api/webhooks/clerk.post.ts) 采用 [Clerk 签名验证](https://clerk.com/docs/reference/backend/verify-webhook)，要求独立服务端 CLERK_WEBHOOK_SIGNING_SECRET。user.updated 的 banned 和 user.deleted 进入[本地清理](../server/services/account-lifecycle.ts)。写入 users.disabled_at，关闭授权和申请，拒绝旧会话及重同步。删除事件另清除本地身份展示资料、认领证据、本人 Web 私密回执和相关补充。保留外部主体标识用于阻止重建、审核关系、合法公开内容和既有账务。匿名通知和匿名回执与用户无身份关联，不按邮箱推断归属。暂未提供自动解禁或删除外部身份功能。

站长需在隔离测试实例完成真实 Clerk 登录、切换、封禁与注销，验签回调到达后再用旧会话复测。未配置或事件延迟时本地无法即时获知远端禁用。staging 外围默认阻止 webhook，须另行设计受限接收路径。此项在正式开放认领前必须验证，不以本地模拟替代。

## 隔离验证

- 临时 Wrangler D1 先迁至 0012，写入两名普通用户、一名 Admin、历史审批和匿名任务并用 SQLite backup 留快照，再迁至 0013。逐列对照 10 张历史表共 17 行，原 ID 和关联不变，quick_check 正常，foreign_key_check 为 0。日常本地 D1 只读核对仍为 0006。
- `pnpm test:claims` 对应 14 项控制器与服务回归、3 项真实签名算法的合成事件回归。两人竞争、争议复核、补证、跨账号、重审、撤权、失效、受控发布、下架和本地清理通过。其他定向回归合并认领测试共 66/66，db:check 通过。Clerk 身份来自隔离测试事件，未创建正式测试后门。最终构建与浏览器结果见 [总验收](building-pub-v0.6-pre-release-review.md)。
- 最终 Chromium 验证了从认领到审核编辑及撤权的完整路径。项目徽标改为 Claimed Project，作者独立显示 Unclaimed profile。旧表单提交返回 403。Worker 回调改用真实字节数限制 64 KiB，测试用随机密钥签名，带或不带长度头的有效投递均返回 200，篡改 400，超限 413。测试未联系外部 Clerk。
