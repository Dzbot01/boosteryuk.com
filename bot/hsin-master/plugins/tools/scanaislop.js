// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Scan AI Slop",
  desc: "Deteksi tulisan buatan AI.",
  tag: "tools",
  cmds: ["scanaislop", "aislop", "scanaipslop"],
  path: "/api/tools/scan-ai-slop",
  args: [
    {
      key: "text",
      label: "teks yang dicek",
      example: "halo dunia"
    }
  ],
  quotedText: true,
  parse: (input) => (input.trim() ? { text: input.trim(), q: input.trim() } : null)
})
