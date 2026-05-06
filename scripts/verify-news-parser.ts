import assert from 'node:assert/strict'
import { parseNewsSms } from '../lib/news/service'

function assertIntent(body: string, expected: ReturnType<typeof parseNewsSms>) {
  assert.deepEqual(parseNewsSms(body), expected, body)
}

assertIntent('NEWS HELP', { type: 'help' })
assertIntent('N HELP', { type: 'help' })
assertIntent('NEWS STOP', { type: 'unsubscribe', allNews: true })
assertIntent('NEWS UNSUB', { type: 'unsubscribe', allNews: true })
assertIntent('NEWS ALL STOP', { type: 'unsubscribe', allNews: true })
assertIntent('NEWS ALL UNSUB', { type: 'unsubscribe', allNews: true })
assertIntent('STOP NEWS', { type: 'unsubscribe', allNews: true })
assertIntent('NEWS 11205 STOP', { type: 'unsubscribe', category: 'williamsburg', zip: '11205', allNews: false })
assertIntent('NEWS BP UNSUB', { type: 'unsubscribe', category: 'boro_park', zip: null, allNews: false })

// Existing working commands stay intact.
assertIntent('NEWS', { type: 'menu' })
assertIntent('N', { type: 'menu' })
assertIntent('NEWS 11205', { type: 'list', category: 'williamsburg', zip: '11205' })
assertIntent('NEWS BP', { type: 'list', category: 'boro_park', zip: null })
assertIntent('NEWS ISRAEL', { type: 'list', category: 'israel', zip: null })
assertIntent('NEWS 11205 SUB', { type: 'subscribe', category: 'williamsburg', zip: '11205' })
assertIntent('SUB NEWS BP', { type: 'subscribe', category: 'boro_park', zip: null })
assertIntent('UNSUB NEWS BP', { type: 'unsubscribe', category: 'boro_park', zip: null, allNews: false })

console.log('News SMS parser verification passed')
