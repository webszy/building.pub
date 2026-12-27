<script setup lang="ts">
import { ads } from '~/utils/site-ads'
import SubmitBegin from '~/components/submit/submit_begin.vue'
import SubmitProcess from '~/components/submit/SubmitProcess.vue'
import SubmitDone from '~/components/submit/SubmitDone.vue'
import { createSubmitSession } from '~/utils/submit-session'
import { submissionDraftErrors, SUBMISSION_URL_MAX } from '~~/shared/submissions'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

usePageMeta(seo.pages.submit)

const session = createSubmitSession({
  extract: (url, signal) => $fetch<unknown>('/api/metadata/extract', { method: 'POST', body: { url }, signal, retry: 0 }),
  submit: (body, signal) => $fetch<unknown>('/api/submissions', { method: 'POST', body, signal, retry: 0 }),
})
const { state } = session
watch(() => state.confirmed, (receipt) => {
  if (receipt) ads.track('submit_product', { conversion_id: receipt.id, conversion_time: receipt.submittedAt })
})
const projectUrl = useRoute().query.projectUrl
if (typeof projectUrl === 'string' && projectUrl.length <= SUBMISSION_URL_MAX) {
  session.update('projectUrl', projectUrl.trim())
}

const errors = computed(() => submissionDraftErrors(state.draft))
onBeforeUnmount(session.dispose)
</script>

<template>
  <SubmitBegin
    v-if="state.step === 'begin'"
    :project-url="state.draft.projectUrl"
    :extraction-status="state.extractionStatus"
    :error="state.extractionError"
    @update-url="session.update('projectUrl', $event)"
    @extract="session.extract"
    @manual="session.manual"
  />
  <SubmitProcess
    v-else-if="state.step === 'process'"
    :draft="state.draft"
    :errors="errors"
    :extraction-status="state.extractionStatus"
    :extraction-error="state.extractionError"
    :extraction-notice="state.extractionNotice"
    :submitting="state.submissionStatus === 'submitting'"
    :submission-error="state.submissionError"
    @update="session.update"
    @back="session.back"
    @retry="session.extract"
    @submit="session.submit"
  />
  <SubmitDone v-else-if="state.confirmed" :submission="state.confirmed" @another="session.reset" />
</template>
