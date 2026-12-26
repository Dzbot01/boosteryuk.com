// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Ramalan",
  desc: "Ramalan berdasarkan tanggal lahir dan zodiak.",
  tag: "primbon",
  cmds: ["ramalannasib", "nasibku"],
  path: "/api/primbon/ramalan",
  args: [
    {
      key: "tanggal",
      label: "tanggal",
      example: "17-08-1995"
    },
    {
      key: "zodiak",
      label: "zodiak",
      example: "leo"
    }
  ],
  sep: "|"
})
