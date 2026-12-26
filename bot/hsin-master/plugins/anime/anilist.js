// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "AniList",
  tag: "anime",
  cmds: ["anilist"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/anilist/search",
      keys: ["query"],
      example: "naruto",
      label: "judul"
    },
    detail: {
      path: "/api/anime/anilist/detail",
      keys: ["url"],
      label: "link"
    },
    populer: {
      path: "/api/anime/anilist/populer",
      keys: []
    }
  }
})
