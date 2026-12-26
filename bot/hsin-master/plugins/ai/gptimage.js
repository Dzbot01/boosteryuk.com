// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "GPT Image",
  desc: "Buat gambar dari deskripsi teks.",
  tag: "ai",
  cmds: ["gptimage"],
  path: "/api/ai-image/gpt-image",
  args: [
    {
      key: "prompt",
      label: "pertanyaan",
      example: "apa itu black hole?"
    }
  ],
  quotedText: true,
  media: "image"
})
