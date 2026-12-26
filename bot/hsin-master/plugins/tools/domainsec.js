// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Domain Security",
  desc: "Cek keamanan domain.",
  tag: "tools",
  cmds: ["domainsec", "cekdomain"],
  path: "/api/tools/domain-security",
  args: [
    {
      key: "domain",
      label: "domain",
      example: "example.com"
    }
  ]
})
