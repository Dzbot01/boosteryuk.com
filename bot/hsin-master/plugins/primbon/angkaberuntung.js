// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Angka Beruntung",
  desc: "Hitung angka beruntung dari nama dan tanggal lahir.",
  tag: "primbon",
  cmds: ["angkaberuntung", "nomorhoki"],
  path: "/api/primbon/angkaberuntung",
  args: [
    {
      key: "nama",
      label: "nama",
      example: "Budi"
    },
    {
      key: "tanggal",
      label: "tanggal",
      example: "17-08-1995"
    }
  ],
  sep: "|"
})
