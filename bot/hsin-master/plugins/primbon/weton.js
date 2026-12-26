// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Weton",
  desc: "Cek weton dari tanggal lahir.",
  tag: "primbon",
  cmds: ["weton", "wetonjawa"],
  path: "/api/primbon/weton",
  args: [
    {
      key: "tanggal",
      label: "tanggal",
      example: "17-08-1995"
    }
  ]
})
