// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Hari Baik",
  desc: "Cari hari baik untuk sebuah keperluan.",
  tag: "primbon",
  cmds: ["haribaik"],
  path: "/api/primbon/haribaik",
  args: [
    {
      key: "keperluan",
      label: "keperluan",
      example: "pindah rumah"
    },
    {
      key: "mulai",
      label: "tanggal mulai",
      example: "01-12-2026"
    }
  ],
  sep: "|"
})
