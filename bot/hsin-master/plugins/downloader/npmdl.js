// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "NPM Download",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["npmdl", "npmdownload"],
  path: "/api/download/npm",
  args: [
    {
      key: "url",
      label: "nama paket / link npm",
      example: "axios",
      type: null
    }
  ],
  media: true
})
