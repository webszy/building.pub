import { regionalDefaults } from '~~/shared/consent'

export default defineNuxtPlugin(() => {
  const request = useRequestEvent()?.context.cloudflare?.request
  // Only the two defaults enter the request-scoped Nuxt payload. Never use
  // browser-supplied headers or serialize the Cloudflare metadata.
  useState('consent-defaults', () => regionalDefaults(request && 'cf' in request ? request.cf : undefined))
})
