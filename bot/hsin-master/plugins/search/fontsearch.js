// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Font Search",
  desc: "Cari font.",
  tag: "search",
  cmds: ["fontsearch", "carifont", "dafont"],
  path: "/api/search/font-search",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
