// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Sticker Pack",
  desc: "Cari sticker pack.",
  tag: "search",
  cmds: ["stickerpack", "caristiker", "stikerpack"],
  path: "/api/search/sticker-pack",
  args: [
    {
      key: "q",
      label: "kata kunci",
      example: "naruto"
    }
  ],
  consts: {
    page: "1"
  }
})
