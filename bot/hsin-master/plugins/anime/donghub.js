// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "DongHub",
  tag: "anime",
  cmds: ["donghub"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/donghub/search",
      keys: ["query"],
      example: "battle through the heavens",
      label: "judul"
    },
    detail: {
      path: "/api/anime/donghub/detail",
      keys: ["url"],
      label: "link"
    },
    episode: {
      path: "/api/anime/donghub/episode",
      keys: ["url"],
      label: "link episode"
    },
    genres: {
      path: "/api/anime/donghub/genres",
      keys: []
    },
    genre: {
      path: "/api/anime/donghub/genre",
      keys: ["slug"],
      pageKey: "page",
      label: "slug [halaman]"
    },
    home: {
      path: "/api/anime/donghub/home",
      keys: []
    },
    schedule: {
      path: "/api/anime/donghub/schedule",
      keys: []
    }
  }
})
