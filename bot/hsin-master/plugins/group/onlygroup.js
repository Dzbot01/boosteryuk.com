// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import store from '../../utils/store.js'

const KEY = 'only_group'

const handler = async (m, { args, usedPrefix, command }) => {
  const arg = String(args[0] || '').toLowerCase()
  const isOn = store.getSetting(KEY) === 'on'

  // 1. No argument — show current status.
  if (!arg) {
    return await m.reply(
      `*Only Group*\n\n` +
      `Status : ${isOn ? 'ON (groups only)' : 'OFF (private chat allowed)'}\n\n` +
      `Usage:\n` +
      `${usedPrefix}${command} on  - bot works in groups only, private chat users are blocked automatically\n` +
      `${usedPrefix}${command} off - bot can be used in private chat again`
    )
  }

  // 2. VALIDATE
  if (!['on', 'off'].includes(arg)) {
    return await m.reply(`Invalid option. Use: ${usedPrefix}${command} on | off`)
  }

  if ((arg === 'on') === isOn) {
    return await m.reply(`Only group is already *${arg.toUpperCase()}*.`)
  }

  // 3. WORK + DELIVER
  store.setSetting(KEY, arg)

  if (arg === 'off') {
    return await m.reply(
      `*Only Group OFF*\n\n` +
      `The bot can be used in private chat again. Users blocked earlier stay blocked until you unblock them in WhatsApp.`
    )
  }

  return await m.reply(
    `*Only Group ON*\n\n` +
    `The bot now works in groups only. Anyone except the owner who writes to the bot in private is blocked at once, without any reply.\n\n` +
    `Registration moves to groups: ${usedPrefix}register name.age`
  )
}

handler.help = ['onlygroup <on/off>']
handler.tags = ['owner']
handler.command = ['onlygroup']
handler.owner = true

export default handler
