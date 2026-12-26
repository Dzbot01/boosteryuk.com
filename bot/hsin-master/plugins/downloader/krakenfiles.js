// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "KrakenFiles",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["krakenfiles", "kraken", "krakendl"],
  path: "/api/download/krakenfiles",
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
