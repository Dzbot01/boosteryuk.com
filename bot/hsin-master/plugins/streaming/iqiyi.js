// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "iQIYI",
  tag: "streaming",
  cmds: ["iqiyi", "iq"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/iq-search",
      keys: ["query"],
      consts: {
        type: "all",
        limit: 8
      },
      example: "love",
      label: "judul"
    }
  }
})
