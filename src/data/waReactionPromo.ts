/**
 * Layanan lokal khusus: Whatsapp Channel Post Reaction Promo.
 * Tidak berasal dari katalog provider — dipesan langsung & dicatat untuk admin
 * pada halaman "Reaction Promo Order". Layanan Non Promo tetap berasal dari provider.
 */

export const WA_REACTION_PROMO_ID = 'WA-PROMO-REACTION';
export const WA_REACTION_PROMO_CATEGORY = 'Whatsapp Channel Post Reaction [Promo]';
export const WA_REACTION_PROMO_SERVICE_NAME = 'Whatsapp Channel Post Reaction [Max 1,5RB] Non Drop';
export const WA_REACTION_PROMO_PRICE = 5000;
export const WA_REACTION_PROMO_MAX_QTY = 1500;

export const WA_REACTION_PROMO_DESCRIPTION = [
  '-Non drop',
  'Pilih 1 emoji pada kolom emoji yang akan menjadi emoji utama dengan jumlah terbanyak, setelah emoji utama terdapat emoji random lainnya yang masuk (jadi tidak hanya mendapat 1 emoji).',
  'Note: tidak dapat memesan kedua kalinya untuk URL target yang sama, Alternatif gunakan layanan Non Promo.',
].join('\n');

/** Semua kategori emoji standar keyboard (Unicode Emoji 15.x). */
export const EMOJI_KEYBOARD_GROUPS: { label: string; emojis: string[] }[] = [
  {
    label: 'Smileys & Emotion',
    emojis: '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🥲 😋 😛 😜 😝 🤪 😬 🤗 🤔 🤐 😐 😑 😶 😏 😒 🙄 😯 😮 😲 😳 😵 😵‍💫 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😖 😞 😔 😢 😭 😤 😠 😡 🤬 😈 👿 💀 ☠️ 🤡 💩 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 💌 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💔 💢 💥 💫 💦 💨 🕳️ 💤 💤'.split(' ').filter(Boolean),
  },
  {
    label: 'People & Body',
    emojis: '👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 🫦 👅 👄 💋 👤 👥 🫂 👣 🧑 👩 👨 🧒 👦 👧 👶 🧓 👴 👵 🧑‍🤝‍🧑 👩‍❤️‍👨 💑 👨‍👩‍👧‍👦'.split(' ').filter(Boolean),
  },
  {
    label: 'Animals & Nature',
    emojis: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐣 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🐌 🦋 🐞 🐜 🐢 🐍 🐙 🐚 🐠 🐟 🐡 🦈 🐬 🐳 🐋 🦭 🐪 🐫 🦒 🦓 🐘 🦏 🦍 🐒 🦧 🐕 🐈 🐖 🐑 🐐 🐎 🐓 🪶 🦃 🦚 🦜 🍀 🍁 🍂 🍃 🌿 ☘️ 🌱 🌲 🌳 🌴 🌵 🌾 🌸 🌺 🌻 🌹 🥀 🌷 🌼 🌩️ ⭐ 🌟 ✨ ⚡ 🔥 💧 🌈 ☀️ 🌙 🌚 🌝 ⛅'.split(' ').filter(Boolean),
  },
  {
    label: 'Food & Drink',
    emojis: '🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🍣 🍱 🍤 🦪 🍜 🍲 🍛 🍚 🍢 🍡 🥟 🥠 🥮 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍯 ☕ 🍵 🧋 🧃 🥛 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾'.split(' ').filter(Boolean),
  },
  {
    label: 'Travel & Places',
    emojis: '🚗 🚕 🚙 🚌 🏎️ 🚑 🚒 🚨 🚲 🛴 🛵 🏍️ ✈️ 🛫 🛬 🪂 🚀 🛸 🚁 🚢 ⛵ 🛶 🚤 ⚓ ⛽ 🚦 🚥 🗺️ 🧭 🏔️ ⛰️ 🏕️ 🏖️ 🏜️ 🏝️ 🏡 🏠 🏢 🏬 🏥 🏦 🏛️ ⛪ 🕌 🛕 🕍 ⛩️ 🎡 🎢 🎪 🗼 🗽 🌉 🎆 🎇 🌃 🌆 🌇 🌅 🗾 🏯 🏰 ⛲ 🏝️'.split(' ').filter(Boolean),
  },
  {
    label: 'Activities & Objects',
    emojis: '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏓 🏸 🥊 🥋 ⛳ 🏹 🎣 🎿 ⛷️ 🏂 🏄 🏊 🚴 🏇 🎯 🎮 🕹️ 🎲 🎯 🎨 🎭 🎬 🎤 🎧 🎼 🎵 🎶 🎹 🥁 🎷 🎺 🎸 💎 🔑 🔒 🔓 🔨 🔧 ⚙️ 💻 ⌨️ 🖥️ 📱 ☎️ 📷 📹 📺 📻 🧮 📚 📖 📝 ✏️ 🖊️ 💼 💰 💳 💴 💵 💶 🧧 ✉️ 📦 📫 📬 🎁 🎈 🎉 🎊 🎏 🏆 🥇 🥈 🥉 🏅 🎖️ 👑 💍 🕯️ 🪔'.split(' ').filter(Boolean),
  },
  {
    label: 'Symbols & Flags',
    emojis: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💯 💢 ❗ ❓ ‼️ ⁉️ ✅ ❌ ⭕ ❎ 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🔺 🔻 🔹 🔸 🔷 🔶 ➕ ➖ ✖️ ➗ ♻️ ⚠️ 🚫 🔞 ©️ ®️ ™️ 🔰 🆗 🆕 🆙 🆒 🆓 🆚 🔱 ⚜️ ✳️ ✴️ ❇️ 💠 🔆 🔅 🇮🇩 🇺🇸 🇬🇧 🇸🇬 🇲🇾 🇯🇵 🇰🇷 🇨🇳 🇦🇺 🇨🇦 🇩🇪 🇫🇷 🇧🇷 🇮🇳 🇹🇭 🇻🇳 🇵🇭 🇹🇷'.split(' ').filter(Boolean),
  },
];

/** Daftar emoji unik untuk dipilih sebagai emoji utama (semua emoji keyboard). */
export const EMOJI_KEYBOARD: string[] = Array.from(
  new Set(EMOJI_KEYBOARD_GROUPS.flatMap((g) => g.emojis)),
);

export function isWaReactionPromoService(nameOrId?: string | null): boolean {
  const value = (nameOrId || '').trim().toLowerCase();
  return value === WA_REACTION_PROMO_ID || value === WA_REACTION_PROMO_SERVICE_NAME.toLowerCase();
}
