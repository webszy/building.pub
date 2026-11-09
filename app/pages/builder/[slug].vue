<script setup lang="ts">
import { computed } from 'vue'
import { setResponseStatus, useRequestEvent, useRoute } from '#imports'
import { findBuilderProfile } from '~/data/builder-profiles'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const route = useRoute()
const slug = computed(() => typeof route.params.slug === 'string' ? route.params.slug : '')
const profile = computed(() => findBuilderProfile(slug.value))
const projectCountLabel = computed(() => {
  const count = profile.value?.projects.length ?? 0
  return `${count} ${count === 1 ? 'Project' : 'Projects'}`
})

usePageMeta(() => profile.value
  ? {
      title: `${profile.value.name} · ${seo.site.name}`,
      description: profile.value.bio,
      path: `/builder/${profile.value.slug}`,
    }
  : {
      title: `Builder · ${seo.site.name}`,
      description: 'This builder profile is unavailable.',
      robots: 'noindex, nofollow',
    })

if (import.meta.server && !profile.value) {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, 404)
}
</script>

<template>
  <div class="builder-profile">
    <nav aria-label="Breadcrumb" class="builder-crumb">
      <NuxtLink to="/builders" class="builder-crumb-link">Builders</NuxtLink>
      <span class="builder-crumb-sep" aria-hidden="true">/</span>
      <span class="builder-crumb-current" aria-current="page">{{ profile?.name ?? 'Builder' }}</span>
    </nav>

    <template v-if="profile">
      <section class="builder-hero">
        <div class="builder-avatar">
          <img :src="profile.avatarUrl" :alt="profile.avatarAlt">
          <span v-if="profile.active" class="builder-active" title="Active craft builder">
            <span />
          </span>
        </div>

        <h1>{{ profile.name }}</h1>
        <p class="builder-role">{{ profile.role }}</p>

        <div class="builder-tags">
          <span v-for="tag in profile.tags" :key="tag.label" class="builder-tag">
            <span class="material-symbols-outlined" aria-hidden="true">{{ tag.icon }}</span>
            {{ tag.label }}
          </span>
        </div>

        <p class="builder-bio">{{ profile.bio }}</p>

        <div class="builder-links">
          <a
            v-for="link in profile.links"
            :key="link.kind"
            :href="link.href"
            :aria-label="link.label"
            :title="link.title"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg v-if="link.kind === 'github'" class="builder-icon-github" viewBox="0 0 24 24" aria-hidden="true">
              <path fill-rule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clip-rule="evenodd" />
            </svg>
            <svg v-else-if="link.kind === 'x'" class="builder-icon-x" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            <span v-else class="material-symbols-outlined" aria-hidden="true">language</span>
          </a>
        </div>
      </section>

      <div class="builder-divider" />

      <section class="builder-projects">
        <div class="builder-projects-head">
          <div>
            <h2>Projects</h2>
            <span class="builder-projects-badge">{{ profile.projectsBadge }}</span>
          </div>
          <span class="builder-projects-count">{{ projectCountLabel }}</span>
        </div>

        <div class="builder-project-grid">
          <article v-for="project in profile.projects" :key="project.slug">
            <NuxtLink :to="`/products/${project.slug}`" class="builder-preview">
              <img :src="project.previewImageUrl" :alt="project.previewAlt">
              <span>View Product <span class="material-symbols-outlined" aria-hidden="true">arrow_forward</span></span>
            </NuxtLink>

            <div class="builder-project-id">
              <div>
                <span class="builder-mark">{{ project.mark }}</span>
                <span>
                  <NuxtLink :to="`/products/${project.slug}`">{{ project.name }}</NuxtLink>
                  <small>{{ project.versionLabel }}</small>
                </span>
              </div>
              <span class="builder-stage"><span />{{ project.stage }}</span>
            </div>

            <p>{{ project.description }}</p>

            <div class="builder-project-foot">
              <div>
                <span v-for="item in project.stack" :key="item">{{ item }}</span>
              </div>
              <NuxtLink :to="`/products/${project.slug}`">
                Explore
                <span class="material-symbols-outlined" aria-hidden="true">chevron_right</span>
              </NuxtLink>
            </div>
          </article>
        </div>
      </section>
    </template>

    <UCard
      v-else
      class="rounded-xl bg-stitch-surface-card text-stitch-on-surface shadow-sm ring-0"
      :ui="{ body: 'flex flex-col items-center gap-4 px-6 py-16 text-center sm:px-8' }"
    >
      <UIcon name="i-lucide-user-round" class="size-10 text-stitch-text-muted" aria-hidden="true" />
      <h1 class="font-stitch-headline text-stitch-headline-md font-semibold">Builder not found</h1>
      <p class="text-stitch-text-muted">This builder profile is unavailable.</p>
      <UButton to="/builders" color="neutral" variant="soft">Meet the Builders</UButton>
    </UCard>
  </div>
</template>

<style scoped>
.builder-profile,
.builder-profile * {
  box-sizing: border-box;
}

.builder-profile {
  display: flex;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  flex-direction: column;
}

.builder-crumb {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 2.5rem;
  padding-top: 2rem;
  color: var(--color-stitch-text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: 0.02em;
}

.builder-crumb-link {
  transition: color 150ms;
}

.builder-crumb-link:hover {
  color: var(--color-stitch-on-surface);
}

.builder-crumb-sep {
  color: rgb(140 113 100 / 40%);
}

.builder-crumb-current {
  font-weight: 600;
  color: var(--color-stitch-on-surface);
}

.builder-hero {
  display: flex;
  width: 100%;
  max-width: min(48rem, 100%);
  flex-direction: column;
  align-items: center;
  margin-inline: auto;
  padding-inline: 1rem;
  text-align: center;
}

.builder-avatar {
  position: relative;
  width: 6rem;
  height: 6rem;
  margin-bottom: 1.25rem;
}

.builder-avatar img {
  width: 6rem;
  height: 6rem;
  border-radius: 9999px;
  object-fit: cover;
  background: var(--color-stitch-surface-container);
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
  transition: transform 300ms;
}

.builder-avatar:hover img {
  transform: scale(1.02);
}

.builder-active {
  position: absolute;
  right: 0.25rem;
  bottom: 0.25rem;
  display: flex;
  width: 1rem;
  height: 1rem;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: var(--color-stitch-primary-container);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.builder-active span {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 9999px;
  background: #fff;
  animation: builder-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

.builder-hero h1 {
  margin: 0;
  color: var(--color-stitch-on-surface);
  font-family: var(--font-stitch-headline);
  font-size: 32px;
  font-weight: 600;
  line-height: 40px;
  letter-spacing: -0.02em;
}

.builder-role {
  margin: 0.25rem 0 0;
  color: var(--color-stitch-text-muted);
  font-family: var(--font-stitch-headline);
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
}

.builder-tags {
  display: flex;
  max-width: 100%;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.875rem;
}

.builder-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  border-radius: 9999px;
  background: var(--color-stitch-surface-card);
  padding: 0.25rem 0.75rem;
  color: var(--color-stitch-on-surface);
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
  letter-spacing: 0.03em;
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
}

.builder-tag .material-symbols-outlined {
  color: #9d4300;
  font-size: 13px;
}

.builder-bio {
  max-width: min(520px, 100%);
  margin: 1rem 0 0;
  color: #584237;
  font-size: 14px;
  line-height: 1.625;
}

.builder-links {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.625rem;
  margin-top: 1.25rem;
}

.builder-links a {
  display: flex;
  width: 2.25rem;
  height: 2.25rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.5rem;
  background: var(--color-stitch-surface-card);
  color: var(--color-stitch-on-surface);
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
  transition: background-color 200ms, color 200ms;
}

.builder-links a:hover {
  background: #eae7eb;
  color: #9d4300;
}

.builder-links svg {
  fill: currentColor;
}

.builder-icon-github {
  width: 1rem;
  height: 1rem;
}

.builder-icon-x {
  width: 0.875rem;
  height: 0.875rem;
}

.builder-links .material-symbols-outlined {
  font-size: 1.125rem;
}

.builder-divider {
  width: 100%;
  max-width: 360px;
  height: 1px;
  margin: 2.5rem auto;
  background: #eae7eb;
}

.builder-projects-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.builder-projects-head div {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.builder-projects-head h2 {
  margin: 0;
  color: var(--color-stitch-on-surface);
  font-family: var(--font-stitch-headline);
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
  letter-spacing: -0.005em;
}

.builder-projects-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 9999px;
  background: rgb(157 67 0 / 10%);
  padding: 0.125rem 0.5rem;
  color: #9d4300;
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
}

.builder-projects-count {
  border-radius: 9999px;
  background: #eae7eb;
  padding: 0.25rem 0.625rem;
  color: var(--color-stitch-text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: 0.02em;
}

.builder-project-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.5rem;
  min-width: 0;
}

.builder-project-grid article {
  display: flex;
  min-width: 0;
  max-width: 100%;
  flex-direction: column;
  border-radius: 0.75rem;
  background: var(--color-stitch-surface-card);
  padding: 1.25rem;
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
  transition: box-shadow 200ms;
}

.builder-project-grid article:hover {
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 10%), 0 2px 4px -2px rgb(0 0 0 / 10%);
}

.builder-preview {
  position: relative;
  display: block;
  aspect-ratio: 16 / 10;
  margin-bottom: 1rem;
  overflow: hidden;
  border-radius: 0.5rem;
  background: var(--color-stitch-surface-container-low);
}

.builder-preview img {
  display: block;
  width: 100%;
  max-width: 100%;
  height: 100%;
  min-width: 0;
  object-fit: cover;
  transition: transform 300ms;
}

.builder-preview:hover img {
  transform: scale(1.05);
}

.builder-preview > span {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-end;
  gap: 0.25rem;
  background: linear-gradient(to top, rgb(0 0 0 / 40%), transparent);
  padding: 0.75rem;
  color: #fff;
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
  letter-spacing: 0.03em;
  opacity: 0;
  transition: opacity 200ms;
}

.builder-preview:hover > span,
.builder-preview:focus-visible > span {
  opacity: 1;
}

.builder-preview .material-symbols-outlined {
  font-size: 0.75rem;
}

.builder-project-id {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.625rem;
}

.builder-project-id > div {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 0.75rem;
}

.builder-project-id > div > span:last-child {
  min-width: 0;
}

.builder-mark {
  display: flex;
  width: 2.25rem;
  height: 2.25rem;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 0.5rem;
  background: var(--color-stitch-inverse-surface);
  color: var(--color-stitch-primary-container);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 700;
  line-height: 16px;
  box-shadow: inset 0 2px 4px rgb(0 0 0 / 20%);
}

.builder-project-id a {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--color-stitch-on-surface);
  font-family: var(--font-stitch-headline);
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
  letter-spacing: -0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 150ms;
}

.builder-project-id a:hover {
  color: #9d4300;
}

.builder-project-id small {
  display: block;
  overflow: hidden;
  color: var(--color-stitch-text-muted);
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.builder-stage {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 0.25rem;
  border-radius: 0.25rem;
  background: #ffdbca;
  padding: 0.125rem 0.5rem;
  color: #341100;
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
}

.builder-stage span {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 9999px;
  background: var(--color-stitch-primary-container);
}

.builder-project-grid p {
  display: -webkit-box;
  margin: 0 0 1rem;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: #584237;
  font-size: 13px;
  line-height: 1.625;
}

.builder-project-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: auto;
  border-top: 1px solid var(--color-stitch-surface-container);
  padding-top: 0.75rem;
}

.builder-project-foot > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.builder-project-foot > div span {
  border-radius: 0.25rem;
  background: var(--color-stitch-surface-container);
  padding: 0.125rem 0.5rem;
  color: var(--color-stitch-on-surface);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
}

.builder-project-foot > a {
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
  color: #9d4300;
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
  transition: color 150ms;
}

.builder-project-foot > a:hover {
  color: var(--color-stitch-accent-warm-deep);
}

.builder-project-foot .material-symbols-outlined {
  font-size: 0.875rem;
}

@media (min-width: 768px) {
  .builder-project-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .builder-project-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@keyframes builder-pulse {
  50% { opacity: 0.5; }
}
</style>
