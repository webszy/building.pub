export interface BuilderProfileTag {
  label: string
  icon: 'i-lucide-terminal' | 'i-lucide-code-xml'
}

export interface BuilderProfileLink {
  kind: 'github' | 'x' | 'website'
  href: string
  label: string
  title: string
}

export interface BuilderProfileProject {
  slug: string
  name: string
  versionLabel: string
  stage: string
  description: string
  previewImageUrl: string
  previewAlt: string
  mark: string
  stack: string[]
}

export interface BuilderProfile {
  slug: string
  name: string
  avatarUrl: string
  avatarAlt: string
  active: boolean
  role: string
  tags: BuilderProfileTag[]
  bio: string
  links: BuilderProfileLink[]
  projectsBadge: string
  projects: BuilderProfileProject[]
}

const profiles: BuilderProfile[] = [
  {
    slug: 'elena-rostova',
    name: 'Elena Rostova',
    avatarUrl: 'https://lh3.googleusercontent.com/aida-public/AB6AXuA4rZVlJkQl6E-fmaog5hHTdkqNUn3--HFlEM55Qf3igteuD6wdXRNmd-XvC7DRauZdSqmlTaxqpE_x_JHP2mX0gM3JIJ-JMdBhpV-OrruJmun0j-bF9eKp2rRZPf-3i4t57e9u5tNl-aHO_9Pv-5N6agVX8QAIGyJ7R2EXGKSdlov_fAaDlP6od1cDwVjZyTLMVd7W6W19y9NJMrxHNxEobkJBJzTYZsMi4AWLCbQ',
    avatarAlt: 'Elena Rostova',
    active: true,
    role: 'Systems Engineer & Solo Builder',
    tags: [
      { label: 'Developer Tools', icon: 'i-lucide-terminal' },
      { label: 'Open Source', icon: 'i-lucide-code-xml' },
    ],
    bio: 'Building high-performance dev tools and minimalist developer utilities. Previously infrastructure lead at VectorFlow. Obsessed with low-level systems and developer experience.',
    links: [
      { kind: 'github', href: 'https://github.com', label: 'GitHub Profile', title: 'GitHub' },
      { kind: 'x', href: 'https://x.com', label: 'X / Twitter Profile', title: 'X (Twitter)' },
      { kind: 'website', href: 'https://rostova.dev', label: 'Personal Website', title: 'rostova.dev' },
    ],
    projectsBadge: 'Active Builds',
    projects: [
      {
        slug: 'hypergrep',
        name: 'HyperGrep',
        versionLabel: 'v1.4.2 · Shipped 4d ago',
        stage: 'Launched',
        description: 'Ultra-fast SIMD-accelerated monorepo code pattern search engine built in Rust.',
        previewImageUrl: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAzmIxSfOBPnKW4NO8UvqZFWF7606eBjJxdMBc7Gd-M89qZMpZgzABZjsonbD0A3vYtv0ehe5ezDKbWEdYl7l-qyUPDMUTp14zuKeBDJRSuIsBc7-m8RvnQBYz6FdD44Fa8wrd3GS-u_hCVd4zzsrGIl6WH81aJsuYekNu2DnF4XcTZ6-NIK7AlAXyfcsR0zukzgmrsnBXwF_1h5TX7FFhNdh_xuN9PwinIa-sLzQk',
        previewAlt: 'HyperGrep Preview',
        mark: '>_',
        stack: ['Rust', 'SIMD'],
      },
    ],
  },
]

export function findBuilderProfile(slug: string) {
  return profiles.find(profile => profile.slug === slug) ?? null
}
