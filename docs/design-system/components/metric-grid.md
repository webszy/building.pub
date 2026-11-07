# UiMetricGrid

以有语义的 dl 展示多个指标，保持 0 值并统一响应式布局和内容状态。

## Props

| Prop | Type | Required | Default | Meaning |
| --- | --- | --- | --- | --- |
| `items` | `MetricItem[]` | 是 | 未设置（undefined） | 使用稳定且唯一的 id（FAQ 使用 value），不要用数组下标作为身份。 |
| `label` | `string` | 是 | 未设置（undefined） | 列表区域的可访问名称。 |
| `status` | `ContentStatus` | 否 | `"ready"` | 由调用方传入状态；非 ready 状态隐藏数据内容。 |
| `emptyTitle` | `string` | 否 | `"No metrics yet"` | 空状态标题。 |
| `errorDescription` | `string` | 否 | 未设置（undefined） | 安全的用户可见错误说明，禁止传入原始异常或密钥。 |

## Slots

| Slot | Scope | Meaning |
| --- | --- | --- |
| `value` | `{ item: MetricItem }` | 自定义指标值，例如格式化金额；调用方负责格式化。 |

## 使用示例

```vue
<UiMetricGrid label="Workspace summary" :items="[
  { id: 'drafts', label: 'Drafts', value: 0, description: 'In this workspace' }
]" />
```

## 状态与边界

- `ready`：显示内容；列表组件在 items 为空时自动进入 `empty`。
- `loading`：隐藏旧内容，用骨架和可访问加载文本替代。
- `empty`：显示原生 UEmpty；通过 emptyTitle 定制文案。
- `error`：显示原生 UAlert，不暴露原始异常；调用方负责请求和恢复。
- 所有文案由调用方传入，默认文案为英语；不提供自动翻译、请求或业务权限判断。
- value slot 不改变数据，只决定展示。金额、日期、权限及业务含义由调用方处理。

## 原生组件与示例位置

`UCard`, `UiAsyncState`。

本地展示：`pnpm dev` → `/__dev/design-system`。数据类型见 `app/types/design-system.ts`。
