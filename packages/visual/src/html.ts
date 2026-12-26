import { writeFileSync } from "node:fs"
import { join, relative } from "node:path"
import { ensureDir, OUT } from "./paths.ts"
import type { FileResult } from "./verdict.ts"

/** Writes a page that works from disk: results inline, images by relative path. */
export function writeHtml(results: FileResult[]): string {
  const dir = ensureDir(join(OUT, "report"))
  const link = (file: string) => relative(dir, file).split("/").map(encodeURIComponent).join("/")
  const data = results.map((r) => ({
    ...r,
    frames: r.frames.map((f) => ({
      ...f,
      images: Object.fromEntries(Object.entries(f.images).map(([name, file]) => [name, link(file)])),
      heatmap: f.heatmap && link(f.heatmap),
    })),
  }))
  const file = join(dir, "index.html")
  writeFileSync(file, PAGE.replace("/*DATA*/", () => JSON.stringify(data).replaceAll("<", "\\u003c")))
  return file
}

const PAGE = `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Bloddie visual report</title>
<style>
:root { color-scheme: light dark; --line: light-dark(#ddd, #333); --dim: light-dark(#666, #999) }
body { font: 14px/1.4 system-ui, sans-serif; margin: 0 }
header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  padding: 10px 16px; background: Canvas; border-bottom: 1px solid var(--line) }
input, select, button { font: inherit; padding: 4px 8px }
main { padding: 0 16px 40px }
article { padding: 14px 0; border-bottom: 1px solid var(--line); content-visibility: auto; contain-intrinsic-size: auto 280px }
h2 { font-size: 14px; margin: 0 }
.meta { color: var(--dim); font-size: 12px }
.verdict { display: inline-block; min-width: 5em; font-weight: 600 }
.pass, .agree { color: light-dark(#17752f, #5fd07d) } .fail { color: light-dark(#c01c1c, #ff7a7a) } .disputed { color: light-dark(#945c00, #eab04d) }
.row { display: flex; gap: 8px; overflow-x: auto; margin-top: 8px }
figure { margin: 0; flex: none } figcaption { font-size: 11px; color: var(--dim) }
img { display: block; width: 200px; background: repeating-conic-gradient(#bbb 0 25%, #ddd 0 50%) 0 0 / 16px 16px }
.absent { opacity: .4; text-decoration: line-through }
</style>
<header>
  <input id="text" type="search" placeholder="File name" aria-label="File name">
  <select id="verdict" aria-label="Verdict"></select>
  <select id="feature" aria-label="Feature"></select>
  <select id="order" aria-label="Order"><option value="worst">Worst first</option><option value="name">By name</option></select>
  <label><input id="all" type="checkbox"> All frames</label>
  <span id="count" class="meta"></span>
</header>
<main></main>
<script>
const results = [/*DATA*/].flat()
const COLUMNS = ["engine", ...["lottie-svg", "lottie-canvas", "skottie"].flatMap((name) => [name, name + " exact"])]
const PAGE_SIZE = 100
const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e }

function options(select, label, values) {
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  select.append(el("option", { value: "", textContent: label }))
  for (const [v, n] of [...counts].sort()) select.append(el("option", { value: v, textContent: v + " (" + n + ")" }))
}
options($("verdict"), "Any verdict", results.map((r) => r.verdict))
options($("feature"), "Any feature", results.flatMap((r) => r.features))

function figure(name, src, note) {
  return el("figure", {}, el("img", { src, loading: "lazy", alt: name }), el("figcaption", { textContent: name + (note ? " " + note : "") }))
}
function article(r) {
  const worst = r.frames.toSorted((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]
  const versus = (d) => Object.entries(d).map(([k, v]) => k + " " + v.wrong + "% peak " + v.peak).join(", ")
  const lines = [
    r.features.join(" "),
    Object.keys(r.engine).length && "engine vs: " + versus(r.engine),
    Object.keys(r.mutual).length && "oracles: " + versus(r.mutual),
    Object.keys(r.ae).length && "vs After Effects: " + versus(r.ae),
    r.error && "engine: " + r.error,
    ...Object.entries(r.oracles).filter(([, o]) => o.error).map(([k, o]) => k + ": " + o.error.split("\\n")[0]),
    r.missingAssets.length && "missing: " + r.missingAssets.join(", "),
  ].filter(Boolean)
  return el("article", {},
    el("h2", {}, el("span", { className: "verdict " + r.verdict, textContent: r.verdict }), r.path + "  " + r.score + (r.contested ? "  (oracles disagree)" : "")),
    ...lines.map((textContent) => el("div", { className: "meta", textContent })),
    ...($("all").checked ? r.frames : [worst]).filter(Boolean).map((f) => el("div", { className: "row" },
      ...COLUMNS.filter((c) => f.images[c]).map((c) => figure(c, f.images[c], r.oracles[c.replace(" exact", "")]?.judge === false ? "(not a judge)" : "")),
      ...(f.heatmap ? [figure("difference", f.heatmap, "frame " + f.frame + ", " + f.score)] : [el("span", { className: "meta", textContent: "frame " + f.frame })]))))
}
function show(limit = PAGE_SIZE) {
  const text = $("text").value.toLowerCase()
  const found = results.filter((r) => r.path.toLowerCase().includes(text)
    && (!$("verdict").value || r.verdict === $("verdict").value)
    && (!$("feature").value || r.features.includes($("feature").value)))
  if ($("order").value === "worst") found.sort((a, b) => b.score - a.score)
  $("count").textContent = found.length + " of " + results.length
  const more = el("button", { textContent: "Show more", onclick: () => show(limit + PAGE_SIZE) })
  document.querySelector("main").replaceChildren(...found.slice(0, limit).map(article), ...(found.length > limit ? [more] : []))
}
for (const id of ["text", "verdict", "feature", "order", "all"]) $(id).addEventListener("input", () => show())
show()
</script>
`
