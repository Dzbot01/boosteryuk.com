// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "ChatEverywhere AI",
  desc: "Tanya apa saja ke ChatEverywhere.",
  tag: "ai",
  cmds: ["chateverywhere", "ce"],
  path: "/api/ai/chateverywhere",
  args: [
    {
      key: "prompt",
      label: "pertanyaan",
      example: "apa itu black hole?"
    }
  ],
  quotedText: true,
  media: false
})
