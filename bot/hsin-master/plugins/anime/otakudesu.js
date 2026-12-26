// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "Otakudesu",
  tag: "anime",
  cmds: ["otakudesu", "otaku"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/otakudesu/search",
      keys: ["query"],
      example: "bleach",
      label: "judul"
    },
    detail: {
      path: "/api/anime/otakudesu/detail",
      keys: ["slug"],
      label: "slug"
    },
    episode: {
      path: "/api/anime/otakudesu/episode",
      keys: ["slug"],
      label: "slug episode"
    },
    batch: {
      path: "/api/anime/otakudesu/batch",
      keys: ["slug"],
      label: "slug batch"
    },
    genres: {
      path: "/api/anime/otakudesu/genres",
      keys: []
    },
    genre: {
      path: "/api/anime/otakudesu/genre",
      keys: ["genre"],
      pageKey: "page",
      label: "genre [halaman]"
    },
    ongoing: {
      path: "/api/anime/otakudesu/ongoing",
      keys: [],
      pageKey: "page"
    },
    complete: {
      path: "/api/anime/otakudesu/complete",
      keys: [],
      pageKey: "page"
    },
    schedule: {
      path: "/api/anime/otakudesu/schedule",
      keys: ["day"],
      optional: true,
      label: "hari"
    }
  }
})
