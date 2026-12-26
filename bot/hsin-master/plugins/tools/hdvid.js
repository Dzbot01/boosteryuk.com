// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "HD Video",
  desc: "Tingkatkan kualitas video.",
  tag: "tools",
  cmds: ["hdvid", "enhancevid"],
  path: "/api/tools/hdvid",
  args: [],
  method: "FORM",
  fileField: "file",
  input: "video",
  media: "video"
})
