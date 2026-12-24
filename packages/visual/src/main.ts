import { listCorpus } from "./corpus.ts"
import { ORACLES, RENDERERS, renderMissing, rendering } from "./oracles.ts"
const files = listCorpus(process.argv[2])
for (const o of ORACLES) {
  const t = Date.now()
  await renderMissing(RENDERERS[o], files, { workers: 8, timeoutMs: 60000, retry: false })
  const s: any = {}
  for (const f of files) { const r = rendering(RENDERERS[o], f, f.shot.size)!; s[r.status] = (s[r.status] ?? 0) + 1; if (r.status !== "ok") console.log(o, f.path, r.status, r.error?.slice(0, 200)) ; else if (r.warnings.length) console.log("  w", f.path, r.warnings.join("|").slice(0,150))}
  console.log(o, s, Date.now() - t)
}
