import { color, ellipse, empty, ex, fill, group, keys, line, path, rect, type Scene, shapes, slider, solid, stroke, text, trim } from "./kit.ts"

const [INK, CORAL, TEAL, SUN, SKY, PAPER, MIST, GREY] = ["#1f2a44", "#ff6b5e", "#16a596", "#ffc145", "#4a90e2", "#f6f3ec", "#dfe3ea", "#7c869b"]

const SPRING = `class Spring {
  constructor(frequency, decay) {
    this.frequency = frequency;
    this.decay = decay;
  }
  at(t) {
    if (t <= 0) return 0;
    const turns = t * this.frequency * Math.PI * 2;
    return 1 - Math.cos(turns) * Math.exp(-this.decay * t);
  }
}
`

const THEME = `const themes = {
  day: {paper: '#f6f3ec', ink: '#1f2a44', accent: '#ff6b5e'},
  night: {paper: '#1f2a44', ink: '#f6f3ec', accent: '#ffc145'},
  mint: {paper: '#16a596', ink: '#ffffff', accent: '#1f2a44'},
};
const hex = code => code.match(/\\w\\w/g).map(pair => parseInt(pair, 16) / 255);
const menu = thisComp.layer('Controls').effect('Theme')('Slider').value;
const [from, to] = [Math.floor(menu), Math.ceil(menu)].map(n => Object.values(themes)[n - 1]);
`
const themed = (what: string) => `${THEME}const [r, g, b] = linear(menu % 1, 0, 1, hex(from.${what}), hex(to.${what}));
[r, g, b, 1]`

const CLOCK = "const seconds = 10 * 3600 + 8 * 60 + time * 900;\n"

export const motion: Record<string, Scene> = {
  "spring-class": {
    title: "Icons on springs", length: 3,
    layers: [
      ...[[CORAL, "Heart"], [SUN, "Star"], [TEAL, "Check"]].map(([c, nm], i) => shapes(nm!, {
        p: ex([100 + i * 100, 150, 0], `${SPRING}class Drop extends Spring {
  at(t) {
    return (1 - super.at(t)) * -90;
  }
}
const drop = new Drop(1.4, 4);
const [x, y] = value;
[x, y + drop.at(time - index * 0.18)]`),
        s: ex([100, 100, 100], `${SPRING}const spring = new Spring(2, 5);
const s = spring.at(time - index * 0.18) * 100;
[s, s]`),
        r: ex(0, `${SPRING}const wobble = new Spring(3, 3).at(time - index * 0.18 - 0.4);
(1 - wobble) * (time > index * 0.18 + 0.4 ? 12 : 0)`),
      }, group("Sign", [
        path(nm === "Heart" ? { v: [[0, 20], [-20, -4], [0, -8], [20, -4]], i: [[0, 0], [0, 12], [-3, -14], [0, -14]], o: [[0, 0], [0, -14], [3, -14], [0, 12]], c: true }
          : nm === "Star" ? line(Array.from({ length: 10 }, (_, k) => { const [r, a] = [k % 2 ? 9 : 22, (k * Math.PI) / 5 - Math.PI / 2]; return [Math.round(Math.cos(a) * r * 100) / 100, Math.round(Math.sin(a) * r * 100) / 100] }), true)
          : line([[-16, 0], [-4, 12], [18, -12]])),
        nm === "Check" ? stroke("#ffffff", 8) : fill("#ffffff"),
      ]), group("Disc", [ellipse([78, 78]), fill(c)]))),
      solid(PAPER),
    ],
  },

  "theme-switch": {
    title: "One control for the theme", length: 4,
    layers: [
      empty("Controls", { effects: [slider("Theme", keys([0, 1, true], [0.8, 1], [1.3, 2], [2.3, 2], [2.8, 3]))] }),
      shapes("Lines", { p: [96, 150, 0] }, ...[0, 1, 2].map((i) => group(`Line ${i}`, [rect([[208, 150, 180][i], 14], 7, [[104, 75, 90][i], i * 34 - 6]), fill(ex(color(INK), themed("ink")), i ? 45 : 100)]))),
      shapes("Badge", { p: [128, 100, 0] }, group("Badge", [ellipse([56, 56]), fill(ex(color(CORAL), themed("accent")))])),
      shapes("Paper", { p: [200, 150, 0] }, group("Paper", [rect([400, 300]), fill(ex(color(PAPER), themed("paper")))])),
    ],
  },

  clock: {
    title: "Ten past ten", length: 4, chars: "0123456789:",
    layers: [
      ...([["Minute", 74, 6, INK], ["Hour", 48, 9, INK], ["Second", 82, 3, CORAL]] as const).map(([nm, l, w, c]) => shapes(`${nm} hand`, {
        p: [200, 128, 0],
        r: ex(0, `${CLOCK}const turns = {hour: seconds / 43200, minute: seconds / 3600, second: Math.floor(time * 4) / 60};
const hand = thisLayer.name.toLowerCase().split(' ')[0];
turns[hand] * 360`),
      }, group("Hand", [path(line([[0, 0], [0, -l]])), stroke(c, w)]))),
      text("Digits", { p: [200, 278, 0] }, { t: "10:08", size: 26, color: GREY }, `${CLOCK}const parts = [Math.floor(seconds / 3600) % 12, Math.floor(seconds / 60) % 60];
parts.map(n => String(n).padStart(2, '0')).join(':')`),
      shapes("Face", { p: [200, 128, 0] },
        ...Array.from({ length: 12 }, (_, i) => group(`Mark ${i}`, [path(line([[0, -98], [0, i % 3 ? -94 : -88]])), stroke(GREY, 3)], { r: i * 30 })),
        group("Face", [ellipse([220, 220]), fill("#ffffff"), stroke(INK, 6)])),
      solid(MIST),
    ],
  },

  "loader-wave": {
    title: "Loader", length: 2,
    layers: [
      ...[CORAL, SUN, TEAL, SKY, INK].map((c, i) => shapes(`Dot ${i + 1}`, {
        p: ex([100 + i * 50, 150, 0], `const wave = t => Math.sin(t * Math.PI * 2);
const phase = time - index * 0.1;
[value[0], value[1] - Math.max(0, wave(phase)) * 40]`),
        s: ex(keys([0, [100, 100, 100]], [0.25, [116, 84, 100]]), "loopOut('pingpong')"),
        o: ex(100, "const near = Math.sin((time - index * 0.1) * Math.PI * 2);\nlinear(near, -1, 1, 45, 100)"),
      }, group("Dot", [ellipse([34, 34]), fill(c)]))),
      solid(PAPER),
    ],
  },

  "comet-trail": {
    title: "Comet", length: 3,
    layers: [
      shapes("Leader", { p: keys([0, [60, 220, 0]], [1, [200, 70, 0]], [2, [340, 200, 0]], [2.9, [60, 220, 0]]) }, group("Head", [ellipse([44, 44]), fill(SUN)])),
      ...Array.from({ length: 9 }, (_, i) => shapes(`Tail ${i + 1}`, {
        p: ex([200, 150, 0], `const leader = thisComp.layer('Leader');
const late = (index - leader.index) * 0.05;
leader.transform.position.valueAtTime(time - late)`),
        s: ex([100, 100, 100], "const s = 100 * 0.86 ** (index - 1);\n[s, s]"),
        o: ex(100, "100 - (index - 1) * 9"),
      }, group("Puff", [ellipse([40, 40]), fill(i % 2 ? CORAL : SUN)]))),
      solid(INK),
    ],
  },

  radar: {
    title: "Radar", length: 4,
    layers: [
      ...([[40, 30], [70, 115], [88, 200], [52, 255], [80, 333]] as const).map(([r, a], i) => shapes(`Blip ${i + 1}`, {
        p: ex([200, 150, 0], `const spots = [[40, 30], [70, 115], [88, 200], [52, 255], [80, 333]];
const [radius, angle] = spots[index - 1];
const polar = (r, degrees) => {
  const a = degreesToRadians(degrees);
  return {x: r * Math.cos(a), y: r * Math.sin(a)};
};
const {x, y} = polar(radius, angle);
[value[0] + x, value[1] + y]`),
        o: ex(100, `const [cx, cy] = thisComp.layer('Sweep').transform.position.value;
const [x, y] = transform.position.value;
const angle = radiansToDegrees(Math.atan2(y - cy, x - cx));
const behind = (((thisComp.layer('Sweep').transform.rotation - angle) % 360) + 360) % 360;
linear(behind, 0, 260, 100, 8)`),
      }, group("Blip", [ellipse([12, 12]), fill(SUN)]))),
      shapes("Sweep", { p: [200, 150, 0], r: ex(0, "time * 180") }, group("Ray", [path(line([[0, 0], [104, 0]])), stroke(TEAL, 5)]), group("Wake", [path(line([[0, 0], [104, 0], [98, -36], [80, -67]], true)), fill(TEAL, 25)])),
      shapes("Rings", { p: [200, 150, 0] }, ...[70, 140, 210].map((d) => group(`Ring ${d}`, [ellipse([d, d]), stroke(TEAL, 2, 60)]))),
      solid(INK),
    ],
  },

  overshoot: {
    title: "Overshoot after the last key", length: 3,
    layers: [
      ...[CORAL, SKY, TEAL].map((c, i) => shapes(`Card ${i + 1}`, {
        p: ex(keys([i * 0.15, [-80, 82 + i * 68, 0]], [i * 0.15 + 0.5, [200, 82 + i * 68, 0]]), `// Bounces with the speed of the last keyframe
var amp = 0.05, freq = 2.5, decay = 5;
var n = 0;
if (numKeys > 0) {
  n = nearestKey(time).index;
  if (key(n).time > time) n--;
}
if (n > 0) {
  var t = time - key(n).time;
  var v = velocityAtTime(key(n).time - 0.15);
  value + v * amp * Math.sin(freq * t * 2 * Math.PI) / Math.exp(decay * t);
} else {
  value;
}`),
      }, group("Card", [rect([260, 52], 12), fill(c)]))),
      solid(PAPER),
    ],
  },

  "steps-done": {
    title: "Steps", length: 4, chars: "PackingShippingDelivered0123456789 %",
    layers: [
      empty("Order", { effects: [slider("Progress", keys([0, 0], [1.2, 34], [1.8, 34], [3.4, 100]))] }),
      text("Word", { p: [200, 90, 0] }, { t: "Pack", size: 34, font: "Black" }, `const progress = thisComp.layer('Order').effect('Progress')('Slider').value;
let word;
switch (true) {
  case progress < 33:
    word = 'Packing';
    break;
  case progress < 90:
    word = 'Shipping';
    break;
  default:
    word = 'Delivered';
}
word`),
      ...[0, 1, 2].map((i) => shapes(`Step ${i + 1}`, {
        p: [80 + i * 120, 170, 0],
        s: ex([100, 100, 100], `const progress = thisComp.layer('Order').effect('Progress')('Slider');
const mine = (index - 3) * 48;
const s = easeOut(progress, mine - 2, mine + 4, 60, 100);
[s, s]`),
      }, group("Disc", [ellipse([44, 44]), fill(ex(color(GREY), `const progress = thisComp.layer('Order').effect('Progress')('Slider');
const mine = (index - 3) * 48;
const done = progress >= mine;
done ? [0.09, 0.65, 0.59, 1] : [0.76, 0.79, 0.84, 1]`))]))),
      shapes("Track", { p: [80, 170, 0] },
        group("Done", [path(line([[0, 0], [240, 0]])), trim(0, ex(0, "Math.min(100, thisComp.layer('Order').effect('Progress')('Slider') * 1.04)")), stroke(TEAL, 8)]),
        group("Rail", [path(line([[0, 0], [240, 0]])), stroke(MIST, 8)])),
      text("Percent", { p: [200, 250, 0] }, { t: "0%", size: 22, color: GREY }, `const {value: progress} = thisComp.layer('Order').effect('Progress')('Slider');
const text = progress.toFixed(0) + ' %';
text`),
      solid(PAPER),
    ],
  },
}
