import pageBackground from '../../../shared/page-background.css'
import { siteThemes, themeKey } from '../../../shared/site-theme'

// Serve a standalone document: no Nuxt bootstrap, identity SDK, analytics or
// remote assets. The credential is exclusively in the fragment until a click.
export default defineEventHandler((event) => {
  const nonce = crypto.randomUUID()
  setResponseHeaders(event, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, no-store',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex, nofollow',
    'content-security-policy': `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`,
  })
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Publication notice · building.pub</title>
<script nonce="${nonce}">
try {
  const theme = localStorage.getItem('${themeKey}')
  if (${JSON.stringify(siteThemes)}.includes(theme)) document.documentElement.dataset.theme = theme
} catch {}
</script>
<style nonce="${nonce}">
${pageBackground}
html{background:var(--bp-page-bg,white)}
body{font:1rem/1.6 system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:0 1.5rem;color:#1f2937}
h1{font-size:1.55rem;line-height:1.25}button{font:inherit;font-weight:600;padding:.6rem 1rem;border:0;
border-radius:.6rem;background:#1f2937;color:white;cursor:pointer}button:disabled{opacity:.55}small{color:#526072}
</style></head><body><main>
<small>building.pub</small><h1>One-time publication notice</h1>
<p id="status" role="status">Nothing has changed. Use the button below to choose whether to receive this notice.</p>
<button type="button" disabled>Confirm notice</button>
<noscript>Enable JavaScript to review your choice. Opening this link never confirms a notice.</noscript>
</main><script nonce="${nonce}">
const action = new URLSearchParams(location.search).get('action') === 'decline' ? 'decline' : 'confirm'
const [id, token] = location.hash.slice(1).split('.')
// Distinguish the cleaned location from both invitation URLs. Opening
// another link in this tab must reload the document, not just its fragment.
history.replaceState(null, '', location.pathname + '?read')
const message = document.getElementById('status')
const button = document.querySelector('button')
if (id && token) {
  const confirm = action === 'confirm'
  message.textContent = confirm
    ? 'Receive one email if this listing is published. This does not create an account or grant ownership.'
    : 'Decline this request or withdraw permission before the notice is sent.'
  button.textContent = confirm ? 'Confirm one-time notice' : 'Decline or withdraw'
  button.disabled = false
  button.addEventListener('click', async () => {
    button.disabled = true
    try {
      const response = await fetch(location.pathname, {
        method: 'POST', credentials: 'same-origin', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, token, action })
      })
      message.textContent = response.ok ? (confirm ? 'Your choice is confirmed.' : 'Permission declined.')
        : 'This link is no longer available. No new permission was granted.'
      button.hidden = true
    } catch {
      message.textContent = 'Unable to save your choice. Please try again.'
      button.disabled = false
    }
  })
} else {
  message.textContent = 'Open the complete link in your message.'
  button.hidden = true
}
</script></body></html>`
})
