import { BALANCE, GAME, PRODUCT, ids } from './product.js'
import { applyStore, lockMarket } from './market.js'

const savedKey = GAME + '_web_profile'
export async function request(route, data = {}, token) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const response = await fetch('/api/game/' + route, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  })
  if (!response.ok) throw Object.assign(Error('Service unavailable'), { status: response.status })
  return response.json()
}
function bounded(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
export async function host(p, bridge, params, readSave) {
  // Сборки получают только свой магазин. В тестах Node без Vite режим задаёт наличие моста.
  const mode = import.meta.env?.MODE
  const web = mode === 'site' || (mode !== 'vk-paid' && mode !== 'ok' && !bridge)
  const signed =
    params && new URLSearchParams([...params].filter(([k]) => k === 'sign' || k.startsWith('vk_')))
  let session
  if (web) {
    const sessionKey = GAME + '_web_token',
      pendingKey = GAME + '_web_link'
    const key = localStorage.getItem(savedKey)
    p.web = true
    p.service = 'Сайт'
    p.signIn = async (code, guest) => {
      const x = await request('web-session', code ? { key: code } : { create: true, guest })
      localStorage.setItem(savedKey, x.key)
      sessionStorage.removeItem(sessionKey)
      location.reload()
    }
    const pending = sessionStorage.getItem(pendingKey)
    if (pending && ['#profile', '#profile-error'].includes(location.hash)) {
      const failed = location.hash === '#profile-error'
      history.replaceState(null, '', location.pathname)
      sessionStorage.removeItem(pendingKey)
      try {
        if (failed) throw Error()
        const continuation = JSON.parse(pending)
        // Другая вкладка не должна подменить профиль во время перехода к поставщику.
        const active = key || sessionStorage.getItem(sessionKey)
        if (continuation.link !== Boolean(active)) throw Error()
        if (key) {
          const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
          if (
            Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('') !==
            continuation.id
          )
            throw Error()
        } else if (continuation.link && active !== continuation.session) throw Error()
        const result = await request(
          'oauth-finish',
          { state: continuation.state, ticket: continuation.ticket },
          continuation.session
        )
        if (!result.linked) {
          sessionStorage.setItem(sessionKey, result.token)
          session = result
        }
        p.notice = result.linked ? 'Вход привязан к профилю сайта' : 'Профиль сайта восстановлен'
      } catch (e) {
        p.notice =
          e.status === 409
            ? 'Этот способ входа уже привязан к другому профилю'
            : e.status === 404
              ? 'Сначала войдите по коду и привяжите этот способ'
              : 'Вход не завершён. Можно повторить.'
      }
    }
    const token = sessionStorage.getItem(sessionKey)
    if (!session && (key || token)) {
      try {
        session = key ? await request('web-session', { key }) : await request('web-resume', {}, token)
      } catch (e) {
        if (e.status === 401) {
          sessionStorage.removeItem(sessionKey)
          if (key) {
            p.invalidCode = true
            p.clearCode = () => {
              if (key === localStorage.getItem(savedKey)) localStorage.removeItem(savedKey)
              location.reload()
            }
          }
          p.notice = 'Войдите снова по коду или через привязанный вход'
        } else throw e
      }
    }
    p.providers = session?.providers || (await request('providers')).providers
    p.external = async (provider) => {
      if (p.drain && !(await p.drain())) throw Error('Unsaved progress')
      const link = !!session
      const { url, ticket } = await request('oauth-start', { provider, link }, session?.token)
      const target = new URL(url)
      if (!['https://id.vk.com', 'https://oauth.yandex.ru'].includes(target.origin)) throw Error()
      sessionStorage.setItem(
        pendingKey,
        JSON.stringify({
          ticket,
          state: target.searchParams.get('state'),
          link,
          session: session?.token,
          id: session?.profileId,
        })
      )
      location.assign(target)
    }
    if (!session) return
    p.code = key
    p.logout = async () => {
      if (p.drain && !(await p.drain()) && !p.conflict)
        return 'Нет связи. Дождитесь сохранения или обновите страницу.'
      if (key === localStorage.getItem(savedKey)) localStorage.removeItem(savedKey)
      sessionStorage.removeItem(sessionKey)
      sessionStorage.removeItem(pendingKey)
      await request('logout', {}, session.token).catch(() => {})
      location.reload()
    }
  } else {
    if (!signed.has('sign')) return
    session = await request('session', { launch: signed.toString() })
  }
  const { token, state } = session
  let revision = session.revision
  const canOrder =
    web ||
    (await bounded(
      Promise.resolve()
        .then(() => bridge.supportsAsync('VKWebAppShowOrderBox'))
        .catch(() => false),
      1500
    )) === true
  const api = (method, data) => request(method, data, token)
  const data = readSave(session.profile)
  if (session.profile && !data) throw Error('Unrecognized save')
  if (web) {
    if (!/^[a-f0-9]{64}$/.test(session.profileId)) throw Error('Missing profile')
    p.identity = 'site_' + session.profileId + (state.test ? '_test' : '')
    p.authorized = true
  } else {
    if (state.network !== (signed.get('vk_client') || 'vk')) throw Error('Wrong network')
    p.identity =
      state.network +
      '_' +
      signed.get('vk_user_id') +
      '_' +
      signed.get('vk_app_id') +
      (state.test ? '_test' : '')
    p.authorized = true
  }
  p.remote = data
  p.server = true
  p.revision = revision
  p.write = async (profile) => {
    if (p.conflict) return
    try {
      const r = await api('save', { revision, profile })
      p.revision = revision = r.revision
    } catch (e) {
      if ([409, 401].includes(e.status)) p.conflict = true
      throw e
    }
  }
  function update(s) {
    p.linked = s.linked
    p.history = s.history
    p.reserve = s.reserve
    p.test = s.test
    p.pendingItems = ids.filter((id) => s.pendingItems?.includes(id))
    p.pending = s.pending
    const unit = web ? '₽' : s.network === 'ok' ? 'ОК' : null
    const offers = ids
      .filter((id) => canOrder && s.prices[id])
      .map((id) => {
        const value = s.prices[id]
        const currency =
          unit || { one: 'голос', few: 'голоса', many: 'голосов' }[new Intl.PluralRules('ru').select(value)]
        return { id, value, price: value + ' ' + currency }
      })
    applyStore(p, s.owned, offers)
    return s.paid
  }
  update(state)
  p.restore = async () => {
    update(await api('state'))
    return !p.pending && !p.pendingItems?.length
  }
  p.buy = async (id = PRODUCT, details = {}) => {
    const offer = p.offers[id]
    if (!offer || p.pending) return false
    let sale
    try {
      sale = await api('checkout', { ...details, sku: id, price: offer.value })
    } catch (e) {
      update(await api('state'))
      if (e.status === 409) p.changed = true
      return false
    }
    if (web) {
      const f = document.createElement('form')
      f.method = 'POST'
      f.action = 'https://auth.robokassa.ru/Merchant/Index.aspx'
      for (const [name, value] of Object.entries(sale.form)) {
        const input = document.createElement('input')
        input.type = 'hidden'
        input.name = name
        input.value = value
        f.append(input)
      }
      document.body.append(f)
      f.submit()
      return false
    }
    let receipt
    try {
      receipt = await bounded(bridge.send('VKWebAppShowOrderBox', { type: 'item', item: sale.item }), 120000)
    } catch {}
    p.pending = true
    for (const delay of [0, 500, 1100, 1800]) {
      if (delay) await new Promise((r) => setTimeout(r, delay))
      if (update(await api('state', { item: sale.item }))) return true
      if (receipt?.status !== 'success') break
    }
    return false
  }
  let prior
  p.withdraw = async (profile) => {
    if (p.reserve < 100) return false
    const body = prior ?? { request: crypto.randomUUID(), revision, profile: structuredClone(profile) }
    try {
      const r = await api('withdraw', body)
      p.revision = revision = r.revision
      profile[BALANCE] = r.profile[BALANCE]
      update(r.state)
      p.uncertain = false
      prior = null
      return true
    } catch (e) {
      if ([409, 401].includes(e.status)) p.conflict = true
      p.uncertain = true
      prior = body
      throw e
    }
  }
  lockMarket(p)
}
