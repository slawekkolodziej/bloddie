import { crc32, deflateSync } from 'node:zlib'
import { font } from '../../core/test/font.ts'

/** Writes .riv files for tests, by https://rive.app/docs/runtimes/advanced-topic/format: ours, and only what each test is about. */

/** A float, which JavaScript would not tell from a whole number. */
const f = (value: number) => ({ float: value })
const argb = (value: number) => ({ color: value })
type Value = number | string | Buffer | { float: number } | { color: number }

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
      else if (typeof value === 'string' || Buffer.isBuffer(value)) {
        const bytes = Buffer.from(value as string)
        whole(bytes.length)
        word(bytes)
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
export const stillSquare = () => riv(square(120, red))
/** The same with the state machine that editors put next to every animation. */
export const idle = () => riv([...square(120, red), ...slides, ...only])
/** A wide host with a square green pre-roll lasting two seconds. */
export const marked = (machine = true, index = 1) => riv([
  [23], [642], [Contents, { 212: Buffer.from([2, 3, 1, 1, index]) }],
  ...square(160, red, 400).slice(1), ...slides, ...(machine ? only : []),
  ...square(100, green).slice(1), [Animation, { 55: 'Intro', 56: 60, 57: 120 }], ...slides.slice(1), ...only,
])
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
/** The same with soft edges, which reach 20 units inwards and as far outwards. */
export const glow = () => riv(opening(Event).map(([type, all]): [number, Record<number, Value>?] => (type === Fill ? [type, { ...all, 40: 2 }] : [type, all])).toSpliced(7, 0, [533, { [UP]: 3, 749: f(20) }]))
/** The same, but it is to be heard. */
export const gate = () => opens(Sound)
/** Both boards use event zero. The host either fires on entry or rings at frame 15. */
export function markedBell(wav: Buffer, intro: boolean, loop: boolean) {
  const sound: Parameters<typeof riv>[0] = [[Sound, { [UP]: 0, [NAME]: 'Bell', 408: 0 }]]
  const ring: Parameters<typeof riv>[0] = [[Object_, { 51: 5 }], [Property, { 53: 395 }], [171, { 67: 15 }]]
  const fire: Parameters<typeof riv>[0] = [[Fires, { 392: 5 }]]
  return riv([
    [23], [642], [Contents, { 212: Buffer.from([2, 3, 1, 1, 1]) }], [406], [Contents, { 212: wav }],
    ...square(160, red).slice(1), ...sound, ...slides, ...(loop ? ring : []), ...only, ...(loop ? [] : fire),
    ...square(160, green).slice(1), ...sound, [Animation, { 55: 'Intro', 56: 60, 57: 120 }], ...slides.slice(1), ...(intro ? ring : []), ...only,
  ])
}
export const chime = (wav: Buffer) => riv([
  [23], [406], [Contents, { 212: wav }], ...square(120, red).slice(1),
  [Sound, { [UP]: 0, [NAME]: 'Chime', 408: 0 }], ...slides,
  [Object_, { 51: 5 }], [Property, { 53: 395 }], [171, { 67: 15 }],
])
export function bell(wav: Buffer, nested = false) {
  const door = opening(Sound).slice(1)
  const event = door.find(([type]) => type === Sound)!
  event[1]![408] = 0
  const outer: Parameters<typeof riv>[0] = nested ? [[Artboard, { [WIDTH]: f(200), [HEIGHT]: f(200) }], [Inner, { [UP]: 0, 197: 1 }], [InnerMachine, { [UP]: 1, 198: 0 }]] : []
  return riv([[23], [406, { 530: f(0.5) }], [Contents, { 212: wav }], ...outer, ...door])
}
/** An artboard that has nothing but the door in it, with its machine: nobody names what is inside. */
export const inside = () => riv([[23], [Artboard, { [NAME]: 'Around', [WIDTH]: f(200), [HEIGHT]: f(200) }], [Inner, { [UP]: 0, 197: 1 }], [InnerMachine, { [UP]: 1, 198: 0 }], ...opening(Event).slice(1)])
/** With a text along a path, which nothing here can draw yet. */
export const words = () => riv([...square(120, red), [547, { [UP]: 0 }], ...slides])
/** A green square, and before it a red letter, for which a click puts nothing. Its font has an `A` that is a block. */
export const letter = () => riv([
  [23], [FontAsset], [Contents, { 212: font() }], [Artboard, { [NAME]: 'Board', [WIDTH]: f(200), [HEIGHT]: f(200) }],
  [Text, { [UP]: 0, [X]: f(100), [Y]: f(100), 366: f(0.5), 367: f(0.5) }], [137, { [UP]: 1, 274: f(200), 279: 0 }], [Fill, { [UP]: 2 }], [SolidColor, { [UP]: 3, [COLOR]: argb(red) }], [135, { [UP]: 1, 272: 2, 268: 'A' }],
  ...square(160, green).slice(2).map(([type, all]): [number, Record<number, Value>] => [type, { ...all, [UP]: all![UP] ? (all![UP] as number) + 5 : 0 }]),
  ...['A', ''].flatMap((says): Parameters<typeof riv>[0] => [[Animation, { 55: says ? 'Said' : 'Silent', 56: 60, 57: 1 }], [Object_, { 51: 5 }], [Property, { 53: 268 }], [142, { 67: 0, 280: says }]]),
  [Machine, { 55: 'Letter' }], [Bool, { 138: 'gone', 141: 0 }], [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }],
  [Plays, { 149: 0 }], [Link, { 151: 4 }], [IfBool, { 155: 0, 156: 0 }], [Plays, { 149: 1 }],
  [Listener, { 224: 6, 225: 2 }], [SetsBool, { 227: 0, 228: 2 }],
])

/** A PNG of 100 by 100 in one color, but for a line of noise at its edge, so that it is worth making smaller. */
function png([r, g, b]: number[]) {
  const rows = Buffer.alloc(100 * 301)
  for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) rows.set(x ? [r!, g!, b!] : [y * 2, (y * 37) % 256, (y * 101) % 256], y * 301 + 1 + x * 3)
  const chunk = (type: string, data: Buffer) => {
    const all = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)])
    all.writeUInt32BE(data.length)
    all.writeUInt32BE(crc32(all.subarray(4, -4)), all.length - 4)
    return all
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', Buffer.from([0, 0, 0, 100, 0, 0, 0, 100, 8, 2, 0, 0, 0])), chunk('IDAT', deflateSync(rows, { level: 0 })), chunk('IEND', Buffer.alloc(0))])
}
const Asset = 105, FontAsset = 141, Contents = 106, Picture = 100, Mesh = 109, Corner = 108, OPACITY = 18
/** A red image of 160 by 160, which is object 1 of the board. */
const hung = (): Parameters<typeof riv>[0] => [
  [23], [Asset, { 204: 1 }], [Contents, { 212: png(RED) }], [Artboard, { [NAME]: 'Board', [WIDTH]: f(200), [HEIGHT]: f(200) }],
  [Picture, { [UP]: 0, 206: 0, [X]: f(100), [Y]: f(100), 16: f(1.6), 17: f(1.6) }],
]
/** Slides there and back. */
export const photo = () => riv([...hung(), ...slides])
/** The same on two triangles, whose corner at the lower right is missing. */
export const bent = () => riv([
  ...hung(), [Mesh, { [UP]: 1, 223: Buffer.from([0, 1, 2, 2, 1, 3]) }],
  ...[[-50, -50, 0, 0], [50, -50, 1, 0], [-50, 50, 0, 1], [20, 20, 1, 1]].map(([x, y, u, v]): [number, Record<number, Value>] => [Corner, { [UP]: 2, 24: f(x!), 25: f(y!), 215: f(u!), 216: f(v!) }]),
  ...slides,
])
/** An image over a green square, which a click on it takes away. */
export const curtain = () => riv([
  ...hung(), ...square(160, green).slice(2).map(([type, all]): [number, Record<number, Value>] => [type, { ...all, [UP]: all![UP] ? (all![UP] as number) + 1 : 0 }]),
  ...[1, 0].flatMap((to): Parameters<typeof riv>[0] => [[Animation, { 55: to ? 'Closed' : 'Open', 56: 60, 57: 1 }], [Object_, { 51: 1 }], [Property, { 53: OPACITY }], [Number_, { 67: 0, 68: 1, 70: f(to) }]]),
  [Machine, { 55: 'Curtain' }], [Bool, { 138: 'open', 141: 0 }],
  [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }],
  [Plays, { 149: 0 }], [Link, { 151: 4 }], [IfBool, { 155: 0, 156: 0 }], [Plays, { 149: 1 }],
  [Listener, { 224: 2, 225: 2 }], [SetsBool, { 227: 0, 228: 2 }],
])
const Tied = 447, FROM = 586, PATH = 588, FLAGS = 587
/**
 * A square whose color is the value `ink`, red at first, over a green one. It goes away while the value `door` is `open`, which
 * a click makes of it.
 */
export const lamp = () => riv([
  [23], [438], [445, { 578: 'closed' }], [445, { 578: 'open' }], [435], [440, { 557: 'ink' }], [439, { 557: 'door', 574: 0 }],
  [437, { 566: 0 }], [426, { 554: 0, 555: argb(red) }], [432, { 554: 1, 560: 0 }],
  [Artboard, { [NAME]: 'Board', [WIDTH]: f(200), [HEIGHT]: f(200), 583: 0 }],
  ...square(160, green).slice(2), [Tied, { [FROM]: COLOR, [PATH]: Buffer.from([0, 0]) }],
  ...square(160, green).slice(2).map(([type, all]): [number, Record<number, Value>] => [type, { ...all, [UP]: all![UP] ? (all![UP] as number) + 4 : 0 }]),
  ...[1, 0].flatMap((to): Parameters<typeof riv>[0] => [[Animation, { 55: to ? 'Closed' : 'Open', 56: 60, 57: 1 }], [Object_, { 51: 1 }], [Property, { 53: OPACITY }], [Number_, { 67: 0, 68: 1, 70: f(to) }]]),
  [Machine, { 55: 'Lamp' }], [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }],
  [Plays, { 149: 0 }], [Link, { 151: 4 }], [482], [474], [Tied, { [FROM]: 637, [PATH]: Buffer.from([0, 1]) }], [479], [485, { 653: 1 }],
  [Plays, { 149: 1 }], [Link, { 151: 3 }], [482, { 650: 1 }], [474], [Tied, { [FROM]: 637, [PATH]: Buffer.from([0, 1]) }], [479], [485, { 653: 1 }],
  [Listener, { 224: 1, 225: 2 }], [474, { 637: 1 }], [Tied, { [FROM]: 637, [FLAGS]: 1, [PATH]: Buffer.from([0, 1]) }], [487],
])
const Box = 409, Style = 420, STYLE = 494
/** A row of two boxes: a red one of 150, and a green one that takes what is left. A click on the red one makes it 50 wide. */
export const row = () => riv([
  [23], [Artboard, { [NAME]: 'Board', [WIDTH]: f(200), [HEIGHT]: f(200), [STYLE]: 1 }], [Style, { [UP]: 0 }],
  [Box, { [UP]: 0, [WIDTH]: f(150), [HEIGHT]: f(200), [STYLE]: 3 }], [Style, { [UP]: 2 }], [Fill, { [UP]: 2 }], [SolidColor, { [UP]: 4, [COLOR]: argb(red) }],
  [Box, { [UP]: 0, [HEIGHT]: f(200), [STYLE]: 7 }], [Style, { [UP]: 6, 655: 1 }], [Fill, { [UP]: 6 }], [SolidColor, { [UP]: 8, [COLOR]: argb(green) }],
  ...[150, 50].flatMap((to): Parameters<typeof riv>[0] => [[Animation, { 55: `${to}`, 56: 60, 57: 1 }], [Object_, { 51: 2 }], [Property, { 53: WIDTH }], [Number_, { 67: 0, 68: 1, 70: f(to) }]]),
  [Machine, { 55: 'Row' }], [Bool, { 138: 'narrow', 141: 0 }], [Layer], [Any], [Exit], [Entry], [Link, { 151: 3 }],
  [Plays, { 149: 0 }], [Link, { 151: 4 }], [IfBool, { 155: 0, 156: 0 }], [Plays, { 149: 1 }], [Link, { 151: 3 }], [IfBool, { 155: 0, 156: 1 }],
  [Listener, { 224: 2, 225: 2 }], [SetsBool, { 227: 0, 228: 2 }],
])
