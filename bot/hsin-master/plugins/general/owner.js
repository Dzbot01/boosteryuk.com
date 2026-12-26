import { getConfig } from '../../utils/myfunction.js'

// Replies with the owner's contact card in the chat where the command was used.
const handler = async (m, { conn }) => {
  const config = getConfig()
  const number = String(config.ownerNumbers?.[0] || '').replace(/[^0-9]/g, '')

  // 1. VALIDATE
  if (!number) {
    return await m.reply('*Owner*\n\nNomor owner belum diatur di "ownerNumbers" pada config.json.')
  }

  // 2. DELIVER
  const vcard =
    'BEGIN:VCARD\n' +
    'VERSION:3.0\n' +
    `FN:${config.ownerName}\n` +
    `ORG:${config.botName};\n` +
    `TEL;type=CELL;type=VOICE;waid=${number}:+${number}\n` +
    'END:VCARD'

  return await conn.sendMessage(
    m.chat,
    { contacts: { displayName: config.ownerName, contacts: [{ vcard }] } },
    { quoted: m }
  )
}

handler.help = ['owner']
handler.tags = ['general']
handler.command = ['owner']

export default handler
