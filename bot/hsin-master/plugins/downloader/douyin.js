// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Douyin Downloader",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["douyin", "douyindl"],
  path: "/api/download/douyin",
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
