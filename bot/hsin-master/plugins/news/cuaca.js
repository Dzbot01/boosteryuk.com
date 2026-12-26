// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Cuaca",
  desc: "Cek cuaca sebuah kota.",
  tag: "news",
  cmds: ["cuaca", "infocuaca", "weather"],
  path: "/api/news/cuaca",
  args: [
    {
      key: "kota",
      label: "kota",
      example: "Jakarta"
    }
  ]
})
