// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Image to Video",
  desc: "Ubah gambar menjadi video.",
  tag: "ai",
  cmds: ["img2vid", "imagetovideo"],
  path: "/api/ai/image-to-video",
  args: [],
  method: "FORM",
  fileField: "file",
  input: "image",
  media: "video"
})
