// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Two Buttons Meme",
  desc: "Buat meme dua tombol.",
  tag: "maker",
  cmds: ["twobuttons", "duatombol"],
  path: "/api/meme/meme-twobuttons",
  args: [
    {
      key: "teks1",
      label: "teks1",
      example: "tidur"
    },
    {
      key: "teks2",
      label: "teks2",
      example: "ngerjain tugas"
    },
    {
      key: "teks3",
      label: "teks bawah",
      example: "bingung"
    }
  ],
  sep: "|"
})
