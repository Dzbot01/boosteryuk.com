// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Lirik",
  desc: "Cari lirik lagu.",
  tag: "search",
  cmds: ["lirik", "liriklagu"],
  path: "/api/search/lirik",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
