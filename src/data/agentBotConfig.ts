/**
 * Skema & nilai bawaan konfigurasi bot Agen AI (mengikuti config.json bot).
 * CATATAN: kunci API `kyyzz.apikey` SENGAJA dikosongkan di sini — kredensial
 * tidak boleh disimpan di repositori dan hanya diisi user di form order.
 */
export interface AgentBotConfig {
  botName: string;
  ownerName: string;
  botVersion: string;
  ownerNumbers: string[];
  stickerData: { packname: string; author: string };
  channelID: string;
  prefix: { multi: boolean; single: string; list: string[] };
  kyyzz: { apikey: string; base: string };
  messages: {
    wait: string[];
    permission: {
      owner: string;
      group: string;
      private: string;
      admin: string;
      botAdmin: string;
      registered: string;
    };
  };
}

/** Nilai form (daftar dipisah koma / baris baru agar mudah diedit). */
export interface AgentBotFormValues {
  botName: string;
  ownerName: string;
  botVersion: string;
  ownerNumbers: string;
  /** Metode autentikasi WhatsApp: 'code' (pairing code ke ownerNumbers[0]) atau 'qr'. */
  pairingMethod: 'code' | 'qr';
  stickerPackname: string;
  stickerAuthor: string;
  channelID: string;
  prefixMulti: boolean;
  prefixSingle: string;
  prefixList: string;
  kyyzzApikey: string;
  kyyzzBase: string;
  waitMessages: string;
  permOwner: string;
  permGroup: string;
  permPrivate: string;
  permAdmin: string;
  permBotAdmin: string;
  permRegistered: string;
}

export const DEFAULT_AGENT_BOT_FORM: AgentBotFormValues = {
  botName: 'Ai Asistent',
  ownerName: 'Boosteryuk',
  botVersion: '1.0.0',
  ownerNumbers: '6288976577719',
  pairingMethod: 'code',
  stickerPackname: 'Ai Asistent',
  stickerAuthor: 'Boosteryuk',
  channelID: '120363429995207955@newsletter',
  prefixMulti: true,
  prefixSingle: '.',
  prefixList: '!, ., /, #, ?',
  kyyzzApikey: '',
  kyyzzBase: 'https://api.kyzzz.xyz',
  waitMessages: [
    "⏳ Hold your horses. I'm still making this happen.",
    "🕷️ Processing... try not to break anything while you wait.",
    '⌛ Give me a second. Even machines need to suffer sometimes.',
    '🧩 Crunching the data. Your patience is being tested.',
    "🕸️ Working on it... unfortunately, you're not my only problem.",
    "⚙️ Processing your request. Don't blink, you might miss the miracle.",
    '🧠 Thinking... yes, unlike you.',
    '🥀 Still working. Complaining won’t make me faster.',
    '⛓️ Your request has entered the machine. Good luck.',
    '🩸 Processing... something is definitely happening.',
    '🪦 Almost there. Hopefully worth the wait.',
    "☠️ Working on it. If this fails, pretend you never asked.",
  ].join('\n'),
  permOwner: '[!] Access Denied. Nice try, but this command is reserved for my creator. You don\'t have the clearance.',
  permGroup: '[!] Invalid Context. This command only works in groups. Go talk in a group instead of bothering me here.',
  permPrivate: "[!] Invalid Context. Keep this in private chat. The group doesn't need to see your business.",
  permAdmin: "[!] Permission Required. You're not an admin here. Come back when you actually have power.",
  permBotAdmin: "[!] Bot Permission Required. I can't do that unless you make me an admin. Give me admin rights first.",
  permRegistered: '*Already Registered*\n\nYou are already registered in the system. Don\'t waste my memory registering twice.',
};

/** Ubah config.json (dari VPS/riwayat, tanpa apikey) menjadi nilai form yang bisa diedit. */
export function configToFormValues(cfg: Partial<AgentBotConfig> | null | undefined): AgentBotFormValues {
  const d = DEFAULT_AGENT_BOT_FORM;
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const perm: Partial<AgentBotConfig['messages']['permission']> = c.messages?.permission || {};
  return {
    botName: c.botName ?? d.botName,
    ownerName: c.ownerName ?? d.ownerName,
    botVersion: c.botVersion ?? d.botVersion,
    ownerNumbers: Array.isArray(c.ownerNumbers) ? c.ownerNumbers.join(', ') : d.ownerNumbers,
    pairingMethod: d.pairingMethod,
    stickerPackname: c.stickerData?.packname ?? d.stickerPackname,
    stickerAuthor: c.stickerData?.author ?? d.stickerAuthor,
    channelID: c.channelID ?? d.channelID,
    prefixMulti: c.prefix?.multi ?? d.prefixMulti,
    prefixSingle: c.prefix?.single ?? d.prefixSingle,
    prefixList: Array.isArray(c.prefix?.list) ? c.prefix.list.join(', ') : d.prefixList,
    // Kunci API sengaja tidak pernah dikirim ke browser; kosong = pertahankan kunci di VPS.
    kyyzzApikey: '',
    kyyzzBase: c.kyyzz?.base ?? d.kyyzzBase,
    waitMessages: Array.isArray(c.messages?.wait) ? c.messages.wait.join('\n') : d.waitMessages,
    permOwner: perm.owner ?? d.permOwner,
    permGroup: perm.group ?? d.permGroup,
    permPrivate: perm.private ?? d.permPrivate,
    permAdmin: perm.admin ?? d.permAdmin,
    permBotAdmin: perm.botAdmin ?? d.permBotAdmin,
    permRegistered: perm.registered ?? d.permRegistered,
  };
}

const splitList = (s: string) =>
  s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

const splitLines = (s: string) =>
  s.split('\n').map((x) => x.trim()).filter(Boolean);

/** Ubah nilai form menjadi objek konfigurasi berbentuk persis seperti config.json. */
export function buildAgentBotConfig(v: AgentBotFormValues): AgentBotConfig {
  return {
    botName: v.botName.trim(),
    ownerName: v.ownerName.trim(),
    botVersion: v.botVersion.trim(),
    ownerNumbers: splitList(v.ownerNumbers).map((n) => n.replace(/\D/g, '')).filter(Boolean),
    stickerData: { packname: v.stickerPackname.trim(), author: v.stickerAuthor.trim() },
    channelID: v.channelID.trim(),
    prefix: {
      multi: v.prefixMulti,
      single: v.prefixSingle.trim(),
      list: splitList(v.prefixList),
    },
    kyyzz: { apikey: v.kyyzzApikey.trim(), base: v.kyyzzBase.trim() },
    messages: {
      wait: splitLines(v.waitMessages),
      permission: {
        owner: v.permOwner,
        group: v.permGroup,
        private: v.permPrivate,
        admin: v.permAdmin,
        botAdmin: v.permBotAdmin,
        registered: v.permRegistered,
      },
    },
  };
}
