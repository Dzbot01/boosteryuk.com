// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Sekolah",
  desc: "Cari data sekolah.",
  tag: "search",
  cmds: ["sekolah", "datasekolah"],
  path: "/api/search/sekolah",
  args: [
    {
      key: "q",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  consts: {
    limit: "7"
  }
})
