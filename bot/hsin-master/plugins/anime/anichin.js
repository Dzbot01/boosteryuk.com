// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Anichin",
  tag: "anime",
  cmds: ["anichin", "donghua"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/anichin/search",
      keys: ["query"],
      example: "solo leveling",
      label: "judul"
    },
    detail: {
      path: "/api/anime/anichin/detail",
      keys: ["url"],
      label: "link"
    }
  }
})
