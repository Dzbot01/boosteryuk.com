// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "WPS AI",
  desc: "Tanya apa saja ke WPS AI.",
  tag: "ai",
  cmds: ["wpsai"],
  path: "/api/ai/wps-ai",
  args: [
    {
      key: "prompt",
      label: "pertanyaan",
      example: "apa itu black hole?"
    }
  ],
  quotedText: true
})
