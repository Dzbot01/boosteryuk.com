// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "HappyMod Search",
  desc: "Cari aplikasi mod di HappyMod.",
  tag: "downloader",
  cmds: ["happymod"],
  path: "/api/search/happymod",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  media: false
})
