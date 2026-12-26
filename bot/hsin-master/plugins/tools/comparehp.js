// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Compare HP",
  desc: "Bandingkan dua perangkat.",
  tag: "tools",
  cmds: ["comparehp", "komparasi"],
  path: "/api/tools/compare-device",
  args: [
    {
      key: "hp1",
      label: "perangkat 1",
      example: "iphone 15"
    },
    {
      key: "hp2",
      label: "perangkat 2",
      example: "galaxy s24"
    }
  ],
  sep: "|"
})
