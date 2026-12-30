export type ResourceKind = 'project' | 'builder'
export type ClaimState = 'pending' | 'needs_info' | 'approved' | 'rejected' | 'revoked'

export interface ManagedResource {
  kind: ResourceKind
  id: string
  slug: string
  name: string
  summary: string | null
  description: string | null
  published: boolean
  claimId: string
  profile?: { verified: boolean, consented: boolean, revision: number, links: string[] }
}

export interface Claim {
  id: string
  kind: ResourceKind
  target: string
  name: string
  slug: string
  status: ClaimState
  revision: number
  feedback: string | null
  created: number
  consented?: boolean
}

export interface AdminClaim extends Claim {
  userId: string
  sourceUrl: string | null
  evidence: string | null
  note: string | null
  occupied: boolean
  needsIdentityCheck: boolean
}

export interface ManageData {
  resources: ManagedResource[]
  claims: Claim[]
  changes: {
    id: string
    kind: ResourceKind
    target: string
    operation: 'edit' | 'withdraw' | 'restore'
    status: 'pending' | 'approved' | 'rejected'
    created: number
  }[]
}

export const claimLabels: Record<ClaimState, string> = {
  pending: 'Pending review',
  needs_info: 'More information needed',
  approved: 'Approved',
  rejected: 'Rejected',
  revoked: 'Access ended',
}
