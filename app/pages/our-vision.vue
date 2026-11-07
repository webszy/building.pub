<script setup lang="ts">
const config = useRuntimeConfig()
const title = 'Our Vision — Every Builder Deserves to Be Seen | building.pub'
const description = 'Discover the vision behind building.pub. A place where every builder deserves to be seen, and every project has a chance to be discovered.'
const ogTitle = 'Our Vision — building.pub'
const ogDescription = 'Not just what you built. What you\'re building. We believe every builder deserves a chance to be seen.'
const canonical = new URL('/our-vision', config.public.siteUrl).href

useSeoMeta({
  title,
  description,
  ogTitle,
  ogDescription,
  ogUrl: canonical,
  twitterCard: 'summary',
  twitterTitle: ogTitle,
  twitterDescription: ogDescription,
})
useHead({
  titleTemplate: () => title,
  link: [{ rel: 'canonical', href: canonical }],
})
</script>

<template>
  <article class="w-full max-w-[800px] pt-6 pb-6 md:pt-14 md:pb-10">
    <header class="flex flex-col gap-5">
      <p class="text-xs font-semibold tracking-[0.14em] text-stitch-accent-warm-deep uppercase">Our Vision</p>
      <h1 class="font-stitch-headline text-[36px] leading-[1.15] font-extrabold tracking-tight text-stitch-on-surface md:text-[52px] md:leading-[1.12]">
        Every builder deserves to be seen.
      </h1>
      <p class="font-stitch-headline text-xl leading-snug font-semibold text-stitch-text-muted md:text-2xl">
        Not just what you built. What you're building.
      </p>
      <div class="mt-3 flex flex-col gap-5 text-[17px] leading-[1.8] text-stitch-on-surface">
        <p>Every day, people around the world are building something.</p>
        <p>A small tool. A personal project. An open-source library. An unfinished experiment. An idea that might become something bigger.</p>
        <p>Most of these creations never make the headlines. Many never reach a launch platform or attract thousands of users.</p>
        <p>But that doesn't make them any less worth discovering.</p>
        <p>We believe the people behind these projects deserve to be seen.</p>
      </div>
    </header>

    <section class="mt-14 md:mt-20">
      <h2 class="font-stitch-headline text-[26px] leading-tight font-bold tracking-tight text-stitch-on-surface md:text-[30px]">
        Great things often start small.
      </h2>
      <div class="mt-6 flex flex-col gap-5 text-[17px] leading-[1.8] text-stitch-on-surface">
        <p>The internet is good at celebrating success.</p>
        <p>We see the big launches, the funding announcements, the impressive numbers, and the products that have already made it.</p>
        <p>But building is about much more than the final result.</p>
        <p>It's about curiosity, experimentation, persistence, and the willingness to make something that didn't exist before.</p>
        <p>You shouldn't need a successful startup, a large audience, or a polished product to deserve attention.</p>
        <p>Sometimes, simply building something is enough.</p>
      </div>
    </section>

    <section class="mt-14 md:mt-20">
      <h2 class="font-stitch-headline text-[26px] leading-tight font-bold tracking-tight text-stitch-on-surface md:text-[30px]">
        Building matters. Builders matter more.
      </h2>
      <div class="mt-6 flex flex-col gap-5 text-[17px] leading-[1.8] text-stitch-on-surface">
        <p>A project is more than a name, a screenshot, or a link.</p>
        <p>Behind every project is someone learning, solving problems, making decisions, and trying to turn an idea into reality.</p>
        <p>At building.pub, we believe:</p>
      </div>
      <div class="mt-8 flex flex-col gap-8">
        <div>
          <h3 class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">Every builder deserves a chance.</h3>
          <p class="mt-2 text-[17px] leading-[1.8] text-stitch-on-surface">Whether it's your first project or your fiftieth, your work deserves an opportunity to be discovered.</p>
        </div>
        <div>
          <h3 class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">The process matters as much as the outcome.</h3>
          <p class="mt-2 text-[17px] leading-[1.8] text-stitch-on-surface">Unfinished experiments, small improvements, and lessons learned are all part of building.</p>
        </div>
        <div>
          <h3 class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">Good ideas come in many forms.</h3>
          <p class="mt-2 text-[17px] leading-[1.8] text-stitch-on-surface">Web apps, mobile apps, developer tools, open-source projects, scripts, APIs, AI agents, and small experiments all belong here.</p>
        </div>
        <div>
          <h3 class="font-stitch-headline text-lg font-semibold text-stitch-on-surface">Discovery should be open and fair.</h3>
          <p class="mt-2 text-[17px] leading-[1.8] text-stitch-on-surface">The opportunity to be noticed shouldn't depend entirely on popularity, revenue, or an existing audience.</p>
        </div>
      </div>
    </section>

    <section class="mt-14 md:mt-20">
      <h2 class="font-stitch-headline text-[26px] leading-tight font-bold tracking-tight text-stitch-on-surface md:text-[30px]">
        A place for people who build.
      </h2>
      <div class="mt-6 flex flex-col gap-5 text-[17px] leading-[1.8] text-stitch-on-surface">
        <p>building.pub is a place to discover projects and the people behind them.</p>
        <p>We want to make it easier for builders to share their work, find an audience, receive thoughtful feedback, and connect with others who care about creating things.</p>
        <p>Because discovery is only the beginning.</p>
        <p>Projects are what bring us together. Builders are the reason we stay.</p>
        <p>Our vision is a place where the world can see what's being built, not just what has succeeded.</p>
      </div>
    </section>

    <section class="mt-14 border-t border-stitch-border-subtle pt-14 md:mt-20 md:pt-16">
      <h2 class="font-stitch-headline text-[26px] leading-tight font-bold tracking-tight text-stitch-on-surface md:text-[30px]">
        Keep building. Keep sharing.
      </h2>
      <div class="mt-6 flex flex-col gap-5 text-[17px] leading-[1.8] text-stitch-on-surface">
        <p>Whatever you're working on, however small or unfinished it may be, there's room for it here.</p>
        <p>The world deserves to see what you're building.</p>
      </div>
      <div class="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <NuxtLink
          class="inline-flex items-center justify-center rounded-lg bg-stitch-primary-container px-5 py-2.5 text-stitch-label-md font-semibold text-stitch-on-secondary shadow-[0_4px_14px_rgba(249,115,22,0.25)] transition-all hover:bg-stitch-accent-warm-deep"
          to="/submit"
        >
          Share What You're Building
        </NuxtLink>
        <NuxtLink
          class="inline-flex items-center justify-center rounded-lg border border-stitch-border-subtle bg-stitch-surface-card px-5 py-2.5 text-stitch-label-md font-semibold text-stitch-on-surface transition-colors hover:bg-stitch-surface-container-low"
          to="/directory"
        >
          Explore Projects
        </NuxtLink>
      </div>
    </section>
  </article>
</template>
