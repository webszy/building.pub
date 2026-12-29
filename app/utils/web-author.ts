import type { BuilderType } from '~~/shared/builders'
import { isProjectSlug, parseHttpUrl } from '~~/shared/submissions'

export function authorDraft(builder = false) {
  return {
    mode: builder ? 'New builder' : 'No builder', builderId: '', relationship: 'recommender',
    sourceUrl: '', evidenceUrl: '', evidence: '', contact: '',
    profile: { name: '', slug: '', type: 'Person' as BuilderType, headline: '', avatarUrl: '', bio: '',
      websiteUrl: '', githubUrl: '', xUrl: '', linkedinUrl: '' },
  }
}
export type AuthorDraft = ReturnType<typeof authorDraft>

export function validateAuthor(draft: AuthorDraft, required: boolean) {
  if (draft.contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.contact)) return 'Check the private contact email.'
  if (draft.mode === 'No builder') return required ? 'Choose or add a builder.' : ''
  if (draft.mode === 'Existing builder' && !draft.builderId) return 'Select a public builder.'
  if (draft.mode === 'New builder') {
    const { profile } = draft
    if (!profile.name.trim() || !isProjectSlug(profile.slug) || !profile.headline.trim() || !parseHttpUrl(draft.sourceUrl)) {
      return 'Provide a display name, lowercase username, headline and public source.'
    }
    for (const [key, value] of Object.entries(profile)) {
      if (key.endsWith('Url') && value && !parseHttpUrl(value)) return 'Check the public profile links.'
    }
  }
  if (!draft.evidence.trim() || !parseHttpUrl(draft.evidenceUrl)) return 'Include a public credit link and explain the relationship.'
  return ''
}

export function authorInput(draft: AuthorDraft) {
  const { mode, builderId, sourceUrl, evidenceUrl, evidence, profile, contact, relationship } = draft
  const choice = mode === 'Existing builder' ? { builderId } : { profile, sourceUrl }
  return { contact: contact.trim() || undefined, relationship,
    author: mode === 'No builder' ? undefined : { ...choice, evidenceUrl, evidence } }
}
