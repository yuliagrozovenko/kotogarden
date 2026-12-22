import test from 'node:test'
import assert from 'node:assert/strict'
import { storage, vk, yandex } from '../src/platform.js'
import { deal, fresh, layout, LEVELS, pick, start, traits } from '../src/game.js'
import { EFFECT, PRODUCT } from '../src/product.js'

function environment(t, memory = new Map()) {
  const restore = []
  for (const name of ['window', 'document', 'localStorage']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    const value =
      name === 'localStorage'
        ? {
            getItem: (key) => memory.get(key) ?? null,
            setItem: (key, value) => memory.set(key, value),
            removeItem: (key) => memory.delete(key),
          }
        : new EventTarget()
    Object.defineProperty(globalThis, name, { value, configurable: true })
    restore.push(() =>
      previous ? Object.defineProperty(globalThis, name, previous) : Reflect.deleteProperty(globalThis, name)
    )
  }
  const cleanup = []
  t.after(() => {
    try {
      for (const fn of cleanup) fn()
    } finally {
      for (const reset of restore) reset()
    }
  })
  return (fn) => cleanup.push(fn)
}

test('Таймер может писать в облако без localStorage, но не поверх чужой вкладки', (t) => {
  const memory = new Map()
  const cleanup = environment(t, memory)
  const normal = storage({ identity: 'tab', write: async () => {} })
  cleanup(normal.dispose)
  memory.set('kotogarden_v2:tab', 'changed')
  assert.equal(normal.isCurrent(true), false)
  normal.state.music = false
  assert.equal(normal.persist(true), false)
  assert.equal(memory.get('kotogarden_v2:tab'), 'changed')
  localStorage.getItem = () => {
    throw new Error('Storage unavailable')
  }
  localStorage.setItem = () => {
    throw new Error('Storage unavailable')
  }
  let left
  const online = storage({
    identity: 'cloud',
    write: async (s) => {
      left = s.run.timeLeft
    },
  })
  cleanup(online.dispose)
  assert.equal(online.isCurrent(), false)
  assert.equal(online.isCurrent(true), true)
  online.state.run.timeLeft = 0
  assert.equal(online.persist(true), 'queued')
  assert.equal(left, 0)
})
function setup(t, write) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const cleanup = environment(t)
  const store = storage({ identity: 'test', write })
  cleanup(store.dispose)
  return store
}
test('Сверка перед сменой стиля сравнивает только актуальный ключ своего профиля', (t) => {
  const snapshot = { ...fresh(), stars: Array(30).fill(2), glade: 'l', coins: 188 }
  const memory = new Map([['kotogarden_v1:one', JSON.stringify(snapshot)]])
  const cleanup = environment(t, memory)
  const open = (id) => {
    const s = storage({ identity: id })
    cleanup(s.dispose)
    return s
  }
  const a = open('one')
  assert.equal(a.isCurrent(), true)
  memory.set('kotogarden_v1:one', JSON.stringify({ ...snapshot, coins: 200 }))
  assert.equal(a.isCurrent(), false)
  const b = open('one')
  b.state.glade += 'f'
  b.persist(true)
  assert.equal(b.isCurrent(), true)
  const c = open('two')
  c.persist(true)
  assert.equal(b.isCurrent(), true)
  assert.equal(a.isCurrent(), false)
  memory.set('kotogarden_v2:one:reread', '1')
  assert.equal(b.isCurrent(), false)
  assert.equal(c.isCurrent(), true)
})
const settle = () => new Promise((resolve) => setImmediate(resolve))
test('transient cloud errors retry twice at most and never after disposal', async (t) => {
  let attempts = 0
  const store = setup(t, async () => {
    attempts++
    throw new Error('offline')
  })
  store.persist(true)
  await settle()
  for (let n = 0; n < 4; n++) {
    t.mock.timers.tick(10000)
    await settle()
  }
  assert.equal(attempts, 3)
  store.persist(true)
  await settle()
  store.dispose()
  t.mock.timers.tick(10000)
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(attempts, 4)
})
test('newest snapshot wins even if an earlier write fails in flight', async (t) => {
  const seen = []
  let reject
  const store = setup(t, async (state) => {
    seen.push(state.sound)
    if (seen.length === 1)
      return new Promise((_, fail) => {
        reject = fail
      })
  })
  store.persist(true)
  store.persist(true)
  store.state.sound = false
  store.persist(true)
  assert.deepEqual(seen, [true])
  reject(new Error('offline'))
  await settle()
  t.mock.timers.tick(1700)
  await settle()
  assert.deepEqual(seen, [true, false])
})

test('локальное сохранение в 1.2 не заменяется более новой записью старой версии', (t) => {
  const prior = { ...fresh(), coins: 321, updated: 500 }
  const memory = new Map([['kotogarden_v1:migrate', JSON.stringify(prior)]])
  const cleanup = environment(t, memory)
  const p = { identity: 'migrate' }
  const first = storage(p)
  assert.deepEqual(first.state, prior)
  first.state.coins++
  first.persist()
  first.dispose()
  const extended = memory.get('kotogarden_v2:migrate')
  assert.equal(memory.get('kotogarden_v1:migrate'), JSON.stringify(prior))
  memory.set(
    'kotogarden_v1:migrate',
    JSON.stringify({ ...prior, coins: 50, updated: Number.MAX_SAFE_INTEGER })
  )
  const next = storage(p)
  cleanup(next.dispose)
  assert.equal(next.state.coins, 322)
  assert.equal(memory.get('kotogarden_v2:migrate'), extended)
})

test('копия старой версии с требованием перечитать облако не импортируется', (t) => {
  const cloud = { ...fresh(), updated: 400, coins: 130 }
  const cleanup = environment(
    t,
    new Map([
      ['kotogarden_v1:migrate', JSON.stringify({ ...cloud, updated: 500, coins: 999 })],
      ['kotogarden_v1:migrate:reread', '1'],
    ])
  )
  const store = storage({ identity: 'migrate', write: async () => {}, remote: cloud })
  cleanup(store.dispose)
  assert.equal(store.state.coins, 130)
})

function yandexBridge(memory, writes, failRead = false) {
  return {
    YaGames: {
      init: async () => ({
        getPlayer: async () => ({
          getUniqueID: () => 'synthetic',
          isAuthorized: () => true,
          async getData(keys) {
            assert.deepEqual(keys, ['kotogarden_v2', 'kotogarden_v1'])
            if (failRead) throw Error('Read failed')
            return structuredClone(memory)
          },
          async setData(data) {
            assert.deepEqual(Object.keys(data), ['kotogarden_v2'])
            Object.assign(memory, structuredClone(data))
            writes.push(data)
          },
        }),
      }),
    },
  }
}

test('Яндекс переносит v1 при первом ходе, но затем v1 не перекрывает v2 даже с более поздней датой', async (t) => {
  const old = { ...fresh(), updated: 500, coins: 120 }
  const memory = { kotogarden_v1: old }
  const local = new Map()
  const cleanup = environment(t, local)
  const writes = []
  let p = await yandex(yandexBridge(memory, writes), false, () => {})
  const a = storage(p)
  assert.deepEqual(a.state, old)
  assert.equal(writes.length, 0)
  a.state.coins++
  a.persist(true)
  await settle()
  a.dispose()
  assert.equal(writes.length, 1)
  assert.deepEqual(memory.kotogarden_v1, old)
  assert.equal(memory.kotogarden_v2.coins, 121)
  memory.kotogarden_v1 = { ...old, updated: Number.MAX_SAFE_INTEGER, coins: 900 }
  local.delete('kotogarden_v2:ya_synthetic')
  local.set('kotogarden_v1:ya_synthetic', JSON.stringify(memory.kotogarden_v1))
  p = await yandex(yandexBridge(memory, writes), false, () => {})
  const b = storage(p)
  cleanup(b.dispose)
  assert.equal(b.state.coins, 121)
})

test('при ошибке чтения или битом v2 Яндекс не записывает ни облако, ни локальную пустую партию', async (t) => {
  const old = fresh()
  const local = new Map()
  environment(t, local)
  const writes = []
  for (const failRead of [false, true]) {
    const p = await yandex(
      yandexBridge({ kotogarden_v1: old, kotogarden_v2: { truncated: true } }, writes, failRead),
      false,
      () => {}
    )
    assert.equal(p.progressUnavailable, true)
    assert.equal(p.write, undefined)
    const s = storage(p)
    s.persist(true)
    assert.equal(local.size, 0)
    s.dispose()
  }
  assert.deepEqual(writes, [])
})

test('Bridge для VK и ОК хранит 500 уровней с дневной партией в отдельном компактном ключе', async () => {
  const previous = JSON.stringify({ ...fresh(), coins: 401 })
  const dense = {
    ...fresh(),
    stars: Array(LEVELS).fill(3),
    glade: 'blf',
    gladeLooks: 'lfb',
    flowers: Array.from({ length: LEVELS }, (_, i) => i + 1)
      .filter((n) => traits(n).bloom)
      .reverse(),
    updated: Number.MAX_SAFE_INTEGER,
    boosters: {
      undo: Number.MAX_SAFE_INTEGER,
      shuffle: Number.MAX_SAFE_INTEGER,
      magic: Number.MAX_SAFE_INTEGER,
    },
    coins: Number.MAX_SAFE_INTEGER,
    daily: 99991231,
    savedCampaign: start(500),
    run: start(20271231),
    theme: 3,
    hideEffect: true,
  }
  for (const r of [dense.run, dense.savedCampaign]) {
    const cells = layout(r.level)
    for (const id of deal(r, cells).slice(0, -1)) assert.ok(pick(r, cells, id))
  }
  for (const client of ['vk', 'ok']) {
    const memory = { kotogarden_v1: previous }
    const writes = []
    const bridge = {
      subscribe() {},
      async send(method, data) {
        if (method === 'VKWebAppStorageGet') {
          assert.deepEqual(data.keys, ['kotogarden_v2', 'kotogarden_v1'])
          return { keys: data.keys.map((key) => ({ key, value: memory[key] || '' })) }
        }
        if (method === 'VKWebAppStorageSet') {
          assert.equal(data.key, 'kotogarden_v2')
          assert.ok(Buffer.byteLength(data.value) < 2250, 'capacity: ' + Buffer.byteLength(data.value))
          assert.ok(Buffer.byteLength(JSON.stringify(data)) < 2350)
          memory[data.key] = data.value
          writes.push(data)
        }
        return { result: true }
      },
    }
    const params = new URLSearchParams({ vk_user_id: 17, vk_client: client, sign: 'synthetic' })
    let p = await vk(bridge, params, () => {})
    assert.equal(p.remote.coins, 401)
    await p.write(dense)
    assert.equal(memory.kotogarden_v1, previous)
    assert.equal(writes.length, 1)
    p = await vk(bridge, params, () => {})
    assert.deepEqual(p.remote, dense)
    memory.kotogarden_v2 = '{'
    p = await vk(bridge, params, () => {})
    assert.equal(p.progressUnavailable, true)
    assert.equal(p.write, undefined)
    assert.equal(writes.length, 1)
  }
})

function unfinished() {
  const snapshot = {
    ...fresh(),
    stars: Array(500).fill(3),
    flowers: [496],
    glade: 'lf',
    gladeLooks: 'f',
    daily: 20261214,
    updated: 500,
    run: start(500),
  }
  const cells = layout(500)
  assert.ok(pick(snapshot.run, cells, deal(snapshot.run, cells)[0]))
  return snapshot
}

test('повторное чтение после неопределённого перевода не теряет локальную кампанию и коллекцию', async (t) => {
  const local = unfinished(),
    cloud = { ...local, coins: local.coins + 100, updated: local.updated + 1 },
    level490 = { ...cloud, stars: Array(489).fill(3), run: start(490), flowers: [] },
    legacy = { ...fresh(), stars: Array(180).fill(3), run: start(180) },
    variants = [
      { remote: null, modernProgress: true },
      { remote: { damaged: true }, modernProgress: true },
      { remote: legacy, modernProgress: false },
      { remote: level490, server: true, revision: 3 },
      { remote: { ...cloud, run: start(500) }, modernProgress: true },
      { remote: { ...cloud, run: { ...cloud.run, sky: { peak: 1, drop: 'star' } } }, modernProgress: true },
      { remote: { ...cloud, flowers: [] }, modernProgress: true },
      { remote: { ...cloud, glade: 'lb' }, modernProgress: true },
      { remote: { ...cloud, gladeLooks: undefined }, modernProgress: true },
      { remote: { ...cloud, gladeLooks: 'lf' }, modernProgress: true },
      { remote: { ...cloud, updated: local.updated - 1 }, modernProgress: true },
      { remote: { ...cloud, daily: local.daily - 1 }, modernProgress: true },
    ]
  const memory = new Map()
  environment(t, memory)
  for (const candidate of variants) {
    const frozen = JSON.stringify(local)
    memory.set('kotogarden_v1:migrate', JSON.stringify(legacy))
    memory.set('kotogarden_v2:migrate', frozen)
    memory.set('kotogarden_v2:migrate:reread', '1')
    const p = {
      identity: 'migrate',
      write: async () => assert.fail('cloud write during uncertain recovery'),
      withdraw: async () => assert.fail('second withdrawal during uncertain recovery'),
      ...candidate,
    }
    const s = storage(p)
    assert.equal(p.progressUnavailable, true, JSON.stringify(candidate))
    assert.deepEqual(s.state, local)
    s.state.coins++
    s.persist(true)
    assert.equal(await p.transfer(), false)
    assert.equal(memory.get('kotogarden_v2:migrate'), frozen)
    assert.equal(memory.get('kotogarden_v2:migrate:reread'), '1')
    assert.equal(memory.get('kotogarden_v1:migrate'), JSON.stringify(legacy))
    s.dispose()
  }
})

test('дневная партия и отложенный сад сохраняются при повторном чтении; равноценный ответ завершает сверку', async (t) => {
  const prior = unfinished()
  const day = start(20261215)
  const cells = layout(day.level)
  assert.ok(pick(day, cells, deal(day, cells)[0]))
  const local = { ...prior, run: day, savedCampaign: prior.run }
  local.savedCampaign.sky = { peak: 1, star: true }
  const cloud = { ...local, updated: local.updated + 1, coins: local.coins + 100 }
  const memory = new Map([
    ['kotogarden_v2:migrate', JSON.stringify(local)],
    ['kotogarden_v2:migrate:reread', '1'],
  ])
  environment(t, memory)
  const writes = []
  const p = { identity: 'migrate', write: async (s) => writes.push(s), modernProgress: true }
  for (const remote of [
    { ...cloud, run: start(day.level) },
    { ...cloud, savedCampaign: start(500) },
    { ...cloud, savedCampaign: { ...prior.run, sky: { peak: 1, drop: 'star' } } },
    { ...cloud, savedCampaign: null },
  ]) {
    const sdk = { ...p, remote }
    const s = storage(sdk)
    assert.deepEqual(s.state, local)
    assert.equal(sdk.progressUnavailable, true)
    assert.equal(memory.get('kotogarden_v2:migrate:reread'), '1')
    s.persist(true)
    s.dispose()
  }
  const sdk = { ...p, remote: cloud }
  const s = storage(sdk)
  assert.deepEqual(s.state, cloud)
  assert.equal(memory.has('kotogarden_v2:migrate:reread'), false)
  assert.deepEqual(JSON.parse(memory.get('kotogarden_v2:migrate')), cloud)
  assert.deepEqual(writes, [])
  s.dispose()
})

test('ошибка локальной записи при сверке оставляет прежний снимок и не снимает флаг', async (t) => {
  const local = unfinished()
  const memory = new Map([
    ['kotogarden_v2:migrate', JSON.stringify(local)],
    ['kotogarden_v2:migrate:reread', '1'],
  ])
  environment(t, memory)
  localStorage.setItem = () => {
    throw Error('QuotaExceededError')
  }
  const p = {
    identity: 'migrate',
    write: async () => assert.fail('must not overwrite cloud'),
    modernProgress: true,
    remote: { ...local, updated: local.updated + 1, coins: local.coins + 100 },
  }
  const s = storage(p)
  assert.equal(p.progressUnavailable, true)
  assert.equal(p.conflict, true)
  assert.deepEqual(s.state, local)
  s.persist(true)
  assert.equal(memory.get('kotogarden_v2:migrate:reread'), '1')
  assert.deepEqual(JSON.parse(memory.get('kotogarden_v2:migrate')), local)
  s.dispose()
})

test('Яндекс не открывает покупку на несверённом уровне 500, но оставляет профиль и прежний предмет', async (t) => {
  const local = unfinished()
  const key = 'kotogarden_v2:ya_synthetic'
  const memory = new Map([
    [key, JSON.stringify(local)],
    [key + ':reread', '1'],
  ])
  environment(t, memory)
  const data = { kotogarden_v1: fresh() }
  const writes = []
  const purchases = []
  const player = {
    getUniqueID: () => 'synthetic',
    getName: () => 'Профиль',
    isAuthorized: () => true,
    getData: async (keys) => Object.fromEntries(keys.map((key) => [key, structuredClone(data[key])])),
    setData: async (copy) => {
      Object.assign(data, structuredClone(copy))
      writes.push(copy)
    },
  }
  const api = {
    YaGames: {
      init: async () => ({
        getPlayer: async () => player,
        getPayments: async () => ({
          getPurchases: async () => [{ productID: EFFECT, purchaseToken: 'existing' }],
          getCatalog: async () => [
            { id: PRODUCT, price: '75 ЯН', priceValue: '75', priceCurrencyCode: 'YAN' },
          ],
          purchase: async ({ id, developerPayload }) => {
            purchases.push(id)
            return { productID: id, purchaseToken: 'mock-new', developerPayload }
          },
        }),
      }),
    },
  }

  let p = await yandex(api, true, () => {})
  const first = storage(p)
  assert.equal(first.state.run.level, 500)
  assert.equal(p.conflict, true)
  assert.equal(p.authorized, true)
  assert.equal(p.name, 'Профиль')
  assert.equal(p.effect, true)
  assert.ok(p.offers[PRODUCT])
  assert.equal(await p.buy(PRODUCT), false)
  assert.deepEqual(purchases, [])
  assert.deepEqual(writes, [])
  assert.equal(memory.get(key + ':reread'), '1')
  first.dispose()

  data.kotogarden_v2 = { ...local, coins: local.coins + 100, updated: local.updated + 1 }
  p = await yandex(api, true, () => {})
  const second = storage(p)
  assert.equal(p.conflict, undefined)
  assert.equal(memory.has(key + ':reread'), false)
  assert.equal(p.effect, true)
  assert.equal(await p.buy(PRODUCT), true)
  assert.deepEqual(purchases, [PRODUCT])
  assert.equal(p.golden, true)
  second.dispose()
})

test('при старте Яндекса язык устанавливается даже без данных профиля и неизвестной локали', async () => {
  for (const paid of [false, true]) {
    for (const code of [undefined, 'ru', 'en', 'fr']) {
      const calls = []
      const document = { documentElement: { lang: 'und' } }
      const session = await yandex(
        {
          document,
          YaGames: {
            init: async () => ({
              environment:
                code === undefined
                  ? undefined
                  : {
                      i18n: {
                        get lang() {
                          calls.push('lang')
                          return code
                        },
                      },
                    },
              getPlayer: async () => {
                calls.push('profile:' + document.documentElement.lang)
                throw Error('No profile')
              },
              features: { LoadingAPI: { ready: () => calls.push('ready') } },
            }),
          },
        },
        paid,
        () => {}
      )
      session.ready()
      assert.deepEqual(calls, [...(code === undefined ? [] : ['lang']), 'profile:ru', 'ready'])
    }
  }
})
