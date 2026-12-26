// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Resep",
  desc: "Cari resep masakan.",
  tag: "search",
  cmds: ["resep", "resepmasak", "cariresep"],
  path: "/api/search/resep",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  consts: {
    page: "1"
  }
})
