// The bot check in front of new builds: Cloudflare Turnstile. It stays invisible unless Cloudflare wants a click, and
// then shows at the bottom of the screen. Its script loads with the first build, and each build gets a fresh token
// (a token is good for one check). Without VITE_TURNSTILE_SITEKEY (dev) there is no check: the local build server
// does not ask for one.

type Turnstile = { render: (el: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void }

const SITEKEY: string | undefined = import.meta.env?.VITE_TURNSTILE_SITEKEY
let api: Promise<Turnstile> | undefined

function load(): Promise<Turnstile> {
  api ??= new Promise<Turnstile>((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.onload = () => {
      const t = (window as unknown as { turnstile?: Turnstile }).turnstile
      if (t) ok(t)
      else fail(new Error('turnstile missing'))
    }
    s.onerror = () => {
      api = undefined // blocked or offline: the next build tries again
      s.remove()
      fail(new Error('turnstile did not load'))
    }
    document.head.append(s)
  })
  return api
}

// A token for one build ('' without a site key). Rejects when the check fails, times out or the build is dropped.
export async function botToken(signal: AbortSignal): Promise<string> {
  if (!SITEKEY) return ''
  const t = await load()
  return new Promise<string>((ok, fail) => {
    const box = document.createElement('div')
    box.className = 'bot-check'
    document.body.append(box)
    let id = ''
    let settled = false
    const end = (settle: () => void) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', abort)
      settle()
      setTimeout(() => {
        if (id) t.remove(id)
        box.remove()
      })
    }
    const abort = () => end(() => fail(new Error('dropped')))
    signal.addEventListener('abort', abort, { once: true })
    id = t.render(box, {
      sitekey: SITEKEY,
      action: 'build',
      appearance: 'interaction-only',
      theme: 'dark',
      callback: (token: string) => end(() => ok(token)),
      'error-callback': () => end(() => fail(new Error('check failed'))),
      'timeout-callback': () => end(() => fail(new Error('check timed out'))),
    })
  })
}
