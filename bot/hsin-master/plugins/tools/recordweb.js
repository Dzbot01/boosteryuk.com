// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Record Web",
  desc: "Rekam tampilan sebuah website.",
  tag: "tools",
  cmds: ["recordweb", "record"],
  path: "/api/tools/record",
  args: [
    {
      key: "url",
      label: "link website",
      example: "https://onepay.web.id",
      type: "url"
    }
  ],
  consts: {
    scroll: "true"
  },
  media: "video"
})
