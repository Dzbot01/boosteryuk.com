// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Hash",
  desc: "Buat hash dari teks.",
  tag: "tools",
  cmds: ["hash", "hasher"],
  path: "/api/tools/hash",
  args: [
    {
      key: "text",
      label: "teks",
      example: "md5 halo"
    }
  ],
  method: "JSON",
  parse: (input) => {
    const m = input.match(/^(md5|sha1|sha224|sha256|sha384|sha512)\s+([\s\S]+)$/i)
    const text = (m ? m[2] : input).trim()
    return text ? { text, algorithm: m ? m[1].toLowerCase() : 'md5' } : null
  },
  notes: "Tanpa algoritma, dipakai md5.",
  usage: "[md5|sha1|sha256|sha512] <teks>"
})
