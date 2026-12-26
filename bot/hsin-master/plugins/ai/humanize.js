// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Humanize Text",
  desc: "Ubah teks AI menjadi terdengar lebih manusiawi.",
  tag: "ai",
  cmds: ["humanize", "humanizetext"],
  path: "/api/ai/humanize-text",
  args: [
    {
      key: "text",
      label: "teks",
      example: "halo dunia"
    }
  ],
  quotedText: true
})
