// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Reverse Image",
  desc: "Cari sumber sebuah gambar dari link.",
  tag: "search",
  cmds: ["reverseimage", "carigambar", "imagesearch"],
  path: "/api/search/reverse-image",
  args: [
    {
      key: "url",
      label: "link gambar",
      example: "https://contoh.com/...",
      type: "url"
    }
  ],
  consts: {
    page: "1"
  }
})
