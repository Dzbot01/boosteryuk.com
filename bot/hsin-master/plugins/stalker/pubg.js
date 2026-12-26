// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "PUBG Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["pubg", "pubgstalk", "stalkpubg"],
  path: "/api/stalker/pubg",
  args: [
    {
      key: "id",
      label: "ID",
      example: "123456789"
    }
  ]
})
