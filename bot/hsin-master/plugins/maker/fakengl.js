// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Fake NGL",
  desc: "Buat tampilan pesan NGL.",
  tag: "maker",
  cmds: ["fakengl", "ngl"],
  path: "/api/canvas/fake-ngl",
  args: [
    {
      key: "text",
      label: "pesan",
      example: "halo dunia"
    }
  ]
})
