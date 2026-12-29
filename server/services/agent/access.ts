export const seconds = () => Math.floor(Date.now() / 1000)
export class IntakeError extends Error {
  constructor(readonly status: number, code: string, readonly retryAfter?: number, readonly fields?: string[]) {
    super(code)
  }
}
export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}
