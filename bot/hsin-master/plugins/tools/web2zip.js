// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Web to ZIP",
  desc: "Unduh website sebagai ZIP.",
  tag: "tools",
  cmds: ["web2zip"],
  path: "/api/tools/web2zip",
  args: [
    {
      key: "url",
      label: "link website",
      example: "https://onepay.web.id",
      type: "url"
    }
  ],
  method: "JSON",
  consts: {
    rename_assets: true,
    save_structure: true
  }
})
