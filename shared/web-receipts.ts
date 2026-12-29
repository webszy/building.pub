export type RequestKind = 'project' | 'builder' | 'credit' | 'update' | 'removal'
export interface Confirmation {
  id: string
  kind: RequestKind
  submittedAt: string
}
export interface Acceptance {
  receipts: Confirmation[]
  replay: boolean
  guest: boolean
}
export interface Progress extends Confirmation {
  status: 'pending' | 'needs information' | 'approved' | 'rejected' | 'withdrawn'
  revision: number
  feedback: string | null
  publicPath: string | null
  credited: boolean | null
}
