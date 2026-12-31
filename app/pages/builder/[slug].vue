<script setup lang="ts">
import { computed, onMounted, watch, onBeforeUnmount } from 'vue'
import { activeDetail } from '~/utils/site-ads'
import { setResponseStatus, useFetch, useRequestEvent, useRoute } from '#imports'
import type { BuilderDetailResponse } from '~~/shared/builders'
import { builderGraph } from '~~/shared/geo'
import { formatProjectPublishedAt } from '~~/shared/projects'
import { profileLinks } from '~/data/builders'
import { usePageMeta } from '~/composables/usePageMeta'
import { seo } from '~/config/seo'

const route = useRoute()
const slug = computed(() => typeof route.params.slug === 'string' ? route.params.slug : '')
const endpoint = computed(() => `/api/builders/${encodeURIComponent(slug.value)}`)
const { data, status, error, refresh } = await useFetch<BuilderDetailResponse>(endpoint, {
  retry: 0,
  getCachedData: (key, nuxtApp) => nuxtApp.isHydrating ? nuxtApp.payload.data[key] : undefined,
})
const profile = computed(() => status.value === 'success' && data.value?.success && data.value.data.slug === slug.value
  ? data.value.data
  : null)
const contentStatus = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'loading'
  return profile.value ? 'ready' : 'error'
})
const notFound = computed(() => error.value?.statusCode === 404 || (data.value?.success === false && data.value.code === 'NOT_FOUND'))
const projectCountLabel = computed(() => {
  const count = profile.value?.projectCount ?? 0
  return `${count} ${count === 1 ? 'Project' : 'Projects'}`
})

usePageMeta(() => seo.pages.builder(profile.value))
usePublicGraph(() => builderGraph(profile.value))
onMounted(() => {
  watch(profile, (item) => {
    activeDetail.value = item ? { kind: 'builder', id: item.id, slug: item.slug } : undefined
  }, { immediate: true })
})
onBeforeUnmount(() => {
  if (activeDetail.value?.kind === 'builder' && activeDetail.value.id === profile.value?.id) activeDetail.value = undefined
})

if (import.meta.server && contentStatus.value === 'error') {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, notFound.value ? 404 : error.value?.statusCode === 503 ? 503 : 500)
}
</script>

<template>
  <div class="builder-profile">
    <nav aria-label="Breadcrumb">
      <ol class="builder-crumb">
        <li class="inline-flex shrink-0 items-center gap-2">
          <NuxtLink to="/builders" class="builder-crumb-link">Builders</NuxtLink>
          <span class="builder-crumb-sep" aria-hidden="true">/</span>
        </li>
        <li class="builder-crumb-current" aria-current="page">{{ profile?.name ?? 'Builder' }}</li>
      </ol>
    </nav>

    <UiAsyncState
      :status="contentStatus"
      loading-label="Loading builder…"
      error-title="Couldn’t load this builder"
      retry-label="Try Again"
      @retry="refresh()"
    >
      <template v-if="notFound" #error>
        <UCard
          class="bp-surface rounded-[20px] border border-catalog-border bg-catalog-card text-catalog-foreground ring-0"
          :ui="{ body: 'flex flex-col items-center gap-4 px-6 py-16 text-center sm:px-8' }"
        >
          <UIcon name="i-lucide-user-round" class="size-10 text-catalog-muted-foreground" aria-hidden="true" />
          <h1 class="text-[22px] font-semibold">Builder not found</h1>
          <p class="text-catalog-muted-foreground">This builder profile is unavailable.</p>
          <UButton to="/builders" color="neutral" variant="soft">Meet the Builders</UButton>
        </UCard>
      </template>
      <template v-if="profile">
        <section class="builder-hero">
          <div class="builder-avatar">
            <UAvatar :src="profile.avatarUrl || undefined" :alt="profile.name" class="size-24" />
          </div>

          <h1>{{ profile.name }}</h1>
          <p v-if="profile.headline" class="builder-role">{{ profile.headline }}</p>

          <div class="builder-tags">
            <span v-if="profile.type" class="bp-tag builder-tag">{{ profile.type }}</span>
            <span class="bp-tag builder-tag">{{ profile.claimStatus === 'claimed' ? 'Claimed profile' : 'Unclaimed profile' }}</span>
          </div>

          <p v-if="profile.bio" class="builder-bio">{{ profile.bio }}</p>
          <p v-if="profile.updatedAt" class="mt-3 text-xs text-catalog-muted-foreground">
            Updated <time :datetime="profile.updatedAt">{{ formatProjectPublishedAt(profile.updatedAt) }}</time>
          </p>

          <div v-if="profileLinks(profile).length" class="builder-links">
            <a
              v-for="link in profileLinks(profile)"
              :key="link.title"
              :href="link.href"
              :aria-label="link.title"
              :title="link.title"
              target="_blank"
              rel="noopener noreferrer"
            >
              <UIcon :name="link.icon" class="size-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        <div class="flex flex-wrap items-center gap-3 text-sm text-catalog-primary">
          <UButton :to="`/manage/builder/${profile.slug}`" icon="i-lucide-badge-check">
            {{ profile.claimStatus === 'claimed' ? 'Manage or dispute this profile' : 'Claim This Builder' }}
          </UButton>
          <NuxtLink :to="{ path: '/submissions', query: { target: 'builder', id: profile.id, action: 'update' } }">Suggest an update</NuxtLink>
          <NuxtLink :to="{ path: '/submissions', query: { target: 'builder', id: profile.id, action: 'removal' } }">Request removal</NuxtLink>
        </div>
        <div class="builder-divider" />

        <section id="projects" class="builder-projects">
          <div class="builder-projects-head">
            <div>
              <h2>Projects</h2>
            </div>
            <span class="builder-projects-count">{{ projectCountLabel }}</span>
          </div>

          <div class="builder-project-grid">
            <article v-for="project in profile.projects" :key="project.slug">
              <NuxtLink v-if="project.previewImageUrl" :to="`/product/${project.slug}`" class="builder-preview">
                <img :src="project.previewImageUrl" :alt="project.name">
                <span>View Product <UIcon name="i-lucide-arrow-right" class="size-3" aria-hidden="true" /></span>
              </NuxtLink>

              <div class="builder-project-id">
                <div>
                  <span class="builder-mark" aria-hidden="true">{{ project.name.slice(0, 1) }}</span>
                  <div class="min-w-0">
                    <h3><NuxtLink :to="`/product/${project.slug}`">{{ project.name }}</NuxtLink></h3>
                    <small v-if="project.kind">{{ project.kind }}</small>
                  </div>
                </div>
                <span class="builder-stage"><span />{{ project.stage }}</span>
              </div>

              <p v-if="project.tagline || project.description">{{ project.tagline || project.description }}</p>

              <div class="builder-project-foot">
                <div>
                  <span>{{ project.category }}</span>
                </div>
                <NuxtLink :to="`/product/${project.slug}`" :aria-label="`Explore ${project.name}`">
                  Explore
                  <UIcon name="i-lucide-chevron-right" class="size-3.5" aria-hidden="true" />
                </NuxtLink>
              </div>
            </article>
          </div>
        </section>
      </template>
    </UiAsyncState>
  </div>
</template>

<style scoped>
.builder-profile,
.builder-profile * {
  box-sizing: border-box;
}

.builder-profile {
  overflow-wrap: anywhere;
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
  background: linear-gradient(to top, rgb(0 0 0 / 80%), transparent);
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

</style>
