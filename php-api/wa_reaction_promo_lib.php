<?php
/**
 * wa_reaction_promo_lib.php — kontrak layanan lokal Whatsapp Channel Post Reaction Promo.
 * Dipakai order.php (pencatatan pesanan) dan admin_data.php (tabel Reaction Promo Order).
 * Bukan katalog provider: harga tetap Rp5.000, tanpa markup web/Plus/panel, tanpa biaya provider.
 */

if (!defined('WRP_SERVICE_ID')) define('WRP_SERVICE_ID', 'WA-PROMO-REACTION');
if (!defined('WRP_SERVICE_NAME')) define('WRP_SERVICE_NAME', 'Whatsapp Channel Post Reaction [Max 1,5RB] Non Drop');
if (!defined('WRP_PRICE')) define('WRP_PRICE', 5000);
if (!defined('WRP_CATEGORY')) define('WRP_CATEGORY', 'Whatsapp Channel Post Reaction [Promo]');
if (!defined('WRP_MAX_QTY')) define('WRP_MAX_QTY', 1500);

/** Semua emoji keyboard yang tersedia (sumber sama dengan EMOJI_KEYBOARD di src/data/waReactionPromo.ts). */
function wrp_emoji_set() {
    static $set = null;
    if ($set !== null) return $set;
    $groups = [
        '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🥲 😋 😛 😜 😝 🤪 😬 🤗 🤔 🤐 😐 😑 😶 😏 😒 🙄 😯 😮 😲 😳 😵 😵‍💫 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😖 😞 😔 😢 😭 😤 😠 😡 🤬 😈 👿 💀 ☠️ 🤡 💩 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 💌 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💔 💢 💥 💫 💦 💨 🕳️ 💤',
        '👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 🫦 👅 👄 💋 👤 👥 🫂 👣 🧑 👩 👨 🧒 👦 👧 👶 🧓 👴 👵 🧑‍🤝‍🧑 👩‍❤️‍👨 💑 👨‍👩‍👧‍👦',
        '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐣 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🐌 🦋 🐞 🐜 🐢 🐍 🐙 🐚 🐠 🐟 🐡 🦈 🐬 🐳 🐋 🦭 🐪 🐫 🦒 🦓 🐘 🦏 🦍 🐒 🦧 🐕 🐈 🐖 🐑 🐐 🐎 🐓 🪶 🦃 🦚 🦜 🍀 🍁 🍂 🍃 🌿 ☘️ 🌱 🌲 🌳 🌴 🌵 🌾 🌸 🌺 🌻 🌹 🥀 🌷 🌼 🌩️ ⭐ 🌟 ✨ ⚡ 🔥 💧 🌈 ☀️ 🌙 🌚 🌝 ⛅',
        '🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🍣 🍱 🍤 🦪 🍜 🍲 🍛 🍚 🍢 🍡 🥟 🥠 🥮 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍯 ☕ 🍵 🧋 🧃 🥛 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾',
        '🚗 🚕 🚙 🚌 🏎️ 🚑 🚒 🚨 🚲 🛴 🛵 🏍️ ✈️ 🛫 🛬 🪂 🚀 🛸 🚁 🚢 ⛵ 🛶 🚤 ⚓ ⛽ 🚦 🚥 🗺️ 🧭 🏔️ ⛰️ 🏕️ 🏖️ 🏜️ 🏝️ 🏡 🏠 🏢 🏬 🏥 🏦 🏛️ ⛪ 🕌 🛕 🕍 ⛩️ 🎡 🎢 🎪 🗼 🗽 🌉 🎆 🎇 🌃 🌆 🌇 🌅 🗾 🏯 🏰 ⛲ 🏝️',
        '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏓 🏸 🥊 🥋 ⛳ 🏹 🎣 🎿 ⛷️ 🏂 🏄 🏊 🚴 🏇 🎯 🎮 🕹️ 🎲 🎯 🎨 🎭 🎬 🎤 🎧 🎼 🎵 🎶 🎹 🥁 🎷 🎺 🎸 💎 🔑 🔒 🔓 🔨 🔧 ⚙️ 💻 ⌨️ 🖥️ 📱 ☎️ 📷 📹 📺 📻 🧮 📚 📖 📝 ✏️ 🖊️ 💼 💰 💳 💴 💵 💶 🧧 ✉️ 📦 📫 📬 🎁 🎈 🎉 🎊 🎏 🏆 🥇 🥈 🥉 🏅 🎖️ 👑 💍 🕯️ 🪔',
        '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💯 💢 ❗ ❓ ‼️ ⁉️ ✅ ❌ ⭕ ❎ 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🔺 🔻 🔹 🔸 🔷 🔶 ➕ ➖ ✖️ ➗ ♻️ ⚠️ 🚫 🔞 ©️ ®️ ™️ 🔰 🆗 🆕 🆙 🆒 🆓 🆚 🔱 ⚜️ ✳️ ✴️ ❇️ 💠 🔆 🔅 🇮🇩 🇺🇸 🇬🇧 🇸🇬 🇲🇾 🇯🇵 🇰🇷 🇨🇳 🇦🇺 🇨🇦 🇩🇪 🇫🇷 🇧🇷 🇮🇳 🇹🇭 🇻🇳 🇵🇭 🇹🇷',
    ];
    $set = [];
    foreach ($groups as $group) {
        foreach (preg_split('/\s+/u', trim($group)) as $e) if ($e !== '') $set[$e] = true;
    }
    return $set;
}

function wrp_service_name() { return WRP_SERVICE_NAME; }
function wrp_price() { return WRP_PRICE; }
function wrp_is_promo_service($service) {
    return is_string($service) && strtoupper(trim($service)) === WRP_SERVICE_ID;
}
function wrp_is_promo_history($row) {
    if (!is_array($row)) return false;
    if (mb_strtolower(trim((string)($row['service_name'] ?? '')), 'UTF-8') === mb_strtolower(WRP_SERVICE_NAME, 'UTF-8')) return true;
    return isset($row['detail']) && strpos((string)$row['detail'], '"kind":"wa_reaction_promo"') !== false;
}
/** Ambil emoji utama dari kolom detail riwayat. */
function wrp_emoji_of($detail) {
    $j = is_string($detail) ? json_decode($detail, true) : null;
    return is_array($j) && isset($j['emoji']) ? (string)$j['emoji'] : '';
}
/** Validasi emoji utama (harus ada di keyboard) & jumlah (1..1500). */
function wrp_validate_order($emoji, $quantity) {
    $emoji = trim((string)$emoji);
    $quantity = (int)$quantity;
    if ($emoji === '' || !isset(wrp_emoji_set()[$emoji])) {
        return ['ok' => false, 'message' => 'Pilih 1 emoji utama pada kolom Emoji.'];
    }
    if ($quantity < 1 || $quantity > WRP_MAX_QTY) {
        return ['ok' => false, 'message' => 'Jumlah order untuk layanan ini maksimal 1.500.'];
    }
    return ['ok' => true, 'emoji' => $emoji];
}
