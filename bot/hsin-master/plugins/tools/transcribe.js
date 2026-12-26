// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Transcribe",
  desc: "Ubah suara menjadi teks.",
  tag: "tools",
  cmds: ["transcribe", "voicetotext", "suaraketeks"],
  path: "/api/tools/transcribe",
  args: [],
  method: "FORM",
  fileField: "audio",
  input: "audio"
})
