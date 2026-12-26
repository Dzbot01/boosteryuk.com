// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Obfuscate Lua",
  desc: "Obfuscate kode Lua.",
  tag: "tools",
  cmds: ["obflua", "luaobf"],
  path: "/api/tools/obf-lua",
  args: [
    {
      key: "code",
      label: "kode Lua",
      example: "print(\"halo\")"
    }
  ],
  method: "JSON",
  quotedText: true
})
