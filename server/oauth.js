import { createHash, randomBytes } from 'node:crypto'
import { check, digest, random, matches } from './service.js'

// Два независимых секрета: state для провайдера и ticket для исходной вкладки.
// Привязка завершается только с ticket, а не при переходе по URL обратного вызова.
export function externalLogin(env, { clock = Date.now, exchange = fetch } = {}) {
  const sources = new Map()
  if (env.WEB_ENABLE === '1') {
    if (env.WEB_YANDEX_CLIENT) sources.set('yandex', env.WEB_YANDEX_CLIENT)
    if (env.WEB_VK_CLIENT) {
      sources.set('vk', env.WEB_VK_CLIENT)
      if (env.WEB_VK_OK === '1') sources.set('ok', env.WEB_VK_CLIENT)
    }
  }
  const enabled = Array.from(sources.keys())
  const origin = env.WEB_ORIGIN
  if (enabled.length) {
    check(/^https:\/\//.test(origin) && new URL(origin).origin === origin)
    for (const [provider, id] of sources)
      check(
        provider === 'yandex'
          ? /^[a-zA-Z0-9_-]{8,128}$/.test(id)
          : /^[1-9]\d{0,19}$/.test(id) && id !== env.VK_APP_ID
      )
  }
  const requests = new Map()
  const clear = () => {
    for (const [state, p] of requests) if (clock() >= p.until) requests.delete(state)
  }
  function begin({ provider }, link) {
    clear()
    check(sources.has(provider), 404)
    check(requests.size < 512, 429)
    const client_id = sources.get(provider)
    const ya = provider === 'yandex'
    const state = random(),
      verifier = randomBytes(48).toString('base64url'),
      ticket = random()
    const redirect_uri = origin + '/api/web/oauth/' + (ya ? 'yandex' : 'vk')
    const params = new URLSearchParams({
      response_type: 'code',
      client_id,
      redirect_uri,
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })
    if (provider === 'ok') params.set('provider', 'ok_ru')
    requests.set(state, {
      ya,
      client_id,
      redirect_uri,
      verifier,
      ticket: digest(ticket),
      link,
      until: clock() + 600000,
    })
    return {
      url: (ya ? 'https://oauth.yandex.ru/authorize?' : 'https://id.vk.com/authorize?') + params,
      ticket,
    }
  }
  async function json(url, options) {
    const response = await exchange(url, { ...options, signal: AbortSignal.timeout(6000), redirect: 'error' })
    check(response.ok, 502)
    const data = await response.json()
    check(data && !data.error, 502)
    return data
  }
  async function callback(issuer, { state, code, error, device_id }) {
    clear()
    const p = requests.get(state)
    check(p && !p.started && issuer === (p.ya ? 'yandex' : 'vk'), 401)
    p.started = true
    const { ya, client_id, redirect_uri, verifier } = p
    try {
      check(!error && typeof code === 'string' && code.length > 0 && code.length <= 2048, 401)
      if (!ya) check(typeof device_id === 'string' && device_id.length > 0 && device_id.length <= 1024, 401)
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        client_id,
        redirect_uri,
      })
      if (!ya) {
        body.set('device_id', device_id)
        body.set('state', state)
      }
      const result = await json(ya ? 'https://oauth.yandex.ru/token' : 'https://id.vk.com/oauth2/auth', {
        method: 'POST',
        body,
      })
      const { access_token } = result
      check(
        typeof access_token === 'string' && access_token && (result.state == null || result.state === state),
        401
      )
      const identity = ya
        ? await json('https://login.yandex.ru/info?format=json', {
            headers: { authorization: 'OAuth ' + access_token },
          })
        : await json('https://id.vk.com/oauth2/user_info', {
            method: 'POST',
            body: new URLSearchParams({ client_id, access_token }),
          })
      const id = ya ? identity.id : identity.user?.user_id
      check((typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,19}$/.test(String(id)), 401)
      if (ya) check(identity.client_id === client_id, 401)
      else check(String(result.user_id) === String(id), 401)
      check(p.until > clock(), 401)
      p.subject = digest([issuer, client_id, id].join(':'))
      p.until = clock() + 60000
    } catch (error) {
      requests.delete(state)
      throw error
    }
  }
  function finish({ state, ticket }) {
    clear()
    const p = requests.get(state)
    check(p?.subject && typeof ticket === 'string' && matches(p.ticket, digest(ticket)), 401)
    requests.delete(state)
    return { subject: p.subject, link: p.link }
  }
  return { enabled, begin, callback, finish }
}
