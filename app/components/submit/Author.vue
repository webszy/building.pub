<script setup lang="ts">
import { builderTypes, identityLinks, type BuilderPublic } from '~~/shared/builders'
import type { AuthorDraft } from '~/utils/web-author'

const props = defineProps<{ draft: AuthorDraft, builders: BuilderPublic[], required: boolean, work: string }>()
const emit = defineEmits<{ update: [draft: AuthorDraft] }>()
const form = computed(() => props.draft)
function set(patch: Partial<AuthorDraft>) {
  emit('update', { ...form.value, ...patch })
}
const modes = computed(() => [...(props.required ? [] : ['No builder']), 'New builder', 'Existing builder'])
const options = computed(() => props.builders.map(b => ({ label: b.name + ' · @' + b.slug, value: b.id })))
const matches = computed(() => {
  const p = form.value.profile
  const links = identityLinks(p)
  return props.builders.filter(b => b.slug === p.slug || b.name.toLowerCase() === p.name.trim().toLowerCase()
    || identityLinks(b).some(link => links.includes(link)))
})
const links = [['websiteUrl', 'Website'], ['githubUrl', 'GitHub'], ['xUrl', 'X'], ['linkedinUrl', 'LinkedIn'], ['avatarUrl', 'Avatar URL']] as const
const preview = computed(() => form.value.mode === 'New builder' ? form.value.profile : props.builders.find(b => b.id === form.value.builderId))
</script>

<template>
  <div class="grid min-w-0 gap-4 border-t border-catalog-border pt-5 sm:grid-cols-2 md:col-span-2">
    <UFormField label="Your relationship" required>
      <USelect :model-value="form.relationship" :items="[{ label: 'I’m the creator', value: 'creator' }, { label: 'I’m recommending someone else', value: 'recommender' }]" class="w-full" @update:model-value="set({ relationship: $event })" />
    </UFormField>
    <UFormField label="Builder">
      <USelect :model-value="form.mode" :items="modes" class="w-full" @update:model-value="set({ mode: $event })" />
    </UFormField>
    <UFormField v-if="form.mode === 'Existing builder'" label="Public builder" required class="sm:col-span-2">
      <USelectMenu :model-value="form.builderId || undefined" :items="options" value-key="value" aria-label="Public builder" placeholder="Search by name or username" class="w-full" @update:model-value="set({ builderId: $event })" />
    </UFormField>
    <template v-if="form.mode === 'New builder'">
      <UFormField label="Display name" required>
        <UInput :model-value="form.profile.name" maxlength="80" class="w-full" @update:model-value="set({ profile: { ...form.profile, name: String($event) } })" />
      </UFormField>
      <UFormField label="Username" required help="Lowercase letters, numbers and single hyphens.">
        <UInput :model-value="form.profile.slug" maxlength="80" placeholder="alex-smith" class="w-full" @update:model-value="set({ profile: { ...form.profile, slug: String($event) } })" />
      </UFormField>
      <UFormField label="Builder type" required>
        <USelect :model-value="form.profile.type" :items="[...builderTypes]" class="w-full" @update:model-value="set({ profile: { ...form.profile, type: $event } })" />
      </UFormField>
      <UFormField label="Headline" required>
        <UInput :model-value="form.profile.headline" maxlength="140" class="w-full" @update:model-value="set({ profile: { ...form.profile, headline: String($event) } })" />
      </UFormField>
      <details class="space-y-3 sm:col-span-2">
        <summary class="cursor-pointer text-sm font-semibold">Optional public profile details</summary>
        <UFormField label="Bio">
          <UTextarea :model-value="form.profile.bio" maxlength="2000" class="w-full" @update:model-value="set({ profile: { ...form.profile, bio: $event } })" />
        </UFormField>
        <UFormField v-for="[key, label] in links" :key="key" :label="label">
          <UInput :model-value="form.profile[key]" maxlength="2000" type="url" class="w-full" @update:model-value="set({ profile: { ...form.profile, [key]: $event } })" />
        </UFormField>
      </details>
      <div v-if="matches.length" class="rounded-xl bg-catalog-muted p-3 text-sm sm:col-span-2">
        Check possible matches. A shared name alone is fine.
        <UButton v-for="b in matches" :key="b.id" variant="link" @click="set({ mode: 'Existing builder', builderId: b.id })">Use @{{ b.slug }}</UButton>
      </div>
    </template>
    <div v-if="preview && preview.name && form.mode !== 'No builder'" class="min-w-0 space-y-1 rounded-xl bg-catalog-muted p-4 text-sm wrap-anywhere sm:col-span-2">
      <p class="text-catalog-muted-foreground">Public profile preview</p>
      <strong>{{ preview.name }} · @{{ preview.slug }}</strong>
      <p>{{ preview.type }} · {{ preview.headline }}</p>
      <p>{{ preview.bio }}</p>
      <p v-if="work">Building {{ work }}</p>
    </div>
    <p class="text-sm font-semibold sm:col-span-2">For reviewers only · Never published</p>
    <template v-if="form.mode !== 'No builder'">
      <UFormField v-if="form.mode === 'New builder'" label="Public profile source" required>
        <UInput :model-value="form.sourceUrl" type="url" class="w-full" @update:model-value="set({ sourceUrl: String($event) })" />
      </UFormField>
      <UFormField label="Credit source URL" required>
        <UInput :model-value="form.evidenceUrl" type="url" class="w-full" @update:model-value="set({ evidenceUrl: String($event) })" />
      </UFormField>
      <UFormField label="Credit evidence" help="Explain where this project credits the builder." required class="sm:col-span-2">
        <UTextarea :model-value="form.evidence" maxlength="500" class="w-full" @update:model-value="set({ evidence: $event })" />
      </UFormField>
    </template>
    <UFormField label="Contact email (optional)" class="sm:col-span-2">
      <UInput :model-value="form.contact" autocomplete="off" type="email" class="w-full" @update:model-value="set({ contact: String($event) })" />
    </UFormField>
  </div>
</template>
