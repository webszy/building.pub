import type { ConversionReceipt } from '../shared/events'
import type { Delivery } from './providers/x-capi'

// claim must be one atomic insert, never a read followed by an unguarded write.
// Terminal and ambiguous results keep their claim. Only the winning task retries.
export interface DeliveryStore {
  claim(event: ConversionReceipt): Promise<boolean>
  finish(id: string, delivery: Delivery): Promise<void>
}
