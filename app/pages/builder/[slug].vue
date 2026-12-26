<script setup lang="ts">
import { computed } from 'vue'
import { setResponseStatus, useRequestEvent, useRoute } from '#imports'
import { findBuilderProfile } from '~/data/builder-profiles'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const linkIcons = { github: 'i-lucide-github', x: 'i-lucide-at-sign', website: 'i-lucide-globe' }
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
            <UIcon :name="tag.icon" class="size-3.5 text-catalog-primary" aria-hidden="true" />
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
            <UIcon :name="linkIcons[link.kind]" class="size-4" aria-hidden="true" />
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
            <NuxtLink :to="`/product/${project.slug}`" class="builder-preview">
              <img :src="project.previewImageUrl" :alt="project.previewAlt">
              <span>View Product <UIcon name="i-lucide-arrow-right" class="size-3" aria-hidden="true" /></span>
            </NuxtLink>

            <div class="builder-project-id">
              <div>
                <span class="builder-mark">{{ project.mark }}</span>
                <span>
                  <NuxtLink :to="`/product/${project.slug}`">{{ project.name }}</NuxtLink>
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
              <NuxtLink :to="`/product/${project.slug}`">
                Explore
                <UIcon name="i-lucide-chevron-right" class="size-3.5" aria-hidden="true" />
              </NuxtLink>
            </div>
          </article>
        </div>
      </section>
    </template>

    <UCard
      v-else
      class="rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0"
      :ui="{ body: 'flex flex-col items-center gap-4 px-6 py-16 text-center sm:px-8' }"
    >
      <UIcon name="i-lucide-user-round" class="size-10 text-catalog-muted-foreground" aria-hidden="true" />
      <h1 class="text-[22px] font-semibold">Builder not found</h1>
      <p class="text-catalog-muted-foreground">This builder profile is unavailable.</p>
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
  color: var(--muted-foreground);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: 0.02em;
}

.builder-crumb-link {
  transition: color 150ms;
}

.builder-crumb-link:hover {
  color: var(--foreground);
}

.builder-crumb-sep {
  color: var(--border);
}

.builder-crumb-current {
  font-weight: 600;
  color: var(--foreground);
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
  background: var(--secondary);
  border: 1px solid var(--border);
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
  background: var(--primary);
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
  color: var(--foreground);
  font-size: 32px;
  font-weight: 600;
  line-height: 40px;
  letter-spacing: -0.02em;
}

.builder-role {
  margin: 0.25rem 0 0;
  color: var(--muted-foreground);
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
  background: var(--card);
  padding: 0.25rem 0.75rem;
  color: var(--foreground);
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
  letter-spacing: 0.03em;
  border: 1px solid var(--border);
}

.builder-bio {
  max-width: min(520px, 100%);
  margin: 1rem 0 0;
  color: var(--muted-foreground);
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
  background: var(--card);
  color: var(--foreground);
  border: 1px solid var(--border);
  transition: background-color 200ms, color 200ms;
}

.builder-links a:hover {
  background: var(--secondary);
  color: var(--primary);
}

.builder-divider {
  width: 100%;
  max-width: 360px;
  height: 1px;
  margin: 2.5rem auto;
  background: var(--secondary);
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
  color: var(--foreground);
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
  letter-spacing: -0.005em;
}

.builder-projects-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 9999px;
  background: var(--accent);
  padding: 0.125rem 0.5rem;
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
}

.builder-projects-count {
  border-radius: 9999px;
  background: var(--secondary);
  padding: 0.25rem 0.625rem;
  color: var(--muted-foreground);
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
  background: var(--card);
  padding: 1.25rem;
  border: 1px solid var(--border);
  transition: border-color 200ms;
}

.builder-project-grid article:hover {
  border-color: var(--primary);
}

.builder-preview {
  position: relative;
  display: block;
  aspect-ratio: 16 / 10;
  margin-bottom: 1rem;
  overflow: hidden;
  border-radius: 0.5rem;
  background: var(--muted);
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
  background: var(--accent);
  color: var(--primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 700;
  line-height: 16px;
}

.builder-project-id a {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--foreground);
  font-size: 18px;
  font-weight: 700;
  line-height: 26px;
  letter-spacing: -0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 150ms;
}

.builder-project-id a:hover {
  color: var(--primary);
}

.builder-project-id small {
  display: block;
  overflow: hidden;
  color: var(--muted-foreground);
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
  background: var(--accent);
  padding: 0.125rem 0.5rem;
  color: var(--accent-foreground);
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
}

.builder-stage span {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 9999px;
  background: var(--primary);
}

.builder-project-grid p {
  display: -webkit-box;
  margin: 0 0 1rem;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--muted-foreground);
  font-size: 13px;
  line-height: 1.625;
}

.builder-project-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: auto;
  border-top: 1px solid var(--secondary);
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
  background: var(--secondary);
  padding: 0.125rem 0.5rem;
  color: var(--foreground);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
}

.builder-project-foot > a {
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
  letter-spacing: 0.03em;
  transition: color 150ms;
}

.builder-project-foot > a:hover {
  color: var(--primary);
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
