// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "MangaDex",
  tag: "manga",
  cmds: ["mangadex"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/manga/mangadex/search",
      keys: ["query"],
      example: "berserk",
      label: "judul"
    },
    detail: {
      path: "/api/manga/mangadex/detail",
      keys: ["id"],
      label: "id"
    }
  }
})
