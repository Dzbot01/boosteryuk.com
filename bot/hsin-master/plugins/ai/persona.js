// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Persona AI",
  desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
  tag: "ai",
  cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
  path: (command) => `/api/ai/${command.toLowerCase()}`,
  args: [
    {
      key: "message",
      label: "pesan",
      example: "halo"
    }
  ],
  quotedText: true,
  extra: (m) => ({ session: m.sender })
})
