// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "DramaBox",
  tag: "streaming",
  cmds: ["dramabox", "dbox"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/dramabox/search",
      keys: ["q", "query"],
      example: "cinta",
      label: "judul"
    },
    detail: {
      path: "/api/streaming/dramabox/detail",
      keys: ["id", "bookId", "url"],
      label: "id"
    },
    stream: {
      path: "/api/streaming/dramabox/stream",
      keys: ["id", "url"],
      label: "id"
    }
  }
})
