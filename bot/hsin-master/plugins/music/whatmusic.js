// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzCatalog } from '../../utils/kyzzz.js'

export default kyzzzCatalog({
  title: "WhatMusic",
  tag: "music",
  cmds: ["whatmusic", "wmsearch"],
  defaultSub: "search",
  subs: {
    search: {
      path: "/api/music/whatmusic/search",
      keys: ["q", "query"],
      example: "yoasobi",
      label: "judul / artis"
    },
    track: {
      path: "/api/music/whatmusic/track",
      keys: ["id", "url", "q"],
      label: "id / link"
    },
    isrc: {
      path: "/api/music/whatmusic/isrc",
      keys: ["isrc", "q"],
      label: "kode ISRC"
    }
  }
})
