// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Chess.com Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["chessstalk", "stalkchess", "chessprofile"],
  path: "/api/stalker/chess",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
