/**
 * Recovery/generator for the capability catalogue split.
 *
 * Uses the committed catalogue's pre-array block for shared types/helpers, keeps
 * the already-generated domain entry bodies, and regenerates imports from a
 * symbol index across src/.
 */
import { execFileSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"

const root = path.resolve(".")
const read = (p) => fs.readFileSync(path.join(root, p), "utf8")
const write = (p, text) => {
  fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
  fs.writeFileSync(path.join(root, p), text)
}

const strip = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/"(?:\\.|[^"\\])*"/g, " ")
    .replace(/'(?:\\.|[^'\\])*'/g, " ")
    .replace(/`(?:\\.|[^`\\])*`/g, " ")

const identifiers = (text) => {
  const used = new Set()
  for (const match of strip(text).matchAll(/\b[A-Za-z_$][\w$]*\b/g)) used.add(match[0])
  return used
}

const removeImports = (text) =>
  text.replace(/^import[\s\S]*?from\s+"[^"]+";?/gm, "")

const moduleAliases = (fromDir, moduleFile) => {
  const rel = path.relative(path.join(root, "src/capabilities", fromDir), path.join(root, "src", moduleFile))
  return rel.split(path.sep).join("/").replace(/^([^./])/, "./$1")
}

const collectExports = () => {
  const map = new Map()
  const add = (name, moduleFile) => {
    if (!map.has(name)) map.set(name, moduleFile)
  }
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === "domains" || entry.name === "node_modules") continue
        walk(full)
      } else if (entry.name.endsWith(".ts")) {
        const rel = path.relative(path.join(root, "src"), full).split(path.sep).join("/")
        if (rel === "capabilities/catalogue.ts" || rel === "capabilities/catalogue-core.ts") continue
        const text = fs.readFileSync(full, "utf8")
        for (const match of text.matchAll(/^export\s+(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
          add(match[1], rel)
        }
      }
    }
  }
  walk(path.join(root, "src"))
  return map
}

const exportMap = collectExports()
const coreExports = new Map()
const coreFromDefault = new Map()

const renderImports = (used, fromDir, includeCore = true, localNames = new Set()) => {
  const groups = new Map()
  for (const name of used) {
    if (localNames.has(name)) continue
    if (name === "Effect") {
      groups.set("__namespace_effect__", new Set(["Effect"]))
      continue
    }
    if (name === "Schema" || name === "JsonSchema") {
      groups.set("effect", new Set([...(groups.get("effect") ?? []), name]))
      continue
    }
    if (includeCore && coreFromDefault.has(name)) {
      groups.set("__core__", new Set([...(groups.get("__core__") ?? []), name]))
      continue
    }
    const moduleFile = exportMap.get(name)
    if (!moduleFile) continue
    const spec = moduleFile === "capabilities/schemas.ts"
      ? moduleAliases(fromDir, moduleFile)
      : moduleAliases(fromDir, moduleFile)
    groups.set(spec, new Set([...(groups.get(spec) ?? []), name]))
  }
  const lines = []
  for (const [moduleName, names] of groups) {
    if (moduleName === "__core__") {
      lines.push(`import { ${[...names].join(", ")} } from "${fromDir === "domains" ? "../catalogue-core.ts" : "./catalogue-core.ts"}";`)
    } else if (moduleName === "__namespace_effect__") {
      lines.push(`import * as Effect from "effect/Effect";`)
    } else {
      lines.push(`import { ${[...names].join(", ")} } from "${moduleName}";`)
    }
  }
  return lines.join("\n")
}

const head = execFileSync("git", ["show", "HEAD:src/capabilities/catalogue.ts"], {
  cwd: root,
  encoding: "utf8"
})
const headArray = head.indexOf("const CAPABILITY_ENTRIES")
if (headArray < 0) throw new Error("HEAD CAPABILITY_ENTRIES not found")
const headPre = head.slice(0, headArray)
const coreBodyRaw = removeImports(headPre)
let coreBody = coreBodyRaw
  .replace(/^(type|interface|const|function|class|enum)\s+([A-Za-z_$][\w$]*)/gm, "export $1 $2")
  .replace(/^export export /gm, "export ")
for (const match of coreBody.matchAll(/^export\s+(type|interface|const|function|class|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
  coreExports.set(match[2], match[1])
  coreFromDefault.set(match[2], true)
}

const coreUsed = identifiers(coreBody)
const coreLocalNames = new Set([...coreExports.keys(), "CAPABILITY_ENTRIES"])
const coreImports = renderImports(coreUsed, ".", false, coreLocalNames)
const coreSource = `/** Shared capability types and entry constructors. */\n${coreImports}\n${coreBody.trimStart()}`
write("src/capabilities/catalogue-core.ts", coreSource)

const composer = read("src/capabilities/catalogue.ts")
const domainImportRe = /import \{ entries as (\w+) \} from "\.\/domains\/([^"]+)\.ts";/g
const domainImports = []
let match
while ((match = domainImportRe.exec(composer)) !== null) {
  domainImports.push({ alias: match[1], file: match[2] })
}
if (domainImports.length === 0) throw new Error("No generated domain imports found")

const composeStart = composer.indexOf("const CAPABILITY_ENTRIES")
const composeEnd = composer.indexOf("\n];", composeStart)
const postSource = composer.slice(composeEnd + 3)

const domains = []
for (const entry of domainImports) {
  const file = `src/capabilities/domains/${entry.file}.ts`
  const current = read(file)
  const start = current.indexOf("export const entries")
  const open = current.indexOf("[", start)
  const close = current.lastIndexOf("];")
  const sectionText = current.slice(open + 1, close)
  const used = identifiers(sectionText)
  used.add("CapabilityEntry")
  const imports = renderImports(used, "domains")
  const header = current.slice(0, current.indexOf("\n", current.indexOf("*/")) + 1)
  const body = `${header}${imports}\n\nexport const entries: ReadonlyArray<CapabilityEntry> = [\n${sectionText}\n];\n`
  write(file, body)
  domains.push(entry)
}

const postUsed = identifiers(postSource)
postUsed.add("CapabilityEntry")
const postLocalNames = new Set()
for (const match of postSource.matchAll(/^(?:export\s+)?(?:const|let|function|class|interface|type)\s+([A-Za-z_$][\w$]*)/gm)) {
  postLocalNames.add(match[1])
}
const postImports = renderImports(postUsed, ".", true, postLocalNames)
const domainLines = domains
  .map(({ alias, file }) => `import { entries as ${alias} } from "./domains/${file}.ts";`)
  .join("\n")
const composed = `/**\n * Capability catalogue composer. Domain entries live in ./domains/*.ts.\n */\n${postImports}\n${domainLines}\n\nconst CAPABILITY_ENTRIES: ReadonlyArray<CapabilityEntry> = [\n${domains
  .map(({ alias }) => `  ...${alias}`)
  .join(",\n")}\n];\n${postSource.trimStart()}`
write("src/capabilities/catalogue.ts", composed)

console.log(`Rebuilt core and ${domains.length} domain modules.`)
