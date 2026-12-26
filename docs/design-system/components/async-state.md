# UiAsyncState

统一 ready/loading/empty/error 互斥显示和重试事件；不负责请求。

## Props

| Prop | Type | Required | Default | Meaning |
| --- | --- | --- | --- | --- |
| `status` | `ContentStatus` | 否 | `"ready"` | 由调用方传入状态；非 ready 状态隐藏数据内容。 |
| `loadingLabel` | `string` | 否 | `"Loading…"` | 读屏加载说明。 |
| `emptyTitle` | `string` | 否 | `"Nothing here yet"` | 空状态标题。 |
| `emptyDescription` | `string` | 否 | 未设置（undefined） | 空状态补充说明。 |
| `errorTitle` | `string` | 否 | `"Something went wrong"` | 错误状态标题。 |
| `errorDescription` | `string` | 否 | 未设置（undefined） | 安全的用户可见错误说明，禁止传入原始异常或密钥。 |
| `retryLabel` | `string` | 否 | 未设置（undefined） | 提供时显示重试按钮并发出 retry 事件。 |

## Slots

| Slot | Scope | Meaning |
| --- | --- | --- |
| `default` | `{}` | 替换 ready 状态的内容。 |
| `loading` | `{}` | 替换loading状态的内容。 |
| `empty` | `{}` | 替换empty状态的内容。 |
| `error` | `{}` | 替换error状态的内容。 |

## 使用示例

```vue
<UiAsyncState :status="status" retry-label="Try again" @retry="refresh()">
  <UCard>Loaded content</UCard>
</UiAsyncState>
```

## 状态与边界

- `ready`：显示内容；列表组件在 items 为空时自动进入 `empty`。
- `loading`：隐藏旧内容，用骨架和可访问加载文本替代。
- `empty`：显示原生 UEmpty；通过 emptyTitle 定制文案。
- `error`：显示原生 UAlert，不暴露原始异常；调用方负责请求和恢复。
- 所有文案由调用方传入，默认文案为英语；不提供自动翻译、请求或业务权限判断。
- `retryLabel` 提供时渲染重试操作，发出 `retry`（无 payload）；自定义 error slot 后由调用方负责交互。

## 原生组件与示例位置

`UAlert`, `UEmpty`, `USkeleton`, `UButton`。

本地展示：`pnpm dev` → `/__dev/design-system`。数据类型见 `app/types/design-system.ts`。
