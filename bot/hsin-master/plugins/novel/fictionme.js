// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "FictionMe",
  tag: "novel",
  cmds: ["fictionme", "carinovel"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/novel/fictionme/search",
      keys: ["query"],
      example: "love",
      label: "judul"
    },
    detail: {
      path: "/api/novel/fictionme/detail",
      keys: ["slug"],
      label: "slug"
    }
  }
})
