import store from '../../utils/store.js'
import { welcomeKey, isWelcomeOn, buildCaption } from '../../utils/welcome.js'
import { generateWelcomeImage, getppUser } from '../../utils/welcomeCanvas.js'

const handler = async (m, { conn, args, usedPrefix, command }) => {
  // 1. GUARD — only group admins or the owner may configure it.
  if (!m.isAdmin && !m.isOwner) {
    return await m.reply(
      `*Permission Required*\n\n` +
      `You must be an administrator in this group to configure welcome messages.`
    )
  }

  const isOn = isWelcomeOn(m.chat)
  const arg = (args[0] || '').toLowerCase()

  // 2. No argument — show current status.
  if (!arg) {
    return await m.reply(
      `*Welcome & Left Message*\n\n` +
      `Status : ${isOn ? 'ON' : 'OFF'}\n\n` +
      `Usage:\n` +
      `${usedPrefix}${command} on   - send a photo + caption when someone joins or leaves\n` +
      `${usedPrefix}${command} off  - turn it off\n` +
      `${usedPrefix}${command} test - preview using your own profile picture`
    )
  }

  // 3. VALIDATE
  if (!['on', 'off', 'test'].includes(arg)) {
    return await m.reply(`Invalid option. Use: ${usedPrefix}${command} on | off | test`)
  }

  // 4. TEST — render a sample with the caller's profile picture.
  if (arg === 'test') {
    let subject = 'Group'
    try {
      subject = (await conn.groupMetadata(m.chat)).subject || subject
    } catch {}

    const avatar = await getppUser(conn, m.sender)
    const image = await generateWelcomeImage({ avatar })
    const tag = `@${m.senderNumber}`
    return await conn.sendMessage(
      m.chat,
      { image, caption: buildCaption('welcome', tag, subject), mentions: [m.sender] },
      { quoted: m }
    )
  }

  if ((arg === 'on') === isOn) {
    return await m.reply(`Welcome message is already *${arg.toUpperCase()}* in this group.`)
  }

  // 5. WORK + DELIVER
  store.setSetting(welcomeKey(m.chat), arg)

  return await m.reply(
    arg === 'on'
      ? `*Welcome ON*\n\nAn image with a caption is sent whenever a member joins or leaves.`
      : `*Welcome OFF*\n\nNo more welcome or left images in this group.`
  )
}

handler.help = ['welcome <on/off/test>']
handler.tags = ['group']
handler.command = ['welcome']
handler.group = true

export default handler
