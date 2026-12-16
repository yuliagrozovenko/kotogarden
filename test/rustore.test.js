import { test } from 'node:test'
import assert from 'node:assert/strict'
import { grantDemo, syncDemo } from '../src/rustore.js'
import { fresh, readSave } from '../src/game.js'
import { PRODUCT, EFFECT } from '../src/product.js'

test('Android demo: permanent demo offers, daily bonus and durable reload', () => {
  const save = fresh(),
    sdk = {}
  let calls = 0
  const persist = () => {
    calls++
    return 'cached'
  }
  assert.equal(grantDemo(save, 'daily_demo', persist, 20260515), true)
  assert.equal(grantDemo(save, 'daily_demo', persist, 20260515), false)
  assert.equal(grantDemo(save, 'daily_demo', persist, 20260516), true)
  assert.equal(grantDemo(save, 'kotogarden_100', persist), true)
  assert.equal(grantDemo(save, 'kotogarden_500', persist), true)
  assert.equal(grantDemo(save, PRODUCT, persist), true)
  assert.equal(grantDemo(save, PRODUCT, persist), false)
  assert.equal(grantDemo(save, EFFECT, persist), true)
  assert.equal(grantDemo(save, 'daily_demo', persist, 20260517), false)
  const loaded = readSave(JSON.stringify(save))
  syncDemo(sdk, loaded)
  assert.equal(loaded.coins, 780)
  assert.deepEqual(sdk, { golden: true, effect: true })
  assert.equal(calls, 6)
})
test('Android demo: refuse unknown products and rollback failed persistence', () => {
  const save = fresh()
  const original = structuredClone(save)
  for (const sku of [PRODUCT, EFFECT, 'kotogarden_500', 'daily_demo', 'unknown', 'constructor']) {
    assert.equal(
      grantDemo(save, sku, () => false),
      false
    )
    assert.deepEqual(save, original)
  }
  save.coins = Number.MAX_SAFE_INTEGER
  assert.equal(
    grantDemo(save, 'kotogarden_100', () => 'cached'),
    false
  )
  assert.equal(save.coins, Number.MAX_SAFE_INTEGER)
})
