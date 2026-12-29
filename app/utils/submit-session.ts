import { reactive } from 'vue'
import { projectCategories, projectKinds, projectStages } from '~~/shared/projects'
import {
  parseSubmissionBody,
  submissionDraftErrors,
  type ConfirmedSubmission,
  type StructuredSubmissionRequest,
  type SubmissionDraft,
} from '~~/shared/submissions'

export type SubmitStep = 'begin' | 'process' | 'done'
export type ExtractionStatus = 'idle' | 'loading' | 'success' | 'error'

export interface SubmitTransport {
  extract(url: string, signal: AbortSignal): Promise<unknown>
  submit(body: StructuredSubmissionRequest, signal: AbortSignal): Promise<unknown>
}

const metadataFields = ['name', 'tagline', 'description', 'logoUrl', 'previewImageUrl'] as const
type MetadataField = typeof metadataFields[number]

interface SubmitState {
  step: SubmitStep
  draft: SubmissionDraft
  extractionStatus: ExtractionStatus
  extractionError: string
  extractionNotice: string
  submissionStatus: 'idle' | 'submitting' | 'success' | 'error'
  submissionError: string
  confirmed: ConfirmedSubmission | null
}

function initialState(): SubmitState {
  return {
    step: 'begin',
    draft: { projectUrl: '', name: '', tagline: '', description: '', logoUrl: '', previewImageUrl: '', category: '', stage: '' },
    extractionStatus: 'idle',
    extractionError: '',
    extractionNotice: '',
    submissionStatus: 'idle',
    submissionError: '',
    confirmed: null,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readErrorCode(value: unknown): string {
  if (!isRecord(value)) return ''
  const body = isRecord(value.data) ? value.data : value
  if (isRecord(body.error) && typeof body.error.code === 'string') return body.error.code
  if (typeof body.code === 'string') return body.code
  const status = value.statusCode ?? value.status
  if (status === 429) return 'RATE_LIMITED'
  if (status === 413) return 'PAYLOAD_TOO_LARGE'
  if (status === 503) return 'SERVICE_UNAVAILABLE'
  return ''
}

const extractionErrors: Record<string, string> = {
  INVALID_URL: 'Enter a valid public http(s) website URL.',
  BLOCKED_URL: 'This website cannot be fetched. You can enter its project details manually.',
  FETCH_TIMEOUT: 'Metadata extraction timed out. Retry or continue manually.',
  FETCH_FAILED: 'The website could not be reached. Retry or continue manually.',
  UNSUPPORTED_CONTENT: 'This link does not return an HTML page. Continue manually to add the details.',
  RATE_LIMITED: 'Too many extraction requests. Wait before retrying, or continue manually.',
  PAYLOAD_TOO_LARGE: 'The extraction request is too large. Check the website URL or continue manually.',
  SERVICE_UNAVAILABLE: 'Metadata extraction is temporarily unavailable. Retry later or continue manually.',
}

const submissionErrors: Record<string, string> = {
  BUILDER_CONFLICT: 'Check the builder slug and profile links. Choose an existing builder or submit without one if the profile is unavailable.',
  INVALID_URL: 'Check the website URL before submitting.',
  INVALID_BODY: 'The submission could not be read. Check the form and try again.',
  INVALID_PROJECT: 'Check the project fields, their lengths, and the selected category and stage.',
  ALREADY_PENDING: 'This website is already pending review. A new submission was not created.',
  ALREADY_PUBLISHED: 'This website is already published in the directory.',
  URL_TAKEN: 'This website is already on file.',
  RATE_LIMITED: 'Too many submissions. Wait before trying again.',
  PAYLOAD_TOO_LARGE: 'The complete form is too large. Shorten the text or image URLs.',
  SERVICE_UNAVAILABLE: 'Submissions are temporarily unavailable. Your draft is still here; please try again later.',
}

/** One page-owned draft; no storage or query parameter can manufacture a receipt. */
export function createSubmitSession(transport: SubmitTransport, timeoutMs = 12_000) {
  const state = reactive(initialState())
  const edited = new Set<MetadataField>()
  let extractionSerial = 0
  let submissionSerial = 0
  let extractionController: AbortController | null = null
  let submissionController: AbortController | null = null
  let disposed = false

  function invalidateExtraction() {
    extractionSerial += 1
    extractionController?.abort()
    extractionController = null
    state.extractionStatus = 'idle'
    state.extractionError = ''
  }

  function update(field: keyof SubmissionDraft, value: string) {
    if (disposed || state.submissionStatus === 'submitting' || state.step === 'done') return
    state.submissionError = ''
    if (field === 'projectUrl' && state.draft.projectUrl.trim() !== value.trim()) {
      invalidateExtraction()
      for (const key of metadataFields) {
        if (!edited.has(key)) state.draft[key] = ''
      }
      state.extractionNotice = 'Website URL changed. Previous extraction is no longer current; your edits have been kept.'
    }
    if (field === 'category') state.draft.category = projectCategories.find(item => item === value) ?? ''
    else if (field === 'kind') state.draft.kind = projectKinds.find(item => item === value) ?? ''
    else if (field === 'stage') state.draft.stage = projectStages.find(item => item === value) ?? ''
    else state.draft[field] = value
    if ((metadataFields as readonly string[]).includes(field)) edited.add(field as MetadataField)
  }

  async function extract() {
    if (disposed || state.step === 'done' || state.submissionStatus === 'submitting' || state.extractionStatus === 'loading') return
    const parsed = parseSubmissionBody({ projectUrl: state.draft.projectUrl })
    if (!parsed.ok) {
      state.extractionStatus = 'error'
      state.extractionError = extractionErrors.INVALID_URL!
      return
    }
    invalidateExtraction()
    const serial = extractionSerial
    const url = parsed.projectUrl
    const controller = new AbortController()
    extractionController = controller
    state.extractionStatus = 'loading'
    state.extractionNotice = ''
    const deadline = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const result = await transport.extract(url, controller.signal)
      if (disposed || serial !== extractionSerial || state.draft.projectUrl.trim() !== url) return
      if (controller.signal.aborted) throw new Error('Extraction deadline exceeded')
      if (!isRecord(result) || result.success !== true || !isRecord(result.data)) throw result
      const data = result.data
      for (const key of ['title', 'description', 'faviconUrl', 'imageUrl']) {
        if (data[key] !== null && typeof data[key] !== 'string') throw new Error('Invalid metadata response')
      }
      const suggestions = { name: data.title, tagline: data.description, description: data.description, logoUrl: data.faviconUrl, previewImageUrl: data.imageUrl }
      // Re-read edit ownership at completion, including edits made during fetch.
      for (const key of metadataFields) {
        if (!edited.has(key)) state.draft[key] = typeof suggestions[key] === 'string' ? suggestions[key] : ''
      }
      state.extractionNotice = edited.size
        ? 'Metadata refreshed. Your edited fields were kept. Review all suggestions before submitting.'
        : 'Metadata loaded as suggestions. Review and edit the details before submitting.'
      state.extractionStatus = 'success'
      state.step = 'process'
    }
    catch (error) {
      if (disposed || serial !== extractionSerial) return
      state.extractionStatus = 'error'
      state.extractionError = extractionErrors[controller.signal.aborted ? 'FETCH_TIMEOUT' : readErrorCode(error)]
        ?? 'Metadata could not be extracted. Retry or continue manually.'
    }
    finally {
      clearTimeout(deadline)
      if (serial === extractionSerial) extractionController = null
    }
  }

  function manual() {
    if (disposed || state.step === 'done' || state.submissionStatus === 'submitting') return
    if (!parseSubmissionBody({ projectUrl: state.draft.projectUrl }).ok) {
      state.extractionStatus = 'error'
      state.extractionError = extractionErrors.INVALID_URL!
      return
    }
    invalidateExtraction()
    state.extractionNotice = 'Enter or check the project details below. Your draft has been kept.'
    state.step = 'process'
  }

  function back() {
    if (disposed || state.submissionStatus === 'submitting' || state.step === 'done') return
    invalidateExtraction()
    state.step = 'begin'
  }

  async function submit() {
    if (disposed || state.step !== 'process' || state.submissionStatus === 'submitting' || state.extractionStatus === 'loading') return
    if (Object.keys(submissionDraftErrors(state.draft)).length) {
      state.submissionError = 'Check the highlighted fields before submitting.'
      return
    }
    const parsed = parseSubmissionBody({ ...state.draft })
    if (!parsed.ok || !parsed.project) return
    const body: StructuredSubmissionRequest = { projectUrl: parsed.projectUrl, ...parsed.project }
    const serial = ++submissionSerial
    const controller = new AbortController()
    submissionController = controller
    state.submissionStatus = 'submitting'
    state.submissionError = ''
    const deadline = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const result = await transport.submit(body, controller.signal)
      if (disposed || serial !== submissionSerial) return
      if (controller.signal.aborted) throw new Error('Submission deadline exceeded')
      if (!isRecord(result) || result.success !== true || !isRecord(result.data)) throw result
      const data = result.data
      if (typeof data.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.id)
        || data.status !== 'pending' || typeof data.submittedAt !== 'string' || Number.isNaN(Date.parse(data.submittedAt))) {
        throw new Error('Invalid submission receipt')
      }
      state.confirmed = { id: data.id, status: 'pending', submittedAt: data.submittedAt, name: body.name, projectUrl: body.projectUrl }
      state.submissionStatus = 'success'
      state.step = 'done'
    }
    catch (error) {
      if (disposed || serial !== submissionSerial) return
      state.submissionStatus = 'error'
      state.submissionError = controller.signal.aborted
        ? 'The response timed out. Your draft is still here. A retry may report that the website is already pending review.'
        : submissionErrors[readErrorCode(error)] ?? 'The submission could not be confirmed. Your draft is still here; please try again.'
    }
    finally {
      clearTimeout(deadline)
      if (serial === submissionSerial) submissionController = null
    }
  }

  function reset() {
    if (disposed || state.submissionStatus === 'submitting') return
    invalidateExtraction()
    submissionSerial += 1
    edited.clear()
    Object.assign(state, initialState())
  }

  function dispose() {
    disposed = true
    invalidateExtraction()
    submissionSerial += 1
    submissionController?.abort()
    submissionController = null
  }

  return { state, update, extract, manual, back, submit, reset, dispose }
}
