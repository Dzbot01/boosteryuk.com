// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Cek NSFW",
  desc: "Deteksi konten dewasa pada gambar.",
  tag: "tools",
  cmds: ["cheknsfw", "ceknsfw"],
  path: "/api/tools/cheknsfw",
  args: [],
  method: "FORM",
  fileField: "file",
  input: "image"
})
