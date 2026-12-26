// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Fake Free Fire",
  desc: "Buat tampilan lobby Free Fire palsu.",
  tag: "maker",
  cmds: ["fakeff", "fake-ff"],
  path: "/api/canvas/fake-ff",
  args: [
    {
      key: "username",
      label: "username",
      example: "KyuuXd"
    },
    {
      key: "lobby",
      label: "lobby 1-30",
      example: "11",
      type: "number"
    }
  ],
  sep: "|"
})
