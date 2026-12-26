// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { jidNormalizedUser } from '@shirokocode/shiroko-baileys'
import store from './store.js'
import logger from './logger.js'
import { generateWelcomeImage, getppUser } from './welcomeCanvas.js'

// Large bulk-adds are capped and spaced out so the bot never floods a group.
const MAX_PER_EVENT = 5
const SEND_DELAY_MS = 2000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const digits = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '')

// Group names keep their original (fancy) Unicode font — WhatsApp renders it natively.
export function buildCaption(type, tag, subject) {
  const name = String(subject || 'Group').replace(/\*/g, '')
  return type === 'welcome'
    ? `Selamat datang ${tag} di group *${name}* 👋`
    : `Selamat tinggal ${tag}, sampai jumpa dari group *${name}*.`
}

export const welcomeKey = (chat) => `welcome:${chat}`
export const isWelcomeOn = (chat) => store.getSetting(welcomeKey(chat)) === 'on'

// Participants arrive as plain JIDs or as objects ({ id, phoneNumber, lid }).
function toMember(p) {
  if (typeof p === 'string') {
    return { id: p, mention: p, avatarJid: p }
  }
  const id = p.id || p.lid || p.phoneNumber
  const pn = p.phoneNumber || (id?.endsWith('@s.whatsapp.net') ? id : null)
  return { id, mention: pn || id, avatarJid: pn || id }
}

// Fired from the 'group-participants.update' socket event.
export async function handleParticipantsUpdate(sock, update) {
  const { id: chat, participants = [], action } = update || {}

  const type = action === 'add' ? 'welcome' : action === 'remove' || action === 'leave' ? 'left' : null
  if (!type || !chat?.endsWith('@g.us') || !isWelcomeOn(chat)) return
  if (store.getBlacklist(chat)) return // blacklisted groups get no response at all

  const botIds = [sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j))

  let subject = 'Group'
  try {
    subject = (await sock.groupMetadata(chat)).subject || subject
  } catch {}

  const members = participants
    .map(toMember)
    .filter((mem) => mem.id && !botIds.includes(jidNormalizedUser(mem.id)))
    .slice(0, MAX_PER_EVENT)

  for (const [index, member] of members.entries()) {
    try {
      const avatar = await getppUser(sock, member.avatarJid)
      const image = await generateWelcomeImage({ avatar })
      const tag = `@${digits(member.mention)}`

      await sock.sendMessage(chat, {
        image,
        caption: buildCaption(type, tag, subject),
        mentions: [member.mention]
      })
    } catch (err) {
      logger.error(`Welcome/Left image failure [${chat}]`, err)
    }

    if (index < members.length - 1) await sleep(SEND_DELAY_MS)
  }
}

export default { handleParticipantsUpdate, isWelcomeOn, welcomeKey, buildCaption }
