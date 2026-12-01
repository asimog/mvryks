export interface Semver {
  readonly major: number
  readonly minor: number
  readonly patch: number
  readonly prerelease: ReadonlyArray<string>
}

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

export const parseSemver = (value: string): Semver | null => {
  const match = SEMVER_PATTERN.exec(value.trim())
  if (!match) return null
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (![major, minor, patch].every((part) => Number.isSafeInteger(part))) return null
  return {
    major,
    minor,
    patch,
    prerelease: match[4] ? match[4].split(".") : []
  }
}

export const isSemver = (value: string): boolean => parseSemver(value) !== null

const comparePrerelease = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): number => {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1
  if (b.length === 0) return -1
  const max = Math.max(a.length, b.length)
  for (let i = 0; i < max; i++) {
    const left = a[i]
    const right = b[i]
    if (left === undefined) return -1
    if (right === undefined) return 1
    if (left === right) continue
    const leftNumber = /^\d+$/.test(left)
    const rightNumber = /^\d+$/.test(right)
    if (leftNumber && rightNumber) return Number(left) < Number(right) ? -1 : 1
    if (leftNumber) return -1
    if (rightNumber) return 1
    return left < right ? -1 : 1
  }
  return 0
}

export const compareSemver = (a: Semver, b: Semver): number => {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1
  return comparePrerelease(a.prerelease, b.prerelease)
}

interface Comparator {
  readonly operator: "=" | ">=" | ">" | "<=" | "<" | "^" | "~"
  readonly version: Semver
}

const parseComparator = (token: string): Comparator | null => {
  const trimmed = token.trim()
  if (!trimmed) return null
  const operator: Comparator["operator"] = trimmed.startsWith(">=")
    ? ">="
    : trimmed.startsWith("<=")
      ? "<="
      : trimmed.startsWith(">")
        ? ">"
        : trimmed.startsWith("<")
          ? "<"
          : trimmed.startsWith("^")
            ? "^"
            : trimmed.startsWith("~")
              ? "~"
              : "="
  const rawVersion = operator === "=" ? trimmed : trimmed.slice(operator.length).trim()
  const version = parseSemver(rawVersion)
  return version ? { operator, version } : null
}

const matchesComparator = (candidate: Semver, comparator: Comparator): boolean => {
  const cmp = compareSemver(candidate, comparator.version)
  switch (comparator.operator) {
    case "=":
      return cmp === 0
    case ">=":
      return cmp >= 0
    case ">":
      return cmp > 0
    case "<=":
      return cmp <= 0
    case "<":
      return cmp < 0
    case "^": {
      if (cmp < 0) return false
      if (comparator.version.major > 0) return candidate.major === comparator.version.major
      if (comparator.version.minor > 0) {
        return candidate.major === 0 && candidate.minor === comparator.version.minor
      }
      return candidate.major === 0 && candidate.minor === 0 && candidate.patch === comparator.version.patch
    }
    case "~": {
      if (cmp < 0) return false
      return candidate.major === comparator.version.major && candidate.minor === comparator.version.minor
    }
  }
}

/**
 * Conservative semver range support: `*`, exact, `^`, `~`, and whitespace-separated comparators
 * (`>=0.1.0 <1.0.0`). Ranges outside this subset are rejected at manifest validation.
 */
export const satisfiesRange = (version: string, range?: string): boolean => {
  const candidate = parseSemver(version)
  if (!candidate) return false
  const rawRange = range?.trim()
  if (!rawRange || rawRange === "*") return true
  const comparators = rawRange.split(/\s+/).map(parseComparator)
  if (comparators.some((comparator) => comparator === null)) return false
  return comparators.every((comparator) => comparator !== null && matchesComparator(candidate, comparator))
}

export const isSupportedRange = (range?: string): boolean => {
  const rawRange = range?.trim()
  if (!rawRange || rawRange === "*") return true
  return rawRange
    .split(/\s+/)
    .every((token) => parseComparator(token) !== null)
}
