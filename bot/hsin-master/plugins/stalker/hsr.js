// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Honkai Star Rail Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["hsrstalk", "stalkhsr", "hsrprofile"],
  path: "/api/stalker/hsr",
  args: [
    {
      key: "uid",
      label: "UID",
      example: "800000000"
    }
  ]
})
