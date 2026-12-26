// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Samehadaku",
  tag: "anime",
  cmds: ["samehadaku", "samehada"],
  defaultSub: "home",
  subs: {
    home: {
      path: "/api/anime/samehadaku/home",
      keys: []
    },
    list: {
      path: "/api/anime/samehadaku/list",
      keys: []
    },
    detail: {
      path: "/api/anime/samehadaku/detail",
      keys: ["url"],
      label: "link"
    },
    episode: {
      path: "/api/anime/samehadaku/episode",
      keys: ["url"],
      label: "link episode"
    },
    batch: {
      path: "/api/anime/samehadaku/batch",
      keys: ["url"],
      label: "link batch"
    },
    schedule: {
      path: "/api/anime/samehadaku/schedule",
      keys: ["day"],
      optional: true,
      label: "hari"
    }
  }
})
