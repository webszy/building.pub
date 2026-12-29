import { builderTypes } from '../../shared/builders'
import { isProjectSlug, parseHttpUrl } from '../../shared/submissions'
import type { BuilderProfile as Profile } from '../../shared/builders'
import { DirectoryError } from '../utils/directory-error'

// Explicit allowlist. A profile edit cannot set publication, verification or identity.
export function profileFields(input: Partial<Profile>) {
  const fields: Partial<Profile> = {}
  if (input.slug !== undefined) {
    if (typeof input.slug !== 'string' || !isProjectSlug(input.slug)) throw new DirectoryError('INVALID_BODY')
    fields.slug = input.slug
  }
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 80) throw new DirectoryError('INVALID_BODY')
    fields.name = input.name.trim()
  }
  if (input.type !== undefined) {
    if (input.type !== null && !builderTypes.includes(input.type)) throw new DirectoryError('INVALID_BODY')
    fields.type = input.type
  }
  for (const key of ['headline', 'bio', 'avatarUrl', 'websiteUrl', 'githubUrl', 'xUrl', 'linkedinUrl'] as const) {
    const value = input[key]
    if (value === undefined) continue
    if (value !== null && typeof value !== 'string') throw new DirectoryError('INVALID_BODY')
    const text = value?.trim() || null
    if (text && (text.length > (key === 'headline' ? 140 : 2000) || (key.endsWith('Url') && !parseHttpUrl(text)))) {
      throw new DirectoryError('INVALID_BODY')
    }
    fields[key] = text
  }
  return fields
}

export function requiredProfile(input: unknown): Profile {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DirectoryError('INVALID_BODY')
  const fields = profileFields(input)
  const { slug, name } = fields
  if (!slug || !name || !fields.type) throw new DirectoryError('INVALID_BODY')
  return { ...fields, slug, name }
}

export function reviewText(value: unknown, required = false): string | null {
  if (value != null && typeof value !== 'string') throw new DirectoryError('INVALID_BODY')
  const text = value?.trim() || null
  if ((required && !text) || (text && text.length > 2000)) throw new DirectoryError('INVALID_BODY')
  return text
}
