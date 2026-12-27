/** Writes .riv files for tests, by https://rive.app/docs/runtimes/advanced-topic/format: ours, and only what each test is about. */

/** A float, which JavaScript would not tell from a whole number. */
const f = (value: number) => ({ float: value })
const argb = (value: number) => ({ color: value })
type Value = number | string | { float: number } | { color: number }

function riv(objects: [type: number, properties?: Record<number, Value>][]) {
  const out: number[] = [...Buffer.from('RIVE')]
  const whole = (x: number) => {
    for (; x > 127; x = Math.floor(x / 128)) out.push((x % 128) | 128)
    out.push(x)
  }
  const word = (bytes: Buffer) => out.push(...bytes)
  ;[7, 0, 0, 0].forEach(whole)
  for (const [type, properties = {}] of objects) {
    whole(type)
    for (const [key, value] of Object.entries(properties)) {
      whole(Number(key))
      if (typeof value === 'number') whole(value)
      else if (typeof value === 'string') {
        whole(Buffer.byteLength(value))
        word(Buffer.from(value))
      } else {
        const four = Buffer.alloc(4)
        if ('float' in value) four.writeFloatLE(value.float)
        else four.writeUInt32LE(value.color)
        word(four)
      }
    }
    whole(0)
  }
  return Buffer.from(out)
}

/** The numbers of types and properties that are used here. */
const Artboard = 1, Shape = 3, Rectangle = 7, Fill = 20, SolidColor = 18, Animation = 31, Object_ = 25, Property = 26, Number_ = 30, Color = 37
const Machine = 53, Bool = 59, Layer = 57, Entry = 63, Any = 62, Exit = 64, Plays = 61, Link = 65, IfBool = 71, Fires = 169, Listener = 114, SetsBool = 117, Event = 128, Sound = 407, Text = 134, Inner = 92, InnerMachine = 95
const NAME = 4, UP = 5, WIDTH = 7, HEIGHT = 8, X = 13, Y = 14, COLOR = 37

/** A square in the middle of a board of 200 by 200, unless it is wider. Its color is object 4. */
const square = (size: number, color: number, width = 200): Parameters<typeof riv>[0] => [
  [23], [Artboard, { [NAME]: 'Board', [WIDTH]: f(width), [HEIGHT]: f(200) }],
  [Shape, { [UP]: 0, [X]: f(100), [Y]: f(100) }], [Rectangle, { [UP]: 1, 20: f(size), 21: f(size) }], [Fill, { [UP]: 1 }], [SolidColor, { [UP]: 3, [COLOR]: argb(color) }],
]
const slides: Parameters<typeof riv>[0] = [[Animation, { 55: 'Slide', 56: 60, 57: 60, 59: 2 }], [Object_, { 51: 1 }], [Property, { 53: X }], [Number_, { 67: 0, 68: 1, 70: f(60) }], [Number_, { 67: 60, 70: f(140) }]]
const only: Parameters<typeof riv>[0] = [[Machine, { 55: 'State Machine 1' }], [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }], [Plays, { 149: 0 }]]
const paints = (name: string, color: number): Parameters<typeof riv>[0] => [[Animation, { 55: name, 56: 60, 57: 1 }], [Object_, { 51: 4 }], [Property, { 53: COLOR }], [Color, { 67: 0, 68: 1, 88: argb(color) }]]

export const RED = [204, 26, 26]
export const GREEN = [26, 128, 51]
const red = 0xffcc1a1a
const green = 0xff1a8033

/** Slides there and back. */
export const slide = (width?: number) => riv([...square(120, red, width), ...slides])
/** The same with the state machine that editors put next to every animation. */
export const idle = () => riv([...square(120, red), ...slides, ...only])
/** Red, and green while it is open, which a click changes, and the input "open". It says "Opened". */
const opening = (event: number): Parameters<typeof riv>[0] => [
  ...square(160, red), [event, { [UP]: 0, [NAME]: 'Opened' }], ...paints('Closed', red), ...paints('Open', green),
  [Machine, { 55: 'Door' }], [Bool, { 138: 'open', 141: 0 }],
  [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }],
  [Plays, { 149: 0 }], [Link, { 151: 4 }], [IfBool, { 155: 0, 156: 0 }],
  [Plays, { 149: 1 }], [Fires, { 392: 5 }], [Link, { 151: 3 }], [IfBool, { 155: 0, 156: 1 }],
  [Listener, { 224: 1, 225: 2 }], [SetsBool, { 227: 0, 228: 2 }],
]
const opens = (event: number) => riv(opening(event))
export const door = () => opens(Event)
/** The same, but it is to be heard. */
export const gate = () => opens(Sound)
/** An artboard that has nothing but the door in it, with its machine: nobody names what is inside. */
export const inside = () => riv([[23], [Artboard, { [NAME]: 'Around', [WIDTH]: f(200), [HEIGHT]: f(200) }], [Inner, { [UP]: 0, 197: 1 }], [InnerMachine, { [UP]: 1, 198: 0 }], ...opening(Event).slice(1)])
/** With text, which nothing here can draw yet. */
export const words = () => riv([...square(120, red), [Text, { [UP]: 0 }], ...slides])
