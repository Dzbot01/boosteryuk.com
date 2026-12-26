import { createSticker } from '../../utils/sticker.js'
import { getConfig, getWaitMessage } from '../../utils/myfunction.js'

// Fetch the brat PNG from Kyzzz, surfacing the API's own error message on failure.
async function fetchBratPng(text) {
  const cfg = getConfig().kyyzz || {}
  const apikey = String(cfg.apikey || '').trim()
  const base = String(cfg.base || '').trim().replace(/\/+$/, '')

  if (!base || !apikey) {
    throw new Error('Fill "kyyzz.base" and "kyyzz.apikey" in config.json first.')
  }

  const query = new URLSearchParams({ text, theme: 'white', apikey })
  const res = await fetch(`${base}/api/maker/brat?${query}`, {
    signal: AbortSignal.timeout(60000)
  })

  const isImage = (res.headers.get('content-type') || '').startsWith('image/')
  if (!res.ok || !isImage) {
    const detail = await res.json().then((j) => j?.message || j?.error).catch(() => null)
    throw new Error(detail || `Kyzzz brat API failed (HTTP ${res.status}).`)
  }

  return Buffer.from(await res.arrayBuffer())
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  // 1. GUARD — contextual explanation when text input is missing.
  if (!text) {
    return await m.reply(
      `*Brat Sticker*\n\n` +
      `Convert your text into a Brat style sticker.\n\n` +
      `Example:\n` +
      `${usedPrefix}${command} sample text`
    )
  }

  // 2. VALIDATE — contextual explanation when input length limit is exceeded.
  if (text.length > 100) {
    return await m.reply(
      `*Input Too Long*\n\n` +
      `The text must not exceed 100 characters.\n` +
      `Your input contains ${text.length} characters.`
    )
  }

  // 3. NOTIFY — required for slow external API rendering and webp conversion.
  await m.reply(getWaitMessage())

  // 4. WORK — no try/catch. Let failures throw. The API returns a PNG, so it is
  //    converted to a WebP sticker (with the pack/author exif) before sending.
  const png = await fetchBratPng(text)
  const stickerBuffer = await createSticker(png)

  // 5. DELIVER — return the send call.
  return await conn.sendMessage(m.chat, { sticker: stickerBuffer }, { quoted: m })
}

handler.help = ['brat <text>']
handler.tags = ['fun']
handler.command = ['brat']

export default handler
