// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Spotify Download",
  desc: "Unduh dari link yang diberikan.",
  tag: "downloader",
  cmds: ["spotifydl", "spotdl"],
  path: "/api/music/spotify/download",
  args: [
    {
      key: "url",
      label: "link",
      example: "https://contoh.com/...",
      type: "url"
    }
  ],
  media: "audio"
})
