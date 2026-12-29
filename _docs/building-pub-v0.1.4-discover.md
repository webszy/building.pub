# building.pub V0.1.4 · Discover 本地验收

2026-12-29，`main`，基线 `86abffb`。保留工作区内 V0.1.1 至 V0.1.3 和其他未提交内容。功能与本地构建通过，全仓 Lint 尚有既有问题。所有验收样本来自临时库。没有迁移日常持久库、改正式种子、操作远端、部署或推送。

## 实际接入

- `/` 经 `HomeDirectory`，`/discover` 经原 Discover 页面。复用卡片、筛选、触底加载和撤销提示，两处共用 `app/composables/useDiscoverFeed.ts`。首页作者及最近收录也使用公开记录，日期按 UTC 显示。演示数据保留给设计示例。原 Like 只有内存演示，正式页已移除。
- `GET /api/discover` 使用 `seed`、`tab`、`category`、`stage`、`size`、逗号分隔的 `exclude`，首页首批可带 `home=1`。最多 18 条，排除上限 200 个 ID、8192 字符。先按 `publishedProject` 和筛选取轻量候选，用 `publicAttribution` 关联核实且公开的作者，再批量取卡片。无正文、计数或排序解释。已返回 ID 只用于翻页去重。SSR 传递首批和种子，切换时取消旧请求，按入口和筛选保存列表与滚动位置。
- 当前项目表用非空且不晚于当前时间的 `publishedAt` 控制公开。审核通过时首次插入项目，未发现编辑或重新发布重置该字段的流程。待审资料留在投稿表。没有独立的仅链接、暂停或软删除状态，沿用目录公开条件。无法追溯手工覆盖的历史时间。Directory 查询及排序未改动。
- `server/services/discover-ranking.ts` 的 `rankDiscover` 负责排序。首页与 For you 交替取新收录和低曝光。New 单用新收录，Hidden gems 单用低曝光。原 Trending 没有真实规则，本轮保留入口，限定近七天有有效曝光的项目并沿用交替排序。各批公开作者优先最多 2 项，未署名独立。统计不可读时记录脱敏提示并按零曝光处理，此时 Trending 为空。项目读取失败显示重试。
- 隐藏只影响当前浏览器 Discover，以 Clerk 用户 ID 或访客区分。服务器无法读取 localStorage，刷新时通用 SSR 首屏在客户端挂载后应用隐藏偏好。禁用存储时仅保留当前访问的选择。没有跨设备同步。

## 可复现的排序证据

运行 `pnpm test:discover`，查看 `scripts/discover.test.mjs` 的首项。种子 `demo14`，项目 A 至 F 的首次公开时间依次为 6、5、4、3、2、1，七日曝光依次为 0、2、5、4、3、1。作者均不同时取 4 条得到 A、F、B、E。改为同一位作者 `studio`，批大小 6，上限 2，实测如下。

| 入选次序 | 项目 | 来源 | 放宽作者限制 |
| --- | --- | --- | --- |
| 1 | A | 新收录 | 否 |
| 2 | F | 低曝光 | 否 |
| 3 | B | 新收录 | 是 |
| 4 | E | 低曝光 | 是 |
| 5 | C | 新收录 | 是 |
| 6 | D | 低曝光 | 是 |

## 统计与实测

`app/utils/discover-visibility.ts` 用 IntersectionObserver 检查卡片，前台且可见面积至少 50% 连续 1000 ms 才触发。`app/plugins/discover.client.ts` 复用统计授权，默认关闭。授权后在当前标签页 sessionStorage 使用随机 UUID 和已计 ID，固定 30 分钟，300 ms 合并。撤回时清空待发批次和本地会话。未配置统计授权入口时不采集。存储不可用、请求失败均不阻断浏览，失败批次可能少计。

`POST /api/discover/impressions` 仅接受 `{session, ids, analytics: true}`。同源 JSON、最多 2048 字节、每批 18 个 ID，同 IP 独立限流桶每分钟 60 批。过滤可识别的测试和自动化流量。`server/services/discover.ts` 用数据库时间及公开条件写入 `0008_discover_impressions.sql` 的唯一新表，按会话摘要和项目联合去重。排序只统计近 7 天。读写时清理满 30 天的记录，完全无访问时物理删除会延至下次读写。未新增定时任务。公开接口无法独立证明用户实际观看或完全识别伪造流量。

| 验收 | 实际结果 |
| --- | --- |
| 隔离 D1 | 本地 workerd 依序应用 0000–0008，外键检查为空。另用构建后的 Worker 和临时 D1 经 HTTP 复测。空库 0，5 项返回 5 且无下一页。 |
| 翻页 | 40 项中途写入曝光，三批 18、18、4，去重 40，末批 hasMore 为 false。下架一项后用原前两批排除集合再查，仅剩 3 项。 |
| 去重 | 首次前 0，提交后 1，同会话重复后 1，另一会话后 2。未公开、不存在的 ID 未写入。伪造计数返回 400，跨站返回 403。 |
| 浏览器 | 本地 Chromium 1366×920、390×844。SSR 18 项与接管后一致，无二次读取。5:4、无横向溢出、作者和项目独立跳转、回退、筛选与重置、空态、快速切换、模拟请求失败再重试、加载结束、隐藏与撤销、刷新后保持隐藏均通过。返回详情前的列表位置分别恢复到 5238、7301 px。隐藏后 Directory 和详情仍可访问。 |
| 曝光边界 | Chromium 原生观察器隔离检查中，49%、快速划过、模拟切后台未计，回前台 50% 满 1 秒后一次。自动化浏览器即使打开统计也未发曝光。前端刷新去重、撤回、超时、卸载用模拟时钟与存储验证，服务端写入通过隔离 HTTP 测试验证。没有将自动化访问当作真实访客上报。 |

## 复测与限制

1. `pnpm db:check`、`pnpm registry:check`（31 组件）、`pnpm test:design-system`（18/18）、`pnpm test:unit`（396/396）、`pnpm typecheck` 通过。
2. `pnpm build` 和 `pnpm design-system:check-production` 通过，共检查 216 个产物文件。已有 `server/api/billing/history.get.ts:48` 的 ES2019 BigInt 警告。构建后运行 `pnpm test:discover`，10/10 通过，含上述单元测试中的 9 项和 1 项独立 Worker 测试。首次 Worker 测试缺少 Clerk 配置，补充本地占位值后复测通过，外连被阻断。
3. `pnpm lint` 未通过。`ads/client/providers/x-pixel.ts:67` 有 1 个 prefer-spread 错误，`ProjectDirectory.vue` 与 `product/[slug].vue` 有 12 个属性顺序警告，与此前报告一致。本轮涉及的 TS、Vue、MJS 文件单独 ESLint 0 错误、0 警告。`git diff --check` 通过。
4. 手动复测可将 `NITRO_WRANGLER_PERSIST_DIR` 和 `NUXT_WRANGLER_PERSIST_DIR` 指向同一个已迁移的临时 D1 目录，以 `pnpm dev` 查看 `/` 和 `/discover`。正式种子没有验收样本。未验证真实 Clerk 账号切换、真实设备、非自动化访客端到端收数或线上环境。没有向正式统计或广告平台发送测试流量。
