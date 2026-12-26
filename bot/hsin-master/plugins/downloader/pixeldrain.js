// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "PixelDrain",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["pixeldrain", "pxl", "pxldl"],
  path: "/api/download/pixeldrain",
  args: [
    {
      key: "url",
      label: "link",
      example: "https://contoh.com/...",
      type: "url"
    }
  ],
  media: true
})
