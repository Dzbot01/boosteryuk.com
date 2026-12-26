// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { createCanvas, loadImage } from '@napi-rs/canvas'
import fs from 'node:fs'

// ─── ASSETS ──────────────────────────────────────────────────────────────────
const TEMPLATE_PATH = './media/welcome.jpg'

// Template is 734x312, rendered at 2x for a sharper result.
const SCALE = 2

// The centre "lens" of the template (the fox) in template pixels.
const LENS = [
  [192, 140], [240, 104], [290, 76], [326, 57], [350, 57], [402, 67], [440, 80],
  [480, 98], [515, 125], [530, 150], [540, 178], [515, 189], [450, 211], [380, 226],
  [369, 229], [350, 226], [300, 215], [240, 187], [205, 152]
]

// ─── PROFILE PICTURE ─────────────────────────────────────────────────────────
// Returns the profile picture as a Buffer, or null when the user has none / hides it.
export async function getppUser(sock, jid) {
  try {
    const url = await sock.profilePictureUrl(jid, 'image')
    if (!url) return null
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

function drawPlaceholder(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  g.addColorStop(0, '#6b5b95')
  g.addColorStop(1, '#2d2547')
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)

  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  const cx = x + w / 2
  ctx.beginPath()
  ctx.arc(cx, y + h * 0.4, h * 0.18, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(cx, y + h * 0.92, h * 0.34, h * 0.3, 0, Math.PI, 0)
  ctx.fill()
}

// ─── MAIN RENDER ─────────────────────────────────────────────────────────────
// Returns a JPEG buffer: the template with the user's profile picture in the centre.
// The text ("Selamat datang di group ...") is sent as the WhatsApp caption instead.
export async function generateWelcomeImage({ avatar = null } = {}) {
  const template = await loadImage(fs.readFileSync(TEMPLATE_PATH))
  const W = template.width * SCALE
  const H = template.height * SCALE

  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(template, 0, 0, W, H)

  const pts = LENS.map(([x, y]) => [x * SCALE, y * SCALE])
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const bx = Math.min(...xs)
  const by = Math.min(...ys)
  const bw = Math.max(...xs) - bx
  const bh = Math.max(...ys) - by

  const lensPath = () => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
  }

  ctx.save()
  lensPath()
  ctx.clip()

  let drawn = false
  if (avatar) {
    try {
      const img = await loadImage(avatar)
      const scale = Math.max(bw / img.width, bh / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      // faces are usually in the upper half, so bias the crop upwards
      ctx.drawImage(img, bx + (bw - dw) / 2, by - (dh - bh) * 0.3, dw, dh)
      drawn = true
    } catch {}
  }
  if (!drawn) drawPlaceholder(ctx, bx, by, bw, bh)

  // soft vignette so the photo melts into the artwork
  const vg = ctx.createRadialGradient(bx + bw / 2, by + bh / 2, bh * 0.25, bx + bw / 2, by + bh / 2, bw * 0.55)
  vg.addColorStop(0, 'rgba(25,15,45,0)')
  vg.addColorStop(1, 'rgba(25,15,45,0.55)')
  ctx.fillStyle = vg
  ctx.fillRect(bx, by, bw, bh)
  ctx.restore()

  // golden glow around the lens
  ctx.save()
  lensPath()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 5
  ctx.strokeStyle = 'rgba(255,214,150,0.95)'
  ctx.shadowColor = 'rgba(255,170,80,0.9)'
  ctx.shadowBlur = 28
  ctx.stroke()
  ctx.restore()

  return canvas.toBuffer('image/jpeg', 92)
}

export default { generateWelcomeImage, getppUser }
