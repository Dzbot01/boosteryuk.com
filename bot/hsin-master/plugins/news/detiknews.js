// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Detik News",
  desc: "Berita terbaru dari Detik.",
  tag: "news",
  cmds: ["detiknews", "detik"],
  path: "/api/news/detik-news",
  args: [],
  consts: {
    limit: "8"
  }
})
