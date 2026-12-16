import { useLayoutEffect, useRef } from 'react'
import { AGENTS, badge, binding, caret, marquee, pillSprite, ring, selection, shapeSprite, SHAPES } from './look.ts'

// Dev only (?swsheet on the home): every cursor shape, pill and overlay on the night ground, as the engine draws them
// at this screen's pixel ratio, then the top-left of the sheet with every device pixel shown 4x, to judge crispness.

const W = 1180
const H = 600

export default function Sheet() {
  const one = useRef<HTMLCanvasElement>(null)
  const four = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    let live = true
    const draw = async () => {
      await document.fonts.load('11px "Commit Mono"').catch(() => {})
      const logos = await Promise.all(AGENTS.map(async (a) => {
        const img = new Image()
        img.src = a.logo
        await img.decode().catch(() => {})
        return img
      }))
      const c = one.current
      const m = four.current
      if (!live || !c || !m) return
      const k = Math.min(devicePixelRatio || 1, 2)
      c.width = W * k
      c.height = H * k
      c.style.width = W + 'px'
      c.style.height = H + 'px'
      const g = c.getContext('2d')!
      g.scale(k, k)
      g.fillStyle = '#050505'
      g.fillRect(0, 0, W, H)
      const at = (x: number, y: number) => [Math.round(x * k) / k, Math.round(y * k) / k]

      // Each agent: its six shapes (hot spot on the faint cross), then arrow and pill as the engine pairs them.
      AGENTS.forEach((a, i) => {
        const y = 30 + i * 42
        SHAPES.forEach((s, j) => {
          const sp = shapeSprite(s, a.hue, k, 1)
          const x = 30 + j * 46
          g.fillStyle = 'rgba(255,255,255,0.12)'
          g.fillRect(x - 6, y, 12, 1 / k)
          g.fillRect(x, y - 6, 1 / k, 12)
          g.drawImage(sp.img, x - sp.ox, y - sp.oy, sp.w, sp.h)
        })
        const ar = shapeSprite('arrow', a.hue, k, 1)
        const pill = pillSprite(a, logos[i], k, 1)
        const x = 330
        g.drawImage(ar.img, x - ar.ox, y - ar.oy, ar.w, ar.h)
        const [px, py] = at(x + 11, y + 16)
        g.drawImage(pill.img, px, py, pill.w, pill.h)
        g.fillStyle = a.hue
        g.globalAlpha = i % 2 ? 0.35 : 0.85
        g.beginPath()
        g.arc(px + pill.dotX, py + pill.h / 2, 2, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
      })

      // Overlays: a drag in progress (fill, handles, size badge), a plate's binding badge, a live number selected
      // with its source and freshness, a caret, the clear's marquee, a click ring opening.
      const A = AGENTS
      const hue = (n: number) => A[n].hue
      selection(g, 560, 40, 800, 104, hue(5), k, 0.1)
      badge(g, '240 × 64', 680, 110, hue(5), W)
      selection(g, 860, 40, 1140, 150, hue(1), k, 0)
      badge(g, binding('swap-cost'), 1000, 156, hue(1), W)
      g.font = '600 28px "TASA Orbiter", system-ui'
      g.fillStyle = '#F4F0F3'
      g.textBaseline = 'alphabetic'
      g.fillText('+2.12%', 568, 230)
      selection(g, 564, 200, 662, 238, hue(0), k, 0.06)
      badge(g, 'ETH pools · 0.4 s', 613, 244, hue(0), W)
      g.font = '500 22px "TASA Orbiter", system-ui'
      g.fillStyle = '#F4F0F3'
      g.fillText('Ask for a tool. It st', 860, 228)
      caret(g, 860 + g.measureText('Ask for a tool. It st').width + 1, 208, 234, hue(9), k)
      marquee(g, 560, 300, 820, 420, hue(7), k, 0.3)
      for (const [n, p] of [[0, 0.15], [6, 0.45], [10, 0.75]] as const) ring(g, 900 + n * 18, 360, p, hue(n))
      // the phone's 0.9 cursors
      AGENTS.slice(0, 4).forEach((a, i) => {
        const ar = shapeSprite('arrow', a.hue, k, 0.9)
        const pill = pillSprite(a, logos[i], k, 0.9)
        const x = 580 + i * 150
        const y = 470
        g.drawImage(ar.img, x - ar.ox, y - ar.oy, ar.w, ar.h)
        const [px, py] = at(x + 11 * 0.9, y + 16 * 0.9)
        g.drawImage(pill.img, px, py, pill.w, pill.h)
      })

      // 4x: the first rows of shapes and pills, every device pixel a 4x4 block.
      const sw = 520
      const sh = 130
      m.width = sw * 4 * k
      m.height = sh * 4 * k
      m.style.width = sw * 4 + 'px'
      m.style.height = sh * 4 + 'px'
      const g4 = m.getContext('2d')!
      g4.imageSmoothingEnabled = false
      g4.drawImage(c, 0, 0, sw * k, sh * k, 0, 0, m.width, m.height)
    }
    void draw()
    return () => {
      live = false
    }
  }, [])
  return (
    <div style={{ background: '#050505', minHeight: '100vh', padding: 24, display: 'grid', gap: 24, justifyItems: 'start' }}>
      <canvas ref={one} />
      <canvas ref={four} />
    </div>
  )
}
