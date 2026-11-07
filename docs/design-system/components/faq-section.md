# MarketingFaqSection

组合带可访问标题的 FAQ 区域、异步状态、可多项展开的原生 Accordion 和支持信息。

## Props

| Prop | Type | Required | Default | Meaning |
| --- | --- | --- | --- | --- |
| `title` | `string` | 是 | 未设置（undefined） | 区块 h2 标题。 |
| `description` | `string` | 否 | 未设置（undefined） | 可选介绍。 |
| `items` | `FaqItem[]` | 是 | 未设置（undefined） | 使用稳定且唯一的 id（FAQ 使用 value），不要用数组下标作为身份。 |
| `status` | `ContentStatus` | 否 | `"ready"` | 由调用方传入状态；非 ready 状态隐藏数据内容。 |
| `emptyTitle` | `string` | 否 | `"No questions yet"` | 空状态标题。 |
| `errorDescription` | `string` | 否 | 未设置（undefined） | 安全的用户可见错误说明，禁止传入原始异常或密钥。 |

## Slots

| Slot | Scope | Meaning |
| --- | --- | --- |
| `answer` | `{ item: FaqItem }` | 替换答案正文；只渲染可信 Vue 内容，不使用 v-html。 |
| `footer` | `{}` | 可选支持链接或补充说明。 |

## 使用示例

```vue
<MarketingFaqSection title="Common questions" :items="[
  { value: 'credits', label: 'Is this a subscription?', content: 'No. Credit packs are one-time purchases.' }
]">
  <template #footer><UButton to="/pricing" variant="link">View pricing</UButton></template>
</MarketingFaqSection>
```

## 状态与边界

- `ready`：显示内容；列表组件在 items 为空时自动进入 `empty`。
- `loading`：隐藏旧内容，用骨架和可访问加载文本替代。
- `empty`：显示原生 UEmpty；通过 emptyTitle 定制文案。
- `error`：显示原生 UAlert，不暴露原始异常；调用方负责请求和恢复。
- 所有文案由调用方传入，默认文案为英语；不提供自动翻译、请求或业务权限判断。
- 无自动焦点或默认展开；使用原生 UAccordion 的键盘交互，`value` 必须唯一且稳定。

## 原生组件与示例位置

`UAccordion`, `UiAsyncState`。

本地展示：`pnpm dev` → `/__dev/design-system`。数据类型见 `app/types/design-system.ts`。
