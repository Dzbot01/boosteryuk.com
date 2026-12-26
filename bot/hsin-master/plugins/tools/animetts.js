// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Anime TTS",
  desc: "Ubah teks menjadi suara karakter anime.",
  tag: "tools",
  cmds: ["animetts", "ttsanime"],
  path: "/api/audio/anime-tts",
  args: [
    {
      key: "text",
      label: "teks",
      example: "halo semuanya"
    },
    {
      key: "character",
      label: "karakter",
      optional: true
    }
  ],
  sep: "|",
  media: "audio"
})
