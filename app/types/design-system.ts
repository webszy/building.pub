/** Content state is supplied by the caller; components never fetch or expose raw errors. */
export type ContentStatus = 'ready' | 'loading' | 'empty' | 'error'

export interface MetricItem {
  id: string
  label: string
  value: string | number
  description?: string
}

export interface DetailItem {
  id: string
  label: string
  value?: string | number | null
}

export interface FeatureItem {
  id: string
  title: string
  description: string
  icon?: string
}

export interface FaqItem {
  value: string
  label: string
  content: string
}
