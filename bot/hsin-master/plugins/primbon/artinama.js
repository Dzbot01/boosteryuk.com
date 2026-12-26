// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Arti Nama",
  desc: "Cari arti sebuah nama.",
  tag: "primbon",
  cmds: ["artinama", "namaku"],
  path: "/api/primbon/artinama",
  args: [
    {
      key: "nama",
      label: "nama",
      example: "Budi"
    }
  ]
})
