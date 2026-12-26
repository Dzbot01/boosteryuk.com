// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Code Beautify",
  desc: "Rapikan kode JS, JSON, HTML, atau CSS.",
  tag: "tools",
  cmds: ["beautify"],
  path: "/api/tools/code-beautify",
  args: [
    {
      key: "code",
      label: "kode",
      example: "{\"a\":1}"
    }
  ],
  method: "JSON",
  quotedText: true,
  parse: (input) => {
    const code = input.trim()
    if (!code) return null
    const type = /<html|<div|<body|<head|<!DOCTYPE/i.test(code) ? 'html'
      : /^[\[{]/.test(code) ? 'json'
      : /@media|^[#.][\w-]+\s*\{/m.test(code) ? 'css' : 'js'
    return { code, type, indent: 2 }
  }
})
