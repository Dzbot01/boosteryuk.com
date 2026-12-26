// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "To Lego (AI)",
  desc: "Ubah gaya gambar dengan AI.",
  tag: "ai",
  cmds: ["tolego"],
  path: "/api/ai-image/tolego",
  args: [],
  method: "FORM",
  fileField: "media",
  input: "image",
  media: "image"
})
