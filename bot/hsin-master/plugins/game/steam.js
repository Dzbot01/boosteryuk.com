// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Steam",
  tag: "game",
  cmds: ["steam"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/game/steam/search",
      keys: ["query"],
      example: "elden ring",
      label: "judul game"
    },
    detail: {
      path: "/api/game/steam/detail",
      keys: ["url"],
      label: "link game"
    },
    specials: {
      path: "/api/game/steam/specials",
      keys: []
    },
    "top-sellers": {
      path: "/api/game/steam/top-sellers",
      keys: []
    }
  }
})
