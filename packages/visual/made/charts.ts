import { checkbox, color, ellipse, empty, ex, fill, group, keys, line, path, rect, type Scene, shapes, slider, solid, stroke, text, trim } from "./kit.ts"

const [INK, CORAL, TEAL, SUN, SKY, PAPER, MIST, GREY] = ["#1f2a44", "#ff6b5e", "#16a596", "#ffc145", "#4a90e2", "#f6f3ec", "#dfe3ea", "#7c869b"]

const DAYS = `const data = [
  {day: 'Mon', visits: 42},
  {day: 'Tue', visits: 58},
  {day: 'Wed', visits: 35},
  {day: 'Thu', visits: 76},
  {day: 'Fri', visits: 91},
];
const row = parseInt(thisLayer.name.split(' ')[1], 10) - 1;
const {day, visits} = data[row];
const start = 0.2 + row * 0.12;
const shown = easeOut(time, start, start + 0.8, 0, visits);
`

const SHARES = `const shares = [46, 31, 23];
const i = Number(thisLayer.name.match(/\\d/)[0]) - 1;
const before = shares.slice(0, i).reduce((sum, share) => sum + share, 0);
const grow = ease(time, 0.2, 1.6, 0, 1);
`

const RACE = `const teams = [
  {id: 'Ada', pace: t => 8 + t * 34},
  {id: 'Ben', pace: t => 30 + t * 12},
  {id: 'Cleo', pace: t => 16 + t * t * 14},
  {id: 'Dev', pace: t => 24 + Math.sqrt(t) * 30},
];
const who = thisLayer.name.split(' ')[0];
const scoreOf = t => teams.find(({id}) => id === who).pace(t);
const rankAt = t => teams
  .map(({id, pace}) => ({id, score: pace(Math.max(t, 0))}))
  .sort((a, b) => b.score - a.score)
  .findIndex(({id}) => id === who);
`

/** The place in the ranking, averaged over the last frames so that rows glide. */
const GLIDE = `${RACE}let y = 0;
const steps = 10;
for (let n = 0; n < steps; n++) {
  y += rankAt(time - n / 40) / steps;
}
`

const STOPS = `const degrees = thisComp.layer('Weather').effect('Temperature')('Slider').value;
const stops = [
  [-10, [0.29, 0.56, 0.89, 1]],
  [14, [0.09, 0.65, 0.59, 1]],
  [24, [1, 0.76, 0.27, 1]],
  [36, [1, 0.42, 0.37, 1]],
];
let tint = stops[0][1];
for (let i = 1; i < stops.length; i++) {
  const [from, a] = stops[i - 1];
  const [to, b] = stops[i];
  if (degrees >= from) tint = linear(degrees, from, to, a, b);
}
tint;
`

export const charts: Record<string, Scene> = {
  "revenue-counter": {
    title: "Revenue counter", length: 3, chars: "$0123456789,",
    layers: [
      text("Amount", { p: [200, 172, 0] }, { t: "$0", size: 54, font: "Black" }, `// Counts in steps of 50 dollars
const amount = ease(time, 0.3, 2.3, 0, 1284500);
const rounded = Math.round(amount / 50) * 50;
rounded.toLocaleString('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0})`),
      text("Title", { p: [200, 104, 0] }, { t: "Revenue", size: 22, color: GREY }),
      shapes("Bar", { p: [80, 214, 0] }, group("Done", [
        rect(ex([240, 10], "const w = ease(time, 0.3, 2.3, 0, 240);\n[w, value[1]]"), 5, ex([120, 0], "[content('Done').content('Rectangle Path 1').size[0] / 2, 0]")), fill(TEAL),
      ]), group("Rail", [rect([240, 10], 5, [120, 0]), fill(MIST)])),
      shapes("Card", { p: [200, 150, 0] }, group("Card", [rect([320, 190], 18), fill("#ffffff")])),
      solid(PAPER),
    ],
  },

  "week-in-bars": {
    title: "Week in bars", length: 3, chars: "0123456789MonTueWedThuFri",
    layers: [
      ...[1, 2, 3, 4, 5].flatMap((n) => [
        text(`Visits ${n}`, { p: ex([n * 62 + 14, 100, 0], `${DAYS}[value[0], 232 - shown * 1.7]`) }, { t: "0", size: 18 }, `${DAYS}Math.round(shown).toString()`),
        text(`Day ${n}`, { p: [n * 62 + 14, 266, 0] }, { t: "Day", size: 16, color: GREY }, `${DAYS}day`),
        shapes(`Bar ${n}`, { p: [n * 62 + 14, 240, 0] }, group("Bar", [
          rect(ex([40, 100], `${DAYS}[value[0], shown * 1.7]`), 6, ex([0, 0], "const {size} = content('Bar').content('Rectangle Path 1');\n[0, -size[1] / 2]")),
          fill(ex(color(SKY), `${DAYS}const best = Math.max(...data.map(d => d.visits));\nconst c = visits === best ? [1, 0.42, 0.37, 1] : value;\nc`)),
        ])),
      ]),
      solid(PAPER),
    ],
  },

  "channel-donut": {
    title: "Channels", length: 3, chars: "SearchSocialDirect. 0123456789%\r",
    layers: [
      text("Legend", { p: [232, 128, 0] }, { t: "Search", size: 21, j: 0, leading: 34 }, `const channels = [['Search', 46], ['Social', 31], ['Direct', 23]];
const grow = ease(time, 0.2, 1.6, 0, 1);
const lines = [];
for (const [label, share] of channels) {
  lines.push(label.padEnd(8, '.') + ' ' + Math.round(share * grow) + '%');
}
lines.join('\\r')`),
      ...[CORAL, SUN, TEAL].map((c, i) => shapes(`Share ${i + 1}`, { p: [122, 150, 0], r: -90 }, group("Arc", [
        ellipse([130, 130]), trim(ex(0, `${SHARES}before * grow`), ex(0, `${SHARES}(before + shares[i]) * grow`)), { ...stroke(c, 30), lc: 1 },
      ]))),
      ...[CORAL, SUN, TEAL].map((c, i) => shapes(`Dot ${i + 1}`, { p: [216, 121 + i * 34, 0] }, group("Dot", [ellipse([12, 12]), fill(c)]))),
      solid(PAPER),
    ],
  },

  "race-of-bars": {
    title: "Race of bars", length: 4, chars: "0123456789 pt",
    layers: [
      ...[["Ada", CORAL], ["Ben", SKY], ["Cleo", TEAL], ["Dev", SUN]].flatMap(([id, c]) => [
        text(`${id} score`, { p: ex([0, 0, 0], `${GLIDE}[98 + scoreOf(time) * 1.2, 69 + y * 58]`) }, { t: "0", size: 18, j: 0 }, `${RACE}const points = Math.round(scoreOf(time));
points + ' pt'`),
        text(`${id} label`, { p: ex([76, 0, 0], `${GLIDE}[value[0], 69 + y * 58]`) }, { t: id!, size: 20, j: 1 }),
        shapes(`${id} bar`, { p: ex([88, 0, 0], `${GLIDE}[value[0], 62 + y * 58]`) }, group("Bar", [
          rect(ex([10, 34], `${RACE}[scoreOf(time) * 1.2, value[1]]`), 6, ex([0, 0], `${RACE}[scoreOf(time) * 0.6, 0]`)), fill(c),
        ])),
      ]),
      solid(PAPER),
    ],
  },

  "visits-line": {
    title: "Visits as a line", length: 3, chars: "Best week: 0123456789, visits",
    layers: [
      text("Data", { p: [200, -80, 0], o: 0 }, { t: "week,visits\r1,22\r2,38\r3,31\r4,64\r5,57\r6,83\r7,72", size: 12, j: 0 }),
      text("Best", { p: [40, 60, 0] }, { t: "Best", size: 24, j: 0 }, `// The numbers are in a hidden text layer
const rows = thisComp.layer('Data').text.sourceText.split('\\r').slice(1).map(row => row.split(',').map(Number));
const [week, visits] = rows.reduce((best, row) => (row[1] > best[1] ? row : best), [0, 0]);
'Best week: ' + week + ', ' + Math.round(easeOut(time, 0.8, 1.8, 0, visits)) + ' visits'`),
      shapes("Graph", { p: [200, 240, 0] }, group("Line", [
        path(ex(line([[-150, 0], [150, 0]]), `const rows = thisComp.layer('Data').text.sourceText.split('\\r').slice(1);
const grow = easeOut(time, 0.2, 1.4, 0, 1);
const points = rows.map((row, i) => {
  const [, visits] = row.split(',');
  return [i * 50 - 150, -Number(visits) * 1.7 * grow];
});
createPath(points, points.map(() => [-12, 0]), points.map(() => [12, 0]), false)`)), stroke(CORAL, 6),
      ])),
      ...[0, 1, 2].map((i) => shapes(`Rule ${i}`, { p: [200, 240 - i * 70, 0] }, group("Rule", [path(line([[-160, 0], [160, 0]])), stroke(MIST, 2)]))),
      solid(PAPER),
    ],
  },

  thermometer: {
    title: "Thermometer", length: 4, chars: "-0123456789°CFreezingMildWarmHot",
    layers: [
      empty("Weather", { p: [0, 0, 0], effects: [slider("Temperature", keys([0, -8], [1.5, 16], [2.2, 14], [3.4, 34]))] }),
      text("Degrees", { p: [250, 148, 0] }, { t: "0°C", size: 52, font: "Black" }, "Math.round(thisComp.layer('Weather').effect('Temperature')('Slider')) + '°C'"),
      text("Word", { p: [250, 188, 0] }, { t: "Mild", size: 24 }, `const degrees = thisComp.layer('Weather').effect('Temperature')('Slider').value;
const words = {Freezing: 0, Mild: 18, Warm: 27};
const found = Object.keys(words).find(word => degrees < words[word]);
found || 'Hot'`),
      shapes("Mercury", { p: [110, 220, 0] },
        group("Column", [
          rect(ex([18, 100], "const degrees = thisComp.layer('Weather').effect('Temperature')('Slider');\n[value[0], linear(degrees, -10, 40, 20, 160)]"), 9, ex([0, 0], "const {size: [, h]} = content('Column').content('Rectangle Path 1');\n[0, -h / 2]")),
          fill(ex(color(SKY), STOPS)),
        ]),
        group("Bulb", [ellipse([46, 46]), fill(ex(color(SKY), STOPS))]),
        group("Glass", [rect([34, 190], 17, [0, -85]), fill("#ffffff")]),
        group("Glass 2", [ellipse([64, 64]), fill("#ffffff")])),
      solid(MIST),
    ],
  },

  odometer: {
    title: "Odometer", length: 3,
    layers: [
      empty("Total", { effects: [slider("Value", keys([0, 1980], [2.6, 2134]))] }),
      ...[0, 200].map((y) => shapes(y ? "Cover bottom" : "Cover top", { p: [200, y + 50, 0] }, group("Cover", [rect([400, 100]), fill(PAPER)]))),
      ...[1, 2, 3, 4].map((n) => text(`Digit ${n}`, { p: ex([n * 60 + 50, 172, 0], `// Rolls over together with the digits to the right of it
const total = thisComp.layer('Total').effect('Value')('Slider').value;
const place = 10 ** (4 - Number(thisLayer.name.slice(-1)));
const whole = Math.floor(total / place);
const rest = total / place - whole;
const digit = whole % 10 + Math.max(0, rest * place - (place - 1));
[value[0], value[1] - digit * 60]`) }, { t: "0\r1\r2\r3\r4\r5\r6\r7\r8\r9\r0", size: 60, leading: 60, font: "Black", color: PAPER })),
      ...[1, 2, 3, 4].map((n) => shapes(`Slot ${n}`, { p: [n * 60 + 50, 150, 0] }, group("Slot", [rect([54, 100], 8), fill(INK)]))),
      solid(PAPER),
    ],
  },

  equalizer: {
    title: "Equalizer", length: 3,
    layers: [
      empty("Sound", { effects: [slider("Loudness", keys([0, 20], [0.8, 100], [1.6, 55], [2.4, 90], [2.9, 20])), checkbox("Mirror", 1)] }),
      ...Array.from({ length: 11 }, (_, i) => shapes(`Band ${i + 1}`, { p: [60 + i * 28, 150, 0] }, group("Band", [
        rect(ex([16, 20], `const loud = thisComp.layer('Sound').effect('Loudness')('Slider') / 100;
const mirror = thisComp.layer('Sound').effect('Mirror')('Checkbox') == 1;
const band = index - 2;
const waves = Array.from({length: 4}, (_, k) => Math.sin(time * (k + 2) * 2.1 + band * (k + 1) * 0.9));
const height = Math.abs(waves.reduce((a, b) => a + b)) / 4;
[value[0], 12 + height * loud * (mirror ? 190 : 95)]`), 8),
        fill(ex(color(SKY), "const mix = (index - 2) / 10;\nconst [r, g, b] = linear(mix, 0, 1, [0.09, 0.65, 0.59], [0.29, 0.56, 0.89]);\n[r, g, b, 1]")),
      ]))),
      solid(INK),
    ],
  },
}
