// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Nano Banana",
  desc: "Buat gambar dari deskripsi teks.",
  tag: "ai",
  cmds: ["nanobanana", "nanobananai"],
  path: "/api/ai-image/nano-banana",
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
