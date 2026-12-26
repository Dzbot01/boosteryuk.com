import { prepareWAMessageMedia } from '@shirokocode/shiroko-baileys'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import ffmpegPath from 'ffmpeg-static'
import { createSticker, addExif } from '../../utils/sticker.js'
import { downloadMedia, getConfig, getWaitMessage } from '../../utils/myfunction.js'

// Audio sticker = a sticker that carries a sound clip (stickerMessage.audioMessage),
// delivered inside audioStickerMessage. shiroko-baileys already encodes both fields,
// so no proto patching is needed.

const execFileAsync = promisify(execFile)
const FFMPEG_BIN = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

const MAX_AUDIO_SECONDS = 25
const MAX_VIDEO_SECONDS = 10
const SESSION_SECONDS = 60
const MAX_STICKER_BYTES = 500 * 1024 // WhatsApp's animated sticker limit

// Survives hot reloads so a running session is not lost when this file is edited.
if (!globalThis.__hsinAudioStickerSessions) globalThis.__hsinAudioStickerSessions = new Map()
const sessions = globalThis.__hsinAudioStickerSessions

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const KINDS = {
  imageMessage: 'image',
  videoMessage: 'video',
  stickerMessage: 'sticker',
  audioMessage: 'audio'
}

const pick = (type, node) => ({ kind: KINDS[type] || null, node })
const isVisual = (x) => ['image', 'video', 'sticker'].includes(x.kind)

const sessionKey = (m) => `${m.chat}:${m.sender}`

function clearSession(key) {
  const s = sessions.get(key)
  if (s?.timer) clearTimeout(s.timer)
  sessions.delete(key)
}

function parseFfmpegSeconds(stderr) {
  const all = [...String(stderr || '').matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)]
  if (!all.length) return 0
  const [, h, mi, s] = all[all.length - 1]
  return Number(h) * 3600 + Number(mi) * 60 + Number(s)
}

function fallbackWaveform(seed, length = 64) {
  const wf = Buffer.alloc(length)
  for (let i = 0; i < length; i++) {
    const b = seed?.length ? seed[(i * 19 + 7) % seed.length] : i * 11
    wf[i] = 18 + (b % 76)
  }
  return wf
}

// Any audio (or the audio track of a video) → ogg/opus voice-note format.
async function toOggOpus(buffer, ext) {
  const id = randomBytes(6).toString('hex')
  const input = path.join(os.tmpdir(), `saudio_in_${id}.${ext}`)
  const output = path.join(os.tmpdir(), `saudio_out_${id}.ogg`)

  try {
    await fs.writeFile(input, buffer)
    const { stderr } = await execFileAsync(FFMPEG_BIN, [
      '-y', '-i', input,
      '-vn', '-map', '0:a:0',
      '-t', String(MAX_AUDIO_SECONDS),
      '-af', 'aresample=48000:async=1:first_pts=0',
      '-c:a', 'libopus', '-b:a', '48k', '-vbr', 'on',
      '-ac', '1', '-ar', '48000', '-application', 'audio',
      '-f', 'ogg', output
    ])

    const ogg = await fs.readFile(output)
    if (!ogg || ogg.length < 200) throw new Error('The audio track is empty or too short.')
    return { ogg, seconds: parseFfmpegSeconds(stderr) }
  } finally {
    await fs.unlink(input).catch(() => {})
    await fs.unlink(output).catch(() => {})
  }
}

async function buildAudioMessage(conn, buffer, ext, fallbackSeconds = 0) {
  const { ogg, seconds } = await toOggOpus(buffer, ext)

  const { audioMessage } = await prepareWAMessageMedia(
    { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true },
    { upload: conn.waUploadToServer }
  )

  const chosen = seconds > 0 ? seconds : fallbackSeconds > 0 ? fallbackSeconds : 5
  audioMessage.seconds = Math.max(1, Math.min(MAX_AUDIO_SECONDS, Math.round(chosen)))
  audioMessage.ptt = true
  audioMessage.mimetype = 'audio/ogg; codecs=opus'
  if (!audioMessage.waveform?.length) audioMessage.waveform = fallbackWaveform(ogg)

  return audioMessage
}

async function sendAudioSticker(conn, chat, stickerBuffer, isAnimated, audioMessage) {
  const { stickerMessage } = await prepareWAMessageMedia(
    { sticker: stickerBuffer, isAnimated },
    { upload: conn.waUploadToServer }
  )
  stickerMessage.isAnimated = Boolean(isAnimated)
  stickerMessage.audioMessage = audioMessage

  await conn.relayMessage(
    chat,
    {
      audioStickerMessage: { message: { stickerMessage } },
      messageContextInfo: { messageSecret: randomBytes(32) }
    },
    {}
  )
}

// Animated WebP that is squeezed step by step (fps → quality → size) until it fits
// MAX_STICKER_BYTES. The smallest attempt is used if nothing fits.
const COMPRESSION_STEPS = [
  { fps: 12, quality: 45, size: 512 },
  { fps: 10, quality: 36, size: 512 },
  { fps: 8, quality: 28, size: 512 },
  { fps: 6, quality: 22, size: 512 },
  { fps: 5, quality: 16, size: 512 },
  { fps: 5, quality: 12, size: 384 },
  { fps: 4, quality: 10, size: 320 }
]

async function videoToSmallWebp(buffer) {
  const id = randomBytes(6).toString('hex')
  const input = path.join(os.tmpdir(), `saudio_vid_${id}.mp4`)
  const output = path.join(os.tmpdir(), `saudio_vid_${id}.webp`)

  try {
    await fs.writeFile(input, buffer)
    let best = null

    for (const { fps, quality, size } of COMPRESSION_STEPS) {
      const filter =
        `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease:flags=lanczos,` +
        `pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`

      await execFileAsync(FFMPEG_BIN, [
        '-y', '-i', input,
        '-t', String(MAX_VIDEO_SECONDS),
        '-vf', filter,
        '-c:v', 'libwebp', '-lossless', '0',
        '-compression_level', '6', '-q:v', String(quality),
        '-loop', '0', '-preset', 'default', '-an', '-vsync', '0',
        output
      ])

      const webp = await fs.readFile(output)
      if (!best || webp.length < best.length) best = webp
      if (webp.length <= MAX_STICKER_BYTES) return webp
    }

    return best
  } finally {
    await fs.unlink(input).catch(() => {})
    await fs.unlink(output).catch(() => {})
  }
}

// Visual source (image / video / existing sticker) → WebP sticker with pack + author exif.
async function prepareVisual(visual, pack, author) {
  const raw = await downloadMedia(visual.node, visual.kind)

  if (visual.kind === 'sticker') {
    return { raw, sticker: await addExif(raw, pack, author), animated: Boolean(visual.node.isAnimated) }
  }

  if (visual.kind === 'video') {
    const webp = await videoToSmallWebp(raw)
    return { raw, sticker: await addExif(webp, pack, author), animated: true }
  }

  const sticker = await createSticker(raw, { pack, author })
  return { raw, sticker, animated: false }
}

const extOf = (mime = '') =>
  /ogg|opus/i.test(mime) ? 'ogg' : /mp4|m4a|aac/i.test(mime) ? 'm4a' : /wav/i.test(mime) ? 'wav' : 'mp3'

// ─── SESSION: sticker is stored, audio arrives with a second command ──────────
async function consumeSession(m, conn, session, source) {
  session.processing = true
  await m.reply(getWaitMessage())

  try {
    const buffer = await downloadMedia(source.node, source.kind)
    const ext = source.kind === 'video' ? 'mp4' : extOf(source.node.mimetype)
    const audioMessage = await buildAudioMessage(conn, buffer, ext, source.node.seconds)
    await sendAudioSticker(conn, m.chat, session.sticker, session.animated, audioMessage)
    clearSession(sessionKey(m))
  } catch (err) {
    session.processing = false
    throw err
  }
}

function startSession(m, { sticker, animated, pack, author }, usedPrefix, command) {
  const key = sessionKey(m)
  clearSession(key)

  const timer = setTimeout(() => sessions.delete(key), SESSION_SECONDS * 1000)
  sessions.set(key, {
    sticker,
    animated,
    expiresAt: Date.now() + SESSION_SECONDS * 1000,
    processing: false,
    timer
  })

  return m.reply(
    `*Audio Sticker Session*\n\n` +
    `The sticker is saved for ${SESSION_SECONDS} seconds.\n` +
    `Pack   : ${pack}\n` +
    `Author : ${author}\n` +
    `Type   : ${animated ? 'Animated' : 'Static'}\n\n` +
    `Next: reply to an audio or voice note (max ${MAX_AUDIO_SECONDS}s) with ${usedPrefix}${command}\n` +
    `Cancel: ${usedPrefix}${command} cancel`
  )
}

// ─── COMMAND ─────────────────────────────────────────────────────────────────
const handler = async (m, { conn, text, usedPrefix, command }) => {
  const key = sessionKey(m)
  const session = sessions.get(key)
  const arg = String(text || '').trim()

  // 1. CANCEL
  if (/^(batal|cancel|stop)$/i.test(arg)) {
    if (!session) return await m.reply('There is no active audio sticker session.')
    clearSession(key)
    return await m.reply('The audio sticker session was cancelled.')
  }

  const own = pick(m.type, m.msg)
  const quoted = m.quoted ? pick(m.quoted.type, m.quoted.msg) : { kind: null, node: null }

  const visual = isVisual(own) ? own : isVisual(quoted) ? quoted : null
  const audioSource = quoted.kind === 'audio' || quoted.kind === 'video' ? quoted : null
  const sendsOwnVisual = isVisual(own)

  // 2. SESSION ACTIVE + an audio is replied to → finish the sticker.
  if (session && !session.processing && !sendsOwnVisual && audioSource) {
    if ((audioSource.node.seconds || 0) > MAX_AUDIO_SECONDS) {
      return await m.reply(`*Audio Too Long*\n\nThe audio must be ${MAX_AUDIO_SECONDS} seconds or shorter.`)
    }
    return await consumeSession(m, conn, session, audioSource)
  }

  // 3. GUARD — explain usage when nothing usable was provided.
  if (!visual) {
    if (session) {
      const left = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000))
      return await m.reply(
        `*Session Still Active (${left}s)*\n\n` +
        `Reply to an audio or voice note with ${usedPrefix}${command}.\n` +
        `Cancel: ${usedPrefix}${command} cancel`
      )
    }

    return await m.reply(
      `*Audio Sticker*\n\n` +
      `Create a sticker that plays a sound when tapped.\n\n` +
      `*Photo / sticker:*\n` +
      `1. Send or reply to the image with ${usedPrefix}${command}\n` +
      `2. Within ${SESSION_SECONDS}s, reply to an audio/voice note with ${usedPrefix}${command}\n\n` +
      `*One step:* send an image with ${usedPrefix}${command} as caption while replying to an audio.\n\n` +
      `*Video (max ${MAX_VIDEO_SECONDS}s):* ${usedPrefix}${command} uses the video's own sound.\n\n` +
      `Custom pack: ${usedPrefix}${command} PackName|Author`
    )
  }

  // 4. VALIDATE
  if (visual.kind === 'video' && (visual.node.seconds || 0) > MAX_VIDEO_SECONDS) {
    return await m.reply(`*Video Too Long*\n\nThe video must be ${MAX_VIDEO_SECONDS} seconds or shorter.`)
  }
  if (sendsOwnVisual && audioSource?.kind === 'audio' && (audioSource.node.seconds || 0) > MAX_AUDIO_SECONDS) {
    return await m.reply(`*Audio Too Long*\n\nThe audio must be ${MAX_AUDIO_SECONDS} seconds or shorter.`)
  }

  // 5. NOTIFY
  await m.reply(getWaitMessage())

  // 6. WORK
  const cfg = getConfig().stickerData || {}
  const [customPack, customAuthor] = arg.includes('|') ? arg.split('|').map((s) => s.trim()) : [arg, '']
  const pack = customPack || cfg.packname || 'Hsin Asistent'
  const author = customAuthor || cfg.author || 'Hsin'

  const { raw, sticker, animated } = await prepareVisual(visual, pack, author)

  // 6a. Image sent with the command while replying to an audio → one step.
  if (sendsOwnVisual && audioSource?.kind === 'audio') {
    const audioBuffer = await downloadMedia(audioSource.node, 'audio')
    const audioMessage = await buildAudioMessage(conn, audioBuffer, extOf(audioSource.node.mimetype), audioSource.node.seconds)
    return await sendAudioSticker(conn, m.chat, sticker, animated, audioMessage)
  }

  // 6b. Video → use its own sound; if it has none, fall back to a session.
  if (visual.kind === 'video') {
    try {
      const audioMessage = await buildAudioMessage(conn, raw, 'mp4', visual.node.seconds)
      return await sendAudioSticker(conn, m.chat, sticker, true, audioMessage)
    } catch {
      // no audio track — wait for a separate audio instead
    }
  }

  // 6c. Image / sticker (or silent video) → open a session and wait for the audio.
  return await startSession(m, { sticker, animated, pack, author }, usedPrefix, command)
}

handler.help = ['saudio']
handler.tags = ['tools']
handler.command = ['saudio']

export default handler
