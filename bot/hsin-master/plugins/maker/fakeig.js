// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Fake Instagram",
  desc: "Buat tampilan profil Instagram.",
  tag: "maker",
  cmds: ["fakeig", "fakeigprofile", "fakeinstagram"],
  path: "/api/canvas/fakeigprofile",
  args: [
    {
      key: "username",
      label: "username",
      example: "hsin"
    },
    {
      key: "bio",
      label: "bio",
      example: "halo semua"
    },
    {
      key: "pengikut",
      label: "pengikut",
      example: "1200"
    },
    {
      key: "mengikuti",
      label: "mengikuti",
      example: "150"
    },
    {
      key: "postingan",
      label: "postingan",
      example: "42"
    }
  ],
  method: "FORM",
  fileField: "profile",
  input: "image",
  ppFallback: true,
  sep: "|",
  notes: "Kirim atau balas foto untuk foto profil. Tanpa foto, dipakai foto profil WhatsApp-mu."
})
