// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Web to APK",
  desc: "Ubah website menjadi APK.",
  tag: "tools",
  cmds: ["web2apk"],
  path: "/api/tools/web2apk",
  args: [
    {
      key: "url",
      label: "link website",
      example: "https://onepay.web.id",
      type: "url"
    }
  ],
  method: "JSON"
})
