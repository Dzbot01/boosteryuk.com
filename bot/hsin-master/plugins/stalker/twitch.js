// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Twitch Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["twitchstalk", "stalktwitch", "twitchprofile"],
  path: "/api/stalker/twitch",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
