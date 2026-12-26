// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Jarvis Meme",
  desc: "Buat meme Jarvis.",
  tag: "maker",
  cmds: ["jarvis", "jarvismeme"],
  path: "/api/meme/jarvis",
  args: [
    {
      key: "text",
      label: "teks",
      example: "halo dunia"
    }
  ]
})
