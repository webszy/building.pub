import { reactive } from 'vue'
import type { ProjectCategory, ProjectKind, ProjectStage } from '~~/shared/projects'
import type { AdminSubmission } from '~~/shared/submissions'

export interface AdminReviewForm {
  name: string
  slug: string
  websiteUrl: string
  tagline: string
  description: string
  logoUrl: string
  previewImageUrl: string
  category: ProjectCategory
  kind: ProjectKind | ''
  stage: ProjectStage
  isOpenSource: boolean
  slugEdited: boolean
}

export interface AdminReviewState {
  selectedId: string
  detail: AdminSubmission | null
  detailError: string
  action: '' | 'approve' | 'reject'
  formError: string
  formOwnerId: string
  form: AdminReviewForm
}

export interface AdminReviewSession {
  state: AdminReviewState
  open(id: string): number | null
  applyDetail(token: number, detail: AdminSubmission): boolean
  failDetail(token: number, message: string): boolean
  close(): boolean
  beginApprove(): string | null
  beginReject(): string | null
  finishAction(result: { ok: true } | { ok: false, message: string }): void
}

function emptyForm(): AdminReviewForm {
  return {
    name: '',
    slug: '',
    websiteUrl: '',
    tagline: '',
    description: '',
    logoUrl: '',
    previewImageUrl: '',
    category: 'Developer Tools',
    kind: '',
    stage: 'Building',
    isOpenSource: false,
    slugEdited: false,
  }
}

function resetForm(form: AdminReviewForm) {
  form.name = ''
  form.slug = ''
  form.websiteUrl = ''
  form.tagline = ''
  form.description = ''
  form.logoUrl = ''
  form.previewImageUrl = ''
  form.category = 'Developer Tools'
  form.kind = ''
  form.stage = 'Building'
  form.isOpenSource = false
  form.slugEdited = false
}

function createState(): AdminReviewState {
  return {
    selectedId: '',
    detail: null,
    detailError: '',
    action: '',
    formError: '',
    formOwnerId: '',
    form: emptyForm(),
  }
}

export function createAdminReviewSession(): AdminReviewSession {
  const state = reactive(createState())
  let requestSerial = 0

  function current(token: number) {
    return token === requestSerial && state.selectedId !== '' && state.action === ''
  }

  function beginAction(kind: 'approve' | 'reject'): string | null {
    if (state.action || !state.detail || !state.formOwnerId) return null
    if (state.detail.id !== state.formOwnerId || state.detail.id !== state.selectedId) return null
    state.action = kind
    state.formError = ''
    return state.formOwnerId
  }

  return {
    state,
    open(id) {
      if (!id || state.action) return null
      requestSerial += 1
      const token = requestSerial
      state.selectedId = id
      state.detail = null
      state.detailError = ''
      state.formError = ''
      state.formOwnerId = ''
      resetForm(state.form)
      return token
    },
    applyDetail(token, detail) {
      if (!current(token)) return false
      if (!detail || detail.id !== state.selectedId) {
        state.detail = null
        state.formOwnerId = ''
        state.detailError = 'The submission could not be opened.'
        return false
      }
      state.detail = detail
      state.form.websiteUrl = detail.url
      state.form.name = detail.name ?? ''
      state.form.tagline = detail.tagline ?? ''
      state.form.description = detail.description ?? ''
      state.form.logoUrl = detail.logoUrl ?? ''
      state.form.previewImageUrl = detail.previewImageUrl ?? ''
      state.form.category = detail.category ?? 'Developer Tools'
      state.form.kind = detail.kind ?? ''
      state.form.stage = detail.stage ?? 'Building'
      state.formOwnerId = detail.id
      state.detailError = ''
      return true
    },
    failDetail(token, message) {
      if (!current(token)) return false
      state.detail = null
      state.formOwnerId = ''
      state.detailError = message
      return true
    },
    close() {
      if (state.action) return false
      requestSerial += 1
      state.selectedId = ''
      state.detail = null
      state.detailError = ''
      state.formError = ''
      state.formOwnerId = ''
      resetForm(state.form)
      return true
    },
    beginApprove() {
      return beginAction('approve')
    },
    beginReject() {
      return beginAction('reject')
    },
    finishAction(result) {
      if (!state.action) return
      if (result.ok) {
        requestSerial += 1
        state.selectedId = ''
        state.detail = null
        state.detailError = ''
        state.formError = ''
        state.formOwnerId = ''
        resetForm(state.form)
      } else {
        state.formError = result.message
      }
      state.action = ''
    },
  }
}
