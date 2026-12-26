import { directoryTool, directoryTools } from '~/data/directory'
import { discoverBuilders } from '~/data/discover'

// Only reuse the portrait assets. These sample associations belong to the Discover homepage.
function portrait(name: string, imageClass: string) {
  return { src: discoverBuilders.find(builder => builder.name === name)?.avatar, imageClass }
}

function preview(name: string, description: string) {
  return { ...directoryTool(name), description }
}

export const homeBuilders = [
  {
    name: 'Maya Chen',
    role: 'Indie developer',
    links: { github: '', x: '', website: '' },
    avatar: portrait('Maya Lin', 'scale-200 object-[50%_26%]'),
    tool: preview('Harbor Desk', 'A quiet writing desk for independent makers.'),
  },
  {
    name: 'Noah Ellis',
    role: 'Product designer',
    links: { github: '', x: '', website: '' },
    avatar: portrait('Julian Vance', 'scale-200 object-[50%_7%]'),
    tool: preview('Pebble Log', 'A tiny journal for daily reflections.'),
  },
  {
    name: 'Sofia Reyes',
    role: 'AI engineer',
    links: { github: '', x: '', website: '' },
    avatar: portrait('Sara Ortiz', 'origin-top scale-150'),
    tool: preview('Relay Agent', 'Turn commit notes into release updates.'),
  },
]

const projectBuilders = [
  ...homeBuilders,
  {
    name: 'Alex Kim',
    avatar: portrait('Marcus Wei', 'origin-top scale-150'),
    tool: preview('Signal Room', 'Summarizes unread issues and threads.'),
  },
  {
    name: 'James Park',
    avatar: portrait('Kenji Sato', 'origin-[21%_14%] scale-200'),
    tool: preview('Tilt Preview', 'Preview any branch with one command.'),
  },
  {
    name: 'Olivia Reed',
    avatar: portrait('Chloe Bernard', ''),
    tool: preview('Column Reader', 'Read crowded pages in a single column.'),
  },
]

export type HomeProjectBuilder = Pick<(typeof projectBuilders)[number], 'name' | 'avatar'>

export function projectsForCategory(category: string) {
  if (category === 'All') return projectBuilders.map(builder => ({ tool: builder.tool, builder }))
  return directoryTools
    .filter(tool => tool.category === category)
    .map((tool) => {
      const builder = projectBuilders.find(item => item.tool.slug === tool.slug)
      return { tool: builder?.tool ?? tool, builder }
    })
}

// Fixed sample recency, newest first. Independent of featured flags and the client clock.
export const recentlyAdded = [
  { tool: directoryTool('Harbor Desk'), time: '2h ago' },
  { tool: directoryTool('Pebble Log'), time: '5h ago' },
  { tool: directoryTool('Relay Agent'), time: '1d ago' },
  { tool: directoryTool('Signal Room'), time: '2d ago' },
]
