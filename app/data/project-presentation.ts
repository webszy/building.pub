import type { ProjectStage } from '~~/shared/projects'

const categoryIcons: Record<string, string> = {
  'Developer Tools': 'i-lucide-terminal',
  'AI & Agents': 'i-lucide-bot',
  'Web Apps': 'i-lucide-panels-top-left',
  'Mobile Apps': 'i-lucide-smartphone',
  'Browser Extensions': 'i-lucide-puzzle',
  'Open Source': 'i-lucide-code-xml',
  Games: 'i-lucide-gamepad-2',
  Design: 'i-lucide-palette',
}

export function projectCategoryIcon(category: string) {
  return categoryIcons[category] ?? 'i-lucide-shapes'
}

export const stageStyles: Record<ProjectStage, { badge: string, dot: string }> = {
  Building: { badge: 'bg-catalog-accent text-catalog-accent-foreground', dot: 'bg-catalog-primary' },
  Launched: { badge: 'bg-catalog-secondary text-catalog-foreground', dot: 'bg-emerald-500' },
  Experiment: { badge: 'bg-catalog-muted text-catalog-muted-foreground', dot: 'bg-catalog-muted-foreground' },
}
