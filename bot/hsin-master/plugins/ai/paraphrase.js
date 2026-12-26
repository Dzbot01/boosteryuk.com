// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Paraphrase",
  desc: "",
  tag: "ai",
  cmds: ["paraphrase"],
  path: "/api/ai/paraphrase",
  args: [
    {
      key: "text",
      label: "teks",
      example: "halo dunia"
    }
  ],
  quotedText: true,
  parse: (input) => {
    const m = input.match(/^(santai|formal|akademik)\s+([\s\S]+)$/i)
    const text = (m ? m[2] : input).trim()
    return text ? { text, style: m ? m[1].toLowerCase() : 'santai' } : null
  },
  notes: "Gaya: santai (default), formal, atau akademik.",
  example: "formal teks yang ingin diparafrase",
  usage: "[santai|formal|akademik] <teks>"
})
