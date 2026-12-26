// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { downloadMedia, getConfig, getWaitMessage } from './myfunction.js'

export const FOOTER = 'Hsin X RyuZen'

// Output text is returned as-is (credits live in the file headers, not in replies).
const tidy = (text = '') => String(text).trim()

const MAX_TEXT = 3800
const MAX_MEDIA_BYTES = 90 * 1024 * 1024
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s))

// ─── REQUEST ─────────────────────────────────────────────────────────────────
function credentials() {
  const c = getConfig().kyyzz || {}
  const base = String(c.base || '').trim().replace(/\/+$/, '')
  const apikey = String(c.apikey || '').trim()
  if (!base || !apikey) throw new Error('Fill "kyyzz.base" and "kyyzz.apikey" in config.json first.')
  return { base, apikey }
}

// 5xx / Cloudflare "origin unreachable" codes — worth one automatic retry.
const TRANSIENT = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function errorMessage(json, res, raw = '') {
  const apiMessage = json?.message || json?.error || json?.msg
  if (apiMessage) return apiMessage

  if (res.status >= 500) {
    // Cloudflare pages carry a code such as "error code: 1033" or "Error 1016".
    const cf = String(raw).match(/error code:\s*(\d+)/i)?.[1] || String(raw).match(/Error\s+(1\d{3})/i)?.[1]
    return `Server Kyzzz tidak bisa dijangkau (HTTP ${res.status}${cf ? `, Cloudflare ${cf}` : ''}). Coba lagi nanti.`
  }
  return `Kyzzz API failed (HTTP ${res.status}).`
}

// Returns { kind: 'json', json } or { kind: 'binary', buffer, type }.
export async function kyzzzRequest({ path, query = {}, json, form, timeout = 90000 }) {
  const { base, apikey } = credentials()
  const url = new URL(base + path)

  for (const [k, v] of Object.entries({ ...query, apikey })) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }

  const init = { signal: AbortSignal.timeout(timeout), headers: {} }
  if (json !== undefined) {
    init.method = 'POST'
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(json)
  } else if (form) {
    init.method = 'POST'
    init.body = form
  }

  let res = await fetch(url, init)
  if (TRANSIENT.has(res.status)) {
    await sleep(1500)
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) })
  }
  const type = (res.headers.get('content-type') || '').toLowerCase()

  if (type.includes('json') || type.startsWith('text/')) {
    const raw = await res.text()
    let parsed = null
    try {
      parsed = JSON.parse(raw)
    } catch {}

    if (!res.ok || parsed?.status === false || parsed?.ok === false || parsed?.success === false) {
      throw new Error(errorMessage(parsed, res, raw))
    }
    return parsed ? { kind: 'json', json: parsed } : { kind: 'json', json: { result: raw } }
  }

  if (!res.ok) throw new Error(errorMessage(null, res))
  return { kind: 'binary', buffer: Buffer.from(await res.arrayBuffer()), type }
}

export function buildForm({ files = {}, fields = {} } = {}) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== '') form.append(k, String(v))
  }
  for (const [name, f] of Object.entries(files)) {
    form.append(name, new Blob([f.buffer], { type: f.type || 'application/octet-stream' }), f.filename || name)
  }
  return form
}

// ─── RESULT HELPERS ──────────────────────────────────────────────────────────
const META_KEYS = new Set(['status', 'ok', 'success', 'creator', 'code', 'message', 'msg', 'error', 'timestamp'])

export function unwrap(json) {
  if (!json || typeof json !== 'object') return json
  if (json.result !== undefined && json.result !== null) return json.result
  if (json.data !== undefined && json.data !== null) return json.data

  const rest = {}
  for (const k of Object.keys(json)) if (!META_KEYS.has(k)) rest[k] = json[k]
  return Object.keys(rest).length ? rest : json
}

const TITLE_KEYS = ['title', 'name', 'judul', 'nama', 'anime', 'series', 'headline', 'text', 'word', 'username', 'label']
const LINK_KEYS = ['url', 'link', 'href', 'slug', 'id', 'permalink']
const prettyKey = (k) => String(k).replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
const isPrimitive = (v) => ['string', 'number', 'boolean'].includes(typeof v)
const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

function describeItem(item, index) {
  if (isPrimitive(item)) return `${index}. ${clip(item, 200)}`
  if (!item || typeof item !== 'object') return `${index}. -`

  const titleKey = TITLE_KEYS.find((k) => isPrimitive(item[k]) && String(item[k]).trim())
  const linkKey = LINK_KEYS.find((k) => isPrimitive(item[k]) && String(item[k]).trim())
  const lines = [`${index}. ${titleKey ? clip(item[titleKey], 120) : linkKey ? clip(item[linkKey], 120) : 'Item'}`]

  let shown = 0
  for (const [k, v] of Object.entries(item)) {
    if (shown >= 4) break
    if (k === titleKey || k === linkKey || !isPrimitive(v) || isEmpty(v)) continue
    if (/^https?:\/\//.test(String(v)) || String(v).length > 90) continue
    lines.push(`   ${prettyKey(k)}: ${v}`)
    shown++
  }
  if (linkKey) lines.push(`   ${prettyKey(linkKey)}: ${clip(item[linkKey], 220)}`)
  return lines.join('\n')
}

function renderValue(value, depth, indent = '') {
  if (isPrimitive(value)) return clip(value, 500)
  if (Array.isArray(value)) {
    if (value.every(isPrimitive)) return clip(value.join(', '), 400)
    return `\n${value.slice(0, 10).map((v, i) => describeItem(v, i + 1)).join('\n')}${value.length > 10 ? `\n… +${value.length - 10} lagi` : ''}`
  }
  if (value && typeof value === 'object') {
    if (depth >= 2) return ''
    const lines = []
    for (const [k, v] of Object.entries(value)) {
      if (isEmpty(v)) continue
      const rendered = renderValue(v, depth + 1, `${indent}  `)
      if (rendered === '') continue
      lines.push(`${indent}  ${prettyKey(k)}: ${rendered}`)
    }
    return lines.length ? `\n${lines.join('\n')}` : ''
  }
  return ''
}

export function renderResult(res) {
  if (isEmpty(res)) return 'Tidak ada hasil.'
  if (isPrimitive(res)) return clip(res, MAX_TEXT)

  if (Array.isArray(res)) {
    if (res.every(isPrimitive)) return clip(res.join('\n'), MAX_TEXT)
    const shown = res.slice(0, 10).map((v, i) => describeItem(v, i + 1)).join('\n\n')
    return clip(shown + (res.length > 10 ? `\n\n… +${res.length - 10} hasil lagi` : ''), MAX_TEXT)
  }

  const lines = []
  for (const [k, v] of Object.entries(res)) {
    if (isEmpty(v)) continue
    const rendered = renderValue(v, 0)
    if (rendered === '') continue
    lines.push(`*${prettyKey(k)}:* ${rendered}`)
  }
  return clip(lines.join('\n') || 'Tidak ada hasil.', MAX_TEXT)
}

// ─── MEDIA DISCOVERY ─────────────────────────────────────────────────────────
const EXT = {
  video: /\.(mp4|webm|mkv|mov|m4v)(\?|#|$)/i,
  audio: /\.(mp3|m4a|ogg|opus|wav|aac)(\?|#|$)/i,
  image: /\.(jpe?g|png|webp|gif)(\?|#|$)/i
}
const KEY_HINT = {
  video: /video|mp4|nowm|nowatermark|hd|play/i,
  audio: /audio|mp3|music|sound/i,
  image: /image|img|photo|picture|poster|cover|result/i
}

function collectUrls(node, key = '', out = [], depth = 0) {
  if (depth > 4 || node === null || node === undefined) return out
  if (typeof node === 'string') {
    if (/^https?:\/\//i.test(node)) out.push({ url: node, key })
  } else if (Array.isArray(node)) {
    node.forEach((n) => collectUrls(n, key, out, depth + 1))
  } else if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectUrls(v, k, out, depth + 1)
  }
  return out
}

function classify(entry) {
  for (const kind of ['video', 'audio', 'image']) if (EXT[kind].test(entry.url)) return kind
  for (const kind of ['video', 'audio', 'image']) if (KEY_HINT[kind].test(entry.key)) return kind
  return null
}

// want: 'video' | 'audio' | 'image' | 'any'. Returns [{ url, kind }] ordered by preference.
export function findMedia(res, want = 'any') {
  const found = collectUrls(res)
    .map((e) => ({ ...e, kind: classify(e) }))
    .filter((e) => e.kind && (want === 'any' || e.kind === want))
    .filter((e) => !/thumb|avatar|icon|logo/i.test(e.key) || want === 'image')

  const seen = new Set()
  return found.filter((e) => (seen.has(e.url) ? false : seen.add(e.url)))
}

async function fetchBuffer(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!res.ok) throw new Error(`Media HTTP ${res.status}`)
  const length = Number(res.headers.get('content-length') || 0)
  if (length > MAX_MEDIA_BYTES) throw new Error('Media too large')
  return { buffer: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || '' }
}

// ─── DELIVERY ────────────────────────────────────────────────────────────────
function captionFrom(title, res) {
  const body = isPrimitive(res) || Array.isArray(res) || !res ? '' : renderResult(stripMedia(res))
  return tidy(`${title ? `*${title}*\n\n` : ''}${clip(body, 900)}`)
}

function stripMedia(res) {
  if (!res || typeof res !== 'object' || Array.isArray(res)) return res
  const out = {}
  for (const [k, v] of Object.entries(res)) {
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) continue
    if (Array.isArray(v) && v.some((x) => typeof x === 'string' && /^https?:\/\//i.test(x))) continue
    out[k] = v
  }
  return out
}

export async function sendBinary(conn, m, { buffer, type }, title) {
  const caption = tidy(title ? `*${title}*` : '')
  const quoted = { quoted: m }

  if (type.startsWith('image/')) return conn.sendMessage(m.chat, { image: buffer, caption }, quoted)
  if (type.startsWith('video/')) return conn.sendMessage(m.chat, { video: buffer, caption }, quoted)
  if (type.startsWith('audio/')) {
    await conn.sendMessage(m.chat, { audio: buffer, mimetype: type.split(';')[0] || 'audio/mpeg' }, quoted)
    return m.reply(caption)
  }
  return conn.sendMessage(
    m.chat,
    { document: buffer, mimetype: type || 'application/octet-stream', fileName: 'result.bin', caption },
    quoted
  )
}

async function sendMediaList(conn, m, list, title, res) {
  const caption = captionFrom(title, res)
  const quoted = { quoted: m }
  const first = list[0]

  if (first.kind === 'image') {
    const images = []
    for (const entry of list.filter((e) => e.kind === 'image').slice(0, 10)) {
      try {
        images.push((await fetchBuffer(entry.url)).buffer)
      } catch {}
    }
    if (images.length === 0) throw new Error('Failed to download the media.')
    if (images.length === 1) return conn.sendMessage(m.chat, { image: images[0], caption }, quoted)
    return conn.sendMessage(m.chat, { album: images.map((image, i) => ({ image, ...(i === 0 ? { caption } : {}) })) }, quoted)
  }

  const { buffer, type } = await fetchBuffer(first.url)
  if (first.kind === 'video') return conn.sendMessage(m.chat, { video: buffer, caption }, quoted)

  await conn.sendMessage(m.chat, { audio: buffer, mimetype: type.split(';')[0] || 'audio/mpeg' }, quoted)
  return m.reply(caption)
}

// Sends whatever the API returned: binary media, a downloadable link, or readable text.
export async function deliver(conn, m, response, { title, media = false } = {}) {
  if (response.kind === 'binary') return sendBinary(conn, m, response, title)

  const res = unwrap(response.json)

  if (media) {
    const list = findMedia(res, media === true ? 'any' : media)
    if (list.length > 0) {
      try {
        return await sendMediaList(conn, m, list, title, res)
      } catch {
        // download failed — fall back to the text version with the links
      }
    }
  }

  const heading = title ? `*${title}*\n\n` : ''
  return m.reply(tidy(`${heading}${renderResult(res)}`))
}

// ─── INPUT HELPERS ───────────────────────────────────────────────────────────
const MEDIA_TYPES = {
  image: ['imageMessage'],
  video: ['videoMessage'],
  audio: ['audioMessage', 'videoMessage'],
  media: ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
}

export function findMediaNode(m, kind) {
  const allowed = MEDIA_TYPES[kind] || MEDIA_TYPES.media
  if (allowed.includes(m.type)) return { node: m.msg, type: m.type }
  if (m.quoted && allowed.includes(m.quoted.type)) return { node: m.quoted.msg, type: m.quoted.type }
  return null
}

export async function readMedia(m, kind) {
  const found = findMediaNode(m, kind)
  if (!found) return null
  const mediaType = found.type.replace('Message', '')
  const buffer = await downloadMedia(found.node, mediaType)
  const node = found.node?.[found.type] || found.node
  const mimetype = node?.mimetype || { image: 'image/jpeg', video: 'video/mp4', audio: 'audio/mpeg' }[mediaType] || 'application/octet-stream'
  const ext = mimetype.split('/')[1]?.split(';')[0] || 'bin'
  return { buffer, type: mimetype, filename: `${mediaType}.${ext}` }
}

export const quotedText = (m) => m.quoted?.text || ''

// The sender's WhatsApp profile picture as an upload-ready file (or null).
export async function profilePicture(conn, jid) {
  try {
    const url = await conn.profilePictureUrl(jid, 'image')
    if (!url) return null
    const { buffer } = await fetchBuffer(url)
    return { buffer, type: 'image/jpeg', filename: 'profile.jpg' }
  } catch {
    return null
  }
}

export function usageMessage({ title, desc, prefix, cmd, usage, example, notes }) {
  const lines = [`*${title}*`]
  if (desc) lines.push('', desc)
  lines.push('', `Format: ${prefix}${cmd}${usage ? ` ${usage}` : ''}`)
  if (example) lines.push(`Contoh: ${prefix}${cmd} ${example}`)
  if (notes) lines.push('', notes)
  return tidy(lines.join('\n'))
}

// ─── FEATURE FACTORY ─────────────────────────────────────────────────────────
// spec: { title, desc, tag, cmds, path, args, sep, consts, input, fileField, method, media, quotedText }
//  args  : [{ key, label, example, optional, type: 'url'|'number' }]
//  input : 'image' | 'video' | 'audio' | 'media'  (media from the message or the replied message)
//  method: 'GET' (default) | 'FORM' (multipart upload) | 'JSON'
//  media : false | true | 'video' | 'audio' | 'image'   (send media found in the JSON result)
export function kyzzzFeature(spec) {
  const args = spec.args || []
  const usage = args.map((a) => (a.optional ? `[${a.label || a.key}]` : `<${a.label || a.key}>`)).join(spec.sep ? ` ${spec.sep} ` : ' ')
  const example = spec.example || args.map((a) => a.example).filter(Boolean).join(spec.sep ? ` ${spec.sep} ` : ' ')

  const handler = async (m, { conn, text, usedPrefix, command }) => {
    const help = () =>
      usageMessage({
        title: spec.title,
        desc: spec.desc,
        prefix: usedPrefix,
        cmd: command,
        usage: [usage, spec.input ? `+ ${spec.input === 'media' ? 'media' : spec.input}` : ''].filter(Boolean).join(' '),
        example,
        notes: spec.input ? `Kirim atau balas ${spec.input === 'media' ? 'sebuah media' : `${spec.input}`} dengan perintah ini.` : spec.notes
      })

    // 1. ARGUMENTS
    let input = String(text || '').trim()
    if (!input && spec.quotedText) input = quotedText(m).trim()

    let values = {}
    if (spec.parse) {
      values = spec.parse(input, m)
      if (!values) return await m.reply(help())
    } else if (args.length === 1) {
      if (input) values[args[0].key] = input
    } else if (args.length > 1) {
      const parts = input
        ? (spec.sep === ' ' ? input.split(/\s+/) : input.split(spec.sep || '|')).map((p) => p.trim())
        : []
      args.forEach((a, i) => {
        if (parts[i]) values[a.key] = parts[i]
      })
    }

    for (const a of args) {
      if (values[a.key] === undefined && a.default !== undefined) values[a.key] = a.default
      if (values[a.key] === undefined && !a.optional) return await m.reply(help())
      if (a.type === 'url' && values[a.key] !== undefined && !/^https?:\/\//i.test(values[a.key])) {
        return await m.reply(tidy(`*${spec.title}*\n\nLink tidak valid. Kirim link yang diawali http:// atau https://`))
      }
      if (a.type === 'number' && values[a.key] !== undefined && Number.isNaN(Number(values[a.key]))) {
        return await m.reply(tidy(`*${spec.title}*\n\n"${a.label || a.key}" harus berupa angka.`))
      }
    }

    // 2. MEDIA INPUT
    let file = null
    if (spec.input) {
      file = await readMedia(m, spec.input)
      if (!file && spec.ppFallback) file = await profilePicture(conn, m.sender)
      if (!file && !spec.inputOptional && !spec.ppFallback) return await m.reply(help())
    }

    // 3. REQUEST
    await m.reply(getWaitMessage())
    const params = { ...(spec.consts || {}), ...values, ...(spec.extra ? spec.extra(m) : {}) }
    const path = typeof spec.path === 'function' ? spec.path(command) : spec.path
    let response

    if (spec.method === 'FORM') {
      response = await kyzzzRequest({
        path,
        form: buildForm({ files: file ? { [spec.fileField || 'file']: file } : {}, fields: params })
      })
    } else if (spec.method === 'JSON') {
      response = await kyzzzRequest({ path, json: params })
    } else {
      response = await kyzzzRequest({ path, query: params })
    }

    // 4. DELIVER
    return await deliver(conn, m, response, { title: spec.title, media: spec.media })
  }

  handler.help = spec.cmds.map((c) => `${c}${usage ? ` ${usage}` : ''}`).slice(0, 1)
  handler.tags = [spec.tag]
  handler.command = spec.cmds
  return handler
}

// ─── CATALOG FACTORY (anime / manga / novel / streaming sites) ───────────────
// spec: { title, tag, cmds, subs: { name: { path, keys:[...], page, label, example, desc } }, defaultSub }
// "<cmd> <text>" runs the default sub (search); "<cmd> <sub> <text>" runs another one.
export function kyzzzCatalog(spec) {
  const defaultSub = spec.defaultSub || 'search'
  const names = Object.keys(spec.subs)

  const help = (prefix, cmd) => {
    const lines = names.map((n) => {
      const s = spec.subs[n]
      const arg = s.keys?.length ? ` <${s.label || s.keys[0]}>` : s.page ? ' [halaman]' : ''
      return `• ${prefix}${cmd} ${n === defaultSub ? `[${n}]` : n}${arg}${s.desc ? ` — ${s.desc}` : ''}`
    })
    const ex = spec.subs[defaultSub]?.example
    return tidy(
      `*${spec.title}*\n\n${lines.join('\n')}${ex ? `\n\nContoh: ${prefix}${cmd} ${ex}` : ''}\n\n_Salin ID/slug/link dari hasil pencarian untuk dipakai di detail atau episode._`
    )
  }

  const handler = async (m, { conn, text, usedPrefix, command }) => {
    const input = String(text || '').trim()
    if (!input) return await m.reply(help(usedPrefix, command))

    // 1. Which sub-command?
    const [first, ...restTokens] = input.split(/\s+/)
    const isSub = names.includes(first.toLowerCase())
    const subName = isSub ? first.toLowerCase() : defaultSub
    const rest = isSub ? restTokens.join(' ').trim() : input
    const sub = spec.subs[subName]

    // 2. Parameters
    const params = { ...(sub.consts || {}) }
    if (sub.keys?.length && !rest && sub.optional) {
      Object.assign(params, sub.defaults || {})
    } else if (sub.keys?.length) {
      if (!rest) return await m.reply(help(usedPrefix, command))
      if (sub.pageKey && restTokens.length > 1 && isSub) {
        params[sub.keys[0]] = restTokens[0]
        params[sub.pageKey] = restTokens[1]
      } else {
        for (const k of sub.keys) params[k] = rest
      }
    } else if (sub.pageKey) {
      params[sub.pageKey] = rest && !Number.isNaN(Number(rest)) ? rest : 1
    }

    // 3. Request + deliver
    await m.reply(getWaitMessage())
    const response = await kyzzzRequest({ path: sub.path, query: params })
    return await deliver(conn, m, response, { title: `${spec.title} • ${subName}`, media: sub.media })
  }

  handler.help = [`${spec.cmds[0]} <kata kunci>`]
  handler.tags = [spec.tag]
  handler.command = spec.cmds
  return handler
}
