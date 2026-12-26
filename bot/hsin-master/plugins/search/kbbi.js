// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "KBBI",
  desc: "Cari arti kata di KBBI.",
  tag: "search",
  cmds: ["kbbi", "artikata"],
  path: "/api/search/kbbi",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
