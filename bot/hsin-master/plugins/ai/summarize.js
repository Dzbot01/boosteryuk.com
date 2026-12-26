// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Summarize",
  desc: "Ringkas teks panjang.",
  tag: "ai",
  cmds: ["summarize"],
  path: "/api/ai/summarize",
  args: [
    {
      key: "text",
      label: "teks",
      example: "halo dunia"
    }
  ],
  quotedText: true
})
