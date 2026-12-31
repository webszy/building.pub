# building.pub  /  品牌标志使用指南 1.2 · A 款「悬浮积木」

**查看动画请打开 motion/Preview.html**。motion/ 目录提供动效样式、十份独立动画 SVG 与 GIF。交给本地 Codex 的任务说明位于压缩包根目录 building-a-motion-codex.md。下方说明适用于静态品牌素材。

解压后双击 **Preview.html** 查看静态设计与色值。点击任意一套配色可以查看横版、独立图标和小尺寸效果，点击色值可复制。底部提供当前主题的三种 SVG 下载入口。预览可离线使用。

## 先选文件

| 场景 | 推荐文件 | 显示建议 |
| --- | --- | --- |
| 网站导航、侧栏 | svg/bloom/building-logo.svg | 宽 144 px，高度自动，约 34 px |
| 紧凑导航 | svg/bloom/building-mark.svg | 28–36 px，保持正方形画布 |
| 已有悬浮积木图标的版面 | svg/bloom/building-wordmark.svg | 只放 building 字标 |
| 邮件白底 / 深底 | email/logo-bloom@3x.png 或 logo-dark@3x.png | 456 × 108，显示 152 × 36 px |
| 浏览器标签 | web/favicon.svg 和 web/favicon.ico | ICO 内含 16、32、48 px，另有 4 种 PNG |
| 添加到手机主屏幕 | web/apple-touch-icon.png | 180 × 180，白底，不需要再加圆角 |
| 安装图标 | web/icon-192.png、icon-512.png、icon-1024.png | 正方形白底，使用普通图标模式 |
| 社交头像 | social/bloom/avatar.png | 1024 × 1024，留出圆形裁切空间 |
| 默认分享图 | social/bloom/share-1200x630.png | 1200 × 630，附可编辑的 SVG |
| 单色场合 | svg/ink 或 svg/white | 浅底用深灰，深底用白色 |

品牌图形为悬浮积木图标，视觉字标只写 **building**。网址、页面标题和账号名称仍可写 **building.pub**。单独使用的首页链接建议设置可访问名称 “building.pub”。与可见同名文字并排时，装饰图标可用空替代文本。

## 五套配色

| 主题 | 小写 b 主体 | 悬浮方块 | 字标 | 建议底色 |
| --- | --- | --- | --- | --- |
| Bloom 樱花晴空 | #F6A3C1 | #91CFF0 | #374656 | #FFFAFC |
| Breeze 晴空微风 | #78B9DE | #FFDAAD | #324457 | #F7FBFE |
| Dew 薄荷晨露 | #69BDA6 | #F3DC86 | #354A4E | #F8FCFB |
| Iris 淡藤花海 | #AB98DA | #9DDFD4 | #404159 | #FBF9FF |
| Dark 黑白夜幕 | #F5F5F5 | #A6A6A6 | #F5F5F5 | #101010 |

第一轮 A 款「悬浮积木」为选定造型。小写 b 与右上角的蓝色方块分别绘制，字标保留小写 building。标志已按概念图重新绘成纯色矢量路径，圆角、间距及色值经统一，和原始位图略有差异。其他主题沿用同一套路径，只调整颜色。对外头像、默认分享图和标签页建议固定用 Bloom，站内导航跟随用户主题。

## 尺寸与留白

- 保持横版组合的原始比例。四周至少留出悬浮积木图标宽度的四分之一。横版宽度不足 108 px 时建议改用独立图标。
- 常规图标留有窄缝，16–32 px 优先使用 web/favicon 系列，方块与主体的间隔已加宽。
- 保留右上角的悬浮方块和下方间隙。不要对单个部件拉伸、旋转或添加投影。复杂图片上可以加一块纯色衬底。
- 邮件优先使用 PNG。深色邮件版适合有明确深色背景的模板。发信前检查客户端自动变色和禁图状态。

## 文件与接入

- svg/ 和 png/ 按 bloom、breeze、dew、iris、dark、ink、white 分类。前者是独立可编辑矢量文件，字标全部转曲，无需安装字体。后者是透明 PNG。横版宽 320、640、1584 px，独立图标为 64、128、512、1024 px，纯字标宽 640 px。
- social/ 覆盖五套主题，所有头像与分享图都有 SVG 和 PNG。使用分享图时将 PNG 放到线上可访问的稳定地址，再更新页面分享元数据。
- 固定配色可直接引用 svg/ 下的对应文件。要让页面颜色变量驱动图标，请将 web/inline-logo.svg 或 web/inline-mark.svg 的图形内联，载入 web/brand.css，在祖先元素使用 data-bp-theme 或 data-theme。取值与五个主题目录同名。外部 img 图片不能继承页面的 CSS 变量。
- web/brand-tokens.json 提供色值。两个 inline 文件按浏览器 CSS 变量编写，设计软件请打开 svg/ 下的固定配色版本。
- Nuxt 项目只需将实际使用的静态文件放进 public 目录。不要将预览、参考图、文档整包发布。替换现有 Logo 时保留首页链接与原有导航行为。

本包为标志与配色素材。主题切换逻辑、页面和邮件模板均保持原状。
