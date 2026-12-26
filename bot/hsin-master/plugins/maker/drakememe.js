// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Drake Meme",
  desc: "Buat meme Drake dengan dua teks.",
  tag: "maker",
  cmds: ["drakememe", "drake"],
  path: "/api/meme/meme-drake",
  args: [
    {
      key: "teks1",
      label: "teks atas",
      example: "belajar"
    },
    {
      key: "teks2",
      label: "teks bawah",
      example: "main game"
    }
  ],
  sep: "|"
})
