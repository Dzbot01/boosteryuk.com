import { fetchBuffer, getConfig, getWaitMessage } from '../../utils/myfunction.js'

const TIKTOK_URL_REGEX = /^https?:\/\/(?:[\w-]+\.)?tiktok\.com\/\S+/i
const ALBUM_CHUNK = 10

function formatNumber(n) {
  const num = Number(n) || 0
  if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
  if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'
  return String(num)
}

// ─── CALL KYZZZ API ──────────────────────────────────────────────────────────
async function fetchTikTok(url) {
  const cfg = getConfig().kyyzz || {}
  const apikey = String(cfg.apikey || '').trim()
  const base = String(cfg.base || '').trim().replace(/\/+$/, '')

  if (!base || !apikey) {
    throw new Error('Fill "kyyzz.base" and "kyyzz.apikey" in config.json first.')
  }

  const query = new URLSearchParams({ action: 'false', url, c: url, apikey })
  const res = await fetch(`${base}/api/download/tiktok?${query}`, {
    signal: AbortSignal.timeout(60000)
  })
  if (!res.ok) throw new Error(`Kyzzz API responded with HTTP ${res.status}.`)

  const json = await res.json()
  if (!json?.status || !json?.result) {
    throw new Error(json?.message || json?.error || 'Kyzzz API returned no result.')
  }
  return json.result
}

function buildCaption(r) {
  const s = r.stats || {}
  const lines = [`*TikTok ${r.type === 'photo' ? 'Photo' : 'Video'}*`, '']
  if (r.author?.nickname) lines.push(`Author   : ${r.author.nickname} (@${r.author.username})`)
  if (r.description) lines.push(`Caption  : ${r.description.trim()}`)
  lines.push(
    `Likes    : ${formatNumber(s.likes)}`,
    `Comments : ${formatNumber(s.comments)}`,
    `Shares   : ${formatNumber(s.shares)}`,
    `Plays    : ${formatNumber(s.plays)}`
  )
  return lines.join('\n')
}

// Try each URL in order and return the first buffer that downloads cleanly.
async function downloadFirst(urls) {
  let lastErr
  for (const u of urls.filter(Boolean)) {
    try {
      return await fetchBuffer(u)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('No downloadable media URL found.')
}

const handler = async (m, { conn, args, command, usedPrefix }) => {
  // 1. GUARD — contextual explanation when input is missing.
  const url = args[0] || ''

  if (!url) {
    return await m.reply(
      `*TikTok Downloader*\n\n` +
      `Download TikTok videos (no watermark) or photo slides.\n\n` +
      `Format: ${usedPrefix}${command} <tiktok_url>\n\n` +
      `Example:\n` +
      `${usedPrefix}${command} https://vt.tiktok.com/ZSsAdP4c5/`
    )
  }

  // 2. VALIDATE
  if (!TIKTOK_URL_REGEX.test(url)) {
    return await m.reply(
      `*Invalid URL*\n\n` +
      `Please send a valid TikTok link.\n\n` +
      `Example:\n` +
      `${usedPrefix}${command} https://vt.tiktok.com/ZSsAdP4c5/`
    )
  }

  // 3. NOTIFY
  await m.reply(getWaitMessage())

  // 4. WORK — no try/catch. Let failures throw to executePlugin.
  const result = await fetchTikTok(url)
  const caption = buildCaption(result)

  // 5. DELIVER
  // Photo slideshow → image album (WhatsApp needs at least 2 per album)
  if (result.type === 'photo' || Array.isArray(result.media?.photos)) {
    const photoUrls = result.media?.photos || []
    if (photoUrls.length === 0) throw new Error('No photos found in this post.')

    const settled = await Promise.allSettled(photoUrls.map((u) => fetchBuffer(u)))
    const photos = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value)
    if (photos.length === 0) throw new Error('Failed to download the photos.')

    for (let i = 0; i < photos.length; i += ALBUM_CHUNK) {
      const chunk = photos.slice(i, i + ALBUM_CHUNK)
      const items = chunk.map((image, idx) => ({
        image,
        ...(i === 0 && idx === 0 ? { caption } : {})
      }))

      if (items.length === 1) {
        await conn.sendMessage(m.chat, items[0], { quoted: m })
      } else {
        await conn.sendMessage(m.chat, { album: items }, { quoted: m })
      }
    }
    return
  }

  // Video
  const video = await downloadFirst([
    result.media?.video?.noWatermark,
    result.media?.video?.direct
  ])
  return await conn.sendMessage(m.chat, { video, caption }, { quoted: m })
}

handler.help = ['tt <url>']
handler.tags = ['downloader']
handler.command = ['tt', 'tiktok']

export default handler
