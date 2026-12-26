// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "To Anime (AI)",
  desc: "Ubah gaya gambar dengan AI.",
  tag: "ai",
  cmds: ["toanime"],
  path: "/api/ai-image/toanime",
  args: [],
  method: "FORM",
  fileField: "media",
  input: "image",
  media: "image"
})
