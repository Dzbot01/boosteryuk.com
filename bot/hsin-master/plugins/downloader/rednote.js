// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "RedNote Downloader",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["rednote", "xiaohongshu", "xhsdl"],
  path: "/api/download/rednote",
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
