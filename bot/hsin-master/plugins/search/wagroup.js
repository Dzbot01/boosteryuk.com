// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "WA Group",
  desc: "Cari grup WhatsApp.",
  tag: "search",
  cmds: ["wagroup", "carigrup", "carigc"],
  path: "/api/search/wa-group",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  consts: {
    limit: "7"
  }
})
