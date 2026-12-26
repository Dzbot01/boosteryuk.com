// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Bioskop",
  desc: "Daftar film yang sedang tayang.",
  tag: "search",
  cmds: ["bioskop", "jadwalbioskop", "cinema21", "xxi"],
  path: "/api/search/bioskop",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  consts: {
    category: "now-playing"
  }
})
