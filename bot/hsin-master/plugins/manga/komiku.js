// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Komiku",
  tag: "manga",
  cmds: ["komiku", "carikomik"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/manga/komiku/search",
      keys: ["query"],
      example: "solo leveling",
      label: "judul"
    },
    detail: {
      path: "/api/manga/komiku/detail",
      keys: ["slug"],
      label: "slug"
    }
  }
})
