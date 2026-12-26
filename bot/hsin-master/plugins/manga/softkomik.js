// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Softkomik",
  tag: "manga",
  cmds: ["softkomik"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/manga/softkomik/search",
      keys: ["query"],
      example: "naruto",
      label: "judul"
    }
  }
})
