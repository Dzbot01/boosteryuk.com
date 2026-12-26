// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Webtoon",
  tag: "manga",
  cmds: ["webtoon", "linewebtoon"],
  defaultSub: "home",
  subs: {
    home: {
      path: "/api/manga/webtoon/home",
      keys: []
    },
    jadwal: {
      path: "/api/manga/webtoon/jadwal",
      keys: ["hari"],
      consts: {},
      optional: true,
      label: "hari",
      defaults: {
        hari: "senin"
      }
    }
  }
})
