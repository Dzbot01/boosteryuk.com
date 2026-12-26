// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Discord Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["discordstalk", "dcstalk"],
  path: "/api/stalker/discord",
  args: [
    {
      key: "id",
      label: "ID",
      example: "123456789"
    }
  ]
})
