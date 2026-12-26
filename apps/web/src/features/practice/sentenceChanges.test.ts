import { expect, it } from 'vitest'
import { sentenceChanges } from './sentenceChanges'

it.each([
  ['He go to school yesterday.', 'He went to school yesterday.', [{ original: 'go', corrected: 'went' }]],
  ['She is teacher.', 'She is a teacher.', [{ original: '', corrected: 'a' }]],
  ['I am am happy.', 'I am happy.', [{ original: 'am', corrected: '' }]],
  ['I like English.', 'I like English.', []],
  ['I  like English.', 'I like English.', []],
  ['I has a apple.', 'I have an apple.', [{ original: 'has a', corrected: 'have an' }]],
  ['In 2020, Priya work at Google.', 'In 2020, Priya works at Google.', [{ original: 'work', corrected: 'works' }]],
  ['I joined 2020.', 'I joined in 2020.', [{ original: '', corrected: 'in' }]],
  ['India became independent in 2020.', 'India became independent in 2020.', []],
  ['We met on 15/08/2026 in Chennai.', 'We met on 15/08/2026 in Chennai.', []],
] as const)('derives actual changes in %s', (original, corrected, changes) => {
  expect(sentenceChanges(original, corrected)).toEqual(changes)
})

it('bounds work for long sentences and keeps only the changed source words', () => {
  const prefix = 'word '.repeat(600)
  expect(sentenceChanges(`${prefix}go today`, `${prefix}went today`)).toEqual([{ original: 'go', corrected: 'went' }])
})
