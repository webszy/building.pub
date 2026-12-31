<script setup lang="ts">
import { categoryShortcuts, faqs } from '~/data/home-content'
import { discoverCategories, type DiscoverFilters } from '~~/shared/discover'
import { projectCategories } from '~~/shared/projects'

const { page, filters, resetFilters, projects, error, hide, hasMore, loading, loadMore, homeBuilders, recentlyAdded } = useDiscoverFeed(true)
const categoryFilters = ['All', ...discoverCategories] as const
const activeCategory = computed(() => filters.value.category || 'All')
const categoryBar = ref<HTMLElement | null>(null)
const openFaq = ref('')
const viewAllClass = 'bp-view-all text-catalog-muted-foreground hover:text-catalog-primary inline-flex shrink-0 items-center gap-1 text-[13px] font-medium transition-colors'
const gridClass = 'grid auto-rows-fr grid-cols-1 gap-3 @min-[500px]:grid-cols-2 @min-[660px]:grid-cols-3'
const builderLinks = [
  { key: 'github', label: 'GitHub', icon: 'i-lucide-github' },
  { key: 'x', label: 'X', icon: 'i-lucide-at-sign' },
  { key: 'website', label: 'Website', icon: 'i-lucide-globe' },
] as const

async function selectShortcut(category: DiscoverFilters['category']) {
  filters.value = { category, stage: '' }
  await nextTick()
  // Keep the selected pill visible without scrolling the page.
  const bar = categoryBar.value
  const pill = bar?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (bar && pill) bar.scrollLeft = pill.offsetLeft - (bar.clientWidth - pill.offsetWidth) / 2
}
</script>

<template>
  <div ref="page" class="@container/page pb-6 sm:pb-8">
    <div class="grid grid-cols-1 gap-y-10 @min-[976px]/page:grid-cols-[minmax(0,1fr)_280px] @min-[976px]/page:gap-x-7 @min-[1100px]/page:gap-x-10">
      <div class="@container min-w-0">
        <header class="mb-8">
          <h1 class="text-balance text-2xl leading-tight font-bold tracking-[-0.04em] @sm:text-[28px]">Every <span class="bp-home-heading text-catalog-primary">builder</span> deserves to be seen.</h1>
          <p class="bp-home-subtitle text-catalog-muted-foreground mt-1.5 text-sm sm:text-[15px]">Not just what you built. What you're building.</p>
        </header>

        <section>
          <div class="flex items-baseline justify-between gap-4 pb-3">
            <h2 class="text-lg font-bold tracking-tight">Get started</h2>
            <NuxtLink to="/directory" :class="viewAllClass">
              View all
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </NuxtLink>
          </div>
          <div class="grid grid-cols-1 gap-3 @min-[660px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <HomeSubmissionCard />
            <div class="grid min-w-0 auto-rows-fr grid-cols-1 gap-3">
              <button
                v-for="shortcut in categoryShortcuts"
                :key="shortcut.slug"
                type="button"
                class="bp-panel group border-catalog-border bg-catalog-card hover:border-catalog-primary/35 active:bg-catalog-accent flex min-w-0 items-center gap-3 rounded-[28px] border p-3 text-left transition-colors @min-[760px]:py-3.5"
                @click="selectShortcut(shortcut.title)"
              >
                <span class="bg-catalog-accent text-catalog-accent-foreground grid size-10 shrink-0 place-items-center rounded-full">
                  <UIcon :name="shortcut.icon" class="size-5" aria-hidden="true" />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-bold tracking-tight">{{ shortcut.title }}</span>
                  <span class="text-catalog-muted-foreground block truncate text-[13px] tracking-tight">{{ shortcut.description }}</span>
                </span>
                <UIcon name="i-lucide-chevron-right" class="text-catalog-muted-foreground group-hover:text-catalog-primary size-4 shrink-0 transition-colors" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        <section class="mt-10 @min-[660px]:mt-16">
          <div class="mb-3 flex items-center justify-between gap-4">
            <h2 class="text-2xl leading-tight font-bold tracking-[-0.04em] @sm:text-[28px]">Builders</h2>
            <NuxtLink to="/builders" :class="viewAllClass">
              View all
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </NuxtLink>
          </div>
          <p v-if="!homeBuilders.length" class="text-catalog-muted-foreground text-sm">{{ error ? 'Builders unavailable.' : 'No public builders yet.' }}</p>
          <div v-else :class="gridClass">
            <article
              v-for="builder in homeBuilders"
              :key="builder.id"
              class="bp-surface group border-catalog-border bg-catalog-card hover:border-catalog-primary/35 flex min-w-0 flex-col rounded-[20px] border p-3.5 transition-colors @min-[760px]:p-4"
            >
              <div class="flex items-center gap-3 pb-4 @min-[660px]:@max-[700px]:gap-1.5 @min-[700px]:@max-[810px]:gap-2">
                <NuxtLink :to="`/builder/${builder.slug}`" class="flex min-w-0 items-center gap-3">
                  <HomeBuilderAvatar :builder="{ name: builder.name, avatar: { src: builder.avatarUrl ?? undefined, imageClass: '' } }" class="size-14 @min-[760px]:size-16 @min-[810px]:size-[72px]" />
                  <div class="min-w-0">
                    <h3 class="truncate font-bold tracking-tight @min-[760px]:text-lg">{{ builder.name }}</h3>
                    <p class="text-catalog-muted-foreground truncate text-[13px] @min-[660px]:@max-[700px]:text-xs @min-[760px]:text-sm">{{ builder.headline }}</p>
                  </div>
                </NuxtLink>
                <div class="text-catalog-muted-foreground ml-auto flex shrink-0 flex-col justify-between self-stretch">
                  <a
                    v-for="link in builderLinks"
                    :key="link.key"
                    :href="builder[link.key] || undefined"
                    :aria-label="`${builder.name} · ${link.label}`"
                    :aria-disabled="!builder[link.key]"
                    class="flex"
                  >
                    <UIcon :name="link.icon" class="size-4 @min-[810px]:size-[18px]" aria-hidden="true" />
                  </a>
                </div>
              </div>
              <NuxtLink
                :to="`/product/${builder.tool.slug}`"
                class="border-catalog-border mt-auto flex items-center gap-1.5 border-t pt-3 text-xs tracking-tight @min-[700px]:gap-2 @min-[700px]:text-[13px] @min-[760px]:text-sm @min-[810px]:gap-3"
              >
                <img v-if="builder.tool.logo" :src="builder.tool.logo" alt="" width="32" height="32" class="size-7 shrink-0 rounded-[10px] @min-[700px]:size-8">
                <span class="truncate">Building <strong class="font-semibold">{{ builder.tool.name }}</strong></span>
                <UIcon name="i-lucide-chevron-right" class="group-hover:text-catalog-primary ml-auto size-4 shrink-0 transition-colors" aria-hidden="true" />
              </NuxtLink>
            </article>
          </div>
        </section>

        <section class="mt-10 @min-[660px]:mt-12">
          <div class="flex items-center justify-between gap-4">
            <h2 class="text-2xl leading-tight font-bold tracking-[-0.04em] @sm:text-[28px]">Projects</h2>
            <NuxtLink to="/directory" :class="viewAllClass">
              View all
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </NuxtLink>
          </div>
          <div ref="categoryBar" class="scrollbar-none relative -mx-1 mt-3 mb-5 flex gap-2 overflow-x-auto p-1" role="group" aria-label="Project categories">
            <button
              v-for="category in categoryFilters"
              :key="category"
              type="button"
              class="inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-sm font-medium tracking-tight whitespace-nowrap transition-colors @min-[660px]:min-h-8"
              :class="activeCategory === category ? 'bp-filter-active border-transparent bg-catalog-primary text-catalog-primary-foreground' : 'border-catalog-border bg-catalog-card text-catalog-muted-foreground hover:text-catalog-foreground'"
              :aria-pressed="activeCategory === category"
              @click="filters = { category: category === 'All' ? '' : category, stage: '' }"
            >
              {{ category }}
            </button>
          </div>
          <DiscoverFeed
            :key="activeCategory"
            :projects="projects"
            :error="error"
            :loading="loading"
            :has-more="hasMore"
            @hide="hide"
            @load-more="loadMore"
            @reset="resetFilters"
          />
        </section>
      </div>

      <aside class="min-w-0 space-y-8 @min-[976px]/page:sticky @min-[976px]/page:top-20 @min-[976px]/page:self-start">
        <section>
          <h2 class="text-lg leading-tight font-bold tracking-tight">Recently Added</h2>
          <p class="text-catalog-muted-foreground mb-3 text-[13px]">New projects on building.pub</p>
          <p v-if="!recentlyAdded.length" class="text-catalog-muted-foreground text-sm">{{ error ? 'Projects unavailable.' : 'No recent projects yet.' }}</p>
          <ul v-else class="space-y-2">
            <li v-for="tool in recentlyAdded" :key="tool.slug">
              <NuxtLink :to="`/product/${tool.slug}`" class="bp-panel border-catalog-border bg-catalog-card hover:border-catalog-primary/35 flex items-center gap-3 rounded-[20px] border px-3 py-2 transition-colors">
                <img v-if="tool.logo" :src="tool.logo" alt="" width="30" height="30" class="size-[30px] shrink-0 rounded-full">
                <UIcon v-else name="i-lucide-shapes" class="text-catalog-muted-foreground size-[30px] shrink-0" aria-hidden="true" />
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline justify-between gap-2">
                    <span class="truncate text-sm font-semibold tracking-tight">{{ tool.name }}</span>
                    <span class="text-catalog-muted-foreground shrink-0 text-xs whitespace-nowrap">{{ tool.date }}</span>
                  </span>
                  <span class="text-catalog-muted-foreground block truncate text-xs">{{ tool.description }}</span>
                </span>
              </NuxtLink>
            </li>
          </ul>
        </section>
        <section>
          <h2 class="mb-3 text-lg font-bold tracking-tight">Categories</h2>
          <div class="flex flex-wrap gap-2">
            <NuxtLink
              v-for="category in projectCategories"
              :key="category"
              :to="{ path: '/directory', query: { category } }"
              class="bg-catalog-accent text-catalog-accent-foreground hover:bg-catalog-highlight/50 inline-flex h-8 items-center rounded-full px-3 text-sm font-medium transition"
            >{{ category }}</NuxtLink>
          </div>
        </section>
      </aside>

      <section class="border-catalog-border min-w-0 grid gap-8 border-t pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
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
  </div>
</template>
