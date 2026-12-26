// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "EXIF",
  desc: "Baca metadata gambar dari link.",
  tag: "tools",
  cmds: ["exif"],
  path: "/api/tools/exif",
  args: [
    {
      key: "url",
      label: "link gambar",
      example: "https://contoh.com/...",
      type: "url"
    }
  ]
})
