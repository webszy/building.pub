<script setup lang="ts">
import { isNotificationEmail, NOTIFICATION_EMAIL_MAX } from '~~/shared/submission-email'

definePageMeta({
  middleware: (to) => {
    // Each visit needs a fresh server decision, including in-app navigation.
    if (import.meta.client && !useNuxtApp().isHydrating) return navigateTo(to.path, { external: true })
  },
})

const messages = {
  waiting: {
    title: 'Waiting for review',
    description: 'Check this link again later. Once the listing is public, it will open here.',
    icon: 'i-lucide-clock',
  },
  closed: {
    title: 'Not published',
    description: 'This submission is currently unavailable.',
    icon: 'i-lucide-eye-off',
  },
  missing: {
    title: 'Submission not found',
    description: 'Check that you copied the entire link.',
    icon: 'i-lucide-link-2-off',
  },
  unavailable: {
    title: 'Unable to check this submission',
    description: 'Please try again in a moment.',
    icon: 'i-lucide-circle-alert',
  },
}
const state = useState<keyof typeof messages>('submission-result', () => useRequestEvent()?.context.submissionResult ?? 'missing')
const message = messages[state.value]
const route = useRoute()
usePageMeta({ title: message.title, description: message.description, robots: 'noindex, nofollow' })

const resultUrl = useState<string>('submission-result-url', () => useRequestEvent()?.context.submissionResultUrl ?? '')
const canSubscribe = useState<boolean>('submission-result-can-subscribe', () => useRequestEvent()?.context.canSubscribe === true)
const resultId = resultUrl.value.split('/').at(-1)
const email = ref('')
const confirmed = ref(false)
const sending = ref(false)
const feedback = ref<'idle' | 'invalid' | 'received' | 'error'>('idle')

async function subscribe() {
  if (state.value !== 'waiting' || !canSubscribe.value || !resultId || !confirmed.value || sending.value || feedback.value === 'received') return
  const address = email.value.trim()
  if (!isNotificationEmail(address)) {
    feedback.value = 'invalid'
    return
  }
  sending.value = true
  feedback.value = 'idle'
  try {
    const response = await $fetch<{ success: boolean }>(`/api/submission-result/${encodeURIComponent(resultId)}/email`, {
      method: 'POST', body: { email: address, confirmed: true }, retry: 0,
    })
    if (response.success) {
      email.value = ''
      confirmed.value = false
      feedback.value = 'received'
    } else feedback.value = 'error'
  } catch {
    feedback.value = 'error'
  } finally {
    sending.value = false
  }
}

const agentPrompt = `请打开以下 building.pub 审核结果链接，查看本次申请的公开状态。
${resultUrl.value}

如果已跳转到公开详情、申请不可用或当前不接受补填，只报告状态。若仍在等待审核且允许补填，请按以下规则操作。

如果我明确提供了接收邮箱，并确认仅用于本次发布通知，请优先使用此页表单。项目和作者申请都可以这样请求通知。请提醒我本人通过邮件确认，不得代我确认或撤销。

如果我未提供邮箱且这是项目申请，请先向我索取项目官网。仅查阅无需登录的官网 Contact、About 页面或官方仓库、商店，核实项目明确公开的业务联系邮箱，并注明实际来源页面。找不到可靠邮箱就留空，不要猜测或使用私人邮箱。

查到的官方邮箱只能作为候选，通过 building.pub MCP 的 subscribe_submission_email({resultId, email, contactSourceUrl}) 提交，等待站长核实及收件人本人确认。resultId 取上方链接末段，contactSourceUrl 填实际来源页面网址。不得用表单把候选地址当作我的主动订阅。

不要再次提交 Project 或 Builder，不要查询或替换已有订阅。最后告诉我结果链接、是否已公开以及邮箱补填结果。`
const copyStatus = ref<'idle' | 'copied' | 'error'>('idle')
let copyTimer: ReturnType<typeof setTimeout>
onBeforeUnmount(() => clearTimeout(copyTimer))

async function copyPrompt() {
  clearTimeout(copyTimer)
  try {
    await navigator.clipboard.writeText(agentPrompt)
    copyStatus.value = 'copied'
    copyTimer = setTimeout(() => { copyStatus.value = 'idle' }, 2500)
  } catch {
    copyStatus.value = 'error'
  }
}
</script>

<template>
  <section class="mx-auto my-6 max-w-lg rounded-[20px] border border-catalog-border bg-catalog-card px-5 py-8 text-center sm:my-10 sm:p-10">
    <div class="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-catalog-accent text-catalog-primary">
      <UIcon :name="message.icon" class="size-7" aria-hidden="true" />
    </div>
    <h1 class="text-2xl font-semibold tracking-tight text-catalog-foreground">{{ message.title }}</h1>
    <p class="mx-auto mt-2 max-w-sm text-sm leading-6 text-catalog-muted-foreground">{{ message.description }}</p>
    <div v-if="state === 'waiting' && canSubscribe && resultId" class="mt-6 border-y border-catalog-border py-5 text-left">
      <p v-if="feedback === 'received'" role="status" class="text-center text-sm">
        Request received. If eligible, check your inbox and confirm within 24 hours. You can decline or withdraw using the same message.
      </p>
      <form v-else method="post" class="space-y-3" @submit.prevent="subscribe">
        <h2 class="font-semibold">Get notified when this listing goes live</h2>
        <UFormField label="Email address" required :error="feedback === 'invalid' ? 'Enter a valid email address.' : undefined">
          <UInput
            v-model="email" type="email" autocomplete="off" :maxlength="NOTIFICATION_EMAIL_MAX" required
            :disabled="sending" size="lg" class="w-full" @update:model-value="feedback = 'idle'"
          />
        </UFormField>
        <UCheckbox v-model="confirmed" :disabled="sending" required label="Send me a confirmation request for this one-time notice." />
        <p v-if="feedback === 'error'" role="alert" class="text-sm text-catalog-destructive">
          We couldn't process your request. Check the address and try again later.
        </p>
        <UButton type="submit" :loading="sending" :disabled="!confirmed || !email.trim()" size="lg" block>
          Notify me
        </UButton>
      </form>
    </div>
    <div class="mt-6 flex flex-wrap justify-center gap-2">
      <UButton
        v-if="state === 'waiting' && resultUrl" type="button" color="neutral" variant="outline"
        :icon="copyStatus === 'copied' ? 'i-lucide-check' : 'i-lucide-copy'" @click="copyPrompt"
      >
        <span aria-live="polite">{{ copyStatus === 'copied' ? 'Copied' : 'Copy Prompt' }}</span>
      </UButton>
      <UButton v-if="state !== 'missing'" :to="route.path" external color="neutral" variant="outline" icon="i-lucide-refresh-cw">
        Refresh
      </UButton>
      <UButton to="/" color="neutral" variant="link">Back to home</UButton>
    </div>
    <div v-if="copyStatus === 'error'" class="mt-4 space-y-2 text-left text-sm">
      <p role="status">Couldn't copy automatically. Select and copy the prompt below.</p>
      <UTextarea :model-value="agentPrompt" readonly lang="zh-Hans" aria-label="Agent prompt" :rows="5" class="w-full" />
    </div>
  </section>
</template>
