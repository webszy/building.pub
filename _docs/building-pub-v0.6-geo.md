# V0.6 · 已发布内容的机器读取

## 从公开数据到页面

[生成器](../shared/geo.ts) 只读取公开 Project 和 Builder 数据，沿用 [名称和正文清理](../shared/page-content.ts) 与 [站点规范地址](../shared/site.ts)。[usePublicGraph](../app/composables/usePublicGraph.ts) 负责服务端输出及路由更新。页面只有一组 JSON-LD，按稳定的 @id 关联页面、实体和面包屑。序列化转义 HTML 敏感字符及换行分隔符。没有新建数据表、独立副本、模型生成内容或评分。

| 页面 | 机器可读内容 |
| --- | --- |
| [作品详情](../app/pages/product/%5Bslug%5D.vue) | 依据实际种类使用 [WebApplication](https://schema.org/WebApplication)、MobileApplication 或 [SoftwareApplication](https://schema.org/SoftwareApplication)。缺乏软件依据时用 [CreativeWork](https://schema.org/CreativeWork)。名称、简介、适用类型、官网和可用图片取自已批准版本。 |
| [作者详情](../app/pages/builder/%5Bslug%5D.vue) | [ProfilePage](https://schema.org/ProfilePage) 的主实体采用 [Person](https://schema.org/Person) 或 [Organization](https://schema.org/Organization)。类型未明确时只用 Thing。没有公开且署名已核实的作品时页面不可见。 |
| [首页](../app/pages/index.vue)、[项目目录](../app/components/directory/ProjectDirectory.vue)、[作者目录](../app/pages/builders/index.vue) | 首页为 [WebSite](https://schema.org/WebSite) 和 WebPage。目录将当前可见项按显示顺序表达为 [ItemList](https://schema.org/ItemList)，不推断运营公司。 |

实体 url 采用规范详情地址，sameAs 仅保留合适的公开 HTTPS 身份链接，去掉营销参数、片段，遇到其他查询参数则省略。公开详情提供正文中的链接与更新时间，以及对应普通 JSON 接口的 alternate 链接。datePublished 和 dateModified 属于目录页面，表示收录与资料变动。它们不代表作品首发或个人经历。

### 本地样例

以下路径和域名来自隔离 Worker 的模拟生产请求。未访问线上对应页面。

- `/product/first` 的主实体为 `https://building.pub/product/first#project`。无署名和单独认领时均无 creator。核实后 [creator](https://schema.org/creator) 引用 `https://building.pub/builder/fixture#builder`。
- `/builder/fixture` 的团队资料仍未认领，使用 [JSON-LD 反向属性](https://www.w3.org/TR/json-ld11/#reverse-properties) 表达其作为 first 和 second 的创作者。解除 second 署名后只剩 first。双方普通 HTML 链接与该结果一致。
- 对照 `/api/projects/first`、`/api/builders/fixture`、`/api/v1/projects/slug:first`、`/api/v1/builders/slug:fixture` 与 MCP 的 get_project、get_builder。后两种通道增加 publicUrl，作者作品按页返回精简链接。JSON-LD 仅映射有语义的公开字段，简介为清理后的文本，页面 Meta 可能按长度截短。

## 同一构建内的变化

`pnpm test:geo` 21/21。[实际验收脚本](../scripts/publication-check.mjs) 在 [本机 Worker](../scripts/agent-worker.test.mjs) 上调用真实业务审核处理器，身份由测试事件提供。每条生命周期都在同一运行实例与 D1 内完成，中间无构建、重启、缓存刷新或手动更新索引。以下取最终产物上 SDK stdio 的一轮 UTC 记录。

| 动作 | 可核查的结果 |
| --- | --- |
| 投稿、通过作者申请、发布项目 | 待审内容查不到。单独获准的作者仍为 404。项目过渡页发布后 302 到 200，未署名作品能生成独立页面和图谱。 |
| 认领、核实两件作品署名 | 仅认领时没有新增作者。核实后两端可见，作者过渡页才跳转。 |
| 本人送审修改 | 仍显示 `Unique fixture first — Useful tools`。原 DTO、JSON-LD 和 Sitemap 逐项保持不变，lastmod 为 `2026-12-29T16:57:59.000Z`。 |
| 后台批准 | 页面标题变为 `Reviewed title — Updated summary`，正文、Meta、图谱、API 和 MCP 同步。dateModified、可见 time、updatedAt 与 lastmod 对齐为 `2026-12-29T16:58:02.000Z`。脚本边界测试文本未形成可执行标签。 |
| 解除第二件作品署名、下架第一件 | 作者失去最后一件作品后，项目及作者详情、旧别名、公开接口、搜索和 Sitemap 均不再泄露对应内容。结果页显示不可用。 |
| 管理员恢复、独立记录删除 | 恢复沿用同一项目 ID 和获准修改，不重发邮件。另物理删除无审核外键的隔离样例，确认网页、图谱、API、MCP 和索引撤除。保留有审核历史的作品。 |

原始 HTML 中按脚本边界提取后执行 JSON.parse，并核对规范 ID 唯一性、关系、正文、标题、公开地址与时间。回归断言排除私密证据、内部审核字段、联系邮箱、回执、令牌、虚构评分及恶意脚本。没有向外部校验器提交测试页面。

## 索引策略和待确认项

- [索引中间件](../server/middleware/indexing.ts) 要求非开发构建、APP_ENVIRONMENT 为 production 且原始请求来自规范域。公开路径按 [既有白名单](../shared/indexing.ts) 处理，UTM 不改变规范实体。普通筛选页、私有页、待审页和不可用页面不输出实体图谱。预览环境 noindex、默认 Sitemap 为空、robots 全拒绝。沿用受保护的 staging 管理预览能力。
- [llms.txt](../server/routes/llms.txt.ts) 在允许索引时列出目录、Sitemap、文档、工具规范与读法。预览仅返回关闭索引提示。已对照 /mcp 的 8 个实际工具与 HTTP 路径。未增加全量导出或来源归因。
- 暂按保守策略，搜索抓取沿用公开路径规则，GPTBot、ClaudeBot、Google-Extended 分组禁用。依据 [OpenAI](https://developers.openai.com/api/docs/bots)、[Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler) 和 [Google](https://developers.google.com/crawling/docs/google-extended?hl=en) 的分工说明。Google-Extended 还控制部分搜索以外产品的回答取材，正式开放前请站长确认。robots 无法替代权限验证。
- 正式环境需复查域名、索引开关和真实页面源代码。未调用 GSC、IndexNow 或外部搜索与 AI 产品，无法据此判断收录、引用或推荐效果。参见[统一验收清单](building-pub-v0.6-pre-release-review.md)。
