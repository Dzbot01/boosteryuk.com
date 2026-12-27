// node scripts/test-release-notes-login.mjs
// Modal/ikon message.svg HANYA tampil untuk user yang sudah login (di Header & PpobHeader).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (f) => fs.readFileSync(f, 'utf8');
const src = read('src/components/ReleaseNotesButton.tsx');

assert.match(src, /import \{ useAuth \} from '\.\.\/context\/AuthContext'/);
assert.match(src, /const \{ user, loading \} = useAuth\(\)/);
assert.match(src, /const signedIn = !loading && Boolean\(user\)/);
assert.match(src, /if \(!signedIn\) return null;/, 'ikon & modal tidak dirender saat belum login / masih loading');
assert.match(src, /if \(!signedIn\) \{ setOpen\(false\); return; \}/, 'modal ditutup & tidak fetch saat logout');
assert.match(read('src/components/Header.tsx'), /<ReleaseNotesButton \/>/);
assert.match(read('src/components/PpobHeader.tsx'), /<ReleaseNotesButton onDark \/>/);

// Uji render dengan stub useAuth (guest / loading / login).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-login-'));
const authStub = path.join(dir, 'auth-stub.js');
fs.writeFileSync(authStub, `export let state = { user: null, loading: false };
export function __setState(s) { state = s; }
export function useAuth() { return state; }
`);
// Bundle ditaruh di workspace agar 'react' eksternal ter-resolve ke instance yang sama.
const out = path.join(process.cwd(), '.tmp-release-notes-button.mjs');
await build({
  entryPoints: ['src/components/ReleaseNotesButton.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  outfile: out,
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  plugins: [{
    name: 'stub-auth',
    setup(b) {
      b.onResolve({ filter: /context\/AuthContext$/ }, () => ({ path: authStub, external: true }));
    },
  }],
  logLevel: 'silent',
});
const stub = await import(pathToFileURL(authStub).href);
const { default: ReleaseNotesButton } = await import(pathToFileURL(out).href);

stub.__setState({ user: null, loading: false });
assert.equal(renderToStaticMarkup(React.createElement(ReleaseNotesButton)), '', 'guest: tidak ada tombol/modal');
stub.__setState({ user: null, loading: true });
assert.equal(renderToStaticMarkup(React.createElement(ReleaseNotesButton)), '', 'loading: tidak ada kedipan ikon');
stub.__setState({ user: { id: 1 }, loading: false });
const html = renderToStaticMarkup(React.createElement(ReleaseNotesButton));
assert.match(html, /src="\/message\.svg"/, 'login: ikon message.svg tampil');
assert.match(html, /aria-label="Info Update Patch, Versi &amp; Fix Bug"/);

fs.rmSync(out, { force: true });
fs.rmSync(dir, { recursive: true, force: true });
console.log('PASS: modal ikon message.svg hanya muncul saat user sudah login.');
