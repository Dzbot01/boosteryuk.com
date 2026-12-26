// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Temp Mail Inbox",
  desc: "Lihat kotak masuk email sementara dari !tempmail.",
  tag: "tools",
  cmds: ["tempmailinbox", "inbox"],
  path: "/api/tools/temp-mail/inbox",
  args: [
    {
      key: "email",
      label: "email",
      example: "abc@mail.com"
    },
    {
      key: "token",
      label: "token",
      example: "token"
    }
  ],
  sep: " "
})
