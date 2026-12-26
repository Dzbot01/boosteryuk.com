// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "MyAnimeList",
  tag: "anime",
  cmds: ["mal", "myanimelist"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/mal/search",
      keys: ["query"],
      example: "naruto",
      label: "judul"
    },
    detail: {
      path: "/api/anime/mal/detail",
      keys: ["id"],
      label: "id anime"
    },
    manga: {
      path: "/api/anime/mal/manga-detail",
      keys: ["id"],
      label: "id manga"
    },
    top: {
      path: "/api/anime/mal/top",
      keys: ["type"],
      optional: true,
      label: "tipe"
    },
    "top-manga": {
      path: "/api/anime/mal/top-manga",
      keys: ["type"],
      optional: true,
      label: "tipe"
    },
    season: {
      path: "/api/anime/mal/season",
      keys: []
    },
    random: {
      path: "/api/anime/mal/random",
      keys: []
    },
    schedule: {
      path: "/api/anime/mal/schedule",
      keys: ["day"],
      optional: true,
      label: "hari"
    }
  }
})
