// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Qwen AI",
  desc: "Tanya apa saja ke Qwen.",
  tag: "ai",
  cmds: ["qwen"],
  path: "/api/ai/qwen",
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
