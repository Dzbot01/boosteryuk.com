// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Chord",
  desc: "Cari chord lagu.",
  tag: "search",
  cmds: ["chord", "kuncigitar", "chordgitar"],
  path: "/api/search/chord",
  args: [
    {
      key: "query",
      label: "kata kunci",
      example: "naruto"
    }
  ]
})
