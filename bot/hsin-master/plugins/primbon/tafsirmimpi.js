// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Tafsir Mimpi",
  desc: "Cari tafsir mimpi.",
  tag: "primbon",
  cmds: ["tafsirmimpi", "mimpi"],
  path: "/api/primbon/tafsirmimpi",
  args: [
    {
      key: "kata",
      label: "kata",
      example: "ular"
    }
  ]
})
