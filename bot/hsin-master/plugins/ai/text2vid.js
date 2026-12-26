// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Text to Video",
  desc: "Buat video dari deskripsi teks.",
  tag: "ai",
  cmds: ["text2vid", "t2v"],
  path: "/api/ai/text2vid",
  args: [
    {
      key: "prompt",
      label: "pertanyaan",
      example: "kucing berlari di taman"
    }
  ],
  consts: {
    ratio: "16:9",
    sound: "true"
  },
  media: "video"
})
