import { findBuilderProfile } from '~/data/builder-profiles'
import { directoryProducts } from '~~/shared/directory-products'
import { projectCategories, type ProjectBuilderPublic, type ProjectPublic, type ProjectStage } from '~~/shared/projects'

export const discoverCategories = [...projectCategories, 'Open Source'] as const
export const discoverTabs = [
  { label: 'For you', value: 'for-you' },
  { label: 'New', value: 'new' },
  { label: 'Trending', value: 'trending' },
  { label: 'Hidden gems', value: 'hidden-gems' },
] as const

export type DiscoverTab = (typeof discoverTabs)[number]['value']
export interface DiscoverFilters {
  category: (typeof discoverCategories)[number] | ''
  stage: ProjectStage | ''
}

interface DiscoverBuilder extends ProjectBuilderPublic {
  imageClass: string
  profilePath?: string
}

export interface DiscoverProject extends Pick<ProjectPublic, 'id' | 'slug' | 'name' | 'tagline' | 'logoUrl' | 'stage' | 'claimStatus'> {
  category: (typeof discoverCategories)[number]
  coverUrl: string | null
  detailPath?: string
  builder: DiscoverBuilder | null
}

function portrait(name: string, image: string, imageClass = ''): DiscoverBuilder {
  const slug = name.toLowerCase().replaceAll(' ', '-')
  return {
    id: slug,
    slug,
    name,
    avatarUrl: `/media/discover/avatars/${image}.jpg`,
    imageClass,
    profilePath: findBuilderProfile(slug) ? `/builder/${slug}` : undefined,
  }
}

// Local demo identities and claims only. No catalog or API records are changed.
const maya = portrait('Maya Chen', 'maya', 'scale-200 object-[50%_26%]')
const noah = portrait('Noah Ellis', 'julian', 'scale-200 object-[50%_7%]')
const sofia = portrait('Sofia Kim', 'sara', 'origin-top scale-150')
const eli = portrait('Eli Brooks', 'marcus', 'origin-top scale-150')
const ava = portrait('Ava Lin', 'chloe')
const james = portrait('James Park', 'kenji', 'origin-[21%_14%] scale-200')
const elena = portrait('Elena Rostova', 'elena')

const unclaimed = { claimStatus: 'unclaimed', builder: null } as const
function claimed(builder: DiscoverBuilder) {
  return { claimStatus: 'claimed', builder } as const
}

function sample(
  slug: string,
  name: string,
  tagline: string,
  category: DiscoverProject['category'],
  stage: ProjectStage,
  claim: Pick<DiscoverProject, 'claimStatus' | 'builder'>,
): DiscoverProject {
  const product = directoryProducts.find(item => item.slug === slug)
  const artwork = `/media/discover/${slug}`
  const photo = slug === 'harbor-desk' || slug === 'trailbook'
  const customLogo = photo || ['relay-agent', 'pebble-log', 'palette-lab', 'waveform'].includes(slug)
  return {
    id: slug, slug, name, tagline, category, stage,
    ...claim,
    detailPath: product ? `/product/${slug}` : undefined,
    coverUrl: photo ? `${artwork}.webp` : `${artwork}.svg`,
    logoUrl: customLogo ? `${artwork}-logo.svg` : product?.logo ?? null,
  }
}

export const discoverProjects = [
  sample('harbor-desk', 'Harbor Desk', 'A quiet space for focused writing.', 'Web Apps', 'Launched', claimed(maya)),
  sample('relay-agent', 'Relay', 'Turn commits into release notes.', 'Developer Tools', 'Building', claimed(noah)),
  sample('pebble-log', 'Pebble', 'A tiny journal for everyday moments.', 'Mobile Apps', 'Launched', claimed(sofia)),
  sample('trailbook', 'Trailbook', 'Plan hikes and save your favorite trails.', 'Mobile Apps', 'Launched', claimed(eli)),
  sample('palette-lab', 'Palette Lab', 'Build color palettes from any image.', 'Design', 'Experiment', claimed(ava)),
  sample('waveform', 'Waveform', 'Edit audio right in your browser.', 'Web Apps', 'Building', claimed(james)),
  sample('quillpress', 'Quillpress', 'A tiny static site generator for writers.', 'Open Source', 'Launched', unclaimed),
  sample('sprout-log', 'Sprout Log', 'Keep track of the experiments you start.', 'Mobile Apps', 'Building', claimed(sofia)),
  sample('folio-kit', 'Folio Kit', 'Publish your portfolio from Markdown.', 'Open Source', 'Launched', claimed(ava)),
  sample('hypergrep', 'HyperGrep', 'Search a monorepo in milliseconds.', 'Developer Tools', 'Launched', claimed(elena)),
  sample('signal-room', 'Signal Room', 'Catch up on unread issues and threads.', 'AI & Agents', 'Building', claimed(james)),
  sample('tilt-preview', 'Tilt Preview', 'Preview any branch with one command.', 'Developer Tools', 'Launched', unclaimed),
  sample('glasshouse', 'Glasshouse', 'A research assistant that cites its sources.', 'AI & Agents', 'Experiment', claimed(noah)),
  sample('bench-local', 'Bench Local', 'A private scratchpad for API requests.', 'Open Source', 'Building', unclaimed),
  sample('waypoint', 'Waypoint', 'Compare planned and actual launches.', 'Web Apps', 'Launched', claimed(eli)),
  sample('kin-list', 'Kin List', 'A shared checklist for small teams.', 'Mobile Apps', 'Experiment', unclaimed),
  sample('env-ferry', 'Env Ferry', 'Move variables between environments.', 'Developer Tools', 'Building', claimed(james)),
  sample('northwind-studio-desk', 'Northwind Studio Desk for Independent Makers Who Publish in Public', 'Keep drafts, shipped notes and half-finished experiments together.', 'Web Apps', 'Experiment', claimed(maya)),
]

// Hand-picked opening sequences. Fill the rest in fixture order without repeats.
const opening: Record<DiscoverTab, string[]> = {
  'for-you': [],
  'new': ['sprout-log', 'tilt-preview', 'waveform', 'signal-room', 'env-ferry', 'trailbook', 'kin-list', 'folio-kit', 'hypergrep'],
  'trending': ['palette-lab', 'hypergrep', 'waypoint', 'pebble-log', 'quillpress', 'glasshouse', 'relay-agent', 'trailbook', 'harbor-desk'],
  'hidden-gems': ['bench-local', 'kin-list', 'glasshouse', 'northwind-studio-desk', 'quillpress', 'folio-kit', 'env-ferry', 'sprout-log', 'waypoint'],
}

export function projectsForTab(tab: DiscoverTab) {
  const remaining = new Map(discoverProjects.map(project => [project.slug, project]))
  const first: DiscoverProject[] = []
  for (const slug of opening[tab]) {
    const project = remaining.get(slug)
    if (project) {
      first.push(project)
      remaining.delete(slug)
    }
  }
  return [...first, ...remaining.values()]
}
