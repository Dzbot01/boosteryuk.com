// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Ritual",
  desc: "Cari ritual berdasarkan jenisnya.",
  tag: "primbon",
  cmds: ["ritualprimbon", "ritual"],
  path: "/api/primbon/ritual",
  args: [
    {
      key: "jenis",
      label: "jenis",
      example: "pindah rumah"
    }
  ]
})
