# Expressions

After Effects expressions are JavaScript that bodymovin rewrites and puts into the `x` of a property. lottie-web
runs them with `eval`. Bloddie has its own interpreter, `blood/expr`, in the module `expr.wasm`: a page's
content security policy does not matter, and a file cannot reach anything but its own composition.

Only files with expressions load the module. Until it is there, and whenever an expression fails, the property
keeps the value of its keyframes.

## How it works

1. `compile` turns each distinct source into bytecode once, on the first frame. Sources that do not compile are
   left out.
2. `eval` calls `settle` before it draws a layer list. That evaluates the expressions of the layers that show, and
   of the parents, mattes and controls they read. Properties read other properties as they need them.
3. Results go into the composition, in the place of the property's own value, so nothing that draws knows about
   expressions. The first frame moves the values and keyframes from the file aside, for the expressions to read. A
   property whose expression fails gets what those say.

Each result is kept for its frame. An expression that read nothing that moves is never evaluated again.

Values are 8 bytes. Lists, texts and scopes go to the end of shared pools, which are cut back after each
evaluation, so there is no garbage collector and nothing is allocated once warm.

A class is a function that is called at once. Functions, classes and what `new` makes have their members in records, and a
record may inherit from another. A text style is a list of its parts, and a method makes another list.

## Limits

| What | Limit |
|---|---|
| Work in a frame, for all expressions together | 1 M steps: 5 to 20 ms in files made to be slow, however large, and under 0.4 ms in real ones |
| Expressions that evaluate each other | 48 deep |
| Calls in one expression | 256 deep |
| Nesting in the source | 100 |
| Values, bytes of text, and lists in a frame | 64 K, 256 KB, 16 K |

A script that hits one ends as if it had failed, and cannot catch that. When the steps are used up, the
expressions that are left keep their keyframes in that frame.

## What it knows

- **Language**: that of After Effects' JavaScript engine: variables, functions and arrow functions with defaults and rest
  parameters, closures, `this`, all operators, all loops, `switch`, `try`, `throw`, lists, records, getters and setters,
  template strings, destructuring, spread, and classes with fields, static members and `extends`. Besides that, the methods
  of `Math`, `Object`, strings, arrays and numbers that expressions use.
- **Objects**: what lottie-web's interfaces have (compositions, layers, transforms, effects, masks, texts, shape
  groups and paths), by name, number, match name or member. Besides those: `sourceRectAtTime`, `key`, `nearestKey`,
  `smooth`, `loopIn` and `loopOut` with their durations, `wiggle`, `noise`, `toComp` and its relatives, `createPath`,
  and `marker`: a file has the markers of its main composition with their time, comment and duration, and none of layers.
- **Text styles**: `sourceText.style`, `createStyle` and `getStyleAt`, their setters and what they can be asked. What an
  expression on a text comes to is drawn: size, font, colors, fill and stroke, tracking, leading, baseline, capitals,
  justification and direction. A font that only an expression names (`setFont('Lato-Bold')`) is looked for like any other.
- **Not supported**: a style for some characters of a text, since a Lottie text has one for all; what Lottie has no place for
  (faux bold, ligatures and the like) does nothing. Blocks have no variables of their own: `let` and `const` hold for the
  whole function, and functions made in a loop share its variable. Tagged templates, generators, `async`, labels, regular
  expressions beyond plain characters, `?` and flags, `eval` of anything but a chain of members, layers in 3D (`toComp` and the like
  ignore depth), and one value per character (`textIndex` is always 1). The colors of a gradient cannot have an
  expression in After Effects either; its points can.

## Not as in lottie-web

- **Random values repeat.** `random`, `gaussRandom`, `wiggle` and `noise` depend on the frame, the property and the seed.
  The same frame always looks the same, whatever was shown before. lottie-web throws the dice at every evaluation.
- **`wiggle` is that of After Effects**: smooth, as often as asked, and within the amount. lottie-web ignores the
  frequency and adds up five random steps for each second so far, all new in every frame: a jitter that grows with time.
- `velocityAtTime`, `pointOnPath` and eased values are exact where lottie-web interpolates in tables.
- A layer that turns along its path follows the keyframes of its position, as in lottie-web, also when an expression
  moves it.
- An undeclared variable can be assigned, and `thisComp.duration` is known, as in After Effects. In lottie-web both
  throw, so there a file may show its bare keyframes where After Effects and Bloddie move.
- `sourceRectAtTime` of a text is the box around what its lines paint, broken where they are drawn broken, as in After
  Effects. In fonts that only the page has it is a guess until the page has drawn the text, which takes one more render.
  lottie-web answers the height of whole lines there, painted or not. Solids, images and precompositions answer their
  size, where lottie-web answers 100 by 100.
- Between two keyframes of a layer's `orientation` it turns the shortest way, as in After Effects, and as eased as the
  keyframes are. lottie-web turns the same way, but at a steady speed.
- Of a text style lottie-web only knows `fillColor`. Expressions with more fail there, and it shows the text of the file.
- A number becomes text with at most 15 digits, so `0.1 + 0.2` is `0.3`.

## Checking it

`cli expressions FILE FRAME` prints what every expression of a file comes to. `blood/expr/random_tests.blood` runs
programs nobody would write, and `corpus_tests.blood` compiles those of every file in the corpus.

`pnpm visual expression --all` draws them next to lottie-web, their only judge: Skottie ignores expressions.
