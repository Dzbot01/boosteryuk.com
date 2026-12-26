// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

// ─── ANTILINK: only YouTube and TikTok links are allowed ─────────────────────
const ALLOWED_DOMAINS = ['youtube.com', 'youtu.be', 'tiktok.com']

const TLDS = [
  'com', 'net', 'org', 'id', 'io', 'me', 'xyz', 'info', 'biz', 'link', 'site',
  'online', 'app', 'dev', 'tv', 'gg', 'ly', 'cc', 'ws', 'top', 'club', 'store',
  'shop', 'vip', 'live', 'pro', 'cloud', 'tech', 'page', 'click', 'fun', 'icu', 'ai'
].join('|')

// 1) anything with http(s):// or www.   2) bare domains such as chat.whatsapp.com/xxxx
const LINK_REGEX = new RegExp(
  `(?:https?:\\/\\/|www\\.)[^\\s]+|\\b(?:[a-z0-9-]+\\.)+(?:${TLDS})\\b(?:\\/[^\\s]*)?`,
  'gi'
)

function hostOf(raw) {
  try {
    const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`
    return new URL(withProtocol).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

function isAllowedHost(host) {
  return ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))
}

// Returns the first disallowed link found in the text, or null when clean.
export function findBlockedLink(text) {
  if (!text) return null
  const matches = String(text).match(LINK_REGEX)
  if (!matches) return null

  for (const raw of matches) {
    const host = hostOf(raw)
    if (host && !isAllowedHost(host)) return raw
  }
  return null
}

export default { findBlockedLink }
