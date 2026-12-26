// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "GitHub Stalk",
  desc: "Lihat profil publik.",
  tag: "stalker",
  cmds: ["githubstalk", "ghstalk"],
  path: "/api/stalker/github",
  args: [
    {
      key: "username",
      label: "username",
      example: "username"
    }
  ]
})
