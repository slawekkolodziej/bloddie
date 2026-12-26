import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { charts } from "./charts.ts"
import { build } from "./kit.ts"
import { motion } from "./motion.ts"
import { texts } from "./texts.ts"

/** Writes the animations next to this file. They are in the repository, since not every machine has the font. */
for (const [name, scene] of Object.entries({ ...charts, ...motion, ...texts })) {
  const { file, expected } = build(scene)
  writeFileSync(join(import.meta.dirname, `${name}.json`), JSON.stringify(file))
  if (expected) writeFileSync(join(import.meta.dirname, `${name}.expected.json`), JSON.stringify(expected))
}
