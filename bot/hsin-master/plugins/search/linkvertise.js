// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Linkvertise",
  desc: "Cari link Linkvertise.",
  tag: "search",
  cmds: ["linkvertise"],
  path: "/api/search/linkvertise",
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
