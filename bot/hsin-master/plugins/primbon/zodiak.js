// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Zodiak",
  desc: "Cek zodiak dari tanggal lahir.",
  tag: "primbon",
  cmds: ["zodiak", "ramalanzodiak"],
  path: "/api/primbon/zodiak",
  args: [
    {
      key: "tanggal",
      label: "tanggal",
      example: "17-08-1995"
    }
  ]
})
