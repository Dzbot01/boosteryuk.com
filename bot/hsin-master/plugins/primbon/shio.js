// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Shio",
  desc: "Cek shio dari tahun lahir.",
  tag: "primbon",
  cmds: ["shio"],
  path: "/api/primbon/shio",
  args: [
    {
      key: "tahun",
      label: "tahun",
      example: "1998"
    }
  ]
})
