// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "NontonAnimeID",
  tag: "anime",
  cmds: ["nontonanimeid", "nontonanime"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/nontonanimeid/search",
      keys: ["query"],
      example: "jujutsu kaisen",
      label: "judul"
    },
    detail: {
      path: "/api/anime/nontonanimeid/detail",
      keys: ["url"],
      label: "link"
    },
    stream: {
      path: "/api/anime/nontonanimeid/stream",
      keys: ["url"],
      label: "link episode"
    },
    genres: {
      path: "/api/anime/nontonanimeid/genres",
      keys: []
    },
    ongoing: {
      path: "/api/anime/nontonanimeid/ongoing",
      keys: [],
      pageKey: "page"
    },
    popular: {
      path: "/api/anime/nontonanimeid/popular",
      keys: [],
      pageKey: "page"
    },
    schedule: {
      path: "/api/anime/nontonanimeid/schedule",
      keys: []
    }
  }
})
