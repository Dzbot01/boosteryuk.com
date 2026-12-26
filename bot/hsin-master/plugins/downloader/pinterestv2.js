// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Pinterest V2",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["pindlv2", "pinterestv2"],
  path: "/api/download/pinterest-v2",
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
