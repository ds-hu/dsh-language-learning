import assert from 'node:assert/strict'
import test from 'node:test'
import { computeWordDiff } from '../src/shared/diff.ts'

test('computeWordDiff returns equal token for identical inputs', () => {
  assert.deepEqual(computeWordDiff('Hello world.', 'Hello world.'), [
    { kind: 'equal', value: 'Hello world.' },
  ])
})

test('computeWordDiff handles empty strings cleanly', () => {
  assert.deepEqual(computeWordDiff('', ''), [])
  assert.deepEqual(computeWordDiff('', 'Hi there'), [{ kind: 'insert', value: 'Hi there' }])
  assert.deepEqual(computeWordDiff('Old text', ''), [{ kind: 'delete', value: 'Old text' }])
})

test('computeWordDiff highlights targeted word replacements while keeping context', () => {
  const diff = computeWordDiff('I am very agree with you.', 'I strongly agree with you.')
  const deleted = diff.filter(t => t.kind === 'delete').map(t => t.value.trim())
  const inserted = diff.filter(t => t.kind === 'insert').map(t => t.value.trim())
  assert.ok(deleted.some(d => d.includes('am') || d.includes('very')))
  assert.ok(inserted.some(i => i.includes('strongly')))
  assert.ok(diff.some(t => t.kind === 'equal' && t.value.includes('agree with you.')))
})
