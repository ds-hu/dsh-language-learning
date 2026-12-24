import type { DiffToken } from './types.ts'

/**
 * Split text into whitespace-preserving tokens (words, punctuation runs, whitespace runs)
 * so diffs render cleanly without losing spacing or punctuation.
 */
export function tokenizeForDiff(text: string): string[] {
  if (!text) return []
  return text.match(/\s+|[A-Za-z0-9'’-]+|[^\sA-Za-z0-9'’-]+/g) ?? [text]
}

/**
 * Compute a lightweight LCS word-level diff between original and revised text.
 * Falls back to a single replace pair for very long texts (> 400 tokens each)
 * to keep UI rendering instant.
 */
export function computeWordDiff(original: string, revised: string): DiffToken[] {
  if (original === revised) {
    return original ? [{ kind: 'equal', value: original }] : []
  }
  const a = tokenizeForDiff(original)
  const b = tokenizeForDiff(revised)
  const m = a.length
  const n = b.length

  if (m === 0) return [{ kind: 'insert', value: revised }]
  if (n === 0) return [{ kind: 'delete', value: original }]

  if (m * n > 160_000) {
    return [
      { kind: 'delete', value: original },
      { kind: 'insert', value: revised },
    ]
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1))
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i]!
    const nextRow = dp[i + 1]!
    const ai = a[i]!
    for (let j = n - 1; j >= 0; j--) {
      if (ai === b[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1
      } else {
        const down = nextRow[j] ?? 0
        const right = row[j + 1] ?? 0
        row[j] = down >= right ? down : right
      }
    }
  }

  const raw: DiffToken[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ kind: 'equal', value: a[i]! })
      i++
      j++
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      raw.push({ kind: 'delete', value: a[i]! })
      i++
    } else {
      raw.push({ kind: 'insert', value: b[j]! })
      j++
    }
  }
  while (i < m) raw.push({ kind: 'delete', value: a[i++]! })
  while (j < n) raw.push({ kind: 'insert', value: b[j++]! })

  // Coalesce adjacent tokens of the same kind for cleaner markup.
  const merged: DiffToken[] = []
  for (const token of raw) {
    const prev = merged[merged.length - 1]
    if (prev && prev.kind === token.kind) {
      prev.value += token.value
    } else {
      merged.push({ ...token })
    }
  }
  return merged
}
