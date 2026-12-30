# Web 投稿与回执

投稿的三个阶段共用全站布局、catalog 配色和 Lucide 图标。窄屏下提取按钮放在项目地址输入框下方。组件通过 Props/Events 共享页面拥有的草稿，不自行发请求、不创建回执、不读取 Query 或 Storage。真实调用入口为 `app/pages/submit.vue`，请求及乱序保护使用 `app/utils/submit-session.ts`。

`/submit` 页面初始化时从 `projectUrl` 查询参数预填可编辑的项目地址，忽略重复或超长参数。预填不会自动提取信息或提交，后续编辑也不会写回地址栏。

`SubmitBegin` 对应 `submit/submit_begin.vue`，Nuxt 自动导入名称为 SubmitBegin。

| 组件 | Props | Events | 状态 |
| --- | --- | --- | --- |
| SubmitBegin | `projectUrl`: string、`extractionStatus`: ExtractionStatus、`error`: string（均必传） | updateUrl(string)、extract、manual | ready / loading / error |
| SubmitProcess | `draft`: SubmissionDraft、`errors`: SubmissionDraftErrors、`extractionStatus`: ExtractionStatus、`extractionError`: string、`extractionNotice`: string、`submitting`: boolean、`submissionError`: string（均必传） | update(field, value)、back、retry、submit | ready / loading / error |
| SubmitDone | `submission`: ConfirmedSubmission（必传） | another | ready（仅服务器确认成功后） |

SubmitProcess 的可选布尔属性 `submitDisabled` 默认 false，设为 true 时禁用最终提交，仍可编辑、预览和返回。页面持有年龄及条款确认值，不随草稿保存。SubmitProcess 提供无参数可选插槽 `author` 和 `preview`，由页面管理署名和公开预览。其余组件无公开插槽。ExtractionStatus 为 idle/loading/success/error。Begin 和 Process 的 loading 反映真实请求，Process 提交时锁定编辑。文字超限显示 errors 并保留原文，图片链接校验失败或加载失败显示占位。Category / Kind / Stage 消费 shared 枚举。名称、tagline 和 description 作为 Vue 文本呈现。

页面与本地演示必须传入同一份草稿；不得在组件内修改 draft。SubmitDone 只能由真实 Submission 回执驱动；开发模式演示明确使用 fixture，不代表已保存。

```vue
<SubmitBegin
  :project-url="state.draft.projectUrl"
  :extraction-status="state.extractionStatus"
  :error="state.extractionError"
  @update-url="session.update('projectUrl', $event)"
  @extract="session.extract"
  @manual="session.manual"
/>
<SubmitProcess
  :draft="state.draft"
  :errors="errors"
  :extraction-status="state.extractionStatus"
  :extraction-error="state.extractionError"
  :extraction-notice="state.extractionNotice"
  :submitting="state.submissionStatus === 'submitting'"
  :submission-error="state.submissionError"
  :submit-disabled="!accepted"
  @update="session.update"
  @back="session.back"
  @retry="session.extract"
  @submit="session.submit"
>
  <template #author><UiParticipationConsent v-model="accepted" /></template>
</SubmitProcess>
<SubmitDone v-if="state.confirmed" :submission="state.confirmed" @another="session.reset" />
```

本地可交互示例位于仅开发模式注册的 `/__dev/design-system`。该示例不访问 Metadata、Submission 或数据库；不要将 fixture 的回执视作业务成功。

## V0.2 · SubmitAuthor 和 SubmitReceipts

`SubmitProcess` 的可选 `preview` 插槽可展示禁用操作与曝光的 DiscoverProjectCard 和公开详情。Web 投稿页复用 SubmitBegin、SubmitProcess，成功后用 SubmitReceipts 展示各自回执。SubmitDone 保留兼容旧回执。

- SubmitAuthor 的 `draft` 是 AuthorDraft，`builders` 仅限公开资料，`required` 控制可否不署名，`work` 是预览的作品名。均必填。通过 update 发出下一份草稿。
- SubmitReceipts 的 `tickets` 是本次受理的 Ticket 数组，必填。访客码只在当前成功视图显示。两个组件均无插槽。

```vue
<SubmitAuthor :draft="author" :builders="builders" :required="true" :work="name" @update="author = $event" />
<SubmitReceipts v-if="tickets.length" :tickets="tickets" />
```
