// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import store from '../../utils/store.js'

const handler = async (m, { text, usedPrefix, command }) => {
  const arg = (text || '').trim().toLowerCase()
  const isOn = store.isSelfMode()

  // 1. No argument — show current mode.
  if (!arg) {
    return await m.reply(
      `*Self Mode*\n\n` +
      `Status : ${isOn ? 'ON (owner only)' : 'OFF (public)'}\n\n` +
      `Usage:\n` +
      `${usedPrefix}${command} on  - bot only responds to the owner\n` +
      `${usedPrefix}${command} off - bot responds to everyone`
    )
  }

  // 2. Validate.
  if (!['on', 'off'].includes(arg)) {
    return await m.reply(`Invalid option. Use: ${usedPrefix}${command} on | off`)
  }

  // 3. Already in that state.
  if ((arg === 'on') === isOn) {
    return await m.reply(`Self mode is already *${arg.toUpperCase()}*.`)
  }

  // 4. Work + deliver.
  store.setSetting('self_mode', arg)
  return await m.reply(
    arg === 'on'
      ? `*Self Mode ON*\n\nThe bot now only responds to the owner.`
      : `*Self Mode OFF*\n\nThe bot is now public and responds to everyone.`
  )
}

handler.help = ['self <on/off>']
handler.tags = ['owner']
handler.command = ['self', 'selfmode']
handler.owner = true

export default handler
