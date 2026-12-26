// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "NIK",
  desc: "Baca informasi dari nomor NIK.",
  tag: "tools",
  cmds: ["ceknik", "nik"],
  path: "/api/tools/nik",
  args: [
    {
      key: "nik",
      label: "NIK",
      example: "3201010101010001"
    }
  ]
})
