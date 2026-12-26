// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Edit Image AI",
  desc: "Edit gambar dengan instruksi teks.",
  tag: "ai",
  cmds: ["editimg", "img2img", "editimage"],
  path: "/api/ai-image/edit-image",
  args: [
    {
      key: "prompt",
      label: "instruksi edit",
      example: "jadikan anime jepang"
    }
  ],
  quotedText: true,
  method: "FORM",
  fileField: "media",
  input: "image",
  consts: {
    filename: "image1.jpg"
  },
  media: "image"
})
