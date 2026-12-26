// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "TikTok Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["tiktokstalkv2", "ttstalkv2", "tiktokv2"],
  path: "/api/stalker/tiktok-v2",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
