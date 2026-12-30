import { productMeta, builderMeta } from '~~/shared/page-content'
import { siteBrand } from '~~/shared/site'

const site = {
  name: 'building.pub',
  url: siteBrand.canonicalOrigin,
  description: siteBrand.description,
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
    product: productMeta,
    builder: builderMeta,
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
      description: 'How building.pub uses personal data, reviews listings and handles cookie choices, account deletion and privacy requests.',
      path: '/privacy',
      robots: 'noindex',
    },
    terms: {
      title: `Terms of service · ${site.name}`,
      description: 'Rules for submitting and claiming projects, publishing profiles, using the directory and requesting removal.',
      path: '/terms',
      robots: 'noindex',
    },
    refundPolicy: {
      title: `Refund policy · ${site.name}`,
      description: 'What is free on building.pub and how to report an unexpected charge.',
      path: '/refund-policy',
      robots: 'noindex',
    },
  },
} as const
