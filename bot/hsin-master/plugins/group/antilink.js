import store from '../../utils/store.js'

const handler = async (m, { args, usedPrefix, command }) => {
  // 1. GUARD — only group admins or the owner may configure it.
  if (!m.isAdmin && !m.isOwner) {
    return await m.reply(
      `*Permission Required*\n\n` +
      `You must be an administrator in this group to configure antilink.`
    )
  }

  const key = `antilink:${m.chat}`
  const isOn = store.getSetting(key) === 'on'
  const arg = (args[0] || '').toLowerCase()

  // 2. No argument — show current status.
  if (!arg) {
    return await m.reply(
      `*Antilink*\n\n` +
      `Status : ${isOn ? 'ON' : 'OFF'}\n` +
      `Allowed: YouTube and TikTok links only\n\n` +
      `Usage:\n` +
      `${usedPrefix}${command} on  - delete every other link\n` +
      `${usedPrefix}${command} off - allow all links`
    )
  }

  // 3. VALIDATE
  if (!['on', 'off'].includes(arg)) {
    return await m.reply(`Invalid option. Use: ${usedPrefix}${command} on | off`)
  }

  if ((arg === 'on') === isOn) {
    return await m.reply(`Antilink is already *${arg.toUpperCase()}* in this group.`)
  }

  // 4. WORK + DELIVER
  store.setSetting(key, arg)

  if (arg === 'off') {
    return await m.reply(`*Antilink OFF*\n\nAll links are allowed in this group again.`)
  }

  return await m.reply(
    `*Antilink ON*\n\n` +
    `Only YouTube and TikTok links are allowed. Any other link is deleted automatically.\n` +
    `Group admins and the bot owner are exempt.` +
    (m.isBotAdmin ? '' : `\n\n[!] Make the bot a group admin, otherwise it cannot delete messages.`)
  )
}

handler.help = ['antilink <on/off>']
handler.tags = ['group']
handler.command = ['antilink']
handler.group = true

export default handler
