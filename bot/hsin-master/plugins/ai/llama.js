// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Llama AI",
  desc: "Tanya apa saja ke Llama.",
  tag: "ai",
  cmds: ["llama"],
  path: "/api/ai/llama",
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
