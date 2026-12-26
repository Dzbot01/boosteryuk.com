// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "WeTV",
  tag: "streaming",
  cmds: ["wetv"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/wetv/search",
      keys: ["query"],
      example: "love",
      label: "judul"
    }
  }
})
