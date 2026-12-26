// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Free Fire Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["freefire", "ffstalk", "stalkff"],
  path: "/api/stalker/freefire",
  args: [
    {
      key: "id",
      label: "ID",
      example: "123456789"
    }
  ]
})
