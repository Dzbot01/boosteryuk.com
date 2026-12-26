// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "JS Obfuscator",
  desc: "Obfuscate kode JavaScript.",
  tag: "tools",
  cmds: ["obfuscate"],
  path: "/api/tools/js-obfuscator",
  args: [
    {
      key: "code",
      label: "kode JS",
      example: "console.log(1)"
    }
  ],
  method: "JSON",
  quotedText: true,
  parse: (input) => {
    const m = input.match(/^(?:--level\s+|--)?(low|medium|high)\s+([\s\S]+)$/i)
    const code = (m ? m[2] : input).trim()
    return code ? { code, level: m ? m[1].toLowerCase() : 'medium' } : null
  },
  notes: "Tanpa level, dipakai medium.",
  usage: "[low|medium|high] <kode JS>"
})
