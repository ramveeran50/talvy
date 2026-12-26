export interface SentenceChange { original: string; corrected: string }

/** Every displayed word comes from the two actual sentences, never model change labels. */
export function sentenceChanges(original: string, corrected: string): SentenceChange[] {
  const before = original.match(/\S+/g) ?? []
  const after = corrected.match(/\S+/g) ?? []
  if (before.join(' ') === after.join(' ')) return []
  // Bound comparison work even if an unusually long provider sentence reaches the UI.
  if (before.length * after.length > 250000) {
    let start = 0; let endBefore = before.length; let endAfter = after.length
    while (start < endBefore && start < endAfter && before[start] === after[start]) start++
    while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) { endBefore--; endAfter-- }
    return [{ original: before.slice(start, endBefore).join(' '), corrected: after.slice(start, endAfter).join(' ') }]
  }
  const width = after.length + 1
  const lengths = new Uint16Array((before.length + 1) * width)
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i * width + j] = before[i] === after[j] ? lengths[(i + 1) * width + j + 1]! + 1
        : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
    }
  }
  const changes: SentenceChange[] = []
  let i = 0; let j = 0; let removed: string[] = []; let added: string[] = []
  function flush() {
    if (removed.length || added.length) changes.push({ original: removed.join(' '), corrected: added.join(' ') })
    removed = []; added = []
  }
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) { flush(); i++; j++ }
    else if (j < after.length && (i === before.length || lengths[i * width + j + 1]! > lengths[(i + 1) * width + j]!)) added.push(after[j++]!)
    else removed.push(before[i++]!)
  }
  flush()
  return changes
}
