// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "TikTok Repost Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["ttrepost", "tiktokrepost"],
  path: "/api/stalker/tiktok-repost",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ],
  consts: {
    semua: "false"
  }
})
