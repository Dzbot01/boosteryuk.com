// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "OCR",
  desc: "Baca teks dari gambar.",
  tag: "tools",
  cmds: ["ocr", "imagetotext"],
  path: "/api/tools/ocr",
  args: [],
  method: "FORM",
  fileField: "file",
  input: "image"
})
