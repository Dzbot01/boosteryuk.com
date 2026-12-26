// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Keikomik",
  tag: "manga",
  cmds: ["keikomik"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/manga/keikomik/search",
      keys: ["query"],
      example: "one piece",
      label: "judul"
    },
    detail: {
      path: "/api/manga/keikomik/detail",
      keys: ["slug"],
      label: "slug"
    }
  }
})
