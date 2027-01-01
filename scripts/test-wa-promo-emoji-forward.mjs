// node scripts/test-wa-promo-emoji-forward.mjs
// Uji runtime: invokeProxy meneruskan field emoji ke order.php (sebelumnya terbuang).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const dir = mkdtempSync(path.join(tmpdir(), 'wa-promo-emoji-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: "export {invokeProxy} from './src/supabase';", resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false,
    define: { __MUSIC_URL__: '"/m.mp3"' },
  });
  writeFileSync(path.join(dir, 'test.cjs'), outputFiles[0].text);
  globalThis.localStorage = { getItem: () => 'TOKEN-TEST' };
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, orderId: 'WRPP-TEST' }) };
  };
  const { invokeProxy } = require(path.join(dir, 'test.cjs'));
  const res = await invokeProxy({
    action: 'order', server: 1, serviceId: 'WA-PROMO-REACTION',
    serviceName: 'Whatsapp Channel Post Reaction [Max 1,5RB] Non Drop',
    link: 'https://whatsapp.com/channel/abc', quantity: 1500, price: 5000,
    emoji: '🔥',
  });
  assert.equal(res.error, null);
  assert.equal(sent.emoji, '🔥', 'emoji harus ikut terkirim ke order.php');
  assert.equal(sent.service, 'WA-PROMO-REACTION');
  assert.equal(sent.quantity, 1500);
  assert.equal(sent.price, 5000);
  assert.equal(sent.token, 'TOKEN-TEST');

  // Set emoji PHP dan TS harus sama persis agar validasi server tidak menolak emoji keyboard.
  const php = readFileSync('php-api/wa_reaction_promo_lib.php', 'utf8');
  const phpBlock = php.slice(php.indexOf('$groups = ['), php.indexOf('];', php.indexOf('$groups = [')));
  const phpGroups = [...phpBlock.matchAll(/^\s+'([^']+)',?$/gm)].map((m) => m[1]);
  const phpSet = new Set(phpGroups.flatMap((g) => g.trim().split(/\s+/u).filter(Boolean)));
  const ts = readFileSync('src/data/waReactionPromo.ts', 'utf8');
  const tsBlock = ts.slice(ts.indexOf('export const EMOJI_KEYBOARD_GROUPS'), ts.indexOf('/** Daftar emoji unik'));
  const tsGroups = [...tsBlock.matchAll(/emojis: '([^']+)'\.split\(' '\)/g)].map((m) => m[1]);
  const tsSet = new Set(tsGroups.flatMap((g) => g.trim().split(/\s+/u).filter(Boolean)));
  assert.equal(phpSet.size, tsSet.size, 'jumlah emoji PHP = TS');
  assert.deepEqual([...phpSet].sort(), [...tsSet].sort(), 'daftar emoji PHP = keyboard TS');
  assert.ok(phpSet.has('🔥') && phpSet.has('👍') && phpSet.has('❤️'));
  console.log('PASS: emoji diteruskan invokeProxy ke order.php & daftar emoji PHP identik dengan keyboard.');
} finally { rmSync(dir, { recursive: true, force: true }); }
