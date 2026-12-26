// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Anime Quotes",
  desc: "Cari kutipan anime.",
  tag: "search",
  cmds: ["animequotes", "carianimequotes"],
  path: "/api/search/animequotes",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
