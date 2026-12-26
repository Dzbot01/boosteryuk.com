// Credits
// Script Hsin Asistent By ONEPAY-ID
// Developer RyuZen
// Website panel https://onepay.web.id

import { kyzzzFeature } from '../../utils/kyzzz.js'

export default kyzzzFeature({
  title: "Ultra Milk",
  desc: "Pasang fotomu di kemasan Ultra Milk.",
  tag: "maker",
  cmds: ["ultramilk", "milk", "canvasmilk"],
  path: "/api/canvas/ultramilk",
  args: [
    {
      key: "template",
      label: "rasa",
      optional: true,
      default: "taro",
      example: "taro"
    }
  ],
  method: "FORM",
  fileField: "image",
  input: "image"
})
