// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Wikipedia",
  desc: "Cari artikel Wikipedia.",
  tag: "search",
  cmds: ["wiki", "wikipedia"],
  path: "/api/search/wikipedia",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
