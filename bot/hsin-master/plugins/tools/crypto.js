// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Crypto",
  desc: "Cek harga crypto.",
  tag: "tools",
  cmds: ["crypto"],
  path: "/api/tools/crypto",
  args: [
    {
      key: "coin",
      label: "coin",
      example: "bitcoin"
    }
  ]
})
