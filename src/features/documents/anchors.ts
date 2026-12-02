import type { AnchorKind, AnchorLocator, AnchorStatus } from "../../domain/models.ts"

export interface AnchorReanchorInput {
  readonly status: AnchorStatus
  readonly kind: AnchorKind
  readonly locator: AnchorLocator
  readonly quote: string
  readonly versionNo: number
  readonly versionSha256: string
}

export interface AnchorReanchorResult {
  readonly status: AnchorStatus
  readonly locator: AnchorLocator
  readonly quote: string
  readonly versionNo: number
  readonly versionSha256: string
}

export interface DiffHunk {
  readonly kind: "equal" | "add" | "remove"
  readonly line: string
  readonly leftLine?: number
  readonly rightLine?: number
}

export interface DocumentDiffSummary {
  readonly added: number
  readonly removed: number
  readonly unchanged: number
  readonly hunks: ReadonlyArray<DiffHunk>
}

const CONTEXT_WINDOW = 32

const commonSuffixLen = (a: string, b: string): number => {
  const limit = Math.min(a.length, b.length)
  let count = 0
  while (count < limit && a.charCodeAt(a.length - 1 - count) === b.charCodeAt(b.length - 1 - count)) {
    count += 1
  }
  return count
}

const commonPrefixLen = (a: string, b: string): number => {
  const limit = Math.min(a.length, b.length)
  let count = 0
  while (count < limit && a.charCodeAt(count) === b.charCodeAt(count)) {
    count += 1
  }
  return count
}

const findAllIndices = (haystack: string, needle: string): ReadonlyArray<number> => {
  if (!needle) return []
  const indices: Array<number> = []
  let pos = 0
  while (pos <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, pos)
    if (found < 0) break
    indices.push(found)
    pos = found + 1
  }
  return indices
}

const pickBestCandidateIndex = (
  text: string,
  candidates: ReadonlyArray<number>,
  quoteLength: number,
  targetOffset: number,
  wantedPrefix: string,
  wantedSuffix: string
): number => {
  let bestIdx = candidates[0]!
  let bestScore = Number.NEGATIVE_INFINITY
  for (const idx of candidates) {
    const actualPrefix = text.slice(Math.max(0, idx - CONTEXT_WINDOW), idx)
    const actualSuffix = text.slice(idx + quoteLength, idx + quoteLength + CONTEXT_WINDOW)
    const score =
      commonSuffixLen(actualPrefix, wantedPrefix) * 4 +
      commonPrefixLen(actualSuffix, wantedSuffix) * 4 -
      Math.abs(idx - targetOffset) / 10000
    if (score > bestScore) {
      bestScore = score
      bestIdx = idx
    }
  }
  return bestIdx
}

const normalizeWithMap = (text: string): { readonly normalized: string; readonly map: ReadonlyArray<number> } => {
  let normalized = ""
  const map: Array<number> = []
  let prevSpace = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (/\s/.test(ch)) {
      if (!prevSpace && normalized.length > 0) {
        normalized += " "
        map.push(i)
      }
      prevSpace = true
    } else {
      normalized += ch
      map.push(i)
      prevSpace = false
    }
  }
  if (normalized.endsWith(" ")) {
    normalized = normalized.slice(0, -1)
    map.pop()
  }
  return { normalized, map }
}

/**
 * Deterministically re-anchors a document anchor across a version bump.
 * Preserves origin metadata on the caller record; returns updated status, locator,
 * quote, and target version/hash.
 */
export function reanchorLocator(
  anchor: AnchorReanchorInput,
  _oldText: string | null,
  newText: string | null,
  nextVersionNo: number,
  nextSha256: string
): AnchorReanchorResult {
  if (anchor.status === "resolved") {
    return {
      status: "resolved",
      locator: anchor.locator,
      quote: anchor.quote,
      versionNo: nextVersionNo,
      versionSha256: nextSha256
    }
  }

  const quote = (anchor.locator.quote ?? anchor.quote ?? "").trim()
  if (newText === null) {
    if ((anchor.kind === "page_region" || anchor.kind === "cell_range") && quote.length === 0) {
      return {
        status: anchor.versionSha256 === nextSha256 ? "anchored" : "reanchored",
        locator: anchor.locator,
        quote: anchor.quote,
        versionNo: nextVersionNo,
        versionSha256: nextSha256
      }
    }
    return {
      status: anchor.versionSha256 === nextSha256 ? anchor.status : "detached",
      locator: anchor.locator,
      quote: anchor.quote,
      versionNo: nextVersionNo,
      versionSha256: nextSha256
    }
  }

  if (quote.length === 0) {
    if (anchor.locator.headingPath && !newText.includes(anchor.locator.headingPath)) {
      return {
        status: "detached",
        locator: anchor.locator,
        quote: anchor.quote,
        versionNo: nextVersionNo,
        versionSha256: nextSha256
      }
    }
    if (anchor.locator.paragraphIndex !== undefined) {
      const paragraphs = newText.split(/\n+/).filter((p) => p.trim().length > 0)
      if (anchor.locator.paragraphIndex < 0 || anchor.locator.paragraphIndex >= paragraphs.length) {
        return {
          status: "detached",
          locator: anchor.locator,
          quote: anchor.quote,
          versionNo: nextVersionNo,
          versionSha256: nextSha256
        }
      }
    }
    return {
      status: anchor.versionSha256 === nextSha256 ? "anchored" : "reanchored",
      locator: anchor.locator,
      quote: anchor.quote,
      versionNo: nextVersionNo,
      versionSha256: nextSha256
    }
  }

  const startOffset = anchor.locator.startOffset
  const endOffset = anchor.locator.endOffset
  if (
    startOffset !== undefined &&
    endOffset !== undefined &&
    startOffset >= 0 &&
    endOffset <= newText.length &&
    newText.slice(startOffset, endOffset) === quote
  ) {
    return {
      status: anchor.versionSha256 === nextSha256 && anchor.status === "anchored" ? "anchored" : "reanchored",
      locator: {
        ...anchor.locator,
        quote,
        startOffset,
        endOffset,
        prefix: newText.slice(Math.max(0, startOffset - CONTEXT_WINDOW), startOffset),
        suffix: newText.slice(endOffset, endOffset + CONTEXT_WINDOW)
      },
      quote,
      versionNo: nextVersionNo,
      versionSha256: nextSha256
    }
  }

  const exactMatches = findAllIndices(newText, quote)
  if (exactMatches.length > 0) {
    const targetOffset = startOffset ?? 0
    const wantedPrefix = anchor.locator.prefix ?? ""
    const wantedSuffix = anchor.locator.suffix ?? ""
    const bestIdx = pickBestCandidateIndex(newText, exactMatches, quote.length, targetOffset, wantedPrefix, wantedSuffix)
    const nextEnd = bestIdx + quote.length
    return {
      status: "reanchored",
      locator: {
        ...anchor.locator,
        quote,
        startOffset: bestIdx,
        endOffset: nextEnd,
        prefix: newText.slice(Math.max(0, bestIdx - CONTEXT_WINDOW), bestIdx),
        suffix: newText.slice(nextEnd, nextEnd + CONTEXT_WINDOW)
      },
      quote,
      versionNo: nextVersionNo,
      versionSha256: nextSha256
    }
  }

  const normalizedQuote = quote.replace(/\s+/g, " ").trim()
  if (normalizedQuote.length > 0) {
    const { normalized, map } = normalizeWithMap(newText)
    const normMatches = findAllIndices(normalized, normalizedQuote)
    if (normMatches.length > 0) {
      const targetOffset = startOffset ?? 0
      const wantedPrefix = (anchor.locator.prefix ?? "").replace(/\s+/g, " ")
      const wantedSuffix = (anchor.locator.suffix ?? "").replace(/\s+/g, " ")
      const bestNormIdx = pickBestCandidateIndex(
        normalized,
        normMatches,
        normalizedQuote.length,
        targetOffset,
        wantedPrefix,
        wantedSuffix
      )
      if (bestNormIdx + normalizedQuote.length - 1 < map.length) {
        const realStart = map[bestNormIdx]!
        const realEnd = map[bestNormIdx + normalizedQuote.length - 1]! + 1
        const matchedSlice = newText.slice(realStart, realEnd)
        return {
          status: "reanchored",
          locator: {
            ...anchor.locator,
            quote: matchedSlice,
            startOffset: realStart,
            endOffset: realEnd,
            prefix: newText.slice(Math.max(0, realStart - CONTEXT_WINDOW), realStart),
            suffix: newText.slice(realEnd, realEnd + CONTEXT_WINDOW)
          },
          quote: matchedSlice,
          versionNo: nextVersionNo,
          versionSha256: nextSha256
        }
      }
    }
  }

  return {
    status: "detached",
    locator: anchor.locator,
    quote: anchor.quote || quote,
    versionNo: nextVersionNo,
    versionSha256: nextSha256
  }
}

export function computeLineDiff(leftText: string, rightText: string): DocumentDiffSummary {
  const left = leftText === "" ? [] : leftText.replace(/\r\n/g, "\n").split("\n")
  const right = rightText === "" ? [] : rightText.replace(/\r\n/g, "\n").split("\n")

  if (left.length * right.length > 250_000) {
    const hunks: Array<DiffHunk> = [
      ...left.map((line, i) => ({ kind: "remove" as const, line, leftLine: i + 1 })),
      ...right.map((line, i) => ({ kind: "add" as const, line, rightLine: i + 1 }))
    ]
    return { added: right.length, removed: left.length, unchanged: 0, hunks }
  }

  const m = left.length
  const n = right.length
  const dp: Array<Int32Array> = Array.from({ length: m + 1 }, () => new Int32Array(n + 1))
  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i]!
    const nextRow = dp[i + 1]!
    for (let j = n - 1; j >= 0; j -= 1) {
      row[j] = left[i] === right[j] ? 1 + nextRow[j + 1]! : Math.max(nextRow[j]!, row[j + 1]!)
    }
  }

  const hunks: Array<DiffHunk> = []
  let i = 0
  let j = 0
  let added = 0
  let removed = 0
  let unchanged = 0

  while (i < m && j < n) {
    if (left[i] === right[j]) {
      hunks.push({ kind: "equal", line: left[i]!, leftLine: i + 1, rightLine: j + 1 })
      unchanged += 1
      i += 1
      j += 1
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      hunks.push({ kind: "remove", line: left[i]!, leftLine: i + 1 })
      removed += 1
      i += 1
    } else {
      hunks.push({ kind: "add", line: right[j]!, rightLine: j + 1 })
      added += 1
      j += 1
    }
  }
  while (i < m) {
    hunks.push({ kind: "remove", line: left[i]!, leftLine: i + 1 })
    removed += 1
    i += 1
  }
  while (j < n) {
    hunks.push({ kind: "add", line: right[j]!, rightLine: j + 1 })
    added += 1
    j += 1
  }

  return { added, removed, unchanged, hunks }
}
