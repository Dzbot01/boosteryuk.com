// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "YouTube Channel Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["ytstalk", "youtubestalk", "stalkyt", "ytchannel"],
  path: "/api/stalker/youtube",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
