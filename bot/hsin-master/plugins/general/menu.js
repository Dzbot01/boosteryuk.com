// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { ButtonV2 } from '@shirokocode/shiroko-baileys'
import { getConfig, getSystemInfo } from '../../utils/myfunction.js'

const PLUGINS_ROOT = './plugins'
const MENU_IMAGE = './media/menu.jpg'

const PAGE_CHARS = 1400 // body size per page of the "all" view (keeps the message well under WhatsApp's limit)
const ROWS_PER_SECTION = 10 // WhatsApp list limit
const MAX_SECTIONS = 10

// ─── THUMBNAIL (read + resized once) ─────────────────────────────────────────
let cachedThumb = null

async function getThumb() {
  if (cachedThumb) return cachedThumb
  if (!fs.existsSync(MENU_IMAGE)) return null

  cachedThumb = await sharp(fs.readFileSync(MENU_IMAGE))
    .resize(300, 300, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 85 })
    .toBuffer()
  return cachedThumb
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const ICONS = {
  ai: '🤖',
  anime: '🎌',
  downloader: '⬇️',
  fun: '🎭',
  game: '🎮',
  general: '🧭',
  group: '👥',
  maker: '🎨',
  manga: '📚',
  music: '🎵',
  news: '📰',
  novel: '📖',
  owner: '👑',
  primbon: '🔮',
  random: '🎲',
  search: '🔍',
  stalker: '🕵️',
  streaming: '🎬',
  tools: '🛠️',
  user: '👤'
}
const iconOf = (cat) => ICONS[cat] || '📁'
const titleOf = (cat) => cat.charAt(0).toUpperCase() + cat.slice(1)

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' }).format(new Date())
  )
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

// Every plugin folder becomes a category; every string command (primary + aliases) is listed once.
function collectCommands(plugins) {
  const menuData = new Map()
  const seen = new Set()

  for (const [pluginPath, module] of plugins.entries()) {
    const fn = module.default || module
    const rawCmd = fn.command || module.command
    if (!rawCmd) continue

    const parts = path.relative(PLUGINS_ROOT, pluginPath).split(path.sep)
    const category = parts.length < 2 ? 'lainnya' : parts[0].toLowerCase()

    for (const cmd of Array.isArray(rawCmd) ? rawCmd : [rawCmd]) {
      if (typeof cmd !== 'string' || !cmd.trim()) continue
      const name = cmd.trim().toLowerCase()
      if (seen.has(name)) continue
      seen.add(name)

      if (!menuData.has(category)) menuData.set(category, [])
      menuData.get(category).push(name)
    }
  }

  for (const list of menuData.values()) list.sort()
  return { menuData, categories: [...menuData.keys()].sort(), total: seen.size }
}

// "all" view split into pages so no single message gets too long.
function buildAllPages(categories, menuData, prefix) {
  const pages = []
  let current = ''

  const flush = () => {
    if (current.trim()) pages.push(current.trim())
    current = ''
  }

  for (const cat of categories) {
    const cmds = menuData.get(cat).map((c) => `${prefix}${c}`)
    const head = `*${iconOf(cat)} ${titleOf(cat)}* (${cmds.length})\n`
    let block = head

    for (const c of cmds) {
      // a very large category continues on the next page
      if ((current + block + c).length > PAGE_CHARS && (current || block !== head)) {
        current += block
        flush()
        block = `*${iconOf(cat)} ${titleOf(cat)}* (lanjut)\n`
      }
      block += (block.endsWith('\n') ? '' : ' · ') + c
    }
    current += `${block}\n\n`
    if (current.length > PAGE_CHARS) flush()
  }
  flush()
  return pages
}

function buildBody({ m, config, sys, prefix, command, sub, page, menuData, categories, total }) {
  const number = m.senderNumber || String(m.sender || '').split('@')[0]
  const prefixText = config.prefix?.multi ? config.prefix.list.join(' ') : config.prefix?.single || prefix

  // all commands, paged
  if (sub === 'all') {
    const pages = buildAllPages(categories, menuData, prefix)
    const index = Math.min(Math.max(page, 1), pages.length)
    return {
      pageCount: pages.length,
      body:
        `*Semua perintah* — ${total} • halaman ${index}/${pages.length}\n\n${pages[index - 1]}\n\n` +
        `_Halaman lain: ${prefix}${command} all <nomor>_`
    }
  }

  // one category
  if (sub) {
    if (!menuData.has(sub)) {
      return { error: `Kategori "${sub}" tidak ditemukan.\nKetik ${prefix}${command} untuk melihat kategori.` }
    }
    const cmds = menuData.get(sub)
    return {
      body:
        `*${iconOf(sub)} ${titleOf(sub)}* — ${cmds.length} perintah\n\n` +
        '```\n' + cmds.map((c) => `${prefix}${c}`).join('\n') + '\n```\n\n' +
        `_Kembali ke awal: ${prefix}${command}_`
    }
  }

  // home - CAPTION VERSI JEPANG
  return {
    body:
      `hallo @${number}, ${greeting()} 🌅\n` +
      `i am a WhatsApp bot developed By -${config.ownerName}, The latest generation of script 2026!\n\n` +
      `『 ボット情報 • INFO BOT 』\n` +
      `◦ Name : ${config.botName} bots\n` +
      `◦ Owner : ${config.ownerName}\n` +
      `◦ Version : v${config.botVersion}\n` +
      `◦ developed : RyuZen\n` +
      `◦ Mode : Public\n` +
      `◦ Prefix : [ ${prefixText} ]\n` +
      `◦ Runtime : ${sys.uptime}\n` +
      `◦ Library : @shirokocode/shiroko-baileys\n` +
      `◦ Fitur : ${total} perintah • ${categories.length} kategori\n\n` +
      `_Ketuk tombol di bawah untuk buka menu_`
  }
}

// WhatsApp lists hold at most 10 rows per section, so rows are split across sections.
function buildSections(rows) {
  const sections = []
  for (let i = 0; i < rows.length && sections.length < MAX_SECTIONS; i += ROWS_PER_SECTION) {
    const chunk = rows.slice(i, i + ROWS_PER_SECTION)
    sections.push({ title: sections.length === 0 ? 'Menu' : `Kategori ${i + 1}–${i + chunk.length}`, rows: chunk })
  }
  return sections
}

// ─── COMMAND ─────────────────────────────────────────────────────────────────
// ButtonV2 menu: the artwork is the thumbnail (location header), with a category list
// button and a status button underneath. Picking a category re-runs this command.
const handler = async (m, { conn, args, usedPrefix, command, plugins }) => {
  const config = getConfig()
  const sys = getSystemInfo()
  const sub = String(args[0] || '').toLowerCase()
  const page = Number.parseInt(args[1], 10) || 1

  const { menuData, categories, total } = collectCommands(plugins)

  const result = buildBody({ m, config, sys, prefix: usedPrefix, command, sub, page, menuData, categories, total })
  if (result.error) return await m.reply(result.error)

  const pageCount = buildAllPages(categories, menuData, usedPrefix).length

  const rows = [
    ...Array.from({ length: pageCount }, (_, i) => ({
      header: '✨ Ringkasan',
      title: pageCount > 1 ? `Semua perintah ${i + 1}/${pageCount}` : 'Semua perintah',
      description: i === 0 ? `${total} perintah dalam satu daftar` : `Lanjutan halaman ${i + 1}`,
      id: `${usedPrefix}${command} all ${i + 1}`
    })),
    ...categories.map((cat) => ({
      header: `${iconOf(cat)} ${titleOf(cat)}`,
      title: titleOf(cat),
      description: `${menuData.get(cat).length} perintah`,
      id: `${usedPrefix}${command} ${cat}`
    }))
  ]

  const button = new ButtonV2(conn)
    .setTitle(`✦ ${config.botName}`)
    .setSubtitle('Asisten WhatsApp Kamu ^_^')
    .setBody(result.body)
    .setFooter(`Dibuat oleh ${config.ownerName}`)
    .setContextInfo({ mentionedJid: m.senderNumber ? [`${m.senderNumber}@s.whatsapp.net`] : [] })

  const thumb = await getThumb()
  if (thumb) button.setThumbnail(thumb)

  button.addRawButton({
    buttonId: 'menu',
    buttonText: { displayText: '☰ Buka Menu' },
    type: 1,
    nativeFlowInfo: {
      name: 'single_select',
      paramsJson: JSON.stringify({
        title: 'Pilih bagian menu',
        sections: buildSections(rows)
      })
    }
  })
  button.addButton('Status', `${usedPrefix}stats`)

  return await button.send(m.chat, { quoted: m })
}

handler.help = ['menu']
handler.tags = ['general']
handler.command = ['menu']

export default handler
