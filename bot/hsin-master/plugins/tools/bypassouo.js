// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Bypass Ouo",
  desc: "Buka link ouo.io yang disingkat.",
  tag: "tools",
  cmds: ["bypassouo", "ouobypass"],
  path: "/api/bypass/ouo",
  args: [
    {
      key: "url",
      label: "link",
      example: "https://contoh.com/...",
      type: "url"
    }
  ],
  media: false
})
