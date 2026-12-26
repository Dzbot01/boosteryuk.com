// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "AniWaves",
  tag: "anime",
  cmds: ["aniwaves"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/anime/aniwaves/search",
      keys: ["keyword"],
      example: "one piece",
      label: "judul"
    },
    detail: {
      path: "/api/anime/aniwaves/detail",
      keys: ["slug"],
      label: "slug"
    },
    episodes: {
      path: "/api/anime/aniwaves/episodes",
      keys: ["id"],
      label: "id"
    },
    stream: {
      path: "/api/anime/aniwaves/stream",
      keys: ["id"],
      label: "id episode"
    },
    genres: {
      path: "/api/anime/aniwaves/genres",
      keys: []
    },
    genre: {
      path: "/api/anime/aniwaves/genre",
      keys: ["genre"],
      pageKey: "page",
      label: "genre [halaman]"
    },
    schedule: {
      path: "/api/anime/aniwaves/schedule",
      keys: []
    }
  }
})
