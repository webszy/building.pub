# building.pub V0.7.0 主题验收

[五套主题对比页](index.html) · [对比总图](overview.png) · [架构和颜色变量表](../../docs/design-system/README.md#主题与样式)

## 实现范围

Nuxt 在首屏绘制前读取 `site-theme` 并设置 `html[data-theme]`，Vue 挂载后由共享布局绑定状态。根节点上的颜色同时作用于站内布局和挂载到 body 的组件。切换不重新创建页面。品牌图形、按钮、链接和标签用各自的变量。SVG 字标复用用户提供的图形与字距，Dark 使用白色，静态图标和分享卡使用默认 Bloom。首页新增的纸飞机在窄容器内隐藏，避免挤占输入和选项。

## 截图与对比度

所有截图来自本地构建，采用同一批示例数据。点击下表中的尺寸查看原图。比值按 WCAG 相对亮度计算，四舍五入至两位小数。

| 主题 | 桌面 | 手机 | 正文 / 页面 | 次要文字 / 页面 | 链接 / 页面 | 按钮文字 / 主按钮 | 标签文字 / 标签 | 浏览器实测最低 |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Bloom | [1440 × 1080](bloom-1440.png) | [390 × 844](bloom-390.png) | 10.08∶1 | 5.19∶1 | 5.33∶1 | 6.79∶1 | 5.90∶1 | 4.93∶1 |
| Breeze | [1440 × 1080](breeze-1440.png) | [390 × 844](breeze-390.png) | 9.61∶1 | 5.19∶1 | 5.20∶1 | 7.07∶1 | 5.46∶1 | 4.96∶1 |
| Dew | [1440 × 1080](dew-1440.png) | [390 × 844](dew-390.png) | 9.06∶1 | 5.24∶1 | 5.13∶1 | 6.58∶1 | 5.94∶1 | 4.90∶1 |
| Iris | [1440 × 1080](iris-1440.png) | [390 × 844](iris-390.png) | 9.49∶1 | 5.02∶1 | 5.34∶1 | 6.72∶1 | 5.69∶1 | 4.67∶1 |
| Dark | [1440 × 1080](dark-1440.png) | [390 × 844](dark-390.png) | 17.45∶1 | 9.28∶1 | 17.45∶1 | 15.87∶1 | 9.62∶1 | 7.09∶1 |

选择器展开状态见 [桌面](selector-1440.png) 和 [手机](selector-390.png)。

## 浏览器验收

本地 Chromium 通过 Playwright 访问编译后的 Worker。Miniflare 使用临时内存 D1，载入仓库中的示例项目、作者与图片。测试共覆盖 17 个入口、5 套主题和 5 档宽度（1440、1280、768、390、320 CSS 像素），合计 425 个组合。

- 入口包括首页、Discover、Directory、Builders、项目详情、开发者详情、项目投稿、开发者投稿、My listings 的访客跳转、My submissions、Login、Terms、Privacy、Refund policy、MCP、Our Vision 和 404。
- 扫描文档、主滚动区和 main 的宽度，未发现页面级横向溢出。分类条和数据表保留局部滚动。未记录到 Vue 水合不匹配告警。
- 使用浏览器计算样式，按祖先背景色逐层合成，抽检正文、按钮、标签和占位文字共 24,685 次，含同一元素在多组条件下的重复采样。未发现低于 4.5∶1 的样本。扫描采用减少动态效果设置，排除禁用项、隐藏元素、SVG 字标和第三方图像，未覆盖每个过渡帧、悬停态或图片叠加像素。
- 每档宽度均通过菜单切换全部主题，选中状态、持久化、菜单边界及入口尺寸稳定。390 和 320 使用触摸事件，入口 44 × 44，选项高度 44。验证键盘展开、End、Enter、Escape 和外部点击关闭。
- 验证首次默认 Bloom、light 和非法值写回 bloom、dark 保留、刷新恢复、跨页及双标签同步。模拟存储读写被拒绝时仍能在当前文档内切换并导航。Dark 刷新后，从页面外壳出现开始连续 10 个动画帧均为 #101010。
- 切换后保留首页输入、滚动位置、全站搜索词和结果、目录搜索词、筛选草稿和投稿 URL。已验证手动进入投稿编辑、搜索进入项目详情、登录弹窗主题继承、隐藏与撤销 Toast、空状态、骨架、模拟请求失败和重试、移动端导航及错误页切换。减少动态效果时切换时长为 0ms。

## 本地命令

| 命令 | 结果 |
|---|---|
| `pnpm registry:check` | 33 个组件通过 |
| `pnpm test:design-system` | 18 项通过 |
| `node --experimental-transform-types --test scripts/site-theme.test.mjs` | 7 项通过 |
| `pnpm test:unit` | 497 项通过 |
| `pnpm test:discover` | 13 项通过 |
| `node --experimental-transform-types --import ./scripts/alias-register.mjs --test scripts/ads.test.mjs scripts/ads-capi.test.mjs scripts/login-panel.test.mjs` | 26 项通过，广告使用 dry run |
| `pnpm lint`、`pnpm typecheck`、`pnpm build` | 通过 |
| `pnpm design-system:check-production` | 通过，检查了 299 个文件 |

各套件有重叠。首次沙箱运行无法监听端口，允许本地回环后完整重跑通过。开发环境未连接可用的项目数据，关闭 Clerk 模块时还触发了原有 Nuxt 配置类型提示。正常项目配置下的类型检查与构建通过。

## 验证边界与复测

- 验收限制了外部请求。Clerk 测试域名脚本加载失败符合隔离设置。浏览器覆盖登录页与弹窗的未配置状态，登录面板逻辑由本地测试覆盖。真实 OAuth、已登录账户菜单与 My listings 私有内容仍需在有 Clerk 测试配置的浏览器中复核。未发送真实投稿、发信、付款、部署或操作远程数据库。
- 未在 Safari、Firefox 或真机上验证。启动脚本需要允许执行站点自身的内联脚本。如果部署环境另有限制，需在对应环境复核首屏。静态资源沿用原 URL，浏览器和分享平台可能短暂保留缓存。
- 复测时运行 `pnpm dev`，在两个标签页打开同源首页。第一个标签页填写投稿链接、打开搜索并输入关键词，在第二个标签页换色，再检查第一个页面状态和刷新效果。使用 `/__dev/design-system` 检查组件的 loading、empty 与 error 状态。
- 添加第六套浅色主题时，在 `shared/site-theme.ts` 的 `siteThemes` 加入 ID，在 `app/assets/css/themes.css` 补齐对应的 13 个变量，更新变量表并复跑主题与浏览器检查。
- 如需回退，按下方清单仅撤回本次差异，保留原工作区已有修改。旧实现将无法识别新增的浅色 ID，原有 dark 仍可识别。

## 实际修改文件

以下清单排除了工作区内原有的其他修改。

- `app/app.config.ts`
- `app/assets/css/discovery.css`
- `app/assets/css/main.css`
- `app/assets/css/themes.css`
- `app/components/auth/ClerkActions.client.vue`
- `app/components/auth/ClerkLoginPanel.client.vue`
- `app/components/directory/ProjectDirectory.vue`
- `app/components/discover/Filters.vue`
- `app/components/discover/ProjectCard.vue`
- `app/components/home/Directory.vue`
- `app/components/home/SubmissionCard.vue`
- `app/components/site/Brand.vue`
- `app/components/site/Footer.vue`
- `app/components/site/Header.vue`
- `app/components/site/SearchDialog.vue`
- `app/components/site/Sidebar.vue`
- `app/components/submit/SubmitProcess.vue`
- `app/components/submit/submit_begin.vue`
- `app/composables/useSiteChrome.ts`
- `app/data/project-presentation.ts`
- `app/layouts/default.vue`
- `app/pages/builder/[slug].vue`
- `app/pages/builders/index.vue`
- `app/pages/discover.vue`
- `app/pages/our-vision.vue`
- `app/pages/product/[slug].vue`
- `app/utils/clerk-theme.ts`
- `docs/design-system/README.md`
- `docs/design-system/components/discovery.md`
- `nuxt.config.ts`
- `public/apple-touch-icon.png`
- `public/favicon.svg`
- `public/media/brand-mark.svg`
- `public/media/og-default.png`
- `public/site.webmanifest`
- `registry/components.json`
- `scripts/site-theme.test.mjs`
- `shared/site-theme.ts`
- `shared/site.ts`

本地验收文件保存在 `_docs/v0.7.0-themes/`。

- `README.md`
- `bloom-1440.png`
- `bloom-390.png`
- `breeze-1440.png`
- `breeze-390.png`
- `dark-1440.png`
- `dark-390.png`
- `dew-1440.png`
- `dew-390.png`
- `index.html`
- `iris-1440.png`
- `iris-390.png`
- `overview.png`
- `selector-1440.png`
- `selector-390.png`
