import { parseSync } from "oxc-parser"

/** A node of the syntax tree. `parts` are the children as the source has them, `made` the text of one that is new. */
type Node = any

/**
 * Rewrites an expression from After Effects as bodymovin's panel does on export (src/helpers/expressions, a400a25 of
 * bodymovin-extension, with esprima 4 and escodegen 2). Written after reading it, and as patchy: what it does not look into,
 * such as the body of a `for...of`, a function in a call or a template, stays as it is. Only the layout differs.
 *
 * It knows ES2017. What is newer (`?.`, `??`, fields of classes, spread records) bodymovin leaves out of the file without a
 * word, so here it is an error. Variables have to be declared: it would put a `var` in front for them.
 */
export function exported(source: string): string {
  // Names are `_name` in lottie-web's interfaces. Meant for `layer.name`, it catches the members of any record.
  const text = source.replace(/([.'"])name([\s'";.)\]])/g, "$1_name$2")
  const { program: tree, errors }: { program: Node; errors: { message: string }[] } = parseSync("expression.js", text, { lang: "js", sourceType: "script", preserveParens: false, showSemanticErrors: true })
  if (errors.length) throw new SyntaxError(errors[0]!.message)
  remember(tree)
  if (!text.includes("use javascript")) operators(tree.body)
  transforms(tree.body, [])
  answer(tree.body)
  return `var $bm_rt;\n${print(tree, text).trim()}`
}

/** Whether it came after ES2017, which the parser knows no limit for. */
const newer = (node: Node): boolean =>
  /^(ChainExpression|ImportExpression|PropertyDefinition|AccessorProperty|PrivateIdentifier|StaticBlock)$/.test(node.type) ||
  /^(\?\?=?|&&=|\|\|=)$/.test(node.operator) ||
  (node.type === "Literal" && (node.bigint != null || (typeof node.value === "number" && node.raw.includes("_")))) ||
  (/^Object(Expression|Pattern)$/.test(node.type) && node.properties.some((it: Node) => /^(Spread|Rest)Element$/.test(it.type))) ||
  (node.type === "CatchClause" && !node.param) ||
  (node.type === "ForOfStatement" && node.await) ||
  (node.type === "VariableDeclaration" && /using/.test(node.kind)) ||
  (node.async && node.generator)

function remember(node: Node): void {
  if (newer(node)) throw new SyntaxError(`${node.type} is newer than ES2017`)
  const parts: Node[] = []
  for (const key in node) {
    const value = node[key]
    if (Array.isArray(value)) value.forEach((child, index) => child?.type && parts.push({ in: value, key: index, start: child.start, end: child.end }))
    else if (value?.type) parts.push({ in: node, key, start: value.start, end: value.end })
  }
  for (const part of parts) remember(part.in[part.key])
  node.parts = parts.sort((a, b) => a.start - b.start)
}

function print(node: Node, text: string): string {
  if (node.made) return node.made((n: Node) => (n.type === "SequenceExpression" ? `(${print(n, text)})` : print(n, text)))
  let out = ""
  let at = node.start
  const gap = (end: number) => text.slice(at, end).replace(/\/\*[^]*?\*\/|\/\/.*/g, "")
  for (const part of node.parts) {
    // `{a}` is a name and a value in the same place.
    if (part.start < at) continue
    out += gap(part.start) + print(part.in[part.key], text)
    at = part.end
  }
  const whole = node.parts.length ? out + gap(node.end) : text.slice(at, node.end)
  return /^(Expression|Return|Throw)Statement$/.test(node.type) && !whole.endsWith(";") ? `${whole};` : whole
}

const call = (name: string, ...args: Node[]): Node => ({
  type: "CallExpression", callee: { type: "Identifier", name }, arguments: args,
  made: (p: (n: Node) => string) => `${name}(${args.map(p).join(", ")})`,
})
const assign = (left: Node, right: Node): Node => {
  const node: Node = { type: "AssignmentExpression", operator: "=", left, right }
  node.made = (p: (n: Node) => string) => `${p(node.left)} = ${p(node.right)}`
  return node
}

// Operators, which become functions that also take lists.

const OPERATORS: Record<string, string> = { "+": "$bm_sum", "-": "$bm_sub", "*": "$bm_mul", "/": "$bm_div", "%": "$bm_mod" }
/** What it looks into, by where that is. */
const OPERAND = "Call Binary Unary Member"
const VALUE = `${OPERAND} Conditional Array Function Logical`
const LISTED = `${OPERAND} Assignment Conditional Array Logical`
const DECLARED = "Binary Unary Call Conditional Logical New ArrowFunction"
const BRANCH = "Assignment Binary Sequence Call Logical"
const ALONE = "Call Binary Unary Assignment Conditional Sequence Logical"

function within(node: Node, kinds: string): Node {
  const kind = node?.type.replace("Expression", "")
  if (!node || !kinds.split(" ").includes(kind)) return node
  const each = (list: Node[]) => list.forEach((n, i) => (list[i] = within(n, LISTED)))
  if (kind === "Binary") return binary(node)
  if (kind === "Unary") return node.operator === "-" && node.argument.type !== "Literal" ? call("$bm_neg", within(node.argument, OPERAND)) : node
  if (kind === "Call") {
    each(node.arguments)
    if (node.callee.type === "FunctionExpression") operators(node.callee.body.body)
  } else if (kind === "Member") {
    // `(a + b).length` makes it give up on the whole expression.
    if (/Binary|Unary/.test(node.object.type)) throw new Error("bodymovin leaves this expression out")
    node.property = within(node.property, "Binary Unary Call")
    node.object = within(node.object, "Call")
  } else if (kind === "Assignment") {
    if (node.operator === "+=" || node.operator === "-=") {
      const sum = call(OPERATORS[node.operator[0]], node.left, node.right)
      sum.arguments = [node.left, within(node.right, LISTED)]
      sum.made = (p: (n: Node) => string) => `${sum.callee.name}(${sum.arguments.map(p).join(", ")})`
      return assign(node.left, sum)
    }
    node.right = within(node.right, VALUE)
  } else if (kind === "Conditional") {
    node.test = within(node.test, "Binary")
    node.consequent = within(node.consequent, BRANCH)
    node.alternate = within(node.alternate, BRANCH)
  } else if (kind === "Logical") {
    node.right = within(node.right, VALUE)
    node.left = within(node.left, VALUE)
  } else if (kind === "Array") each(node.elements)
  else if (kind === "Sequence") each(node.expressions)
  else if (kind === "Function") operators(node.body.body)
  else if (kind === "ArrowFunction") node.body = within(node.body, VALUE)
  else if (kind === "New" && node.callee.type === "ClassExpression") for (const m of node.callee.body.body) operators(m.value.body.body)
  return node
}

function binary(node: Node): Node {
  const { left, right, operator } = node
  if (left.type === "Literal" && right.type === "Literal") return node
  if (operator === "instanceof" && right.name === "Array") return call("$bm_isInstanceOfArray", within(left, OPERAND))
  if (operator in OPERATORS) return call(OPERATORS[operator], within(left, OPERAND), within(right, OPERAND))
  node.left = within(left, "Binary")
  node.right = within(right, "Binary")
  return node
}

function operators(body: Node[]): void {
  const inside = (n: Node) => {
    if (n?.type === "BlockStatement") operators(n.body)
    else if (n) operators([n])
  }
  for (const n of body) {
    if (n.type === "ExpressionStatement") n.expression = within(n.expression, ALONE)
    else if (n.type === "VariableDeclaration") for (const d of n.declarations) d.init = within(d.init, DECLARED)
    else if (n.type === "ReturnStatement") n.argument = within(n.argument, OPERAND)
    else if (n.type === "IfStatement") {
      n.test = within(n.test, "Binary")
      inside(n.consequent)
      inside(n.alternate)
    } else if (/^(FunctionDeclaration|WhileStatement|ForStatement)$/.test(n.type)) inside(n.body)
    else if (n.type === "TryStatement") [n.block, n.handler?.body].forEach(inside)
    else if (n.type === "SwitchStatement") for (const c of n.cases) operators(c.consequent)
  }
}

// `position` and the like, which become members of `$bm_transform`.

const RESERVED = ["position", "scale", "anchorPoint", "rotation"]

function transforms(body: Node[], known: string[]): void {
  const inner: [Node[], string[]][] = []
  const visit = (n: Node): Node => {
    const each = (list: Node[]) => list.forEach((x, i) => x && (list[i] = visit(x)))
    const block = (b: Node, params: Node[] = []) => b?.type === "BlockStatement" && inner.push([b.body, params.map((p) => p.name)])
    switch (n?.type) {
      case "Identifier":
        return RESERVED.includes(n.name) && !known.includes(n.name) ? { type: "MemberExpression", object: {}, property: {}, made: () => `$bm_transform.${n.name}` } : n
      case "CallExpression":
        each(n.arguments)
        if (n.callee.type === "FunctionExpression") block(n.callee.body, n.callee.params)
        break
      case "FunctionExpression": block(n.body, n.params); break
      case "MemberExpression":
        if (n.object.type === "Identifier") n.object = visit(n.object)
        if (n.computed) n.property = visit(n.property)
        break
      case "AssignmentExpression":
        if (n.left.type === "MemberExpression") visit(n.left)
        n.right = visit(n.right)
        break
      case "ConditionalExpression":
        for (const key of ["test", "consequent", "alternate"]) n[key] = visit(n[key])
        break
      case "LogicalExpression":
      case "BinaryExpression":
        n.left = visit(n.left)
        n.right = visit(n.right)
        break
      case "UnaryExpression": n.argument = visit(n.argument); break
      case "ArrayExpression": each(n.elements); break
      case "SequenceExpression": each(n.expressions); break
      case "ExpressionStatement": n.expression = visit(n.expression); break
      case "ReturnStatement": if (n.argument) n.argument = visit(n.argument); break
      case "VariableDeclaration": for (const d of n.declarations) if (d.init) d.init = visit(d.init); break
      case "FunctionDeclaration": block(n.body, n.params); break
      case "IfStatement":
        if (/Logical|Binary/.test(n.test.type)) visit(n.test)
        for (const part of [n.consequent, n.alternate]) if (!block(part) && /If|Return|ExpressionS/.test(part?.type)) visit(part)
        break
      case "TryStatement": block(n.block); block(n.handler?.body); break
      case "WhileStatement": n.test = visit(n.test); block(n.body); break
      case "SwitchStatement":
        n.discriminant = visit(n.discriminant)
        for (const c of n.cases) for (const s of c.consequent) if (!block(s) && s.type === "ExpressionStatement") visit(s)
    }
    return n
  }
  for (const n of body) if (n.type === "VariableDeclaration") known = [...known, ...n.declarations.map((d: Node) => d.id.name)]
  for (const n of body) visit(n)
  for (const [b, params] of inner) transforms(b, [...params, ...known])
}

// What the expression comes to, which is assigned to `$bm_rt`.

const ANSWERS = /^(Literal|Identifier|(Call|Array|Binary|Member|Logical|Unary|Conditional|Assignment)Expression)$/

function answer(body: Node[]): void {
  for (let i = body.length - 1; i >= 0; i--) {
    const n = body[i]
    if (n.type === "IfStatement") {
      // The statement before it may give the value too.
      branch(n)
      continue
    }
    if (n.type === "EmptyStatement" || n.type === "FunctionDeclaration" || n.type === "BreakStatement") continue
    if (n.type === "ExpressionStatement") settle(n)
    if (n.type === "SwitchStatement") for (const c of n.cases) answer(c.consequent)
    if (n.type === "TryStatement") for (const b of [n.block, n.handler?.body]) if (b) answer(b.body)
    return
  }
}

function branch(n: Node): void {
  for (const part of [n.consequent, n.alternate]) {
    if (part?.type === "BlockStatement") answer(part.body)
    else if (part?.type === "ExpressionStatement") settle(part)
    else if (part?.type === "IfStatement" && part === n.alternate) branch(part)
  }
}

/** A template, `new` and a function are not in its list, and stay what they are. */
function settle(n: Node): void {
  const target = { type: "Identifier", name: "$bm_rt", made: () => "$bm_rt" }
  if (n.expression.type === "SequenceExpression") {
    const list = n.expression.expressions
    list[list.length - 1] = assign(target, list[list.length - 1])
  } else if (ANSWERS.test(n.expression.type)) n.expression = assign(target, n.expression)
}
