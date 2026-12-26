// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "QR to Text",
  desc: "Baca isi QR dari link gambar.",
  tag: "tools",
  cmds: ["qr2text", "readqr"],
  path: "/api/tools/qr2text",
  args: [
    {
      key: "url",
      label: "link gambar QR",
      example: "https://contoh.com/...",
      type: "url"
    }
  ]
})
