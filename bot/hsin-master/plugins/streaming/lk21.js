// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "LK21",
  tag: "streaming",
  cmds: ["lk21", "film21", "layarkaca21"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/lk21/search",
      keys: ["query"],
      consts: {
        page: 1
      },
      example: "avengers",
      label: "judul"
    },
    detail: {
      path: "/api/streaming/lk21/detail",
      keys: ["url"],
      label: "link"
    },
    stream: {
      path: "/api/streaming/lk21/stream",
      keys: ["url"],
      label: "link"
    }
  }
})
