// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Genshin Impact Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["genshin", "genshinstalk", "stalkgenshin"],
  path: "/api/stalker/gensin",
  args: [
    {
      key: "uid",
      label: "UID",
      example: "800000000"
    }
  ]
})
