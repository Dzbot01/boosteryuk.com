// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Currency",
  desc: "Konversi mata uang.",
  tag: "tools",
  cmds: ["currency"],
  path: "/api/tools/currency",
  args: [
    {
      key: "from",
      label: "asal",
      example: "USD"
    },
    {
      key: "to",
      label: "tujuan",
      optional: true,
      default: "IDR"
    },
    {
      key: "amount",
      label: "jumlah",
      optional: true,
      default: "1",
      type: "number"
    }
  ],
  consts: {
    to: "IDR",
    amount: "1"
  },
  sep: " "
})
