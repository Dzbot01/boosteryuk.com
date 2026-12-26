// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "NovelBin",
  tag: "novel",
  cmds: ["novelbin"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/novel/novelbin/search",
      keys: ["query"],
      example: "martial",
      label: "judul"
    }
  }
})
