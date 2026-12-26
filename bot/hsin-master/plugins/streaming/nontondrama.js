// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "NontonDrama",
  tag: "streaming",
  cmds: ["nontondrama"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/nontondrama/search",
      keys: ["query"],
      example: "drama korea",
      label: "judul"
    },
    stream: {
      path: "/api/streaming/nontondrama/stream",
      keys: ["slug"],
      label: "slug"
    }
  }
})
