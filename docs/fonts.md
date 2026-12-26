# Fonts in the build

More about [the option `fonts`](../packages/vite#use-your-own-fonts) of the plugins.

## Which font the build uses

- The font must have the name that the animation asks for, or the same family, weight and style. The build never uses another font instead.
- The build never downloads fonts. If an animation links to a font on a server, save the font next to the animation.
- TrueType, OpenType, WOFF, WOFF2 and `.ttc` files work. A variable font only has its default weight.
- `path` can be a file, a folder, or a list of them.

## Save the letters in the animation

The build asks once per file, at the end. No answer in 30 seconds means no.

- Only the letters are added. The rest of the file doesn't change, and the build looks the same as before.
- Other players can use the letters too, but without kerning (the smaller space between some letters).
- If you change the text later, the build needs the font again for new letters.
- The build never asks if `CI` is set. It also doesn't ask for files that Git ignores, in `node_modules`, or outside the project.
- To turn the question off, use `fonts: { allowSystemFonts: true, ask: false }`.

## Licenses

The build shows the license that the font names. This is not legal advice.

- [Fonts of Windows](https://learn.microsoft.com/en-us/typography/fonts/font-faq) may not be copied to other computers or servers.
- Apple's San Francisco is only for designs of apps on Apple's systems.
- Fonts with the [SIL Open Font License](https://openfontlicense.org), such as most Google Fonts, may be copied together with their license.
