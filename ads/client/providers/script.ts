// One load attempt per document. A blocked tag must not trigger retries on every navigation.
const scripts = new Map<string, Promise<void>>()

export function loadScript(src: string, selector: string, ready: () => boolean) {
  const existing = scripts.get(selector)
  if (existing) return existing
  const promise = new Promise<void>((resolve, reject) => {
    const found = document.querySelector<HTMLScriptElement>(selector)
    if (found && ready()) return resolve()
    const script = found ?? document.createElement('script')
    const timeout = setTimeout(() => finish(false), 10000)
    const loaded = () => finish(true)
    const failed = () => finish(false)
    function finish(ok: boolean) {
      clearTimeout(timeout)
      script.removeEventListener('load', loaded)
      script.removeEventListener('error', failed)
      if (ok) resolve()
      else reject(new Error('SDK unavailable'))
    }
    script.addEventListener('load', loaded)
    script.addEventListener('error', failed)
    if (!found) {
      script.async = true
      script.referrerPolicy = 'origin'
      script.src = src
      document.head.append(script)
    }
  })
  scripts.set(selector, promise)
  return promise
}
