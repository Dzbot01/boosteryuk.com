// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Kurs",
  desc: "Cek kurs ke Rupiah.",
  tag: "tools",
  cmds: ["kurs"],
  path: "/api/tools/kurs",
  args: [
    {
      key: "from",
      label: "mata uang",
      example: "USD"
    }
  ],
  consts: {
    to: "IDR",
    amount: "1"
  }
})
