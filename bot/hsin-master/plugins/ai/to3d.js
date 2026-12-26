// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "To 3D (AI)",
  desc: "Ubah gaya gambar dengan AI.",
  tag: "ai",
  cmds: ["to3d"],
  path: "/api/ai-image/to3d",
  args: [],
  method: "FORM",
  fileField: "media",
  input: "image",
  media: "image"
})
