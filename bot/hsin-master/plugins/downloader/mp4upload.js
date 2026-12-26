// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Mp4Upload",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["mp4upload", "mp4u", "mp4uploaddl"],
  path: "/api/download/mp4upload",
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
