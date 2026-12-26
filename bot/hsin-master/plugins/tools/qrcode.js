// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "QR Code",
  desc: "Buat QR code dari teks.",
  tag: "tools",
  cmds: ["qrcode", "qr"],
  path: "/api/tools/qrcode",
  args: [
    {
      key: "text",
      label: "teks",
      example: "https://onepay.web.id"
    }
  ]
})
