import { digest } from './access'

// After delivery the review tables own the evidence. Keep the original project
// reference for credit results and notifications, and a digest for exact retries.
export async function replayReceipt(payload: string, projectId?: string) {
  return JSON.stringify({ requestDigest: await digest(payload), projectId })
}
