// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "WTR-LAB",
  tag: "novel",
  cmds: ["wtrlab"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/novel/wtrlab/search",
      keys: ["query"],
      example: "reincarnation",
      label: "judul"
    }
  }
})
