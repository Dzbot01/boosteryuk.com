// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import fs from 'node:fs'
import sharp from 'sharp'
import { ButtonV2 } from '@shirokocode/shiroko-baileys'
import store from '../../utils/store.js'

// Group blacklist picker. It uses the same blacklist table as the blacklist command, so a
// blacklisted group is ignored by the bot completely (the owner can still use commands there).
const GROUP_JID = /^\d+(-\d+)?@g\.us$/
const ROWS_PER_SECTION = 10
const MAX_ROWS = 100
const THUMB_CANDIDATES = ['./media/blgc.jpg', './media/blgc.jpeg']

// Thumbnail (location header) from media/blgc.jpg or media/blgc.jpeg — read and resized once.
// Without the file the message is simply sent without a picture.
let cachedThumb = null

async function getThumb() {
  if (cachedThumb) return cachedThumb
  const file = THUMB_CANDIDATES.find((f) => fs.existsSync(f))
  if (!file) return null

  cachedThumb = await sharp(fs.readFileSync(file))
    .resize(300, 300, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 88 })
    .toBuffer()
  return cachedThumb
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

async function fetchGroups(conn) {
  try {
    return await conn.groupFetchAllParticipating()
  } catch {
    return {}
  }
}

function toSections(rows) {
  const sections = []
  for (let i = 0; i < rows.length; i += ROWS_PER_SECTION) {
    const chunk = rows.slice(i, i + ROWS_PER_SECTION)
    sections.push({ title: `Grup ${i + 1}–${i + chunk.length}`, rows: chunk })
  }
  return sections
}

const handler = async (m, { conn, args, text, usedPrefix, command }) => {
  const isRemove = command === 'unblacklistgc'
  const arg = String(args[0] || '').toLowerCase()

  // 1. Resolve a direct target: a group JID (from the list) or "here" inside a group.
  let target = null
  if (GROUP_JID.test(arg)) target = arg
  else if (arg === 'here') {
    if (!m.isGroup) return await m.reply('Perintah `here` hanya bisa dipakai di dalam grup.')
    target = m.chat
  }

  const groups = await fetchGroups(conn)

  // 2. APPLY — add to / remove from the blacklist.
  if (target) {
    const name = groups[target]?.subject || target
    const current = store.getBlacklist(target)

    if (isRemove) {
      if (!current) return await m.reply(`*${name}* tidak ada di daftar blacklist.`)
      store.removeBlacklist(target)
      return await m.reply(`*Unblacklist Berhasil*\n\nGrup *${name}* dihapus dari blacklist. Bot merespon di grup itu lagi.`)
    }

    if (current) return await m.reply(`*${name}* sudah ada di daftar blacklist.`)
    store.addBlacklist(target, 'chat', 'Group blacklist (picker)', 0)
    return await m.reply(
      `*Blacklist Berhasil*\n\nGrup *${name}* masuk blacklist. Bot tidak akan merespon apa pun di grup itu.\n` +
      `Batalkan lewat ${usedPrefix}unblacklistgc`
    )
  }

  // 3. LIST — build the rows for the picker (optionally filtered by a keyword).
  const keyword = String(text || '').trim().toLowerCase()
  let entries

  if (isRemove) {
    entries = store
      .listBlacklists()
      .filter((row) => row.type === 'chat' && row.targetJid.endsWith('@g.us'))
      .map((row) => ({
        jid: row.targetJid,
        name: groups[row.targetJid]?.subject || row.targetJid,
        info: `Sejak ${new Date(row.blacklistedAt).toLocaleDateString('id-ID')}`
      }))
  } else {
    entries = Object.values(groups)
      .filter((g) => !store.getBlacklist(g.id))
      .map((g) => ({ jid: g.id, name: g.subject || g.id, info: `${g.participants?.length || 0} anggota` }))
  }

  if (keyword) entries = entries.filter((e) => e.name.toLowerCase().includes(keyword))
  entries.sort((a, b) => a.name.localeCompare(b.name))

  if (entries.length === 0) {
    return await m.reply(
      isRemove
        ? '*Blacklist Grup*\n\nBelum ada grup yang di-blacklist.'
        : `*Blacklist Grup*\n\nTidak ada grup yang bisa dipilih${keyword ? ` untuk kata kunci "${keyword}"` : ''}.`
    )
  }

  const shown = entries.slice(0, MAX_ROWS)
  const rows = shown.map((e) => ({
    header: isRemove ? '✅ Blacklist' : '🚫 Grup',
    title: clip(e.name, 24),
    description: e.info,
    id: `${usedPrefix}${command} ${e.jid}`
  }))

  // 4. DELIVER — a button message; the list opens from "Pilih Grup".
  const button = new ButtonV2(conn)
    .setTitle(isRemove ? '✅ Unblacklist Grup' : '🚫 Blacklist Grup')
    .setSubtitle(`${entries.length} grup`)
    .setBody(
      (isRemove
        ? 'Pilih grup yang mau dikeluarkan dari blacklist. Bot akan merespon di grup itu lagi.'
        : 'Pilih grup tempat bot bergabung yang mau di-blacklist. Bot tidak akan merespon apa pun di grup itu.') +
      (entries.length > shown.length ? `\n\nMenampilkan ${shown.length} dari ${entries.length} grup. Persempit dengan ${usedPrefix}${command} <kata kunci>.` : '') +
      `\n\n_Ketuk *Pilih Grup* di bawah._`
    )
    .setFooter('Hanya owner')

  const thumb = await getThumb()
  if (thumb) button.setThumbnail(thumb)

  button.addRawButton({
    buttonId: 'groups',
    buttonText: { displayText: '📋 Pilih Grup' },
    type: 1,
    nativeFlowInfo: {
      name: 'single_select',
      paramsJson: JSON.stringify({ title: 'Daftar grup', sections: toSections(rows) })
    }
  })
  button.addButton(isRemove ? '🚫 Blacklist Grup' : '✅ Unblacklist Grup', `${usedPrefix}${isRemove ? 'blacklistgc' : 'unblacklistgc'}`)

  return await button.send(m.chat, { quoted: m })
}

handler.help = ['blacklistgc [kata kunci]', 'unblacklistgc [kata kunci]']
handler.tags = ['owner']
handler.command = ['blacklistgc', 'unblacklistgc']
handler.owner = true

export default handler
