# Expressions

After Effects expressions are JavaScript. Bodymovin, the plugin that exports Lottie files, rewrites them and puts them into the `x` of a
property. lottie-web runs them with `eval`. Bloddie has its own interpreter, `blood/expr`, in the module `expr.wasm`. So the content security policy
of a page doesn't matter, and a file can only reach its own composition.

Only files with expressions load the module. Until it has arrived, and whenever an expression fails, the property keeps the value of its keyframes.

## How it works

1. `compile` turns each different source into bytecode once, on the first frame. Sources that don't compile are left out.
2. `eval` calls `settle` before it draws a layer list. This evaluates the expressions of the visible layers, and of the parents, mattes and controls
   that they read. If a property reads another property, that one is evaluated when it is needed.
3. Results go into the composition, in the place of the property's own value. So the drawing code knows nothing about expressions. The first frame moves
   the values and keyframes of the file to another place, where the expressions can read them. A property whose expression fails gets its value from there.

Each result is kept for its frame. An expression that read nothing that moves is never evaluated again.

Values are 8 bytes. Lists, texts and scopes are added to the end of shared pools. The pools are cut back after each evaluation. So there is no garbage
collector, and nothing is allocated once the engine is warm.

A class is a function that is called at once. Functions, classes and what `new` creates keep their members in records, and a record can inherit from another
one. A text style is a list of its parts, and each of its methods makes a new list.

## Limits

| What | Limit |
|---|---|
| Work in a frame, for all expressions together | 1 M steps: 5 to 20 ms in files made to be slow, however large, and under 0.4 ms in real ones |
| Expressions that evaluate each other | 48 deep |
| Calls in one expression | 256 deep |
| Nesting in the source | 100 |
| Values, bytes of text, and lists in a frame | 64 K, 256 KB, 16 K |

A script that reaches a limit ends as if it had failed, and can't catch this error. When the steps are used up, the remaining expressions keep their keyframes in
that frame.

## What it supports

- **Language:** the language of After Effects' JavaScript engine:
  - variables, functions and arrow functions with defaults and rest parameters, closures, `this`,
  - all operators, all loops, `switch`, `try`, `throw`,
  - lists, records, getters and setters, template strings, destructuring, spread, regular expressions,
  - classes with fields, static members and `extends`,
  - the methods of `Math`, `Object`, strings, arrays and numbers that expressions use.
- **Numbers as text:** `toLocaleString` with decimals, grouping, `percent` and six currencies. 22 languages have their own marks. All others get a space and a
  comma. This is right for Russian, Czech or Swedish, but not for Arabic or Swiss German. Without a language it is English, on every computer. Other currencies fail.
- **Objects:** everything in the interfaces of lottie-web, by name, number, match name or member: compositions, layers, transforms, effects, masks, texts, shape groups
  and paths. In addition: `sourceRectAtTime`, `key`, `nearestKey`, `smooth`, `loopIn` and `loopOut` with their durations, `wiggle`, `noise`, `toComp` and its
  relatives, `createPath`, and `marker`. A file has the markers of its main composition with their time, comment and duration. It has no markers of layers.
- **Text styles:** `sourceText.style`, `createStyle` and `getStyleAt`, their setters and getters. Bloddie draws the result of an expression on a text: size, font, colors, fill
  and stroke, tracking, leading, baseline, capitals, justification and direction. If only an expression names a font (`setFont('Lato-Bold')`), Bloddie looks for it like for any
  other.

### Not supported

- A style for some characters of a text, because a Lottie text has one style for all.
- Styles that Lottie has no place for, such as faux bold and ligatures. They have no effect.
- A new variable for each round of a loop: functions that are created in a loop share its variable.
- `Date`, `JSON`, `Map`, `Set`, `Intl`, tagged templates, generators, `async` and labels.
- In regular expressions: lookbehind, named groups and backreferences.
- `eval` of anything except a chain of members.
- Layers in 3D: `toComp` and its relatives ignore depth.
- One value per character: `textIndex` is always 1.
- Expressions on the colors of a gradient. After Effects doesn't allow them either. The points of a gradient can have one.

## What Bodymovin writes

The Bodymovin panel parses expressions with esprima 4 and prints them with escodegen. It translates nothing for older browsers. But it rewrites some things, and not
everywhere:

- `a + b` becomes `$bm_sum(a, b)`, and other operators change in the same way. This doesn't happen in the body of a `for...of`, in classes, in arrow functions with a block, in
  templates or in arguments of calls. `'use javascript'` in the source turns it off.
- The last statement is assigned to `$bm_rt`. This doesn't happen if it is a template, a `new` object, an arrow function or a loop. lottie-web throws then. After Effects and Bloddie
  take the value of the last statement that ran.
- Every `.name` and `'name'` becomes `_name`. This is meant for layers, but it also happens in `people[0].name`. It doesn't happen in templates. So in Bloddie both names mean the
  same. In lottie-web, such records don't work, because the two names are different.
- If an expression has something newer than ES2017 (`?.`, `??`, class fields, `{...record}`, `catch` without a name), the panel leaves it out of the file without a message. Then no
  player can show it.
- Texts that expressions create can only use the glyphs that some layer of the file uses.

In 2026-12 we found 894 public files with expressions on GitHub. Seven use `const` or `let`, one uses arrow functions, and six use text styles, five of which only read them. The rest is
ES5. The 813 files that were new to us have 12,262 expressions. We compared eight frames of each file with lottie-web:

- 390 expressions differ. The reasons are random numbers, the differences below, and sliders in a list, which lottie-web turns into `[object Object]`.
- 526 have no value. Nearly all of them name a layer or an effect that is not in the file.

## Differences from lottie-web

- **Random values repeat.** `random`, `gaussRandom`, `wiggle` and `noise` depend on the frame, the property and the seed. So the same frame always looks the same, no matter what was shown
  before. lottie-web takes new random numbers at every evaluation.
- **`wiggle` works as in After Effects:** it is smooth, has the frequency that you ask for, and stays within the amount. lottie-web ignores the frequency. For each second so far it adds up
  five random steps, and all of them are new in every frame. The result is a jitter that grows with time.
- `velocityAtTime`, `pointOnPath` and eased values are exact. lottie-web interpolates them in tables.
- A layer that turns along its path follows the keyframes of its position, also when an expression moves it. lottie-web does the same.
- You can assign to an undeclared variable, and `thisComp.duration` has a value, as in After Effects. In lottie-web both throw. There, a file may only show its keyframes where After Effects
  and Bloddie move.
- `sourceRectAtTime` of a text is the box around what its lines paint, with the line breaks that are drawn, as in After Effects. For fonts that only the page has, it is a guess until the
  page has drawn the text. That takes one more render. lottie-web returns the height of whole lines, painted or not. For solids, images and precompositions, Bloddie returns their size, and
  lottie-web returns 100 by 100.
- Between two keyframes of a layer's `orientation`, it turns the shortest way, with the easing of the keyframes, as in After Effects. lottie-web turns the same way, but at a constant speed.
- An expression can return exactly the text that is in the file. Bloddie then shows this text. lottie-web keeps the text of the previous frame, or shows none.
- Bloddie knows `hexToRgb`, `${thisLayer.name}`, and `sourceText.style` with more than a color.
- Of a text style, lottie-web only knows `fillColor`. Expressions with more than that fail there, and it shows the text of the file.
- A number becomes text with at most 15 digits, so `0.1 + 0.2` is `0.3`.

## Checking it

- `cli expressions FILE FRAME` prints the result of every expression in a file.
- `blood/expr/random_tests.blood` runs programs that nobody would write. `corpus_tests.blood` compiles the expressions of every file in the corpus.
- `pnpm visual expression --all` draws the files next to lottie-web. It is the only judge, because Skottie ignores expressions.
- The 26 animations of [packages/visual/made](../packages/visual/README.md#animations-of-our-own) are written the way designers write them today.
