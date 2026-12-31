<script setup lang="ts">
import type { DirectoryTool } from '~/data/directory'
import type { HomeProjectBuilder } from '~/data/discover-home'

defineProps<{ tool: DirectoryTool, builder?: HomeProjectBuilder }>()
</script>

<template>
  <article class="bp-surface group border-catalog-border bg-catalog-card hover:border-catalog-primary/35 relative flex h-full min-w-0 flex-col rounded-[20px] border p-3 transition-colors @min-[760px]:p-4">
    <div class="flex items-start gap-2.5 pb-3.5 @min-[760px]:gap-3">
      <div class="bg-catalog-secondary grid size-11 shrink-0 place-items-center overflow-hidden rounded-[14px] @min-[760px]:size-12">
        <img v-if="tool.logo" :src="tool.logo" alt="" class="size-full object-cover" width="48" height="48" decoding="async">
        <UIcon v-else name="i-lucide-shapes" class="text-catalog-muted-foreground size-5" aria-hidden="true" />
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1">
          <h3 class="min-w-0 truncate text-[15px] leading-tight font-bold tracking-tight @min-[760px]:text-base">
            <NuxtLink :to="`/product/${tool.slug}`" class="after:absolute after:inset-0 after:rounded-[20px]">{{ tool.name }}</NuxtLink>
          </h3>
          <template v-if="tool.featured">
            <UIcon name="i-lucide-sparkles" class="text-catalog-primary size-4 shrink-0" aria-hidden="true" />
            <span class="sr-only">Featured</span>
          </template>
        </div>
        <p class="text-catalog-muted-foreground mt-1 line-clamp-2 min-h-10 text-[13px] leading-5 @min-[760px]:text-sm">{{ tool.description }}</p>
      </div>
    </div>
    <div class="border-catalog-border @container mt-auto flex min-h-10 items-center justify-between gap-1 border-t pt-2.5 @min-[660px]:@max-[700px]:-mx-1">
      <span v-if="builder" class="flex min-w-0 items-center gap-1 @min-[225px]:gap-2">
        <HomeBuilderAvatar :builder="builder" class="size-6 text-xs @min-[225px]:size-8" />
        <span class="truncate text-[11px] font-semibold tracking-tight @min-[200px]:text-xs @min-[225px]:text-[13px]">{{ builder.name }}</span>
      </span>
      <span class="bp-tag bg-catalog-secondary text-catalog-secondary-foreground ml-auto max-w-[60%] shrink-0 truncate rounded-full px-1.5 py-1 text-[10px] leading-tight font-medium tracking-tight @min-[215px]:text-[11px] @min-[235px]:px-2 @min-[245px]:text-xs">{{ tool.category }}</span>
    </div>
  </article>
</template>
