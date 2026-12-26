// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Apple Music Search",
  desc: "Cari lagu di Apple Music.",
  tag: "search",
  cmds: ["applesearch", "applemusic", "applesearchmusic"],
  path: "/api/music/apple-search",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
