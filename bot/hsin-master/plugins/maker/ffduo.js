// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "FF Duo",
  desc: "Buat gambar duo Free Fire.",
  tag: "maker",
  cmds: ["ffduo", "fakeffduo"],
  path: "/api/canvas/ffduo",
  args: [
    {
      key: "user1",
      label: "user1",
      example: "Budi"
    },
    {
      key: "user2",
      label: "user2",
      example: "Ani"
    },
    {
      key: "template",
      label: "template 1-11",
      optional: true,
      type: "number"
    }
  ],
  sep: "|"
})
