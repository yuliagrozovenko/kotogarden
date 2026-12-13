import { fresh, readSave } from './game.js'

export const PRODUCT = 'golden_tray'
const key = 'kotogarden_v1'
function limit(promise, ms = 3500) {
  let timer
  return Promise.race([promise,new Promise((_,reject) => {
    timer = setTimeout(()=>reject(new Error('SDK timeout')),ms)
  })]).finally(()=>clearTimeout(timer))
}

function basic() {
  return { identity:'browser', ready(){}, gameplay(){}, golden:false, ad:null, product:null }
}

export async function yandex(window, paid, pause) {
  const sdk = await limit(window.YaGames.init())
  const platform = basic()
  platform.identity = 'ya'
  sdk.on?.('game_api_pause',()=>pause('sdk',true))
  sdk.on?.('game_api_resume',()=>pause('sdk',false))
  platform.ready = () => sdk.features?.LoadingAPI?.ready()
  platform.gameplay = active => {
    const api = sdk.features?.GameplayAPI
    if (active) api?.start()
    else api?.stop()
  }
  if (sdk.adv?.showRewardedVideo) {
    platform.ad = () => new Promise(resolve => {
      let earned = false
      sdk.adv.showRewardedVideo({callbacks:{
        onRewarded:()=>{earned=true}, onClose:()=>resolve(earned), onError:()=>resolve(false)
      }})
    })
  }
  async function cloud() {
    const player = await limit(sdk.getPlayer())
    platform.identity += '_' + (player.getUniqueID?.() || 'guest')
    const data = await limit(player.getData([key]))
    platform.remote = readSave(data[key])
    platform.write = state => player.setData({[key]:state},true)
  }
  async function store() {
    const payments = await limit(sdk.getPayments({signed:false}))
    const purchases = await limit(payments.getPurchases())
    platform.golden = purchases.some(p=>p.productID===PRODUCT)
    if (platform.golden) return
    const catalog = await limit(payments.getCatalog())
    platform.product = catalog.find(p=>p.id===PRODUCT) || null
    if (platform.product) platform.buy = async () => {
      const result = await payments.purchase({id:PRODUCT})
      if (result?.productID !== PRODUCT) return false
      platform.golden = true
      return true
    }
  }
  await Promise.allSettled([cloud(), ...(paid ? [store()] : [])])
  return platform
}

export async function vk(bridge, query, pause) {
  const platform = basic()
  await limit(bridge.send('VKWebAppInit'))
  platform.identity = 'vk_' + (query.get('vk_client') || 'app') + '_' + (query.get('vk_user_id') || 'guest')
  bridge.subscribe(({detail})=>{
    if (detail.type==='VKWebAppViewHide') pause('sdk',true)
    if (detail.type==='VKWebAppViewRestore') pause('sdk',false)
  })
  async function cloud() {
    const {keys} = await limit(bridge.send('VKWebAppStorageGet',{keys:[key]}))
    platform.remote = readSave(keys.find(k=>k.key===key)?.value)
    platform.write = state => bridge.send('VKWebAppStorageSet',{key,value:JSON.stringify(state)})
  }
  async function ads() {
    const args = {ad_format:'reward'}
    if (!(await limit(bridge.send('VKWebAppCheckNativeAds',args)))?.result) return
    platform.ad = async () => (await bridge.send('VKWebAppShowNativeAds',args))?.result === true
  }
  const tasks=[cloud(),ads()]
  if (import.meta.env?.MODE==='vk-paid') {
    const {connectOrders}=await import('./vk-store.js')
    tasks.push(limit(connectOrders(platform,bridge,query,PRODUCT),5000))
  }
  await Promise.allSettled(tasks)
  return platform
}

export async function connect(pause) {
  try {
    if (['yandex','yandex-ads'].includes(import.meta.env.MODE)) {
      return await yandex(window,import.meta.env.MODE==='yandex',pause)
    }
    if (['vk','vk-paid'].includes(import.meta.env.MODE)) {
      const {default:bridge} = await import('@vkontakte/vk-bridge')
      return await vk(bridge,new URLSearchParams(location.search),pause)
    }
  } catch (e) { console.warn('Игра запущена локально. Платформа недоступна.',e) }
  return basic()
}

// Writes are serialized. While one is in flight, only retain the latest state.
export function storage(platform) {
  const localKey = key + ':' + platform.identity
  let local = null
  try { local = readSave(localStorage.getItem(localKey)) } catch { /* private browsing */ }
  const state = local && (!platform.remote || local.updated >= platform.remote.updated)
    ? local : platform.remote || fresh()
  let timer, pending, writing=false
  async function flush() {
    if (writing || !pending) return
    writing = true
    const next = pending
    pending = null
    try { await platform.write(next) }
    catch { pending ??= next }
    finally {
      writing = false
      if (pending && pending !== next) schedule()
    }
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(flush, 1700)
  }
  function persist(immediate=false) {
    state.updated = Math.max(state.updated+1,Date.now())
    try { localStorage.setItem(localKey,JSON.stringify(state)) } catch { /* remote may work */ }
    if (!platform.write) return
    pending = structuredClone(state)
    if (immediate) flush()
    else schedule()
  }
  window.addEventListener('pagehide',flush)
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) flush() })
  return {state, persist}
}
