// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Fake Mobile Legends",
  desc: "Buat kartu profil Mobile Legends.",
  tag: "maker",
  cmds: ["fakeml", "fake-ml"],
  path: "/api/canvas/fake-ml",
  args: [
    {
      key: "username",
      label: "username",
      example: "Hsin"
    },
    {
      key: "rank",
      label: "rank",
      example: "mythic"
    },
    {
      key: "border",
      label: "border 1-16",
      example: "5",
      default: "0"
    },
    {
      key: "avatar",
      label: "link avatar",
      optional: true
    }
  ],
  sep: "|"
})
