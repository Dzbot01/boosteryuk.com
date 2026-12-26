// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Remove Background",
  desc: "Hapus latar belakang gambar.",
  tag: "tools",
  cmds: ["removebg", "nobg", "hapusbg"],
  path: "/api/tools/remove-bg",
  args: [],
  method: "FORM",
  fileField: "image",
  input: "image",
  media: "image"
})
