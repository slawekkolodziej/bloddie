import { color, type Doc, ellipse, empty, ex, fill, group, ink, keys, path, type Prop, rect, type Scene, shapes, slider, solid, stroke, text, trim } from "./kit.ts"

const [INK, CORAL, TEAL, SUN, PAPER, MIST, GREY] = ["#1f2a44", "#ff6b5e", "#16a596", "#ffc145", "#f6f3ec", "#dfe3ea", "#7c869b"]

/** After Effects' `linear`. */
const linear = (t: number, from: number, to: number, a: number, b: number) => a + (b - a) * Math.min(1, Math.max(0, (t - from) / (to - from)))
const later = (p: Prop, seconds: number): Prop => ({ k: p.k.map((k: any) => ({ ...k, t: k.t + seconds * 30 })) })

const BUTTON = ["Buy now", "Adding...", "In your bag!"]
const buttonText = (t: number) => BUTTON[Math.min(2, Math.floor(t))]!

/**
 * Text styles and what else lottie-web gets wrong, so every expression comes with what it has to come to: from
 * After Effects' documentation, computed here. `made/NAME.expected.json` is the same animation without expressions.
 */
export const texts: Record<string, Scene> = {
  countdown: {
    title: "Countdown", length: 3,
    layers: [
      // The template is the whole last statement: bodymovin forgets to assign it to `$bm_rt`.
      text("Clock", { p: [200, 166, 0] }, { t: "01:35", size: 48, font: "Black" }, `const left = 95 - Math.floor(time * 20);
const minutes = Math.floor(left / 60);
const seconds = left % 60;
\`\${String(minutes).padStart(2, '0')}:\${String(seconds).padStart(2, '0')}\``, (_, f) => {
        const left = 95 - Math.floor((f * 2) / 3)
        return `0${Math.floor(left / 60)}:${left % 60 < 10 ? "0" : ""}${left % 60}`
      }),
      shapes("Ring", { p: [200, 150, 0], r: -90 }, group("Left", [
        ellipse([190, 190]), trim(0, ex(100, "100 - (time / thisComp.duration) * 100", (t) => 100 - (t / 3) * 100)), stroke(CORAL, 12),
      ]), group("Rail", [ellipse([190, 190]), stroke(MIST, 12)])),
      solid(PAPER),
    ],
  },

  "price-drop": {
    title: "Price drop", length: 3,
    layers: [
      empty("Tag", { effects: [slider("Discount", { k: [{ t: 15, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 60, s: [40] }] })] }),
      text("Price", { p: [200, 176, 0] }, { t: "$120", size: 44, font: "Black" }, `// The lower the price, the larger and the redder it is
const discount = thisComp.layer('Tag').effect('Discount')('Slider').value;
const price = 120 * (1 - discount / 100);
const size = linear(discount, 0, 40, 44, 76);
const tint = linear(discount, 0, 40, [0.12, 0.16, 0.27], [1, 0.42, 0.37]);
text.sourceText.style.setFontSize(size).setFillColor(tint).setText(\`$\${price.toFixed(2)}\`)`, (_, f) => {
        const off = linear(f, 15, 60, 0, 40)
        return { t: `$${(120 * (1 - off / 100)).toFixed(2)}`, size: linear(off, 0, 40, 44, 76), color: [[0.12, 1], [0.16, 0.42], [0.27, 0.37]].map(([a, b]) => linear(off, 0, 40, a!, b!)) }
      }),
      text("Off", { p: [200, 226, 0] }, { t: "-0%", size: 22, color: GREY }, "const off = thisComp.layer('Tag').effect('Discount')('Slider');\n`-${Math.round(off)}%`", (_, f) => `-${Math.floor(linear(f, 15, 60, 0, 40) + 0.5 + 1e-9)}%`),
      shapes("Card", { p: [200, 150, 0] }, group("Card", [rect([340, 200], 20), fill("#ffffff")])),
      solid(SUN),
    ],
  },

  typewriter: {
    title: "Typewriter with a style for each state", length: 4,
    layers: [
      text("Line", { p: [40, 164, 0] }, { t: "Connecting", size: 30, j: 0 }, `const states = [
  {text: 'Connecting', size: 30, color: [0.49, 0.53, 0.61]},
  {text: 'Uploading 3 files', size: 34, color: [0.29, 0.56, 0.89]},
  {text: 'All done!', size: 56, color: [0.09, 0.65, 0.59]},
];
const each = 1.25;
const i = Math.min(Math.floor(time / each), states.length - 1);
const {text: line, size, color} = states[i];
const typed = Math.floor((time - i * each) * 20);
const cursor = Math.floor(time * 4) % 2 ? '' : '|';
text.sourceText.createStyle().setFontSize(size).setFillColor(color).setText(line.slice(0, typed) + cursor)`, (_, f) => {
        const i = Math.min(2, Math.floor(f / 37.5))
        const [line, size, c] = ([["Connecting", 30, [0.49, 0.53, 0.61]], ["Uploading 3 files", 34, [0.29, 0.56, 0.89]], ["All done!", 56, [0.09, 0.65, 0.59]]] as [string, number, number[]][])[i]!
        return { t: line.slice(0, Math.floor((f - i * 37.5) / 1.5 + 1e-9)) + (Math.floor((f * 2) / 15) % 2 ? "" : "|"), size, color: c }
      }),
      solid(PAPER),
    ],
  },

  "staggered-headline": {
    title: "Staggered headline", length: 3,
    layers: ["Make", "it", "move", "nicely"].map((word, i) => {
      const [rise, fade] = [keys([0.2, [0, 60, 0]], [0.8, [0, 0, 0]]), keys([0.2, 0], [0.6, 100])]
      const from = [40, 182, 228, 40][i]!
      const shift = (p: Prop): Prop => ({ k: p.k.map((k: any) => ({ ...k, s: [k.s[0] + from, k.s[1] + (i === 3 ? 210 : 140), 0] })) })
      // Its color by its value: each word has a warmer one.
      const tint = [0, 1, 2].map((k) => linear(i, 0, 3, [0.29, 0.56, 0.89][k]!, [1, 0.42, 0.37][k]!))
      return text(word, {
        p: ex(shift(rise), "const delay = (index - 1) * 0.15;\nvalueAtTime(time - delay)", later(shift(rise), i * 0.15)),
        o: ex(fade, "const delay = (index - 1) * 0.15;\nvalueAtTime(time - delay)", later(fade, i * 0.15)),
      }, { t: word, size: 52, font: "Black", j: 0 }, `const warm = linear(index, 1, 4, [0.29, 0.56, 0.89], [1, 0.42, 0.37]);
const style = text.sourceText.createStyle();
style.setFillColor(warm)`, () => ({ color: tint }))
    }).concat([solid(PAPER)]),
  },

  "button-fits": {
    title: "A button as wide as its text", length: 3,
    layers: [
      text("Label", {
        p: [200, 150, 0],
        a: ex([0, 0, 0], "const {left, top, width, height} = sourceRectAtTime(time, false);\n[left + width / 2, top + height / 2]", (t) => {
          const b = ink(buttonText(t), 34)
          return [b.left + b.width / 2, b.top + b.height / 2, 0]
        }),
      }, { t: "Buy now", size: 34, color: "#ffffff", j: 0 }, `const steps = ['Buy now', 'Adding...', 'In your bag!'];
steps[Math.min(steps.length - 1, Math.floor(time))]`, buttonText),
      shapes("Button", { p: [200, 150, 0] }, group("Shape", [
        rect(ex([200, 80], `const {width, height} = thisComp.layer('Label').sourceRectAtTime();
const pad = {x: 72, y: 46};
[width + pad.x, height + pad.y]`, (t) => {
          const b = ink(buttonText(t), 34)
          return [b.width + 72, b.height + 46]
        }), 18),
        fill(ex(color(CORAL), "const colors = ['#ff6b5e', '#7c869b', '#16a596'];\nhexToRgb(colors[Math.min(2, Math.floor(time))])", (t) => color([CORAL, GREY, TEAL][Math.min(2, Math.floor(t))]!))),
      ])),
      solid(PAPER),
    ],
  },

  "status-label": {
    title: "Status label", length: 3,
    layers: [
      text("Status", { p: [200, 162, 0] }, { t: "idle", size: 36, font: "Regular" }, `const looks = new class {
  constructor() {
    const base = text.sourceText.style;
    this.idle = () => base.setText('idle').setFillColor([0.49, 0.53, 0.61]);
    this.live = () => base.setText('Live').setFont('Lato-Black').setFontSize(64).setFillColor([1, 0.42, 0.37]).setTracking(120);
    this.over = () => base.setText('That was it').setFont('Lato-Bold').setApplyFill(true).setFillColor([1, 0.76, 0.27])
      .setApplyStroke(true).setStrokeColor([0.12, 0.16, 0.27]).setStrokeWidth(3).setFontSize(50);
  }
};
const state = Object.keys(looks)[Math.floor(time)];
looks[state]()`, (t) => ([
        { t: "idle", color: [0.49, 0.53, 0.61] },
        { t: "Live", font: "Black", size: 64, tracking: 120, color: [1, 0.42, 0.37] },
        { t: "That was it", font: "Bold", size: 50, color: [1, 0.76, 0.27], stroke: [0.12, 0.16, 0.27], strokeWidth: 3 },
      ] as Partial<Doc>[])[Math.floor(t)]!),
      solid(PAPER),
    ],
  },

  "speakers": {
    title: "Speakers", length: 3,
    layers: [
      // `name` is what everybody calls it, and what bodymovin makes `_name` of.
      text("Name", { p: [70, 150, 0] }, { t: "Name", size: 36, font: "Black", j: 0 }, `const people = [
  {name: 'Ada Lovelace', role: 'mathematician'},
  {name: 'Grace Hopper', role: 'rear admiral'},
  {name: 'Hedy Lamarr', role: 'inventor'},
];
const {name} = people[Math.floor(time) % people.length];
const [first, last] = name.split(' ');
\`\${first}\\r\${last.toUpperCase()}\``, (t) => ["Ada\rLOVELACE", "Grace\rHOPPER", "Hedy\rLAMARR"][Math.floor(t)]!),
      text("Role", { p: [70, 232, 0] }, { t: "role", size: 20, color: GREY, j: 0 }, `const people = [{name: 'Ada', role: 'mathematician'}, {name: 'Grace', role: 'rear admiral'}, {name: 'Hedy', role: 'inventor'}];
const person = people[Math.floor(time) % people.length];
person.name + ' was ' + (/^[aeiou]/.test(person.role) ? 'an ' : 'a ') + person.role`, (t) => ["Ada was a mathematician", "Grace was a rear admiral", "Hedy was an inventor"][Math.floor(t)]!),
      shapes("Bar", { p: [48, 160, 0] }, group("Bar", [rect([8, 150], 4), fill(CORAL)])),
      solid(PAPER),
    ],
  },

  "hashtags": {
    title: "Hashtags", length: 3, chars: "LGOVS\r",
    layers: [
      text("Caption", { p: [200, 90, 0] }, { t: "Off to #lake_garda with the #old_van #summer", size: 16, color: GREY }),
      text("Tags", { p: [200, 160, 0] }, { t: "Tags", size: 30, font: "Black", leading: 42 }, `const caption = thisComp.layer('Caption').text.sourceText.value;
const tags = caption.match(/#\\w+/g) || [];
const title = tag => tag.slice(1).replace(/_/g, ' ').replace(/\\b\\w/g, letter => letter.toUpperCase());
const shown = Math.min(tags.length, Math.floor(time * 1.5) + 1);
tags.slice(0, shown).map(title).join('\\r')`),
      solid(SUN),
    ],
  },

  "currency-board": {
    title: "Currency board", length: 3, chars: "USDEURGBPJPYINR$€£¥₹ 0123456789.,\u00a0\u202f",
    layers: [
      ...[["USD", "en-US", 1], ["EUR", "de-DE", 0.92], ["GBP", "en-GB", 0.79], ["JPY", "en-US", 149.5]].flatMap(([code, locale, rate], i) => [
        text(`${code} amount`, { p: [340, 80 + i * 54, 0] }, { t: "0", size: 28, j: 1, color: PAPER }, `const {rate, locale} = {rate: ${rate}, locale: '${locale}'};
const amount = linear(time, 0.3, 2.3, 900, 12500) * rate;
const currency = thisLayer.name.slice(0, 3);
amount.toLocaleString(locale, {style: 'currency', currency})`),
        text(`${code} code`, { p: [60, 80 + i * 54, 0] }, { t: code as string, size: 24, j: 0, color: SUN }),
      ]),
      solid(INK),
    ],
  },

  "follower-count": {
    title: "Followers", length: 3, chars: "0123456789, KMfollowers+.",
    layers: [
      text("Count", { p: [200, 160, 0] }, { t: "0", size: 52, font: "Black" }, `// Thousands separators the way everybody copies them
function commas(n) {
  return n.toString().replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
}
var followers = Math.floor(easeOut(time, 0, 2.4, 980, 1284730));
commas(followers)`),
      text("Short", { p: [200, 206, 0] }, { t: "0", size: 24, color: GREY }, `const units = [[1e6, 'M'], [1e3, 'K'], [1, '']];
const n = Math.floor(easeOut(time, 0, 2.4, 980, 1284730));
let short = '';
for (const [size, unit] of units) {
  if (n < size) continue;
  short = (n / size).toFixed(size > 1 ? 1 : 0).replace('.0', '') + unit;
  break;
}
short + ' followers'`),
      shapes("Heart", { p: [200, 78, 0], s: ex([100, 100, 100], "const beat = Math.pow(Math.abs(Math.sin(time * Math.PI * 1.2)), 6);\nconst s = 100 + beat * 25;\n[s, s]") }, group("Heart", [
        path({ v: [[0, 26], [-26, -4], [0, -10], [26, -4]], i: [[0, 0], [0, 15], [-4, -18], [0, -18]], o: [[0, 0], [0, -18], [4, -18], [0, 15]], c: true }), fill(CORAL),
      ])),
      solid(PAPER),
    ],
  },
}

