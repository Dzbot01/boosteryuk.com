// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Dracinema",
  tag: "streaming",
  cmds: ["dracinema", "dramakorea"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/dracinema/search",
      keys: ["query"],
      example: "cinta",
      label: "judul"
    },
    stream: {
      path: "/api/streaming/dracinema/stream",
      keys: ["url"],
      label: "link"
    }
  }
})
