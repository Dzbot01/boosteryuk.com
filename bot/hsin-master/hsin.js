// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

// ─── SUPPRESS NOISY LIBSIGNAL SESSION DUMPS ──────────────────────────────────
const originalConsoleLog = console.log
console.log = (...args) => {
  const firstArg = typeof args[0] === 'string' ? args[0] : ''
  if (
    firstArg.includes('Closing open session in favor of incoming prekey bundle') ||
    firstArg.includes('Closing session: SessionEntry') ||
    firstArg.includes('SessionEntry {')
  ) {
    return
  }
  originalConsoleLog(...args)
}

import makeWASocket, {
  makeCacheableSignalKeyStore,
  DisconnectReason,
  jidNormalizedUser
} from '@shirokocode/shiroko-baileys'
import pino from 'pino'
import readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import qrcode from 'qrcode-terminal'
import logger from './utils/logger.js'
import store from './utils/store.js'
import crmstore from './utils/crmstore.js'
import { initGlobalErrorTrap } from './utils/errorHandler.js'
import { handleMessages as initialHandleMessages } from './handler.js'
import { pruneViewOnceCache } from './utils/myfunction.js'
import { handleParticipantsUpdate } from './utils/welcome.js'
import ffmpeg from 'fluent-ffmpeg'
import ffmpegPath from 'ffmpeg-static'

if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath)
  process.env.FFMPEG_PATH = ffmpegPath
}

initGlobalErrorTrap()

const PLUGINS_DIR = './plugins'
const HANDLER_FILE = './handler.js'
const HOT_RELOAD_INTERVAL = 1000
const plugins = new Map()

// handler.js is hot-reloadable too, so keep the active function in a variable.
let handleMessages = initialHandleMessages

// ─── PLUGIN MOUNTING ──────────────────────────────────────────────────────────
// A failed import never replaces a working plugin: the old version keeps running.
async function mountPlugin(fullPath, reloaded = false) {
  const name = path.basename(fullPath)
  try {
    const fileUrl = pathToFileURL(path.resolve(fullPath)).href + `?update=${Date.now()}`
    const module = await import(fileUrl)
    plugins.set(fullPath, module)
    logger.info(`${reloaded ? 'Reloaded' : 'Mounted'} Plugin ➜ ${name}`)
    return true
  } catch (err) {
    logger.error(`Plugin Import Failure [${name}]`, err)
    return false
  }
}

// ─── RECURSIVE PLUGIN LOADER ──────────────────────────────────────────────────
async function loadPlugins(dir = PLUGINS_DIR) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
    return
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      await loadPlugins(fullPath)
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      await mountPlugin(fullPath)
    }
  }
}

// ─── HOT RELOAD ───────────────────────────────────────────────────────────────
// Polls ./plugins/** and handler.js, so added / edited / deleted files are picked
// up without restarting the bot. Polling (not fs.watch) is used on purpose: it
// behaves the same on Termux, Windows, Linux and network drives.
function scanWatchedFiles(dir = PLUGINS_DIR, out = new Map()) {
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      scanWatchedFiles(fullPath, out)
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      try {
        const st = fs.statSync(fullPath)
        out.set(fullPath, `${st.mtimeMs}:${st.size}`)
      } catch {}
    }
  }
  return out
}

function scanAll() {
  const files = scanWatchedFiles()
  try {
    const st = fs.statSync(HANDLER_FILE)
    files.set(HANDLER_FILE, `${st.mtimeMs}:${st.size}`)
  } catch {}
  return files
}

async function reloadHandler() {
  try {
    const mod = await import(pathToFileURL(path.resolve(HANDLER_FILE)).href + `?update=${Date.now()}`)
    if (typeof mod.handleMessages !== 'function') {
      throw new Error('handler.js must export handleMessages')
    }
    handleMessages = mod.handleMessages
    logger.info('Reloaded Handler ➜ handler.js')
  } catch (err) {
    logger.error('Handler Reload Failure [handler.js]', err)
  }
}

function startHotReload() {
  let applied = scanAll() // state that is currently loaded
  let seen = new Map(applied) // result of the previous scan
  let busy = false

  setInterval(async () => {
    if (busy) return
    busy = true

    try {
      const next = scanAll()

      // Added or modified — apply only once the file stayed unchanged for a full
      // scan, so half-written saves are never imported.
      for (const [file, sig] of next) {
        if (applied.get(file) === sig) continue
        if (seen.get(file) !== sig) continue

        const isNew = !applied.has(file)
        applied.set(file, sig)

        if (file === HANDLER_FILE) await reloadHandler()
        else await mountPlugin(file, !isNew)
      }

      // Deleted — confirmed missing on two consecutive scans.
      for (const file of [...applied.keys()]) {
        if (next.has(file) || seen.has(file)) continue
        applied.delete(file)
        if (file !== HANDLER_FILE && plugins.delete(file)) {
          logger.warn(`Unmounted Plugin ➜ ${path.basename(file)}`)
        }
      }

      seen = next
    } catch (err) {
      logger.error('Hot Reload scan failure', err)
    } finally {
      busy = false
    }
  }, HOT_RELOAD_INTERVAL)
}

async function promptInput(questionText) {
  const rl = readline.createInterface({ input, output })
  try {
    return await rl.question(questionText)
  } finally {
    rl.close()
  }
}

let pairingCodeRequested = false

// ─── SOCKET CORE POWERED BY SQLITE STORE ───────────────────────────────────────
async function connectToWhatsApp(state, saveCreds, clearAuth, authMethod, phoneNumber) {
  const pinoLogger = pino({ level: 'silent' })

  const sock = makeWASocket({
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, pinoLogger)
    },
    logger: pinoLogger,
    browser: ['MacOS', 'Safari', '14.4.1'],
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
    linkPreviewImageThumbnailWidth: 640,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    shouldIgnoreJid: (jid) => jid === 'status@broadcast',
    fireInitQueries: false,
    maxRetryQueueSize: 32,
    msgRetryCounterCache: store.msgRetryCounterCache,
    maxMsgRetryCount: 5,

    // Bind getMessage to SQLite store for automated decryption retries
    getMessage: async (key) => await store.loadMessage(key.remoteJid, key.id),
    cachedGroupMetadata: async (jid) => store.getGroupMetadata(jid)
  })

  // Save credentials update to SQLite
  sock.ev.on('creds.update', saveCreds)

  // Bind WhatsApp events (Contacts, LID, Messages, Groups) to SQLite store
  store.bind(sock.ev)
  crmstore.bind(sock)

  if (!state.creds.registered && authMethod === '1' && !pairingCodeRequested) {
    pairingCodeRequested = true
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phoneNumber)
        logger.pairingCode(phoneNumber, code)
      } catch (err) {
        logger.failed(`Failed to generate pairing code: ${err.message}`)
        pairingCodeRequested = false
      }
    }, 3000)
  }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr && authMethod === '2' && !state.creds.registered) {
      logger.info('Scan visual QR matrix below:')
      console.log('')
      qrcode.generate(qr, { small: true })
      console.log('\n  Open WhatsApp ❯ Linked Devices ❯ Link a Device\n')
    }

    if (connection === 'connecting') {
      logger.process('Initiating cryptographic handshake with WhatsApp server...')
    }

    if (connection === 'open') {
      const botJid = jidNormalizedUser(sock.user.id)
      logger.connected(botJid)
      logger.success(`Ai Assistant ready with [${plugins.size}] mounted plugins.`)
      store.pruneSessionKeys().catch(() => {})
      startGempaWatcher(sock)
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode
      const reason = lastDisconnect?.error?.message || 'Unknown'
      const isLoggedOut = statusCode === DisconnectReason.loggedOut

      if (statusCode === DisconnectReason.restartRequired) {
        logger.info('Initial registration handshake (515: Restart Required). Reconnecting...')
      } else if (!isLoggedOut) {
        logger.warn(`Connection dropped [${statusCode || 'ERR'}] ➜ ${reason}`)
        logger.running('Re-establishing socket connection automatically...')
      }

      if (!isLoggedOut) {
        setTimeout(async () => {
          const freshAuth = await store.getAuthState()
          connectToWhatsApp(
            freshAuth.state,
            freshAuth.saveCreds,
            freshAuth.clearAuth,
            authMethod,
            phoneNumber
          )
        }, 1500)
      } else {
        logger.failed('Session revoked or logged out from device.')
        logger.info('Purging SQLite session credentials...')

        try {
          if (clearAuth) await clearAuth()
          logger.success('Database session cleared. Restart application to authenticate again.')
        } catch {
          logger.warn('Please clear the session table manually.')
        }
        process.exit(0)
      }
    }
  })

  // Welcome / Left images (toggled per group with the welcome command)
  sock.ev.on('group-participants.update', (update) => {
    handleParticipantsUpdate(sock, update).catch((err) => logger.error('Group participants handler failure', err))
  })

  // Messages Event Listener
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const m of messages) {
      if (!m.message && !m.key?.isViewOnce) continue
      await handleMessages(sock, m, plugins)
    }
  })

  return sock
}

// ─── REAL-TIME BMKG EARTHQUAKE WATCHER ────────────────────────────────────────
let gempaWatcherInterval = null

async function startGempaWatcher(sock) {
  if (gempaWatcherInterval) return

  const checkGempa = async () => {
    try {
      const subscribers = store.getGempaSubscribers()
      if (!subscribers || subscribers.length === 0) return

      const res = await fetch('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json')
      if (!res.ok) return
      const data = await res.json()
      const gempa = data?.Infogempa?.gempa
      if (!gempa) return

      const currentId = `${gempa.DateTime || gempa.Tanggal + '_' + gempa.Jam}`
      const lastId = store.getLastGempaState('latest_earthquake_id')

      // First run: cache latest earthquake to avoid initial broadcast spam
      if (!lastId) {
        store.setLastGempaState('latest_earthquake_id', currentId)
        return
      }

      if (currentId === lastId) return

      // New earthquake event detected
      store.setLastGempaState('latest_earthquake_id', currentId)

      const shakemapUrl = `https://data.bmkg.go.id/DataMKG/TEWS/${gempa.Shakemap}`
      const imgRes = await fetch(shakemapUrl)
      const imageBuffer = imgRes.ok ? Buffer.from(await imgRes.arrayBuffer()) : null

      const caption =
        `*⚠️ BMKG Real-Time Earthquake Alert*\n\n` +
        `- Date & Time: ${gempa.Tanggal} at ${gempa.Jam}\n` +
        `- Magnitude: ${gempa.Magnitude} SR\n` +
        `- Depth: ${gempa.Kedalaman}\n` +
        `- Coordinates: ${gempa.Coordinates} (${gempa.Lintang}, ${gempa.Bujur})\n` +
        `- Epicenter: ${gempa.Wilayah}\n` +
        `- Tsunami Potential: ${gempa.Potensi}\n` +
        `- Felt Areas: ${gempa.Dirasakan || 'Not specified'}\n\n` +
        `Source: BMKG Indonesia (Meteorology, Climatology, and Geophysical Agency)`

      // Broadcast to groups only — never send unsolicited private messages.
      for (const targetJid of subscribers.filter((j) => String(j).endsWith('@g.us') && !store.getBlacklist(j))) {
        try {
          if (imageBuffer) {
            await sock.sendMessage(targetJid, { image: imageBuffer, caption })
          } else {
            await sock.sendMessage(targetJid, { text: caption })
          }
        } catch {}
      }
    } catch {}
  }

  // Poll BMKG TEWS every 60 seconds
  gempaWatcherInterval = setInterval(checkGempa, 60 * 1000)
  checkGempa().catch(() => {})
}

// ─── INITIALIZATION ───────────────────────────────────────────────────────────
async function main() {
  logger.banner()

  logger.process('Mounting system plugins from ./plugins/**...')
  await loadPlugins()
  logger.success(`Plugin subsystem loaded. Total: ${plugins.size} plugins active.\n`)

  startHotReload()
  logger.info('Hot reload active ➜ watching ./plugins/** and handler.js')

  // Periodically prune view-once media cache and stale signal pre-keys
  setInterval(pruneViewOnceCache, 15 * 60 * 1000)
  setInterval(() => store.pruneSessionKeys().catch(() => {}), 60 * 60 * 1000)

  // Retrieve authentication state directly from SQLite store
  const { state, saveCreds, clearAuth } = await store.getAuthState()
  await store.pruneSessionKeys().catch(() => {})

  let authMethod = null
  let phoneNumber = ''

  const isAlreadyRegistered = Boolean(state.creds.registered || state.creds.me?.id)

  if (!isAlreadyRegistered) {
    logger.info('Authentication credentials required.')
    console.log('  Select initialization protocol:\n')
    console.log('  [1] Pairing Code   ── 8-character pairing code')
    console.log('  [2] QR Code        ── Visual terminal QR matrix\n')

    while (!['1', '2'].includes(authMethod)) {
      authMethod = (await promptInput('❯ Select method [1/2]: ')).trim()
    }

    if (authMethod === '1') {
      console.log('\n  Format: International code without + or 0 (e.g. 628123456789)')
      while (true) {
        phoneNumber = (await promptInput('❯ Enter phone number: ')).replace(/[^0-9]/g, '')
        if (phoneNumber.startsWith('0')) {
          logger.failed('Invalid format. Do not use leading 0 (use country code like 62).')
          continue
        }
        if (phoneNumber.length < 6 || phoneNumber.length > 15) {
          logger.failed('Invalid length. Phone number must be between 6 and 15 digits.')
          continue
        }
        break
      }
      logger.process('Negotiating pairing code allocation...\n')
    }
  }

  await connectToWhatsApp(state, saveCreds, clearAuth, authMethod, phoneNumber)
}

process.on('SIGINT', () => {
  console.log('')
  logger.failed('Terminating Ai Asistent core process...')
  process.exit(0)
})

main().catch((err) => {
  logger.error('Fatal Core Startup Exception', err)
})