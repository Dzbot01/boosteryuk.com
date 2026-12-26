// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "WebNovel",
  tag: "novel",
  cmds: ["webnovel"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/novel/webnovel/search",
      keys: ["query"],
      example: "system",
      label: "judul"
    }
  }
})
