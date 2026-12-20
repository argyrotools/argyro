import { useEffect, useState, type ReactNode } from 'react'
import { SITE } from '../config.ts'
import { HOLD } from '../content/copy.ts'
import { BUILD_API } from '../tools/built.ts'
import { link } from '../tools/lib.ts'
import { fill, fmtNum, shortAddr } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'

// Holder sign-in under the home's builder. The wallet signs a sign-in message the build server wrote (never a
// transaction), the server checks it and the wallet's $ARGYRO, and the pass it returns rides along with every build
// (BuilderInput). Free builds never need any of this.

type Status = { address: string; tokens: string; need: string; holder: boolean; cap: number }
export type Hold = Status & { pass: string }
type Eth = { request(a: { method: string; params?: unknown[] }): Promise<unknown> }
type View = { at: 'idle' } | { at: 'asking' } | { at: 'nowallet' } | { at: 'failed'; why?: string } | { at: 'in'; s: Hold }

const KEY = 'argyro.hold'

export function savedHold(): Hold | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Hold | null
    return s && typeof s.pass === 'string' ? s : null
  } catch {
    return null
  }
}
const save = (s: Hold | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {}
}

// The build server's own answer, or an Error carrying its status and its plain-words reason.
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(BUILD_API + path, init)
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw Object.assign(new Error(j.error ?? ''), { status: r.status })
  return j as T
}

async function signIn(): Promise<Hold | 'nowallet'> {
  const eth = (window as unknown as { ethereum?: Eth }).ethereum
  if (!eth) return 'nowallet'
  const [address] = (await eth.request({ method: 'eth_requestAccounts' })) as string[]
  const { message } = await api<{ message: string }>('/api/holder/message?' + new URLSearchParams({ address, origin: location.origin }))
  const hex = '0x' + Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join('')
  const signature = await eth.request({ method: 'personal_sign', params: [hex, address] })
  return api<Hold>('/api/holder', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, signature }),
  })
}

export function HoldBar() {
  const [view, setView] = useState<View>(() => {
    const s = savedHold()
    return s ? { at: 'in', s } : { at: 'idle' }
  })

  const refresh = async (s: Hold) => {
    try {
      const next = { ...(await api<Status>('/api/holder?' + new URLSearchParams({ pass: s.pass }))), pass: s.pass }
      save(next)
      setView({ at: 'in', s: next })
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        save(null)
        setView({ at: 'idle' })
      }
    }
  }
  // A saved pass: the wallet's balance is read again once per visit (it may have bought or sold since).
  useEffect(() => {
    const s = savedHold()
    if (s) void refresh(s)
  }, [])

  const start = async () => {
    setView({ at: 'asking' })
    try {
      const r = await signIn()
      if (r === 'nowallet') return setView({ at: 'nowallet' })
      save(r)
      setView({ at: 'in', s: r })
    } catch (e) {
      // 4001 is the wallet's own cancel button: back to where it was, no error.
      if ((e as { code?: number }).code === 4001) return setView({ at: 'idle' })
      // The server's reasons are plain words; a wallet's own errors are not, so those get the plain line.
      const why = (e as { status?: number }).status && e instanceof Error && e.message ? e.message : undefined
      setView({ at: 'failed', why })
    }
  }
  const signOut = () => {
    save(null)
    setView({ at: 'idle' })
  }

  const token = SITE.tokenAddress
  if (!token || !SITE.buildsOpen) return null
  let text: string
  let actions: ReactNode = null
  switch (view.at) {
    case 'idle':
      text = HOLD.idle
      actions = <button type="button" className="hold-action" onClick={() => void start()}>{HOLD.signIn}<Icon name="arrow-right" size={16} /></button>
      break
    case 'asking':
      text = HOLD.asking
      break
    case 'nowallet':
      text = HOLD.noWallet
      break
    case 'failed':
      text = view.why ?? HOLD.failed
      actions = <button type="button" className="hold-action" onClick={() => void start()}>{HOLD.retry}</button>
      break
    case 'in': {
      const s = view.s
      const vars = { short: shortAddr(s.address), cap: s.cap, tokens: fmtNum(Number(s.tokens)), need: fmtNum(Number(s.need)) }
      text = fill(s.holder ? HOLD.holder : HOLD.short, vars)
      actions = s.holder ? (
        <button type="button" className="hold-action hold-quiet" onClick={signOut}>{HOLD.signOut}</button>
      ) : (
        <>
          <a className="hold-action" href={link.pons(token)} target="_blank" rel="noopener noreferrer">
            {HOLD.buy}
            <Icon name="arrow-up-right" size={16} />
          </a>
          <button type="button" className="hold-action hold-quiet" onClick={() => void refresh(s)}>{HOLD.again}</button>
        </>
      )
    }
  }
  return (
    <div className="hold" data-state={view.at === 'in' ? (view.s.holder ? 'holder' : 'short') : view.at} aria-live="polite">
      <p className="hold-line">
        {view.at === 'in' && view.s.holder && <i className="bead" aria-hidden="true" />}
        {text}
      </p>
      {actions}
    </div>
  )
}
