// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Alight Motion Finder",
  desc: "Cari preset dari link Alight Motion.",
  tag: "tools",
  cmds: ["amfind", "findam"],
  path: "/api/tools/amfind",
  args: [
    {
      key: "url",
      label: "link Alight Motion",
      example: "http://alight.link/xxxx",
      type: "url"
    }
  ]
})
