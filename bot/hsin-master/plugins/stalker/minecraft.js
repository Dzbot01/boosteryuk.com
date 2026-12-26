// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Minecraft Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["mcstalk", "minecraftstalk", "stalkmc", "mcskin"],
  path: "/api/stalker/minecraft",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
