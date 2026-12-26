// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Steam Profile Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["steamstalk", "stalksteam", "steamprofile"],
  path: "/api/stalker/steam",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
