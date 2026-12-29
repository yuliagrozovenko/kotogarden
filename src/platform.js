import { connectYandexStore } from './market.js'
import { alternateLook, fresh, readSave } from './game.js'
import { PRODUCT } from './product.js'
export { PRODUCT }
const legacyKey = 'kotogarden_v1'
const key = 'kotogarden_v2'
const hasData = (value) => value != null && value !== ''

function progress(platform, current, previous, decode = readSave) {
  platform.modernProgress = hasData(current)
  platform.remote = platform.modernProgress ? decode(current) : readSave(previous)
  if (platform.modernProgress && !platform.remote) throw Error('Unrecognized expansion save')
}

// В масштабной кампании два массива занимают основную часть лимита Bridge.
// Формат JSON игры и облачная запись Яндекса остаются обычными.
function packBridge(state) {
  return JSON.stringify({
    ...state,
    stars: state.stars.join(''),
    flowers: state.flowers?.map((n) => n.toString(36).padStart(2, '0')).join(''),
  })
}
function unpackBridge(value) {
  try {
    const data = JSON.parse(value)
    if (!data || !/^[123]*$/.test(data.stars) || typeof data.stars !== 'string') return null
    data.stars = [...data.stars].map(Number)
    if (data.flowers !== undefined) {
      if (typeof data.flowers !== 'string' || !/^(?:[0-9a-z]{2})*$/.test(data.flowers)) return null
      data.flowers = (data.flowers.match(/../g) || []).map((n) => parseInt(n, 36))
    }
    return readSave(data)
  } catch {
    return null
  }
}
function limit(promise, ms = 3500) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('SDK timeout')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

function basic() {
  return { identity: 'browser', ready() {}, gameplay() {}, golden: false, ad: null, product: null }
}

export async function yandex(window, paid, pause) {
  // Условие сборки исключает код покупок даже из повторного входа в версии с рекламой.
  const storeEnabled = import.meta.env?.MODE !== 'yandex-ads' && paid
  const sdk = await limit(window.YaGames.init())
  // Проверяем язык SDK до входа в игру, независимо от доступности профиля.
  const requested = sdk.environment?.i18n?.lang
  const locales = ['ru']
  if (window.document?.documentElement)
    window.document.documentElement.lang = locales.find((lang) => lang === requested) ?? locales[0]
  const platform = basic()
  platform.identity = 'ya'
  platform.service = 'Яндекс Игры'
  sdk.on?.('game_api_pause', () => pause('sdk', true))
  sdk.on?.('game_api_resume', () => pause('sdk', false))
  // Потеря фокуса не всегда скрывает вкладку. Возврат не должен снимать паузу SDK или рекламы.
  window.addEventListener?.('blur', () => pause('focus', true))
  window.addEventListener?.('focus', () => pause('focus', false))
  let ready = false
  let active = false
  const report = () => {
    const api = sdk.features?.GameplayAPI
    if (active) api?.start()
    else api?.stop()
  }
  platform.gameplay = (next) => {
    active = next
    if (ready) report()
  }
  // Дожидаемся кадра с уже доступным полем. До ready не отправляем ни start, ни stop.
  const firstFrame = () => {
    if (ready) return
    sdk.features?.LoadingAPI?.ready()
    ready = true
    if (active) report()
  }
  platform.ready = () => {
    if (window.requestAnimationFrame) window.requestAnimationFrame(firstFrame)
    else firstFrame()
  }
  if (sdk.adv?.showRewardedVideo) {
    platform.ad = () =>
      new Promise((resolve) => {
        let earned = false
        sdk.adv.showRewardedVideo({
          callbacks: {
            onRewarded: () => {
              earned = true
            },
            onClose: () => resolve(earned),
            onError: () => resolve(false),
          },
        })
      })
  }
  let player
  async function cloud() {
    const current = await limit(sdk.getPlayer())
    player = current
    platform.identity = 'ya_' + (player.getUniqueID?.() || 'guest')
    platform.authorized = player.isAuthorized?.() === true
    if (platform.authorized) platform.name = player.getName?.() || ''
    if (!platform.authorized && sdk.auth?.openAuthDialog) {
      platform.login = async () => {
        await sdk.auth.openAuthDialog()
        platform.remote = null
        platform.write = null
        platform.modernProgress = false
        platform.progressUnavailable = false
        platform.product = null
        platform.offers = {}
        platform.premium = platform.golden = platform.effect = false
        platform.reserve = 0
        platform.withdraw = platform.restore = platform.buy = null
        platform.conflict = platform.pending = false
        player = null
        platform.golden = false
        await cloud().catch(() => {
          player = null
          platform.authorized = false
          platform.identity += '_offline'
        })
        if (storeEnabled) await store().catch(() => {})
        return platform.authorized
      }
    } else platform.login = null
    try {
      const data = await limit(current.getData([key, legacyKey]))
      progress(platform, data[key], data[legacyKey])
    } catch {
      platform.progressUnavailable = true
      return
    }
    platform.write = (state) => current.setData({ [key]: state }, true)
  }
  async function store() {
    const payments = await limit(sdk.getPayments({ signed: false }))
    await connectYandexStore(platform, payments, player, key, limit, legacyKey)
  }
  await cloud().catch(() => {
    player = null
    platform.authorized = false
    platform.identity += '_offline'
  })
  if (storeEnabled) await store().catch(() => {})
  return platform
}

export async function vk(bridge, query, pause) {
  const platform = basic()
  // Скрытие и границы могут прийти до ответа на Init.
  let hidden = false
  function onEvent({ detail }) {
    if (!detail) return
    if (detail.type === 'VKWebAppViewHide' || detail.type === 'VKWebAppViewRestore') {
      hidden = detail.type === 'VKWebAppViewHide'
      pause('sdk', hidden)
    }
    if (
      (detail.type === 'VKWebAppUpdateConfig' || detail.type === 'VKWebAppUpdateInsets') &&
      detail.data?.insets
    )
      for (const k of ['top', 'right', 'bottom', 'left']) {
        const n = detail.data.insets[k]
        if (Number.isFinite(n) && n >= 0 && n <= 160)
          document.documentElement.style.setProperty('--inset-' + k, n + 'px')
      }
  }
  bridge.subscribe(onEvent)
  try {
    await limit(bridge.send('VKWebAppInit'))
  } catch (error) {
    bridge.unsubscribe?.(onEvent)
    if (hidden) pause('sdk', false)
    throw error
  }
  const serverMode = import.meta.env?.MODE === 'vk-paid' || import.meta.env?.MODE === 'ok'
  function complete(params) {
    if (!params.get('vk_user_id')) return false
    if (!serverMode) return true
    if (!params.get('sign') || !params.get('vk_app_id') || !params.get('vk_ts')) return false
    const ok =
      import.meta.env?.MODE === 'ok' ||
      params.get('vk_client') === 'ok' ||
      params.get('vk_platform')?.startsWith('ok')
    return (
      !ok || !!(params.get('vk_client') === 'ok' && params.get('vk_ok_user_id') && params.get('vk_ok_app_id'))
    )
  }
  if (!complete(query)) {
    try {
      // Берём цельный набор: подпись Bridge относится только к параметрам его ответа.
      const candidate = new URLSearchParams(await limit(bridge.send('VKWebAppGetLaunchParams'), 1500))
      if (complete(candidate)) query = candidate
    } catch {
      /* На старых клиентах остаёмся без серверных операций. */
    }
  }
  const client = query.get('vk_client') || 'vk'
  const uid = String(query.get('vk_user_id') || '')
  const ok = client.startsWith('ok') || (query.get('vk_platform') || '').startsWith('ok')
  platform.service = ok ? 'Одноклассники' : 'ВКонтакте'
  platform.authorized = /^[1-9]\d*$/.test(uid)
  platform.identity = (ok ? 'ok_' : 'vk_') + (platform.authorized ? uid : 'guest')
  // Запуск мини-приложения уже задаёт сессию. Имя нужно только для интерфейса:
  // отказ делиться им не отменяет сохранение и не подтверждает оплату.
  platform.profile = async () => {
    const info = await limit(bridge.send('VKWebAppGetUserInfo'))
    if (!info?.first_name) return false
    platform.name = info.first_name
    platform.authorized = true
    return true
  }
  async function cloud() {
    const { keys } = await limit(bridge.send('VKWebAppStorageGet', { keys: [key, legacyKey] }))
    progress(
      platform,
      keys.find((k) => k.key === key)?.value,
      keys.find((k) => k.key === legacyKey)?.value,
      unpackBridge
    )
    platform.write = async (state) => {
      const value = packBridge(state)
      if (new TextEncoder().encode(value).length > 4096) throw Error('Bridge save too large')
      const response = await limit(bridge.send('VKWebAppStorageSet', { key, value }))
      if (response?.result !== true) throw Error('Bridge did not confirm save')
    }
  }
  async function ads() {
    const args = { ad_format: 'reward' }
    if (!(await limit(bridge.send('VKWebAppCheckNativeAds', args)))?.result) return
    platform.ad = async () => (await bridge.send('VKWebAppShowNativeAds', args))?.result === true
  }
  if (serverMode) {
    const fail = () => {
      platform.remote = null
      platform.write = null
      platform.authorized = false
      platform.profile = null
      platform.ad = null
      platform.progressUnavailable = true
      platform.identity = 'unverified_' + (ok ? 'ok' : 'vk')
    }
    if (!complete(query) || (import.meta.env?.MODE === 'ok' && !ok)) {
      fail()
      return platform
    }
    try {
      const { host } = await import('./host.js')
      await host(platform, bridge, query, readSave)
      await ads().catch(() => {})
    } catch {
      fail()
    }
    return platform
  }
  const [saved] = await Promise.allSettled([cloud(), ads()])
  if (saved.status === 'rejected') platform.progressUnavailable = true

  return platform
}

export async function connect(pause) {
  if (import.meta.env.MODE === 'site') {
    // Ошибка запуска в социальной сети не должна открывать сайт или стороннюю кассу.
    if (
      window.top !== window.self ||
      [...new URLSearchParams(location.search).keys()].some(
        (k) => k === 'sign' || k.startsWith('vk_') || k.startsWith('ok_')
      )
    )
      return { ...basic(), identity: 'site_embedded' }
    const p = basic()
    const { host } = await import('./host.js')
    try {
      await host(p, null, null, readSave)
    } catch {
      p.service = 'Сайт · нет связи'
    }
    return p
  }
  try {
    if (
      import.meta.env.MODE === 'yandex' ||
      import.meta.env.MODE === 'yandex-ads' ||
      import.meta.env.MODE === 'yandex-restore'
    ) {
      return await yandex(window, import.meta.env.MODE !== 'yandex-ads', pause)
    }
    // Статическое условие исключает VK Bridge из автономной, веб- и Яндекс-сборок.
    if (
      import.meta.env.MODE === 'vk' ||
      import.meta.env.MODE === 'vk-paid' ||
      import.meta.env.MODE === 'ok'
    ) {
      const { default: bridge } = await import('@vkontakte/vk-bridge')
      return await vk(bridge, new URLSearchParams(location.search), pause)
    }
  } catch (e) {
    console.warn('Игра запущена локально. Платформа недоступна.', e)
  }
  return basic()
}

// Смена порядка полей в JSON не является сменой партии. Сюда входят
// также последний ход и эффекты, которые должна восстановить отмена.
function runSignature(run) {
  if (!run) return null
  const p = run.previous
  const sky = run.sky
  return JSON.stringify([
    run.level,
    run.board,
    run.tray,
    run.target,
    run.delivered,
    run.bouquet,
    run.assists,
    run.mixes,
    run.timeLeft,
    run.legacyTray,
    sky ? [sky.peak, sky.drop, sky.star, sky.burr, sky.turns] : null,
    p ? [p.id, p.fruit, p.tray, p.delivered, p.bouquet] : null,
  ])
}
function retainsProgress(remote, local) {
  if (!local) return true
  const bouquets = new Set(remote.flowers)
  return (
    remote.updated >= local.updated &&
    remote.stars.length >= local.stars.length &&
    local.stars.every((stars, i) => remote.stars[i] >= stars) &&
    (local.flowers ?? []).every((n) => bouquets.has(n)) &&
    [...(local.glade ?? '')].every(
      (id) => remote.glade?.includes(id) && alternateLook(remote, id) === alternateLook(local, id)
    ) &&
    remote.daily >= local.daily &&
    remote.coins >= local.coins &&
    (remote.traySlots ?? 5) >= (local.traySlots ?? 5) &&
    Object.keys(local.boosters).every((name) => remote.boosters[name] >= local.boosters[name]) &&
    runSignature(remote.run) === runSignature(local.run) &&
    runSignature(remote.savedCampaign) === runSignature(local.savedCampaign)
  )
}

// Пока идёт запись, оставляем только последний снимок. Параллельные записи могут поменять их порядок.
export function storage(platform) {
  const localKey = key + ':' + platform.identity
  const legacyLocalKey = legacyKey + ':' + platform.identity
  let local = null,
    modernLocal = false,
    reread = false,
    forceRemote = false,
    confirmed = null
  const flag = localKey + ':reread'
  let lastLocal, lastLegacy
  platform.reread = () => {
    try {
      localStorage.setItem(flag, '1')
    } catch {}
  }
  try {
    reread = !!localStorage.getItem(flag)
    const current = (lastLocal = localStorage.getItem(localKey))
    if (hasData(current)) {
      local = readSave(current)
      modernLocal = !!local
      if (!modernLocal && !platform.modernProgress && !(platform.server && platform.remote))
        platform.progressUnavailable = true
    } else if (
      reread ||
      ((!platform.modernProgress || platform.server) && !localStorage.getItem(legacyLocalKey + ':reread'))
    ) {
      local = readSave((lastLegacy = localStorage.getItem(legacyLocalKey)))
    }
    if (reread) {
      confirmed = readSave(platform.remote)
      // Не заменяем локальную партию старым слотом или пустым ответом.
      forceRemote = !!(
        platform.write &&
        confirmed &&
        (platform.server || platform.modernProgress) &&
        !platform.progressUnavailable &&
        (!hasData(current) || modernLocal) &&
        retainsProgress(confirmed, local)
      )
    }
  } catch {
    /* private browsing */
  }
  if (reread && !forceRemote) platform.progressUnavailable = true
  if (platform.progressUnavailable) platform.conflict = true
  const rereadFallback = reread ? structuredClone(local || confirmed || fresh()) : null
  const legacyCloud = !platform.modernProgress && !platform.server
  let state =
    local && (!platform.remote || (modernLocal && legacyCloud) || local.updated >= platform.remote.updated)
      ? local
      : platform.remote || fresh()
  if (platform.server && platform.remote && local && platform.revision !== local.serverRevision) local = null
  if (platform.server && platform.remote) {
    // Берём более свежую локальную партию лишь пока её базовая ревизия соответствует серверной.
    if (!local || platform.revision !== local.serverRevision) state = structuredClone(platform.remote)
  }
  if (reread) state = forceRemote ? structuredClone(confirmed) : rereadFallback
  const write = platform.write
  let inFlight = Promise.resolve()
  // Пока вкладка была на паузе, другая могла открыть место за монеты.
  // Проверяем также отложенные записи, не блокируя игру без localStorage.
  function stale() {
    if (lastLocal === undefined) return false
    try {
      if (localStorage.getItem(localKey) !== lastLocal) return true
      return (
        !hasData(lastLocal) && lastLegacy !== undefined && localStorage.getItem(legacyLocalKey) !== lastLegacy
      )
    } catch {
      return false
    }
  }
  const cache = () => {
    if (stale()) return false
    try {
      const raw = JSON.stringify(platform.server ? { ...state, serverRevision: platform.revision } : state)
      localStorage.setItem(localKey, raw)
      lastLocal = raw
      return true
    } catch {
      return false
    }
  }
  if (forceRemote) {
    if (cache()) {
      try {
        localStorage.removeItem(flag)
      } catch {}
    } else {
      state = rereadFallback
      platform.progressUnavailable = true
      platform.conflict = true
    }
  }
  let timer,
    pending,
    writing = false,
    retries = 0,
    disposed = false
  async function flush() {
    if (
      disposed ||
      writing ||
      !pending ||
      stale() ||
      platform.progressUnavailable ||
      platform.conflict ||
      platform.uncertain
    )
      return
    writing = true
    clearTimeout(timer)
    const next = pending
    pending = null
    try {
      inFlight = Promise.resolve(write(next))
      await inFlight
      if (platform.server && !disposed) cache()
      retries = 0
    } catch {
      // Новый снимок замещает старый. При недоступном сервисе очередь делает не более двух повторов.
      if (!pending) {
        pending = next
        retries++
      }
    } finally {
      writing = false
      if (pending && !disposed && retries <= 2) schedule()
    }
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(flush, 1700 * 2 ** retries)
  }
  function persist(immediate = false) {
    if (disposed || platform.progressUnavailable || platform.conflict || platform.uncertain || stale())
      return false
    const savedTime = state.updated
    state.updated = Math.max(state.updated + 1, Date.now())
    const cached = cache()
    if (!write || platform.conflict) {
      if (!cached) state.updated = savedTime
      return cached && 'cached'
    }
    pending = structuredClone(state)
    retries = 0
    if (immediate) flush()
    else schedule()
    // Постановка в очередь не подтверждает, что запись уже принята облаком.
    return cached ? 'cached' : 'queued'
  }
  function isCurrent(allowCloudOnly = false) {
    // Не записываем новый стиль поверх более свежей партии в другой вкладке.
    // Это проверка конкретной копии на устройстве, а не слияние или блокировка аккаунта.
    const cloudOnly = allowCloudOnly && !disposed && !!write && lastLocal === undefined
    try {
      if (cloudOnly) return !localStorage.getItem(localKey) && !localStorage.getItem(flag)
      return (
        !disposed &&
        lastLocal !== undefined &&
        localStorage.getItem(localKey) === lastLocal &&
        !localStorage.getItem(flag) &&
        (hasData(lastLocal) ||
          lastLegacy === undefined ||
          (localStorage.getItem(legacyLocalKey) === lastLegacy &&
            !localStorage.getItem(legacyLocalKey + ':reread')))
      )
    } catch {
      return cloudOnly
    }
  }
  if (platform.web && platform.server)
    platform.drain = async () => {
      await inFlight.catch(() => {})
      if (pending) await flush()
      return (
        !disposed &&
        !pending &&
        !writing &&
        !platform.progressUnavailable &&
        !platform.conflict &&
        !platform.uncertain
      )
    }
  if (platform.withdraw) {
    platform.transfer = async () => {
      await inFlight.catch(() => {})
      if (pending) await flush()
      if (disposed || pending || writing || platform.progressUnavailable || platform.conflict) return false
      const ok = await platform.withdraw(state)
      if (ok) cache()
      return ok
    }
  }
  window.addEventListener('pagehide', flush)
  const visibility = () => {
    if (document.hidden) flush()
  }
  document.addEventListener('visibilitychange', visibility)
  function dispose() {
    disposed = true
    clearTimeout(timer)
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', visibility)
  }
  return { state, persist, isCurrent, dispose, existing: !!(local || platform.remote) }
}
