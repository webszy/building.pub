# 现有领域组件

这些组件已有业务语义。新增页面应复用公开入口，不复制登录、支付和订单轮询逻辑。本阶段仅调整其展示类名，脚本与事件处理保持原样。

## AuthActions

站点统一登录入口，保留 Clerk 配置判定和登录弹窗。

可见性：公开入口。


```vue
<AuthActions />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## AuthLoginPanel

按配置展示登录表单或不可用提示。

可见性：公开入口。

- `destination`：`string`，默认 /。登录完成后的站内目的地。

```vue
<AuthLoginPanel :destination="destination" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## AuthLoginModal

项目共享登录弹窗，通过 useLoginModal 控制。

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

Clerk 登录和安全返回地址的内部实现。

可见性：内部实现，仅由现有入口调用。

- `destination`：`string`，必填。站内返回地址，现有逻辑负责校验。

```vue
<AuthClerkLoginPanel :destination="destination" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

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

支付回跳后的订单轮询和状态显示。

可见性：公开入口。

- `order`：`string`，必填。已存在的订单标识。

```vue
<BillingPaymentStatus :order="order" />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。

## BillingAccount

现有余额、支付历史和额度记录。

可见性：公开入口。


```vue
<BillingAccount />
```

没有公开 slots。状态由原有业务组件自行管理，不将通用 status prop 强加给业务组件。
