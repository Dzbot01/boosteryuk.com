// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "To Cyberpunk (AI)",
  desc: "Ubah gaya gambar dengan AI.",
  tag: "ai",
  cmds: ["tocyberpunk"],
  path: "/api/ai-image/tocyberpunk",
  args: [],
  method: "FORM",
  fileField: "media",
  input: "image",
  media: "image"
})
