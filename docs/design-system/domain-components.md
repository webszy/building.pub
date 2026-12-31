# 现有领域组件

这些组件已有业务语义。新增页面应复用公开入口，不复制登录、支付和订单轮询逻辑。

## AuthActions

站点统一登录入口，保留 Clerk 配置判定和登录弹窗。

默认 Header 使用此入口：Clerk 加载中禁用登录按钮，未登录打开共享登录弹窗，登录后显示 Clerk UserButton 头像与账户菜单。SSR 回退使用 `/login` 链接；身份和 D1 同步仍由原登录流程处理。

头像菜单支持通过 SDK 的 `UserButton.MenuItems`、`UserButton.Link` 和 `UserButton.Action` 定制链接、图标、点击动作及内置菜单项顺序。定制集中在内部 `AuthClerkActions`，当前保留默认账户菜单，不添加尚未实现页面的入口。

可见性：公开入口。


```vue
<AuthActions />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## UiParticipationConsent

项目或开发者投稿、认领和认领补充证据共用。调用方持有布尔值 `modelValue`，初始为 false，发送时可用 `disabled` 锁定。无公开插槽。按表单重新确认，不写入草稿。政策链接另开标签页，普通浏览和隐私申请不要求确认。

```vue
<UiParticipationConsent v-model="accepted" :disabled="busy" />
```

## AuthLoginPanel

按配置展示登录表单或不可用提示。未登录时，独立登录页和弹窗在 Clerk 加载完成后直接显示登录注册控件。面板不显示年龄确认框、服务条款或隐私政策链接。

登录卡片在可用区域内水平居中，最大宽度为 25rem。独立登录页的标题与输入框共用正文中线。卡片按父容器宽度缩放，小于 640px 时缩小表单的左右内边距。

Clerk 登录成功后必须先通过 `/api/auth/redirect-target` 将当前会话的用户资料同步到 D1，再关闭弹窗并跳转。OAuth 从登录页或弹窗发起时均先回到 `/login`，携带安全返回路径；同步失败显示错误和 Try again，不继续跳转。

可见性：公开入口。

- `destination`：`string`，默认 /。登录完成后的站内目的地。

```vue
<AuthLoginPanel :destination="destination" />
```

本地登录入口示例是 `/login`；`destination` 仍按原有站内白名单校验。状态包括未配置、Clerk 加载中、登录表单、资料同步中和可重试错误。验证真实登录前需配置 Clerk 和本地 D1；`pnpm test:auth` 使用隔离的 Clerk 边界和临时 D1 验证，不使用真实用户或远端资源。

没有公开 slots。状态由业务组件自行管理，不将通用 status prop 强加给业务组件。

## AuthLoginModal

项目共享登录弹窗，通过 useLoginModal 控制。弹窗按正文可用宽度容纳登录卡片，短屏可上下滚动。可在 320 × 568 和 390 × 844 下检查卡片两侧等宽，输入框与按钮完整可见，无横向滚动。

可见性：公开入口。


```vue
<AuthLoginModal />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## AuthClerkActions

Clerk 登录状态和 UserButton 的内部实现。

可见性：内部实现，仅由现有入口调用。


```vue
<AuthClerkActions />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## AuthClerkLoginPanel

Clerk 登录、D1 用户同步和安全返回地址的内部实现。首次写入或按 Clerk 用户 ID 更新邮箱、验证状态、姓名、用户名、头像、Clerk 时间戳、最后活跃和登录时间。已有本地 ID、角色和创建时间保留。

可见性：内部实现，仅由现有入口调用。

- `destination`：`string`，必填。站内返回地址，现有逻辑负责校验。

```vue
<AuthClerkLoginPanel :destination="destination" />
```

退出登录、切换账号或组件卸载会取消未完成请求，并忽略旧响应。同步完成前不关闭弹窗、不导航；可重试失败状态由内部实现处理，公开入口不复制该逻辑。

没有公开 slots。状态由业务组件自行管理，不将通用 status prop 强加给业务组件。

## BillingPlans

按共享商品目录渲染现有套餐和购买按钮。

可见性：公开入口。


```vue
<BillingPlans />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## BillingCheckoutButton

现有购买入口，处理 Clerk 配置和 ClientOnly 边界。

可见性：公开入口。

- `priceCode`：`string`，必填。共享商品定义中的价格编码。

```vue
<BillingCheckoutButton :priceCode="priceCode" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## BillingClerkCheckoutButton

内部购买流程，保留鉴权、幂等键与支付跳转。

可见性：内部实现，仅由现有入口调用。

- `priceCode`：`string`，必填。共享商品价格编码。

```vue
<BillingClerkCheckoutButton :priceCode="priceCode" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## BillingPaymentStatus

支付回跳后的订单轮询和状态显示。定价页下线期间，`/pricing?order=...` 仅显示支付状态，返回按钮指向首页。

可见性：公开入口。

- `order`：`string`，必填。已存在的订单标识。

```vue
<BillingPaymentStatus :order="order" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。
