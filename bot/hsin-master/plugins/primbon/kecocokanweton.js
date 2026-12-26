// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Kecocokan Weton",
  desc: "Cek kecocokan weton dua tanggal lahir.",
  tag: "primbon",
  cmds: ["kecocokanweton", "jodohweton"],
  path: "/api/primbon/kecocokan",
  args: [
    {
      key: "tanggal1",
      label: "tanggal1",
      example: "17-08-1995"
    },
    {
      key: "tanggal2",
      label: "tanggal2",
      example: "20-05-1997"
    }
  ],
  sep: "|"
})
