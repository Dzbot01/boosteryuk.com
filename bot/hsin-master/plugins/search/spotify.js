// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Spotify Search",
  desc: "Cari lagu di Spotify.",
  tag: "search",
  cmds: ["spotify", "spotisearch"],
  path: "/api/music/spotify/search",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
