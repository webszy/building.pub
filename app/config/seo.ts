import type { ProjectPublic } from '~~/shared/projects'

const site = {
  name: 'building.pub',
  url: 'https://building.pub',
  description: 'building.pub',
} as const

export const seo = {
  site,
  pages: {
    ourVision: {
      title: `Our Vision — Every Builder Deserves to Be Seen | ${site.name}`,
      description: 'Discover the vision behind building.pub. A place where every builder deserves to be seen, and every project has a chance to be discovered.',
      ogTitle: `Our Vision — ${site.name}`,
      ogDescription: 'Not just what you built. What you\'re building. We believe every builder deserves a chance to be seen.',
      path: '/our-vision',
    },
    builders: {
      title: `Meet the Builders · ${site.name}`,
      description: 'Discover the people behind the projects crafting in the open.',
      path: '/builders',
    },
    discover: {
      title: `Discover Projects & Builders | ${site.name}`,
      description: 'Discover independent projects, hidden gems, and the builders behind them.',
      path: '/discover',
      robots: 'noindex, follow',
    },
    directory: {
      title: `Project Directory · ${site.name}`,
      description: 'Find projects, tools, and the people behind them.',
      path: '/directory',
    },
    product: (project: Pick<ProjectPublic, 'slug' | 'name' | 'tagline' | 'description' | 'previewImageUrl'> | null) => ({
      title: project ? `${project.name} · ${site.name}` : `Project · ${site.name}`,
      description: project?.tagline || project?.description || 'Explore independent projects and the people behind them.',
      path: project ? `/product/${project.slug}` : undefined,
      image: project?.previewImageUrl ?? undefined,
      robots: project ? undefined : 'noindex, nofollow',
    }),
    login: {
      title: `Sign in · ${site.name}`,
      path: '/login',
      robots: 'noindex, nofollow',
    },
    paymentStatus: {
      title: `Payment status · ${site.name}`,
      path: '/pricing',
      robots: 'noindex, nofollow',
    },
    submit: {
      title: `Submit a Project · ${site.name}`,
      description: 'Extract website metadata, review your project details, and submit for human review.',
      path: '/submit',
    },
    adminProjects: {
      title: `Project Management · ${site.name}`,
      description: 'Review submissions and manage projects published on building.pub.',
      path: '/admin/projects',
      robots: 'noindex, nofollow',
    },
    privacy: {
      title: `Privacy policy · ${site.name}`,
      path: '/privacy',
      robots: 'noindex',
    },
    terms: {
      title: `Terms of service · ${site.name}`,
      path: '/terms',
      robots: 'noindex',
    },
    refundPolicy: {
      title: `Refund policy · ${site.name}`,
      path: '/refund-policy',
      robots: 'noindex',
    },
  },
} as const
