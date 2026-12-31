<script setup lang="ts">
import { faqs } from '~/data/home-content'
import { builderCover } from '~/data/builders'
import { projectCategoryIcon } from '~/data/project-presentation'
import type { DiscoverFilters } from '~~/shared/discover'

const { page, filters, resetFilters, projects, error, hide, loading, loadMore, homeBuilders } = useDiscoverFeed(true)
const categories = ['All', 'AI & Agents', 'Developer Tools', 'Web Apps', 'Mobile Apps', 'Design', 'Open Source'] as const
const activeCategory = computed(() => filters.value.category || 'All')
const openFaq = ref('')
const imagesReady = ref(false)
onMounted(() => { imagesReady.value = true })

// A visitor's explicit pick survives category switches and a trip to a detail page.
const picked = useState('home:spotlight', () => '')
const featured = computed(() => homeBuilders.value.find(builder => builder.id === picked.value) ?? homeBuilders.value[0])
const moreBuilders = computed(() => homeBuilders.value.filter(builder => builder.id !== featured.value?.id).slice(0, 3))

function meetAnother() {
  const builders = homeBuilders.value
  const next = (builders.findIndex(builder => builder.id === featured.value?.id) + 1) % builders.length
  picked.value = builders[next]?.id ?? ''
}

function selectCategory(category: DiscoverFilters['category'] | 'All', event: MouseEvent) {
  filters.value = { category: category === 'All' ? '' : category, stage: '' }
  const button = event.currentTarget as HTMLButtonElement
  const bar = button.parentElement
  if (bar) bar.scrollLeft = button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2
}
</script>

<template>
  <div ref="page" class="home mx-auto w-full max-w-[1340px] min-w-0 pb-10">
    <header class="intro">
      <div class="intro-copy">
        <HomeBuilderIllustration />
        <h1>Every builder deserves to be <em>seen.</em></h1>
        <p>Find a project you love. <span class="inline-block">See what else its maker has built.</span></p>
      </div>
      <HomeSubmissionCard />
    </header>

    <section v-if="featured" aria-labelledby="spotlight-heading" class="spotlight">
      <div class="section-heading">
        <h2 id="spotlight-heading">
          <UIcon name="i-lucide-sparkle" class="spark size-[1em] shrink-0" aria-hidden="true" />
          Builder Spotlight
        </h2>
        <p>Every day, someone new to discover.</p>
        <button v-if="homeBuilders.length > 1" type="button" class="action" @click="meetAnother">
          Meet another <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </button>
        <NuxtLink v-else to="/builders" class="action">
          All builders <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
      <article class="feature" aria-live="polite" aria-atomic="true">
        <NuxtLink
          :to="`/product/${featured.tool.slug}`"
          :aria-label="featured.tool.name"
          class="feature-cover group/work"
          :prefetch="false"
        >
          <HomeProjectCover :key="featured.tool.id" :project="featured.tool" spotlight />
        </NuxtLink>
        <div class="feature-info">
          <NuxtLink :to="`/builder/${featured.slug}`" class="person">
            <HomeBuilderAvatar :builder="{ name: featured.name, avatar: { src: featured.avatarUrl ?? undefined, imageClass: '' } }" class="size-[clamp(46px,6.3cqi,80px)] text-xl" />
            <div class="min-w-0">
              <h3 class="truncate" :title="featured.name">{{ featured.name }}</h3>
              <p v-if="featured.headline || featured.bio" class="line-clamp-2">{{ featured.headline || featured.bio }}</p>
            </div>
          </NuxtLink>
          <NuxtLink :to="`/product/${featured.tool.slug}`" class="work">
            <UAvatar
              :src="imagesReady ? featured.tool.logo || undefined : undefined"
              :alt="featured.tool.name"
              class="mark size-12 rounded-[13px] text-lg"
              aria-hidden="true"
            />
            <div class="min-w-0">
              <h3 class="flex items-center gap-1.5">
                <span class="truncate" :title="featured.tool.name">{{ featured.tool.name }}</span>
                <UIcon name="i-lucide-arrow-up-right" class="size-[0.9em] shrink-0" aria-hidden="true" />
              </h3>
              <p class="line-clamp-2">{{ featured.tool.tagline }}</p>
            </div>
          </NuxtLink>
          <div v-if="featured.others.length" class="portfolio">
            <div class="flex items-center justify-between gap-2">
              <p class="truncate text-[13px] font-medium">Also by {{ featured.name }}</p>
              <NuxtLink v-if="featured.projectCount > 3" :to="`/builder/${featured.slug}`" class="action">All {{ featured.projectCount }} projects</NuxtLink>
            </div>
            <div class="other-works">
              <NuxtLink v-for="tool in featured.others" :key="tool.id" :to="`/product/${tool.slug}`" class="work" :title="tool.tagline || undefined">
                <UAvatar :src="imagesReady ? tool.logo || undefined : undefined" :alt="tool.name" class="mark size-9 rounded-[10px]" aria-hidden="true" />
                <span class="min-w-0">
                  <strong class="block truncate text-[15px]">{{ tool.name }}</strong>
                  <span class="block truncate text-xs text-catalog-muted-foreground">{{ tool.tagline }}</span>
                </span>
              </NuxtLink>
            </div>
          </div>
          <div v-else class="portfolio">
            <p v-if="featured.bio && featured.headline && featured.bio !== featured.headline" class="mb-1.5 line-clamp-2 text-sm text-catalog-muted-foreground">{{ featured.bio }}</p>
            <NuxtLink :to="`/builder/${featured.slug}`" class="action">
              View builder profile <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
            </NuxtLink>
          </div>
        </div>
      </article>
    </section>
    <USkeleton v-else-if="loading && !projects.length" class="mt-4 h-64 rounded-2xl" />

    <section class="new-projects" aria-labelledby="projects-heading">
      <div class="section-heading">
        <h2 id="projects-heading">New Projects</h2>
        <NuxtLink :to="{ path: '/discover', query: { tab: 'new', category: filters.category || undefined } }" class="action">
          View all <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
      <div role="group" aria-label="Project categories" class="categories scrollbar-none">
        <button
          v-for="category in categories"
          :key="category"
          type="button"
          :aria-pressed="activeCategory === category"
          @click="selectCategory(category, $event)"
        >{{ category }}</button>
      </div>
      <div v-if="projects.length" class="cards" :aria-busy="loading">
        <article v-for="(project, index) in projects" :key="project.id" class="project">
          <NuxtLink :to="`/product/${project.slug}`" :data-discover-card="project.id" class="group/work block" :prefetch="false">
            <div class="thumbnail">
              <HomeProjectCover :project="project" :eager="index < 3" />
            </div>
            <div class="work">
              <UAvatar :src="imagesReady ? project.logoUrl || undefined : undefined" :alt="project.name" class="mark size-9 rounded-[10px] text-sm" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <h3 class="flex items-center justify-between gap-1.5">
                  <span class="truncate" :title="project.name">{{ project.name }}</span>
                  <UIcon name="i-lucide-arrow-up-right" class="size-4 shrink-0" aria-hidden="true" />
                </h3>
                <p class="truncate" :title="project.tagline || undefined">{{ project.tagline }}</p>
              </div>
            </div>
          </NuxtLink>
          <div class="credit">
            <NuxtLink v-if="project.builder" :to="`/builder/${project.builder.slug}`" class="flex min-w-0 flex-1 items-center gap-2" :prefetch="false">
              <HomeBuilderAvatar :builder="{ name: project.builder.name, avatar: { src: project.builder.avatarUrl ?? undefined, imageClass: project.builder.imageClass } }" class="size-6 text-xs" />
              <span class="truncate font-semibold">{{ project.builder.name }}</span>
              <span v-if="project.builder.projectCount && project.builder.projectCount > 1" class="more ml-auto inline-flex shrink-0 items-center gap-1">
                {{ project.builder.projectCount - 1 }} more {{ project.builder.projectCount === 2 ? 'project' : 'projects' }}
                <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
              </span>
            </NuxtLink>
            <span v-else class="inline-flex items-center gap-2 text-catalog-muted-foreground">
              <UIcon :name="projectCategoryIcon(project.category)" class="size-4" aria-hidden="true" />
              {{ project.category }}
            </span>
          </div>
          <button type="button" class="hide" title="Not interested" :aria-label="`Not interested in ${project.name}`" @click="hide(project.id)">
            <UIcon name="i-lucide-eye-off" class="size-4" aria-hidden="true" />
          </button>
        </article>
      </div>
      <div v-else-if="loading" class="cards" role="status">
        <span class="sr-only">Loading projects…</span>
        <USkeleton v-for="n in 3" :key="n" class="aspect-[4/3] rounded-2xl" />
      </div>
      <UEmpty v-else-if="error" title="Couldn’t load projects." class="py-12">
        <template #actions><UButton variant="outline" @click="loadMore(true)">Try again</UButton></template>
      </UEmpty>
      <UEmpty v-else title="No projects found." class="py-10">
        <template #actions>
          <UButton v-if="filters.category" variant="outline" @click="resetFilters">Reset filters</UButton>
          <UButton v-else variant="outline" to="/submit">Submit a project</UButton>
        </template>
      </UEmpty>
    </section>

    <section v-if="moreBuilders.length" class="more-builders" aria-labelledby="more-heading">
      <div class="section-heading">
        <h2 id="more-heading">Builders to discover</h2>
        <NuxtLink to="/builders" class="action">
          View all <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
      <div class="cards">
        <article v-for="builder in moreBuilders" :key="builder.id" class="builder">
          <NuxtLink :to="`/builder/${builder.slug}`" class="block">
            <img :src="builderCover(builder.slug)" alt="" class="h-20 w-full object-cover" loading="lazy">
            <div class="person">
              <HomeBuilderAvatar :builder="{ name: builder.name, avatar: { src: builder.avatarUrl ?? undefined, imageClass: '' } }" class="size-14 ring-4 ring-catalog-card" />
              <h3 class="truncate">{{ builder.name }}</h3>
              <p v-if="builder.headline || builder.bio" class="line-clamp-2">{{ builder.headline || builder.bio }}</p>
            </div>
          </NuxtLink>
          <NuxtLink :to="`/product/${builder.tool.slug}`" class="work">
            <UAvatar :src="imagesReady ? builder.tool.logo || undefined : undefined" :alt="builder.tool.name" class="mark size-7 rounded-lg text-xs" aria-hidden="true" />
            <span class="truncate font-semibold">{{ builder.tool.name }}</span>
            <UIcon name="i-lucide-arrow-right" class="ml-auto size-4 shrink-0" aria-hidden="true" />
          </NuxtLink>
        </article>
      </div>
    </section>

    <section class="border-catalog-border mt-10 min-w-0 grid gap-8 border-t pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div>
        <h2 class="text-lg font-semibold tracking-tight">About building.pub</h2>
        <p class="text-catalog-muted-foreground mt-3 text-sm leading-relaxed">A discovery platform for people who build. Projects are the medium; builders are the protagonists.</p>
        <p class="text-catalog-muted-foreground mt-3 text-sm leading-relaxed">Give every builder a chance to be seen, to learn, and to grow.</p>
        <NuxtLink to="/our-vision" class="mt-4 inline-flex items-center gap-1 text-sm font-medium hover:underline">
          Why building.pub
          <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
        </NuxtLink>
      </div>
      <div>
        <h2 class="mb-3 text-lg font-semibold tracking-tight">Questions</h2>
        <div class="border-catalog-border flex w-full flex-col border-t">
          <div v-for="item in faqs" :key="item.question" class="border-catalog-border border-b last:border-b-0">
            <h3 class="flex">
              <button
                type="button"
                class="flex flex-1 items-start justify-between gap-4 py-4 text-left text-[15px] font-medium"
                :aria-expanded="openFaq === item.question"
                @click="openFaq = openFaq === item.question ? '' : item.question"
              >
                {{ item.question }}
                <UIcon :name="openFaq === item.question ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-catalog-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
              </button>
            </h3>
            <p v-if="openFaq === item.question" class="text-catalog-muted-foreground pb-4 text-sm leading-relaxed">{{ item.answer }}</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  container: home / inline-size;
  --home-ink: var(--primary);
  margin-top: -14px;
}
[data-theme="bloom"] .home { --home-ink: #be2053; }
.intro, .cards, .feature { display: grid; min-width: 0; gap: 16px; }
.intro {
  grid-template-columns: minmax(0, 1fr) minmax(388px, 44%);
  align-items: center;
}
.intro-copy {
  container-type: inline-size;
  min-width: 0;
}
.intro-copy :deep(.bp-hero-art) {
  width: min(94%, 595px);
  margin: 0 auto clamp(6px, 1.5cqi, 10px);
}
.intro h1 {
  font-size: clamp(1.375rem, 6.3cqi, 2.75rem);
  line-height: 1.16;
  letter-spacing: -0.048em;
  font-weight: 780;
  text-wrap: balance;
}
.intro em {
  position: relative;
  display: inline-block;
  font: italic 400 1.07em/1.2 var(--font-catalog-serif);
  letter-spacing: -0.05em;
  margin-left: 0.035em;
}
.intro em::after {
  content: "";
  position: absolute;
  inset: auto 0 -0.055em;
  height: 0.18em;
  background-color: var(--building-a);
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 10' preserveAspectRatio='none'%3E%3Cpath d='M0 7Q49 -2 110 3L120 5L105 6L114 7L56 5L24 7L31 6Z M40 8Q76 4 108 8L103 9Q80 7 40 8'/%3E%3C/svg%3E") center / 100% 100% no-repeat;
}
.intro p {
  margin-top: 5px;
  color: var(--muted-foreground);
  font-size: clamp(0.875rem, 3.4cqi, 1.1875rem);
  letter-spacing: -0.017em;
  text-wrap: pretty;
}

.spotlight { margin-top: 8px; }
.new-projects { margin-top: 22px; }
.more-builders { margin-top: 32px; }
.section-heading, .section-heading h2, .person, .work, .action, .categories, .credit {
  display: flex;
  align-items: center;
  min-width: 0;
}
.section-heading { gap: 14px; }
.section-heading h2 { font-size: clamp(24px, 2.75cqi, 34px); font-weight: 760; letter-spacing: -0.045em; line-height: 1.2; }
.spotlight h2 { gap: 9px; font-size: clamp(21px, 2.22cqi, 28px); }
.section-heading p { color: var(--muted-foreground); font-size: clamp(13px, 1.28cqi, 16px); letter-spacing: -0.01em; }
.action, .spark, .more { color: var(--home-ink); }
.action {
  gap: 6px;
  min-height: 36px;
  flex-shrink: 0;
  font-weight: 550;
  font-size: clamp(14px, 1.42cqi, 17px);
  letter-spacing: -0.022em;
}
.section-heading > .action { margin-left: auto; }
.action:hover { text-decoration: underline; text-underline-offset: 4px; }
.action svg { width: 1.12em; height: 1.12em; }
.feature, .project, .builder {
  background: var(--card);
  border: 1px solid color-mix(in srgb, var(--border) 93%, var(--foreground));
  border-radius: 16px;
  overflow: hidden;
}
.feature {
  grid-template-columns: 54% minmax(0, 1fr);
  padding: 7px;
  gap: clamp(18px, 2.75cqi, 36px);
  margin-top: 8px;
}
.feature-cover {
  position: relative;
  border-radius: 11px;
  min-height: clamp(222px, 22.7cqi, 310px);
  overflow: hidden;
}
.feature-cover > span { position: absolute; inset: 0; }
.feature-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: clamp(14px, 1.5cqi, 22px);
  padding: 8px clamp(12px, 2cqi, 28px) 8px 0;
}
.person, .work { gap: 12px; }
.person { gap: clamp(12px, 1.75cqi, 24px); }
.home h3 { font-weight: 730; line-height: 1.22; letter-spacing: -0.036em; }
.feature h3 { font-size: clamp(20px, 2.15cqi, 28px); }
.feature :is(.person, .work) p { margin-top: 3px; font-size: clamp(14px, 1.45cqi, 18px); }
.feature p, .builder p { overflow-wrap: anywhere; }
.person p, .work p { letter-spacing: -0.018em; color: var(--muted-foreground); line-height: 1.38; }
.mark { color: var(--primary); background: var(--sidebar-accent); font-weight: 680; }
.portfolio { border-top: 1px solid var(--border); padding-top: 11px; min-width: 0; }
.portfolio .action { width: fit-content; min-height: 28px; font-size: 14px; }
.other-works { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 7px; }
.other-works .work { gap: 9px; }
.other-works .work:only-child { grid-column: 1 / -1; }
.home a:hover :is(h3, strong), .work:hover, .credit a:hover { color: var(--home-ink); }
.feature-cover:focus-visible, .project > a:focus-visible, .builder > a:focus-visible { outline-offset: -3px; }

.categories {
  isolation: isolate;
  position: relative;
  margin: 3px 0 17px;
  gap: clamp(14px, 2.1cqi, 30px);
  overflow-x: auto;
}
.categories button {
  flex-shrink: 0;
  padding: 7px 5px;
  min-height: 38px;
  font-size: clamp(14px, 1.42cqi, 17px);
  font-weight: 500;
  letter-spacing: -0.018em;
  line-height: 1.3;
  border-bottom: 2px solid transparent;
}
.categories button:focus-visible { outline-offset: -3px; }
.categories button:hover, .categories button[aria-pressed="true"] { color: var(--home-ink); }
.categories button[aria-pressed="true"] { border-color: currentColor; font-weight: 650; }
.cards { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(14px, 1.5cqi, 20px); }
.project, .builder { position: relative; min-width: 0; transition: border-color 150ms; }
.project:hover, .builder:hover { border-color: color-mix(in srgb, var(--home-ink) 35%, var(--border)); }
.thumbnail { aspect-ratio: 2.08; border-radius: 14px; overflow: hidden; }
.project .work { padding: 10px 13px 7px; gap: 11px; }
.project h3, .builder h3 { font-size: clamp(17px, 1.75cqi, 22px); }
.project .work p, .credit { font-size: clamp(13px, 1.22cqi, 15px); }
.project .work p { margin-top: 2px; min-height: 1.38em; }
.credit {
  margin-inline: 13px;
  min-height: 38px;
  border-top: 1px solid var(--border);
  letter-spacing: -0.02em;
}
.credit a { min-height: 37px; }
.hide {
  position: absolute;
  top: 9px;
  right: 9px;
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  color: var(--foreground);
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 1px 6px #12102214;
}
.hide:hover { color: var(--home-ink); }
@media (hover: hover) {
  .project:not(:hover, :focus-within) .hide { opacity: 0; pointer-events: none; }
}
.more-builders .cards { margin-top: 16px; }
.builder { display: flex; flex-direction: column; }
.builder .person { position: relative; display: block; padding: 0 17px 16px; margin-top: -28px; }
.builder h3 { margin-block: 9px 4px; }
.builder p { font-size: 14px; }
.builder .work { margin: auto 17px 0; border-top: 1px solid var(--border); padding-block: 12px; font-size: 14px; }
@container home (width < 920px) {
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .intro { grid-template-columns: minmax(0, 1fr) 365px; }
  .feature { grid-template-columns: 48% minmax(0, 1fr); gap: 16px; }
  .feature-info { padding-right: 9px; }
  .other-works { gap: 9px; }
  .other-works .mark { width: 28px; height: 28px; }
}
@container home (width < 763px) {
  .intro { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .intro-copy :deep(.bp-hero-art) { max-width: 400px; }
  .spotlight { margin-top: 18px; }
  .feature { grid-template-columns: 45% minmax(0, 1fr); gap: 14px; }
  .feature-info { padding-block: 5px; }
  .feature-info .mark { width: 34px; height: 34px; }
  .feature-info .other-works .mark { width: 26px; height: 26px; }
  .feature-info .work { gap: 8px; }
}
@container home (width < 632px) {
  .spotlight .section-heading { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 4px; }
  .section-heading p { grid-row: 2; grid-column: 1 / -1; }
  .spotlight h2 { gap: 6px; font-size: clamp(17px, 5.5cqi, 22px); }
  .section-heading .action { gap: 4px; font-size: clamp(12px, 3.8cqi, 15px); }
  .feature { grid-template-columns: minmax(0, 1fr); gap: 12px; margin-top: 12px; }
  .feature-cover { min-height: 0; aspect-ratio: 2.15; }
  .feature-info { gap: 13px; padding: 2px 7px 7px; }
  .feature h3 { font-size: 19px; }
  .feature-info .work { gap: 12px; }
  .feature-info .mark { width: 40px; height: 40px; }
  .feature-info .other-works .work { gap: 7px; }
  .categories { margin-bottom: 12px; gap: 12px; }
  .categories button { min-height: 42px; }
  .cards { grid-template-columns: minmax(0, 1fr); }
  .project h3 { font-size: 19px; }
  .project .work p { font-size: 14px; }
  .credit { min-height: 42px; }
}
@container home (width < 340px) {
  .other-works { grid-template-columns: minmax(0, 1fr); }
}
@media (width < 640px) {
  .home { margin-top: -5px; padding-left: 6px; }
}
</style>
