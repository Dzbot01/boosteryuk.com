// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "FreeNovel",
  tag: "novel",
  cmds: ["freenovel"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/novel/freenovel/search",
      keys: ["query"],
      consts: {
        page: 1,
        limit: 10
      },
      example: "romance",
      label: "judul"
    }
  }
})
