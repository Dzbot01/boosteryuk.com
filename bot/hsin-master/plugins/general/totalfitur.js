import path from 'node:path'
import { getConfig } from '../../utils/myfunction.js'

const PLUGINS_ROOT = './plugins'
const MAX_OPTIONS = 12

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// Sends a poll *result* (pollResult) whose vote counts are already filled in:
// every option is a category and its count is how many commands it holds.
const handler = async (m, { conn, plugins }) => {
  // 1. WORK — a "feature" is a command, so totals are counted per command, not per plugin file.
  const categories = new Map()
  let total = 0

  for (const [pluginPath, module] of plugins.entries()) {
    const fn = module.default || module
    const rawCmd = fn.command || module.command
    if (!rawCmd) continue

    const count = Array.isArray(rawCmd) ? rawCmd.length : 1
    const folder = path.relative(PLUGINS_ROOT, pluginPath).split(path.sep)
    const category = folder.length > 1 ? folder[0].toLowerCase() : 'lainnya'

    categories.set(category, (categories.get(category) || 0) + count)
    total += count
  }

  // 2. VALIDATE
  if (total === 0) {
    return await m.reply(`*Total Fitur*\n\nBelum ada fitur yang aktif.`)
  }

  // Biggest category first; merge the tail into "Lainnya" when there are too many options.
  let votes = [...categories.entries()]
    .map(([name, voteCount]) => ({ name: capitalize(name), voteCount }))
    .sort((a, b) => b.voteCount - a.voteCount)

  if (votes.length > MAX_OPTIONS) {
    const tail = votes.slice(MAX_OPTIONS - 1)
    votes = [
      ...votes.slice(0, MAX_OPTIONS - 1),
      { name: 'Lainnya', voteCount: tail.reduce((sum, v) => sum + v.voteCount, 0) }
    ]
  }

  // 3. DELIVER
  const botName = getConfig().botName || 'Bot'
  return await conn.sendMessage(
    m.chat,
    { pollResult: { name: `Total Fitur ${botName}: ${total}`, votes } },
    { quoted: m }
  )
}

handler.help = ['totalfitur']
handler.tags = ['general']
handler.command = ['totalfitur']

export default handler
