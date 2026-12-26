// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Antara News",
  desc: "Berita terbaru dari Antara.",
  tag: "news",
  cmds: ["antara", "antaranews", "beritaantara"],
  path: "/api/news/antara",
  args: [
    {
      key: "kategori",
      label: "kategori",
      example: "terkini",
      optional: true,
      default: "terkini"
    }
  ],
  consts: {
    limit: 7
  }
})
