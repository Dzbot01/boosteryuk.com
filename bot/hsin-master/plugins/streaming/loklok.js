// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "LokLok",
  tag: "streaming",
  cmds: ["loklok"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/streaming/loklok/search",
      keys: ["query"],
      example: "love",
      label: "judul"
    },
    episodes: {
      path: "/api/streaming/loklok/episodes",
      keys: ["id"],
      label: "id"
    }
  }
})
