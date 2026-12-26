// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "DongWorld",
  tag: "anime",
  cmds: ["dongworld"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/dongworld/search",
      keys: ["query"],
      example: "soul land",
      label: "judul"
    }
  }
})
