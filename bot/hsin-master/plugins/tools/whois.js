// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Whois",
  desc: "Cek data whois domain.",
  tag: "tools",
  cmds: ["whois", "whoislookup"],
  path: "/api/tools/whois",
  args: [
    {
      key: "domain",
      label: "domain",
      example: "example.com"
    }
  ]
})
