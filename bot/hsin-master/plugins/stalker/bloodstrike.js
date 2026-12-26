// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Blood Strike Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["bloodstrike", "stalkbloodstrike"],
  path: "/api/stalker/bloodstrike",
  args: [
    {
      key: "id",
      label: "ID",
      example: "123456789"
    }
  ]
})
